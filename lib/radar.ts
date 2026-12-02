// Token Radar: a pre-token protocol board built only from the sealed snapshot.
//
// The model is a comparables model, not a leaderboard of names. Every live-token
// protocol in the snapshot carries both a market cap and a TVL, so each category
// has an observed FDV/TVL multiple: what the market already pays per dollar of
// TVL for that kind of protocol. A pre-token protocol's implied value is its own
// TVL priced at its category's multiple, then moved by its own seven-day growth,
// how long it has run with no token, and how many chains it runs on. No protocol
// name is ever special-cased; the same function scores every row.
//
//   implied = tvl x categoryMultiple x growth x tenure x breadth
//
//   categoryMultiple = median(mcap/tvl) of live-token protocols in the same
//                      category (3+ comps required, else the global median),
//                      clamped to [0.08, 2.50]
//   growth           = 1 + 0.6 x clamp(change_7d, -50, 100) / 100
//   tenure           = 0.70 + 0.30 x min(ageDays, 1460) / 1460
//                      (age unknown: 365 days)
//   breadth          = 1 + 0.02 x min(chains - 1, 5)
//
// The board ranks every protocol the snapshot records as pre-token that is not
// a wrapped, staked or bridged product of a token that already trades: the
// watchlist's 40 plus every early protocol below the floor that passes the same
// rule. Live-token protocols are kept apart in their own table, shown at the
// market's own values, never mixed into the ranking.

/** One protocol entry: exactly the ten fields the sealed snapshot carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated on the dashboard so a reader can redo the math. */
export const MODEL = {
  version: 'radar-comps-1',
  growthWeight: 0.6,
  growthFloor: -50,
  growthCap: 100,
  tenureFloor: 0.7,
  tenureRange: 0.3,
  tenureDays: 1460,
  unknownAgeDays: 365,
  multipleFloor: 0.08,
  multipleCap: 2.5,
  minCategoryComps: 3,
  breadthStep: 0.02,
  breadthMaxChains: 5,
} as const;

/** Categories the watchlist rule refuses: wrapped, staked or bridged products. */
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Exchange names a pre-token protocol must not start with. */
const EXCHANGE_PREFIXES = [
  'Binance',
  'Coinbase',
  'Bybit',
  'Kraken',
  'Bitget',
  'OKX',
  'Bitfinex',
  'Gemini',
];

/** A version marker at the end of a name: " V2", " v2", " 2.0" and the like. */
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word wrapped / staked / staking anywhere in the name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whole days between the snapshot date and the day tracking began. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.round((end - start) / 86_400_000));
}

/** True when the snapshot records no token for the protocol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null && p.mcap_usd === null;
}

/** True when the protocol is a wrapped, staked or bridged product of a token. */
export function isExcludedProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  if (VERSION_TAIL.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  for (const prefix of EXCHANGE_PREFIXES) {
    if (p.name.startsWith(prefix)) return true;
  }
  return false;
}

/** True when the protocol belongs on the ranked board. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isExcludedProduct(p);
}

/** The median of a sorted list of numbers. */
function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Clamp a number into [lo, hi]. */
function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/**
 * The observed FDV/TVL multiple per category, from the live-token protocols in
 * this same snapshot. A category needs at least 3 live comps to earn its own
 * multiple; anything thinner falls back to the global median.
 */
export function categoryMultiples(snapshot: Snapshot): {
  byCategory: Map<string, { multiple: number; comps: number }>;
  global: number;
} {
  const live = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of live) {
    const ratio = p.mcap_usd! / p.tvl_usd;
    all.push(ratio);
    if (p.category !== null) {
      const list = byCategory.get(p.category) ?? [];
      list.push(ratio);
      byCategory.set(p.category, list);
    }
  }
  all.sort((a, b) => a - b);
  const global = clamp(median(all), MODEL.multipleFloor, MODEL.multipleCap);
  const out = new Map<string, { multiple: number; comps: number }>();
  for (const [category, ratios] of byCategory) {
    ratios.sort((a, b) => a - b);
    const multiple =
      ratios.length >= MODEL.minCategoryComps
        ? clamp(median(ratios), MODEL.multipleFloor, MODEL.multipleCap)
        : global;
    out.set(category, { multiple, comps: ratios.length });
  }
  return { byCategory: out, global };
}

/** The model's breakdown for one protocol. */
export interface ValueBreakdown {
  categoryMultiple: number;
  comparableCount: number;
  growthPct: number;
  growthMultiplier: number;
  tenureMultiplier: number;
  breadthMultiplier: number;
  ageDays: number | null;
}

/** Price one protocol from the snapshot's own figures. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  multiples: ReturnType<typeof categoryMultiples>,
): { implied: number; breakdown: ValueBreakdown } {
  const entry = p.category !== null ? multiples.byCategory.get(p.category) : undefined;
  const categoryMultiple = entry === undefined ? multiples.global : entry.multiple;
  const comparableCount = entry === undefined ? 0 : entry.comps;
  const growthPct = clamp(p.change_7d ?? 0, MODEL.growthFloor, MODEL.growthCap);
  const growthMultiplier = 1 + (MODEL.growthWeight * growthPct) / 100;
  const age = ageDays(asOf, p.listed_at);
  const ageForTenure = age ?? MODEL.unknownAgeDays;
  const tenureMultiplier =
    MODEL.tenureFloor + (MODEL.tenureRange * Math.min(ageForTenure, MODEL.tenureDays)) / MODEL.tenureDays;
  const breadthMultiplier =
    1 + MODEL.breadthStep * Math.min(Math.max(p.chains.length - 1, 0), MODEL.breadthMaxChains);
  const implied = Math.max(
    1,
    Math.round(p.tvl_usd * categoryMultiple * growthMultiplier * tenureMultiplier * breadthMultiplier),
  );
  return {
    implied,
    breakdown: {
      categoryMultiple,
      comparableCount,
      growthPct,
      growthMultiplier,
      tenureMultiplier,
      breadthMultiplier,
      ageDays: age,
    },
  };
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  token_status: 'pre-token';
  watchlist: boolean;
  model: ValueBreakdown;
  farm_steps: string[];
}

/** The dashboard's compact row: same facts, no farm text. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  watchlist: boolean;
  category_multiple: number;
  comparable_count: number;
  growth_multiplier: number;
  tenure_multiplier: number;
  breadth_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol, shown at the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  fdv_tvl: number | null;
}

/** Everything the dashboard needs, in one object. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: typeof MODEL;
  global_multiple: number;
  rows: RadarRow[];
  live: LiveRow[];
  counts: { protocols: number; watchlist: number; ranked: number; live: number };
}

/** Short money: 2757585593 -> "$2.76B". */
export function money(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n}`;
}

/** A farm playbook: five concrete steps for one kind of protocol. */
type Playbook = (name: string, chain: string, tvl: string) => string[];

const PLAYBOOKS: Record<string, Playbook> = {
  lend: (name, chain, tvl) => [
    `Open ${name} on ${chain} and supply $100-$500 of USDC or ETH as collateral; a first supply costs about $2-$8 in gas and takes 15 minutes, and it opens a lending position the protocol can see.`,
    `Borrow $20-$100 against that collateral at the quoted rate, then repay it within a week; one full borrow-and-repay loop costs about $3-$10 in gas and interest and takes 20 minutes.`,
    `Keep the position open and top it up by $50-$100 once a week for four weeks; each top-up is about $2-$5 in gas and 10 minutes, and steady use counts more than one large deposit.`,
    `Check the position every Sunday: keep the health factor above 1.5, note the borrow rate, and screenshot the dashboard; 10 minutes a week, no extra cost beyond gas.`,
    `If ${name} issues a token, claim any allocation within 7 days, stake half for 30 days if staking pays, and sell no more than half in the first month; claiming costs about $2-$8 in gas and 15 minutes.`,
  ],
  trade: (name, chain, tvl) => [
    `Bridge $100-$300 of USDC to ${chain} and make a first swap on ${name} for $25-$75; gas is about $1-$5 and the swap takes 10 minutes, and it registers a trading wallet.`,
    `Provide $50-$150 of liquidity to the protocol's deepest pool for at least 14 days; depositing costs about $2-$6 in gas and 15 minutes, and the pool share is the farming position.`,
    `Trade $25-$75 on ${name} once a week for four weeks, alternating buys and sells; each trade costs about $1-$5 in gas plus the pool fee, and takes 10 minutes.`,
    `Watch the pool's volume and your share every few days; withdraw and re-enter only if the pool's TVL falls by half, otherwise leave it working. 10 minutes a week, no cost.`,
    `If ${name} issues a token, claim within 7 days, keep half staked or in the pool for 30 days, and sell no more than half in the first month; claiming costs about $2-$8 in gas and 15 minutes.`,
  ],
  vault: (name, chain, tvl) => [
    `Deposit $100-$500 into the ${name} vault on ${chain} in one transaction; gas is about $2-$8 and the deposit takes 15 minutes, and the vault receipt is the farming position.`,
    `Add $50-$100 to the same vault once a week for four weeks instead of one lump sum; each deposit costs about $2-$5 in gas and 10 minutes, and repeated deposits read as real use.`,
    `Leave the deposit working for at least 30 days and claim or compound any rewards weekly; compounding costs about $2-$5 in gas per week and takes 10 minutes.`,
    `Track the vault's yield and TVL weekly; if the yield drops below half its starting rate for two weeks running, move half the funds to another vault on ${chain}. 10 minutes a week, no cost.`,
    `If ${name} issues a token, claim within 7 days, stake half for 30 days if staking pays, and sell no more than half in the first month; claiming costs about $2-$8 in gas and 15 minutes.`,
  ],
  rwa: (name, chain, tvl) => [
    `Complete any identity check ${name} asks for, then deposit $200-$500 into its vault or fund on ${chain}; the deposit costs about $2-$8 in gas and takes 30 minutes including the check.`,
    `Hold the position for at least 60 days without withdrawing; the fund's yield accrues on the deposit, and a second deposit of $100-$200 after 30 days costs about $2-$5 in gas and 15 minutes.`,
    `Reinvest the yield monthly rather than withdrawing it; each reinvestment costs about $2-$5 in gas and takes 10 minutes, and the growing balance is the farming signal.`,
    `Check the fund's holdings report and TVL monthly; if the reported backing falls or the fund pauses deposits, stop adding and note the date. 15 minutes a month, no cost.`,
    `If ${name} issues a token, claim within 7 days, keep half for at least 90 days given the longer lockups in this category, and sell no more than a third in the first month; claiming costs about $2-$8 in gas and 15 minutes.`,
  ],
  infra: (name, chain, tvl) => [
    `Use ${name} for its real job on ${chain}: run one transaction a week for four weeks, such as a transfer, a mint or a query, at $1-$10 of value each; gas is about $1-$5 per transaction and each takes 10 minutes.`,
    `Connect a second wallet or a test address and repeat the core action once, so the activity is not a single-address pattern; one extra run costs about $1-$5 in gas and 10 minutes.`,
    `Hold a small balance of the chain's native token, $20-$50, in the wallet you use, so fees never fail mid-task; topping up costs one transfer fee of about $1-$3 and takes 5 minutes.`,
    `Keep a dated note of each transaction hash and what it did; if the protocol opens a points page, link the wallet there within a week. 10 minutes a week, no cost.`,
    `If ${name} issues a token, claim within 7 days, keep half for 30 days, and sell no more than half in the first month; claiming costs about $2-$8 in gas and 15 minutes.`,
  ],
  generic: (name, chain, tvl) => [
    `Open ${name} on ${chain} and put $100-$300 to work in its main product; the first transaction costs about $2-$8 in gas and takes 15 minutes, and it opens a position the protocol can see.`,
    `Return once a week for four weeks and repeat the core action with $25-$75 each time; every visit costs about $1-$5 in gas and 10 minutes, and steady use counts more than one large deposit.`,
    `Leave the position open for at least 30 days and check it every Sunday, noting the balance and any points or rewards shown; 10 minutes a week, no cost beyond gas.`,
    `Try a second feature of ${name}, such as a different pool, market or vault, with $25-$50, so the wallet shows more than one action type; one transaction costs about $2-$6 in gas and takes 15 minutes.`,
    `If ${name} issues a token, claim within 7 days, stake half for 30 days if staking pays, and sell no more than half in the first month; claiming costs about $2-$8 in gas and 15 minutes.`,
  ],
};

/** Pick a playbook by category. */
function playbookFor(category: string | null): Playbook {
  switch (category) {
    case 'Lending':
    case 'Uncollateralized Lending':
    case 'CDP':
    case 'CDP Manager':
    case 'Collateral Markets':
      return PLAYBOOKS.lend!;
    case 'Dexs':
    case 'Derivatives':
    case 'Basis Trading':
    case 'Liquidity Manager':
    case 'Prediction Market':
    case 'OTC Marketplace':
    case 'Interest Rate Derivatives':
      return PLAYBOOKS.trade!;
    case 'Yield':
    case 'Yield Aggregator':
    case 'Leveraged Farming':
    case 'Farm':
    case 'Restaking':
    case 'Staking Pool':
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
    case 'Governance Incentives':
      return PLAYBOOKS.vault!;
    case 'RWA':
    case 'Anchor BTC':
    case 'Decentralized BTC':
    case 'CeDeFi':
    case 'Dual-Token Stablecoin':
    case 'Stablecoin Wrapper':
      return PLAYBOOKS.rwa!;
    case 'Chain':
    case 'Cross Chain Bridge':
    case 'Indexes':
    case 'Insurance':
    case 'Payments':
    case 'Crypto Card Issuer':
      return PLAYBOOKS.infra!;
    default:
      return PLAYBOOKS.generic!;
  }
}

/** Five concrete farm steps for one protocol, with cost and time in each. */
export function farmSteps(p: SnapshotProtocol): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const tvl = money(p.tvl_usd);
  return playbookFor(p.category)(p.name, chain, tvl);
}

/** Build the ranked board: every rankable protocol, best implied value first. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const multiples = categoryMultiples(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const rows: BoardRow[] = [];
  for (const p of snapshot.protocols) {
    if (!isRankable(p)) continue;
    const { implied, breakdown } = impliedValue(p, snapshot.as_of, multiples);
    rows.push({
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: breakdown.ageDays,
      implied_value_usd: implied,
      token_status: 'pre-token',
      watchlist: watchlist.has(p.slug),
      model: breakdown,
      farm_steps: farmSteps(p),
    });
  }
  rows.sort(
    (a, b) =>
      b.implied_value_usd - a.implied_value_usd ||
      b.tvl_usd - a.tvl_usd ||
      (a.slug < b.slug ? -1 : 1),
  );
  rows.forEach((row, i) => {
    row.rank = i + 1;
  });
  return rows;
}

/** The live-token table: the biggest traded tokens, at the market's own values. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      fdv_tvl: p.mcap_usd! / p.tvl_usd,
    }));
}

/** The whole radar: board, live table and the model that made them. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const multiples = categoryMultiples(snapshot);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    global_multiple: multiples.global,
    rows: board.map((row) => ({
      rank: row.rank,
      slug: row.slug,
      name: row.name,
      category: row.category,
      chains: row.chains,
      tvl_usd: row.tvl_usd,
      change_7d: row.change_7d,
      listed_at: row.listed_at,
      age_days: row.age_days,
      implied_value_usd: row.implied_value_usd,
      watchlist: row.watchlist,
      category_multiple: row.model.categoryMultiple,
      comparable_count: row.model.comparableCount,
      growth_multiplier: row.model.growthMultiplier,
      tenure_multiplier: row.model.tenureMultiplier,
      breadth_multiplier: row.model.breadthMultiplier,
      farm_steps: row.farm_steps,
    })),
    live,
    counts: {
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      ranked: board.length,
      live: live.length,
    },
  };
  return { board, radar };
}

/** Parse and minimally validate the sealed snapshot. */
export function parseSnapshot(text: string): Snapshot {
  const doc = JSON.parse(text) as Snapshot;
  if (
    typeof doc.as_of !== 'string' ||
    typeof doc.source !== 'string' ||
    typeof doc.floor_usd !== 'number' ||
    !Array.isArray(doc.protocols) ||
    !Array.isArray(doc.watchlist)
  ) {
    throw new Error('snapshot: unexpected shape');
  }
  return doc;
}

/** The gate's own checks, run before writing anything. Null when the board passes. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, need 100-4000`;
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (row.rank !== i + 1) return `row ${row.slug} has rank ${row.rank}, expected ${i + 1}`;
    if (seen.has(row.slug)) return `duplicate slug ${row.slug}`;
    seen.add(row.slug);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1) {
      return `row ${row.slug} has a bad implied value`;
    }
    if (row.implied_value_usd > prev) return `implied value rises at rank ${row.rank}`;
    prev = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `row ${row.slug} has ${row.farm_steps.length} farm steps`;
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${row.slug} has a farm step of ${len} chars`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  const first = board[0]!.implied_value_usd;
  if (board.every((row) => row.implied_value_usd === first)) return 'all implied values are equal';
  return null;
}

/** The dashboard's data file: window.RADAR, written beside dashboard/. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
