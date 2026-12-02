// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the board, the detail view and the live-token table.
// No network: every byte it shows is in data.js. The initial state comes from
// the URL query (?q=, ?category=, ?chain=, ?sort=, ?watchlist=1, ?live=1,
// ?view=detail&slug=), so each view has a stable address for screenshots.
(function () {
  var DATA = window.RADAR;
  if (!DATA) {
    document.body.innerHTML = '<p style="padding:30px">Token Radar: data.js did not load.</p>';
    return;
  }

  var params = new URLSearchParams(window.location.search);
  var state = {
    q: params.get('q') || '',
    category: params.get('category') || '',
    chain: params.get('chain') || '',
    watchlistOnly: params.get('watchlist') === '1',
    sort: params.get('sort') || 'implied',
    live: params.get('live') === '1',
    detail: params.get('view') === 'detail' ? params.get('slug') || '' : '',
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  }
  function pct(n) {
    if (n === null || n === undefined) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function ageLabel(days) {
    if (days === null || days === undefined) return 'age unknown';
    if (days < 30) return days + 'd old';
    if (days < 365) return Math.round(days / 30) + 'mo old';
    return (days / 365).toFixed(1) + 'y old';
  }

  // ---- header numbers -------------------------------------------------
  var stats = $('stats');
  var topImplied = DATA.rows.length ? DATA.rows[0].implied_value_usd : 0;
  stats.innerHTML =
    '<div><dt>Ranked</dt><dd>' + DATA.counts.ranked + '</dd></div>' +
    '<div><dt>Watchlist</dt><dd>' + DATA.counts.watchlist + '</dd></div>' +
    '<div><dt>Live tokens</dt><dd>' + DATA.counts.live + '</dd></div>' +
    '<div><dt>Top implied</dt><dd>' + money(topImplied) + '</dd></div>';
  $('asof').textContent =
    'Snapshot ' + DATA.as_of + ' · ' + DATA.counts.protocols + ' protocols at $5M+ TVL · ' +
    'watchlist floor ' + money(DATA.floor_usd) + ' · model ' + DATA.model.version +
    ' · global FDV/TVL multiple ' + DATA.global_multiple.toFixed(2);
  $('src').textContent = 'Source: ' + DATA.source;

  // ---- filter controls -------------------------------------------------
  var categories = [];
  var chains = [];
  DATA.rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort();
  chains.sort();
  var catSel = $('category');
  categories.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c + ' (' + DATA.rows.filter(function (r) { return r.category === c; }).length + ')';
    catSel.appendChild(o);
  });
  var chainSel = $('chain');
  chains.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    chainSel.appendChild(o);
  });
  $('q').value = state.q;
  catSel.value = state.category;
  chainSel.value = state.chain;
  $('watchlistOnly').checked = state.watchlistOnly;
  $('sort').value = state.sort;

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.chain) p.set('chain', state.chain);
    if (state.watchlistOnly) p.set('watchlist', '1');
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.live) p.set('live', '1');
    if (state.detail) { p.set('view', 'detail'); p.set('slug', state.detail); }
    var qs = p.toString();
    window.history.replaceState(null, '', qs ? '?' + qs : window.location.pathname);
  }

  // ---- board ------------------------------------------------------------
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watchlistOnly && !r.watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var sorted = rows.slice();
    if (state.sort === 'tvl') sorted.sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    else if (state.sort === 'growth') sorted.sort(function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); });
    else if (state.sort === 'age') sorted.sort(function (a, b) { return (b.age_days || 0) - (a.age_days || 0); });
    else sorted.sort(function (a, b) { return a.rank - b.rank; });
    return sorted;
  }

  function rowHtml(r) {
    var changeCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down';
    var width = Math.max(2, Math.round(100 * Math.log10(r.implied_value_usd + 1) / Math.log10(topImplied + 1)));
    return '<tr data-slug="' + esc(r.slug) + '"' + (state.detail === r.slug ? ' class="selected"' : '') + '>' +
      '<td class="num">' + r.rank + '</td>' +
      '<td><span class="name">' + esc(r.name) + (r.watchlist ? '<span class="tag">WATCHLIST</span>' : '') +
      '</span><small>' + esc(r.slug) + ' &middot; ' + ageLabel(r.age_days) + '</small></td>' +
      '<td>' + esc(r.category || '—') + '</td>' +
      '<td>' + r.chains.map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') + '</td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num ' + changeCls + '">' + pct(r.change_7d) + '</td>' +
      '<td class="num">' + money(r.implied_value_usd) + '<span class="bar"><i style="width:' + width + '%"></i></span></td>' +
      '<td><button class="farm-btn" type="button" data-farm="' + esc(r.slug) + '">Farm plan</button></td>' +
      '</tr>';
  }

  function renderBoard() {
    var rows = visibleRows();
    $('rows').innerHTML = rows.map(rowHtml).join('');
    $('boardCaption').textContent = state.live
      ? 'Pre-token board — switch back any time; the live table is below'
      : 'Pre-token board — ranked by implied value';
    $('count').textContent = 'Showing ' + rows.length + ' of ' + DATA.rows.length +
      ' ranked protocols' + (state.category ? ' in ' + state.category : '') +
      (state.chain ? ' on ' + state.chain : '') + '. Click a row or Farm plan for the detail view.';
    $('liveSection').hidden = !state.live;
    $('liveToggle').textContent = state.live ? 'Hide live tokens' : 'Show live tokens';
    $('liveToggle').setAttribute('aria-pressed', state.live ? 'true' : 'false');
  }

  // ---- detail -----------------------------------------------------------
  function findRow(slug) {
    for (var i = 0; i < DATA.rows.length; i++) {
      if (DATA.rows[i].slug === slug) return DATA.rows[i];
    }
    return null;
  }

  function renderDetail() {
    var box = $('detail');
    var r = state.detail ? findRow(state.detail) : null;
    if (!r) { box.hidden = true; box.innerHTML = ''; return; }
    var m = DATA.model;
    var steps = r.farm_steps.map(function (s) {
      return '<li>' + esc(s) + '</li>';
    }).join('');
    box.innerHTML =
      '<button class="close" type="button" id="closeDetail">Close</button>' +
      '<h2>#' + r.rank + ' ' + esc(r.name) + ' <small>' + esc(r.slug) + ' &middot; ' + esc(r.category || 'uncategorised') +
      ' &middot; ' + esc(r.chains.join(', ')) + (r.watchlist ? ' &middot; on the watchlist' : '') + '</small></h2>' +
      '<p class="sub">TVL ' + money(r.tvl_usd) + ' &middot; 7-day change ' + pct(r.change_7d) +
      ' &middot; tracked since ' + (r.listed_at || 'unknown') + ' (' + ageLabel(r.age_days) +
      ') &middot; records no token.</p>' +
      '<h3>Why it is worth ' + money(r.implied_value_usd) + '</h3>' +
      '<div class="math">' +
      '<div><dt>TVL</dt><dd>' + money(r.tvl_usd) + '<small>from the snapshot</small></dd></div>' +
      '<div class="eq">&times;</div>' +
      '<div><dt>Category multiple</dt><dd>' + r.category_multiple.toFixed(2) + 'x<small>' +
      (r.comparable_count >= 3
        ? 'median FDV/TVL of ' + r.comparable_count + ' live ' + esc(r.category || '') + ' comps'
        : 'global median — only ' + r.comparable_count + ' live ' + esc(r.category || '') + ' comp' + (r.comparable_count === 1 ? '' : 's')) +
      '</small></dd></div>' +
      '<div class="eq">&times;</div>' +
      '<div><dt>Growth</dt><dd>' + r.growth_multiplier.toFixed(2) + 'x<small>7d ' + pct(r.change_7d) +
      ', weight ' + m.growthWeight + '</small></dd></div>' +
      '<div class="eq">&times;</div>' +
      '<div><dt>Tenure</dt><dd>' + r.tenure_multiplier.toFixed(2) + 'x<small>' + ageLabel(r.age_days) +
      ', floor ' + m.tenureFloor + '</small></dd></div>' +
      '<div class="eq">&times;</div>' +
      '<div><dt>Breadth</dt><dd>' + r.breadth_multiplier.toFixed(2) + 'x<small>' + r.chains.length +
      ' chain' + (r.chains.length === 1 ? '' : 's') + '</small></dd></div>' +
      '<div class="eq">=</div>' +
      '<div><dt>Implied value</dt><dd>' + money(r.implied_value_usd) + '<small>the radar&rsquo;s own claim</small></dd></div>' +
      '</div>' +
      '<h3>Farm plan &mdash; five steps</h3>' +
      '<p class="sub">Budget about $100&ndash;$500 to start and 10&ndash;20 minutes a week for four weeks. ' +
      'Every step states what it costs and how long it takes. An airdrop is never guaranteed.</p>' +
      '<ol class="steps">' + steps + '</ol>';
    box.hidden = false;
    $('closeDetail').addEventListener('click', function () {
      state.detail = '';
      syncUrl();
      renderDetail();
      renderBoard();
    });
  }

  // ---- live table -------------------------------------------------------
  function renderLive() {
    $('liveRows').innerHTML = DATA.live.map(function (r) {
      return '<tr><td><span class="name">' + esc(r.name) + '</span><small style="display:block;color:var(--muted);font-family:var(--mono);font-size:12px">' +
        esc(r.slug) + '</small></td><td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd || 0) + '</td>' +
        '<td class="num">' + (r.fdv_tvl === null ? 'n/a' : r.fdv_tvl.toFixed(2) + 'x') + '</td></tr>';
    }).join('');
  }

  // ---- events -----------------------------------------------------------
  $('q').addEventListener('input', function (e) { state.q = e.target.value; syncUrl(); renderBoard(); });
  catSel.addEventListener('change', function (e) { state.category = e.target.value; syncUrl(); renderBoard(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; syncUrl(); renderBoard(); });
  $('watchlistOnly').addEventListener('change', function (e) { state.watchlistOnly = e.target.checked; syncUrl(); renderBoard(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; syncUrl(); renderBoard(); });
  $('liveToggle').addEventListener('click', function () {
    state.live = !state.live;
    syncUrl();
    renderBoard();
    if (state.live) $('liveSection').scrollIntoView();
  });
  $('rows').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-farm]');
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.detail = btn ? btn.getAttribute('data-farm') : tr.getAttribute('data-slug');
    syncUrl();
    renderDetail();
    renderBoard();
    if (btn) $('detail').scrollIntoView();
  });

  renderBoard();
  renderDetail();
  renderLive();
  if (state.detail) $('detail').scrollIntoView();
})();
