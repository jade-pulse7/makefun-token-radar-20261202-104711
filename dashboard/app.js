// Token Radar - the entry's own client for the sealed snapshot.
// Reads window.RADAR (written beside dashboard/ by main.ts) and renders the ranked board,
// a filter, and a per-protocol detail view with the model's own inputs and a farm plan.
// Static and offline: every byte shown is in data.js. Hash routes let a view be linked:
//   #d=<slug> opens a protocol, #c=<category> filters, #v=live shows the rows set aside.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) return;

  var S = { q: '', cat: 'all', sort: 'implied', tab: 'early', sel: null };
  var $ = function (id) { return document.getElementById(id); };

  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function age(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  var ROWS = (D.rows || []).slice();
  var LIVE = (D.live || []).slice();
  function pool() { return S.tab === 'live' ? LIVE : ROWS; }
  function maxImplied() {
    var m = 0;
    ROWS.forEach(function (r) { if (r.implied_value_usd > m) m = r.implied_value_usd; });
    return m || 1;
  }

  // --- header ---------------------------------------------------------------
  $('tag').textContent = D.model_version || 'radar';
  $('meta').innerHTML =
    '<div><dt>Snapshot</dt><dd>' + esc(D.as_of || '-') + '</dd></div>' +
    '<div><dt>Rows</dt><dd>' + ROWS.length + '</dd></div>' +
    '<div><dt>Set aside</dt><dd>' + LIVE.length + '</dd></div>' +
    '<div><dt>Floor</dt><dd>' + money(D.floor_usd) + '</dd></div>';

  // --- kpis ----------------------------------------------------------------
  var top = ROWS.slice().sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; })[0];
  var sorted = ROWS.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
  var med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  var gain = ROWS.filter(function (r) { return r.change_7d !== null && r.change_7d !== undefined; })
    .sort(function (a, b) { return b.change_7d - a.change_7d; })[0];
  var cats = {};
  ROWS.forEach(function (r) { cats[r.category] = (cats[r.category] || 0) + 1; });
  var topCat = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; })[0];
  $('kpis').innerHTML =
    '<div class="kpi"><span>Highest implied launch</span><b>' + money(top.implied_value_usd) + '</b>' +
      '<small>' + esc(top.name) + ' &middot; ' + esc(top.category) + '</small></div>' +
    '<div class="kpi"><span>Median implied value</span><b>' + money(med) + '</b>' +
      '<small>across ' + ROWS.length + ' pre-token protocols</small></div>' +
    '<div class="kpi"><span>Fastest 7d growth</span><b class="up">' + pct(gain ? gain.change_7d : null) + '</b>' +
      '<small>' + esc(gain ? gain.name : '-') + '</small></div>' +
    '<div class="kpi"><span>Deepest category</span><b>' + (cats[topCat] || 0) + '</b>' +
      '<small>' + esc(topCat || '-') + ' on the board</small></div>';

  // --- category options ----------------------------------------------------
  var seen = {};
  ROWS.concat(LIVE).forEach(function (r) { seen[r.category] = 1; });
  Object.keys(seen).sort().forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    $('cat').appendChild(o);
  });

  // --- table ---------------------------------------------------------------
  function visible() {
    var q = S.q.trim().toLowerCase();
    var out = pool().filter(function (r) {
      if (S.cat !== 'all' && r.category !== S.cat) return false;
      if (!q) return true;
      return (r.name + ' ' + r.slug + ' ' + r.category + ' ' + (r.chains || []).join(' ')).toLowerCase().indexOf(q) >= 0;
    });
    var cmp = {
      implied: function (a, b) { return (b.implied_value_usd || 0) - (a.implied_value_usd || 0); },
      tvl: function (a, b) { return (b.tvl_usd || 0) - (a.tvl_usd || 0); },
      gain: function (a, b) { return (b.change_7d === null || b.change_7d === undefined ? -1e9 : b.change_7d) - (a.change_7d === null || a.change_7d === undefined ? -1e9 : a.change_7d); },
      age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); }
    }[S.sort];
    return out.sort(cmp);
  }

  function render() {
    var rows = visible();
    var cap = maxImplied();
    var html = rows.map(function (r, i) {
      var w = Math.max(2, Math.round(((r.implied_value_usd || 0) / cap) * 100));
      var chg = r.change_7d;
      var cls = chg === null || chg === undefined ? '' : (chg >= 0 ? 'up' : 'down');
      var sel = S.sel === r.slug ? ' class="on"' : '';
      return '<tr data-slug="' + esc(r.slug) + '"' + sel + '>' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td class="cat">' + esc(r.category) + '</td>' +
        '<td class="chains">' + esc((r.chains || []).join(' \u00b7 ')) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + pct(chg) + '</td>' +
        '<td class="num">' + money(r.implied_value_usd) +
          '<span class="bar"><i style="width:' + w + '%"></i></span></td>' +
        '</tr>';
    }).join('');
    $('rows').innerHTML = html;
    $('empty').hidden = rows.length > 0;
    $('foot').textContent = 'Snapshot ' + (D.as_of || '-') + ' - ' + (D.source || '') +
      ' - model ' + (D.model_version || '') + ' (base multiple ' + D.model.base_multiple +
      ', growth weight ' + D.model.growth_weight + ', maturity ' + D.model.maturity_floor + '-' +
      (D.model.maturity_floor + D.model.maturity_range) + ') - ' + rows.length + ' rows shown.';
  }

  // --- farm plan: the same derivation main.ts writes into board.json --------
  function plan(r) {
    var steps = [];
    steps.push('Hold ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(' and ') : 'the protocol chain') +
      ' gas in a fresh wallet; never fund it from a wallet that already holds the token.');
    steps.push('Do the ' + r.category.toLowerCase() + ' actions the protocol counts: deposit, lend, LP or vote, once per week for three weeks.');
    steps.push('Keep $' + Math.max(50, Math.round((r.tvl_usd || 1e7) / 1e7) * 50) +
      ' of TVL working, so the snapshot sees a real position and not a dust pass.');
    steps.push('Watch for the token announcement and the claim window; the launch is priced near ' +
      money(r.implied_value_usd) + ' here, so the airdrop is the exit.');
    if (r.age_days !== null && r.age_days !== undefined && r.age_days < 365) {
      steps.push('Young protocol (' + age(r.age_days) + '): early users are usually weighted higher, so act before the first campaign snapshot.');
    } else {
      steps.push('Mature protocol (' + age(r.age_days) + '): expect a points campaign rather than a retroactive drop.');
    }
    return steps;
  }

  function detail(r) {
    if (!r) {
      $('detail').innerHTML = '<p class="hint">Pick a protocol to see the model\'s inputs and the steps to farm it.</p>';
      return;
    }
    var html = '<div class="dhead"><h2>Protocol detail</h2>' +
      '<div class="dtitle">' + esc(r.name) + '</div>' +
      '<div class="dsub">' + esc((r.chains || []).join(' / ')) + ' - ' + esc(r.category) + '</div></div>' +
      '<div class="dsec"><h2>Implied launch value</h2><div class="big">' + money(r.implied_value_usd) + '</div>' +
      '<dl class="kv">' +
      '<dt>TVL now</dt><dd>' + money(r.tvl_usd) + '</dd>' +
      '<dt>7d change</dt><dd>' + pct(r.change_7d) + '</dd>' +
      '<dt>Growth multiplier</dt><dd>' + (r.growth_multiplier ? r.growth_multiplier.toFixed(3) : 'n/a') + '</dd>' +
      '<dt>Maturity multiplier</dt><dd>' + (r.maturity_multiplier ? r.maturity_multiplier.toFixed(3) : 'n/a') + '</dd>' +
      '<dt>Listed</dt><dd>' + esc(r.listed_at || '-') + '</dd>' +
      '<dt>Age</dt><dd>' + age(r.age_days) + '</dd>' +
      '<dt>Market cap</dt><dd>' + (r.mcap_usd ? money(r.mcap_usd) : 'no token') + '</dd>' +
      '</dl></div>' +
      '<div class="dsec"><h3>Farm plan</h3><ol class="steps">' +
      plan(r).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol></div>';
    $('detail').innerHTML = html;
  }

  // --- wiring --------------------------------------------------------------
  $('q').addEventListener('input', function (e) { S.q = e.target.value; render(); });
  $('cat').addEventListener('change', function (e) { S.cat = e.target.value; render(); });
  $('sort').addEventListener('change', function (e) { S.sort = e.target.value; render(); });
  $('tab-early').addEventListener('click', function () { setTab('early'); });
  $('tab-live').addEventListener('click', function () { setTab('live'); });
  function setTab(t) {
    S.tab = t;
    $('tab-early').classList.toggle('on', t === 'early');
    $('tab-live').classList.toggle('on', t === 'live');
    $('tab-early').setAttribute('aria-selected', t === 'early' ? 'true' : 'false');
    $('tab-live').setAttribute('aria-selected', t === 'live' ? 'true' : 'false');
    render();
  }
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    S.sel = tr.getAttribute('data-slug');
    var all = ROWS.concat(LIVE);
    for (var i = 0; i < all.length; i++) {
      if (all[i].slug === S.sel) { detail(all[i]); break; }
    }
    render();
  });

  // --- hash routes ---------------------------------------------------------
  function route() {
    var h = window.location.hash.replace(/^#/, '');
    var parts = h.split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      var k = kv[0], v = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
      if (k === 'd' && v) {
        S.sel = v;
        var all = ROWS.concat(LIVE);
        for (var j = 0; j < all.length; j++) { if (all[j].slug === v) { detail(all[j]); break; } }
      } else if (k === 'c' && v) {
        S.cat = v;
      } else if (k === 'q' && v) {
        S.q = v; $('q').value = v;
      } else if (k === 'v' && (v === 'live' || v === 'early')) {
        setTab(v);
      } else if (k === 'sort' && v) {
        S.sort = v;
      }
    }
    if (S.cat !== 'all') $('cat').value = S.cat;
    $('sort').value = S.sort;
  }

  route();
  render();
  document.body.setAttribute('data-ready', '1');
})();
