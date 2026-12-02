# makefun-token-radar-20261202

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/longlixiao-ong/makefun-token-radar-20261202/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/longlixiao-ong/makefun-token-radar-20261202/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar: a dashboard that ranks 198 pre-token DeFi protocols by implied value, from a
sealed DefiLlama snapshot. The model is a comparables model: each protocol's TVL is priced
at the median FDV/TVL multiple of the live-token protocols in its own category, then moved
by its 7-day growth, how long it has run with no token, and how many chains it runs on.
Every ranked row carries a five-step farm plan with cost and time. Live-token protocols
are kept apart in their own table at the market's own values, never mixed into the ranking.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the snapshot, writes the ranked board to
`out/board.json`, the dashboard data to `out/data.js`, copies `dashboard/` and `screenshots/`
to `out/`, and writes `out/dossier.json`. Open `out/dashboard/index.html` in a browser;
no network is needed. The board covers all 40 watchlist protocols plus 138 early
pre-token protocols below the $50M floor that pass the same rule.

---

<sub>Entered on [make.fun](https://make.fun/?ref=r1gw7f6w&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
