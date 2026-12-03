// The Allocation — portfolio engine: trades in, holdings, value, returns, performance and health out.
// Used by the dashboard (Plus and Private), Allo, the stock panel and the feed's "For you" tab.
// Until accounts exist, trades live in this browser only (localStorage "ta-portfolio").
// Everything is shown in A$; US$ holdings convert at today's AUD/USD rate.
(function () {
  'use strict';
  var KEY = 'ta-portfolio';
  var DAY = 864e5;
  var data = window.TA_SYMBOLS;
  var items = (data && data.items) || [];
  var bySym = {};
  items.forEach(function (i) { bySym[i.t] = i; });

  var KIND_LABEL = { stock: 'Shares', etf: 'ETFs', crypto: 'Crypto', metal: 'Metals', cash: 'Cash' };
  var KIND_ONE = { stock: 'Share', etf: 'ETF', crypto: 'Crypto', metal: 'Metal', cash: 'Cash' };

  // ---------- Exchange rate: A$ per US$ ----------
  function fxRate() {
    var m = window.TA_MARKETS;
    var it = m && m.items && m.items.filter(function (x) { return x.label === 'AUD/USD'; })[0];
    return it && it.price ? { usd: it.price, aud: 1 / it.price, live: !m.sample } : { usd: 0.65, aud: 1 / 0.65, live: false };
  }
  function toAud(x, cur) { return cur === 'US$' ? x * fxRate().aud : x; }

  // ---------- Storage ----------
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && Array.isArray(s.trades)) return s;
    } catch (e) {}
    return { v: 1, trades: [] };
  }
  var store = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('ta-portfolio')); } catch (e) {}
  }
  function sig(tr) { return [tr.t, tr.side, +tr.qty.toFixed(8), +tr.price.toFixed(6), tr.day == null ? '' : tr.day].join('|'); }

  // What we know about a ticker right now
  function info(t) {
    if (t === 'CASH') return { t: 'CASH', n: 'Cash', k: 'cash', cur: 'A$', p: 1, c: 0 };
    return bySym[t] || null;
  }

  function sorted(trades) {
    // Undated trades first (treated as the oldest), then by date; file order breaks ties
    return trades.map(function (tr, i) { return [tr, i]; }).sort(function (a, b) {
      var da = a[0].day == null ? -Infinity : a[0].day, db = b[0].day == null ? -Infinity : b[0].day;
      return da - db || a[1] - b[1];
    }).map(function (x) { return x[0]; });
  }

  // Average-cost method: a sale removes cost at the average price paid so far
  function apply(h, tr) {
    var fees = tr.fees || 0;
    if (tr.side === 'buy') {
      h.cost += tr.qty * tr.price + fees;
      h.qty += tr.qty;
    } else {
      var q = Math.min(tr.qty, h.qty);
      if (q < tr.qty - 1e-9) h.oversold = true;
      var avg = h.qty ? h.cost / h.qty : 0;
      h.cost -= avg * q;
      h.realised += q * tr.price - fees - avg * q;
      h.qty -= q;
      if (h.qty < 1e-9) { h.qty = 0; h.cost = 0; }
    }
    h.lastPrice = tr.price;
  }

  // ---------- Holdings and totals ----------
  function compute() {
    var per = {};
    sorted(store.trades).forEach(function (tr) {
      var h = per[tr.t] || (per[tr.t] = { t: tr.t, n: tr.n, k: tr.k, cur: tr.cur, qty: 0, cost: 0, realised: 0, trades: 0, first: null, oversold: false });
      h.trades++;
      if (tr.day != null && (h.first == null || tr.day < h.first)) h.first = tr.day;
      apply(h, tr);
    });
    var list = [], value = 0, cost = 0, today = 0, realised = 0, unpriced = 0;
    Object.keys(per).forEach(function (k) {
      var h = per[k], inf = info(h.t);
      realised += toAud(h.realised, h.cur);
      if (h.qty <= 0) return;
      if (inf) { h.n = inf.n; h.k = inf.k; h.cur = inf.cur; }
      h.live = !!(inf && inf.p != null);
      if (!h.live) unpriced++;
      h.price = h.live ? inf.p : h.lastPrice;
      h.c = h.live && inf.c != null ? inf.c : null;
      h.avg = h.cost / h.qty;
      h.value = toAud(h.qty * h.price, h.cur);
      h.costA = toAud(h.cost, h.cur);
      h.ret = h.value - h.costA;
      h.retPct = h.costA > 0 ? h.ret / h.costA * 100 : null;
      h.today = h.c != null ? h.value - h.value / (1 + h.c / 100) : 0;
      value += h.value; cost += h.costA; today += h.today;
      list.push(h);
    });
    list.sort(function (a, b) { return b.value - a.value; });
    var byKind = {}, byCur = { 'A$': 0, 'US$': 0 };
    list.forEach(function (h) {
      h.weight = value ? h.value / value * 100 : 0;
      byKind[h.k] = (byKind[h.k] || 0) + h.weight;
      byCur[h.cur === 'US$' ? 'US$' : 'A$'] += h.weight;
    });
    var movers = list.filter(function (h) { return h.c != null && h.k !== 'cash'; })
      .sort(function (a, b) { return Math.abs(b.c) - Math.abs(a.c); });
    var nonCash = list.filter(function (h) { return h.k !== 'cash'; });
    return {
      holdings: list, count: list.length, value: value, cost: cost,
      ret: value - cost, retPct: cost > 0 ? (value - cost) / cost * 100 : null,
      today: today, todayPct: value - today > 0 ? today / (value - today) * 100 : null,
      realised: realised, byKind: byKind, byCur: byCur, unpriced: unpriced,
      largest: nonCash[0] || null, mover: movers[0] || null, fx: fxRate(),
      oversold: list.some(function (h) { return h.oversold; }) || Object.keys(per).some(function (k) { return per[k].oversold; })
    };
  }

  // ---------- Health check (Private) ----------
  function health(s) {
    s = s || compute();
    if (!s.count) return null;
    var out = [];
    var big = s.largest;
    if (big) {
      out.push(big.weight > 20
        ? { key: 'concentration', level: 'warn', status: 'Check', text: big.n + ' is ' + big.weight.toFixed(0) + '% of your portfolio. A single holding above 20% means one company\'s news can move your whole portfolio.' }
        : { key: 'concentration', level: 'ok', status: 'Healthy', text: 'Your largest holding is ' + big.n + ' at ' + big.weight.toFixed(0) + '%. No single holding is above 20%.' });
    }
    var kinds = Object.keys(s.byKind).filter(function (k) { return s.byKind[k] >= 1; });
    var names = s.holdings.filter(function (h) { return h.k !== 'cash'; }).length;
    var spread = kinds.map(function (k) { return KIND_LABEL[k] + ' ' + s.byKind[k].toFixed(0) + '%'; }).join(', ');
    out.push(names < 5 && kinds.length < 2
      ? { key: 'diversification', level: 'warn', status: 'Check', text: 'You hold ' + names + ' investment' + (names === 1 ? '' : 's') + ' in one asset class (' + spread + '). Fewer holdings means each one matters more.' }
      : { key: 'diversification', level: 'ok', status: 'Healthy', text: names + ' investments across ' + kinds.length + ' asset class' + (kinds.length === 1 ? '' : 'es') + ': ' + spread + '.' });
    var usd = s.byCur['US$'];
    out.push({ key: 'currency', level: 'info', status: 'Info', text: (100 - usd).toFixed(0) + '% of your portfolio is in A$ and ' + usd.toFixed(0) + '% in US$. ' +
      (usd > 0 ? 'When the Aussie dollar rises, your US$ holdings are worth less in A$, and the other way round.' : 'You have no exposure to the US dollar.') });
    var crypto = s.byKind.crypto || 0;
    out.push(crypto > 10
      ? { key: 'risk', level: 'warn', status: 'Check', text: 'Crypto is ' + crypto.toFixed(0) + '% of your portfolio. It can rise or fall by a third in a month, so this part will swing the most.' }
      : { key: 'risk', level: 'ok', status: 'Healthy', text: crypto > 0 ? 'Crypto is ' + crypto.toFixed(0) + '% of your portfolio, a small share of the whole.' : 'You hold no crypto, the highest-swing asset class we track.' });
    return out;
  }

  // ---------- Performance over time (needs data/history.json via the stock panel's loader) ----------
  function series(hist, days) {
    var trades = sorted(store.trades);
    if (!trades.length) return [];
    var today = Math.floor(Date.now() / DAY);
    var dated = trades.filter(function (tr) { return tr.day != null; }).map(function (tr) { return tr.day; });
    var first = dated.length ? Math.min.apply(null, dated) : today - 365;
    if (dated.length < trades.length) first = Math.min(first, today - 365);   // undated trades: charted as held for the year
    var start = Math.max(first, today - days, today - 365);
    // Price lookups per ticker (closes carried forward over weekends and holidays)
    var px = {};
    trades.forEach(function (tr) {
      if (px[tr.t]) return;
      var inf = info(tr.t);
      var pts = inf && tr.t !== 'CASH' && window.TA_STOCK && window.TA_STOCK.points ? window.TA_STOCK.points(inf, hist) : [];
      px[tr.t] = { pts: pts, k: 0, cur: (inf && inf.cur) || tr.cur, last: tr.price };
    });
    function close(t, d) {
      if (t === 'CASH') return 1;
      var p = px[t], pts = p.pts;
      if (!pts.length) return null;
      while (p.k + 1 < pts.length && pts[p.k + 1].d <= d) p.k++;
      return pts[p.k].c;
    }
    var hold = {}, out = [], ti = 0;
    for (var d = Math.min(start, first); d <= today; d++) {
      while (ti < trades.length && (trades[ti].day == null ? first : trades[ti].day) <= d) {
        var tr = trades[ti++];
        var h = hold[tr.t] || (hold[tr.t] = { qty: 0, cost: 0, realised: 0 });
        apply(h, tr);
        if (!px[tr.t].pts.length) px[tr.t].last = tr.price;
      }
      if (d < start) continue;
      var v = 0, inv = 0;
      Object.keys(hold).forEach(function (t) {
        var h = hold[t];
        if (!h.qty) return;
        var c = close(t, d);
        if (c == null) c = px[t].last;
        v += toAud(h.qty * c, px[t].cur);
        inv += toAud(h.cost, px[t].cur);
      });
      out.push({ d: d, v: v, inv: inv });
    }
    return out;
  }

  // ---------- Changing the portfolio ----------
  function add(trades, mode) {
    var before = store.trades.length, dupes = 0;
    if (mode === 'replace') store.trades = [];
    var seen = {};
    store.trades.forEach(function (tr) { seen[sig(tr)] = true; });
    trades.forEach(function (tr) {
      var s = sig(tr);
      if (seen[s]) { dupes++; return; }
      seen[s] = true;
      store.trades.push(tr);
    });
    save();
    return { added: store.trades.length - (mode === 'replace' ? 0 : before), dupes: dupes };
  }
  function remove(t) {
    store.trades = store.trades.filter(function (tr) { return tr.t !== t; });
    save();
  }
  function clear() { store.trades = []; save(); }

  // A single position, for the stock panel
  function position(t) {
    var s = compute();
    return s.holdings.filter(function (h) { return h.t === t; })[0] || null;
  }

  window.TA_PORTFOLIO = {
    compute: compute, health: health, series: series, add: add, remove: remove, clear: clear, position: position,
    trades: function () { return store.trades.slice(); },
    tickers: function () { return compute().holdings.map(function (h) { return h.t; }); },
    toAud: toAud, fx: fxRate, info: info, KIND_LABEL: KIND_LABEL, KIND_ONE: KIND_ONE
  };
})();
