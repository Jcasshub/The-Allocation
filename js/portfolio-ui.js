// The Allocation — the dashboard's portfolio parts (Plus and Private):
// the import window (file, sample, manual entry), the value core, performance chart,
// holdings, allocation, daily insight and Private's health check.
// The numbers come from js/portfolio.js; files are read by js/importer.js.
(function () {
  'use strict';
  var P = window.TA_PORTFOLIO, IM = window.TA_IMPORT;
  var plan = document.documentElement.getAttribute('data-plan') || 'free';
  if (!P || !document.getElementById('holdings')) return;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var DAY = 864e5;
  var syms = (window.TA_SYMBOLS && window.TA_SYMBOLS.items) || [];
  var bySym = {};
  syms.forEach(function (i) { bySym[i.t] = i; });

  // ---------- Formatting ----------
  function aud(n, dp) {
    if (dp == null) dp = Math.abs(n) >= 10000 ? 0 : 2;
    return (n < 0 ? '−' : '') + 'A$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function audS(n, dp) { return (n >= 0 ? '+' : '−') + aud(Math.abs(n), dp); }
  function pct(n) { return n == null ? '—' : (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + '%'; }
  function dir(n) { return n == null ? '' : n >= 0 ? 'up' : 'down'; }
  function native(h, p) {
    var dp = p >= 1000 ? 0 : p < 1 ? 4 : 2;
    return (h.cur || 'A$') + Number(p).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function units(q) { return q.toLocaleString('en-US', { maximumFractionDigits: q < 10 ? 6 : 2 }); }
  var dayFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  function dateOf(d) { return dayFmt.format(new Date(d * DAY)); }
  function todayDay() { return Math.floor(Date.now() / DAY); }

  // Keep the empty-state markup so clearing the portfolio puts it back
  var blank = {
    figs: $('#core-figs') && $('#core-figs').innerHTML,
    chart: $('#perf-chart') && $('#perf-chart').innerHTML,
    arcs: $('#alloc-arcs') && $('#alloc-arcs').innerHTML,
    center: $('#alloc-center') && $('#alloc-center').innerHTML,
    legend: $('#alloc-legend') && $('#alloc-legend').innerHTML,
    insight: $('#insight-text') && $('#insight-text').innerHTML,
    checks: $('#health-checks') && $('#health-checks').innerHTML
  };

  // ---------- The hero: value core and the spoken line ----------
  function sayLine(s) {
    if (!s.count) return null;
    var line = 'Your portfolio is worth ' + aud(s.value) + (s.todayPct != null ? ', ' + (s.today >= 0 ? 'up ' : 'down ') + Math.abs(s.todayPct).toFixed(2) + '% today' : '') + '.';
    if (s.mover && s.mover.c) line += ' ' + s.mover.n + ' moved most, ' + (s.mover.c >= 0 ? 'up ' : 'down ') + Math.abs(s.mover.c).toFixed(2) + '%.';
    if (plan === 'private') {
      var warn = (P.health(s) || []).filter(function (c) { return c.level === 'warn'; }).length;
      line += warn ? ' Allo found ' + warn + ' thing' + (warn > 1 ? 's' : '') + ' worth a look in your health check.' : ' Allo checked your portfolio: all clear.';
    }
    return line;
  }
  function renderHero(s, fresh) {
    var val = $('#core-val'), sub = $('#core-sub'), figs = $('#core-figs');
    if (!val || plan === 'free') return;
    var say = $('#say');
    if (!s.count) {
      val.textContent = '$0.00'; val.className = 'd-val d-glow';
      sub.textContent = '0 holdings';
      figs.innerHTML = blank.figs;
      return;
    }
    val.textContent = aud(s.value);
    val.className = 'd-val d-glow';
    sub.textContent = s.count + (s.count === 1 ? ' holding' : ' holdings');
    var mv = s.mover;
    figs.innerHTML =
      '<div class="d-fig"><span class="d-label">Today</span><b class="live"><span class="' + dir(s.today) + '">' + audS(s.today) + '</span><em class="' + dir(s.today) + '">' + pct(s.todayPct) + '</em></b></div>' +
      '<div class="d-fig"><span class="d-label">Return</span><b class="live"><span class="' + dir(s.ret) + '">' + audS(s.ret) + '</span><em class="' + dir(s.ret) + '">' + pct(s.retPct) + '</em></b></div>' +
      '<div class="d-fig"><span class="d-label">Cost base</span><b class="live">' + aud(s.cost) + '<em>' + (s.realised ? 'Realised ' + audS(s.realised) : 'what you paid') + '</em></b></div>' +
      '<div class="d-fig"><span class="d-label">Top mover</span><b class="live">' + (mv ? esc(mv.t) + '<em class="' + dir(mv.c) + '">' + pct(mv.c) + '</em>' : '—') + '</b></div>';
    var line = sayLine(s);
    if (say && line) {
      say.setAttribute('data-text', line);
      say.setAttribute('data-text-private', line);
      if (fresh) {
        var sr = $('.sr-only', say); if (sr) sr.textContent = line;
        var typed = $('#say-typed'); if (typed) typed.textContent = line;
      }
    }
  }

  // ---------- Holdings ----------
  function renderHoldings(s) {
    var list = $('#holdings-list');
    $('#holdings-ghost').hidden = !!s.count;
    $('#holdings-empty').hidden = !!s.count;
    list.hidden = !s.count;
    if (!s.count) { list.innerHTML = ''; return; }
    var rows = s.holdings.map(function (h) {
      var nameHtml = bySym[h.t] ? '<button class="d-watch-name" type="button" data-stock="' + esc(h.t) + '">' + esc(h.n) + '</button>' : esc(h.n);
      return '<div class="d-hrow real">' +
        '<span class="d-tk"><i>' + esc(h.t.slice(0, 4)) + '</i><span>' + nameHtml +
          '<small>' + esc(h.t === 'CASH' ? 'A$ cash' : h.t + ' · ' + (P.KIND_ONE[h.k] || '')) + ' · ' + h.weight.toFixed(1) + '%' + (h.live ? '' : ' · no live price') + '</small></span></span>' +
        '<span class="d-hide-sm">' + (h.t === 'CASH' ? '—' : units(h.qty)) + '</span>' +
        '<span class="d-hide-sm">' + (h.t === 'CASH' ? '—' : native(h, h.price)) + '</span>' +
        '<span>' + aud(h.value, 2) + '</span>' +
        '<span class="d-hide-sm ' + (h.k === 'cash' ? '' : dir(h.c)) + '">' + (h.c == null || h.k === 'cash' ? '—' : pct(h.c)) + '</span>' +
        '<span class="d-ret ' + (h.t === 'CASH' ? '' : dir(h.ret)) + '">' + (h.t === 'CASH' ? '—' : audS(h.ret) + '<small>' + pct(h.retPct) + '</small>') + '</span>' +
      '</div>';
    }).join('');
    var trades = P.trades().length;
    list.innerHTML =
      '<div class="d-hrow head"><span>Holding</span><span class="d-hide-sm">Units</span><span class="d-hide-sm">Price</span><span>Value</span><span class="d-hide-sm">Today</span><span>Return</span></div>' +
      rows +
      '<div class="d-hfoot"><p>' + trades + (trades === 1 ? ' trade' : ' trades') + ' · prices refresh hourly' +
        (s.byCur['US$'] > 0 ? ' · US$ shown in A$ at A$1 = US$' + s.fx.usd.toFixed(4) : '') +
        (s.oversold ? ' · some sales were larger than the buys we have, so check for missing trades' : '') + '</p>' +
        '<button class="d-link" type="button" id="holdings-clear">Clear portfolio</button></div>';
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#holdings-clear')) {
      if (window.confirm('Remove every holding and trade from this browser? This can\'t be undone.')) P.clear();
    }
  });

  // ---------- Allocation ----------
  var ORDER = [['stock', '#C9A45C', 90], ['etf', '#E6D6AE', 75], ['crypto', '#7C93B5', 60], ['metal', '#4F6180', 45], ['cash', '#8B8679', 30]];
  function renderAlloc(s) {
    var arcs = $('#alloc-arcs'), center = $('#alloc-center'), legend = $('#alloc-legend');
    if (!arcs) return;
    if (!s.count) { arcs.innerHTML = blank.arcs; center.innerHTML = blank.center; legend.innerHTML = blank.legend; return; }
    arcs.innerHTML = ORDER.map(function (o) {
      var p = s.byKind[o[0]] || 0, c = 2 * Math.PI * o[2];
      if (p < 0.05) return '';
      return '<circle cx="110" cy="110" r="' + o[2] + '" stroke="' + o[1] + '" stroke-dasharray="' + (c * p / 100).toFixed(1) + ' ' + c.toFixed(1) + '"/>';
    }).join('');
    var top = ORDER.slice().sort(function (a, b) { return (s.byKind[b[0]] || 0) - (s.byKind[a[0]] || 0); })[0];
    center.innerHTML = '<b class="d-glow">' + (s.byKind[top[0]] || 0).toFixed(0) + '%</b><span>' + P.KIND_LABEL[top[0]] + '</span>';
    legend.innerHTML = ORDER.map(function (o) {
      var p = s.byKind[o[0]] || 0;
      return '<div' + (p ? ' class="on"' : '') + '><i style="background:' + o[1] + '"></i>' + P.KIND_LABEL[o[0]] + '<em>' + p.toFixed(p && p < 10 ? 1 : 0) + '%</em></div>';
    }).join('');
  }

  // ---------- Daily insight ----------
  function renderInsight(s) {
    var el = $('#insight-text');
    if (!el) return;
    if (!s.count) { el.innerHTML = blank.insight; return; }
    var parts = [];
    if (s.todayPct != null) parts.push('Your portfolio is ' + (s.today >= 0 ? 'up ' : 'down ') + Math.abs(s.todayPct).toFixed(2) + '% today (' + audS(s.today) + ').');
    var ups = s.holdings.filter(function (h) { return h.c != null && h.k !== 'cash' && h.c > 0; });
    var downs = s.holdings.filter(function (h) { return h.c != null && h.k !== 'cash' && h.c < 0; });
    if (ups.length || downs.length) parts.push(ups.length + ' of your holdings ' + (ups.length === 1 ? 'is' : 'are') + ' up and ' + downs.length + ' down.');
    var best = s.holdings.filter(function (h) { return h.retPct != null && h.k !== 'cash'; }).sort(function (a, b) { return b.retPct - a.retPct; });
    if (best.length) parts.push('Your best performer since you bought is ' + esc(best[0].n) + ' (' + pct(best[0].retPct) + ').');
    var f = window.TA_FEED, mine = s.holdings.map(function (h) { return h.t; });
    var stories = f && f.posts && !f.sample ? f.posts.filter(function (p) { return mine.indexOf(p.ticker) > -1; }).length : 0;
    if (stories) parts.push('<a href="feed.html#foryou">' + stories + (stories === 1 ? ' story' : ' stories') + ' in your feed</a> mention' + (stories === 1 ? 's' : '') + ' what you own.');
    el.innerHTML = parts.join(' ');
  }

  // ---------- Health check (Private) ----------
  function renderHealth(s) {
    var box = $('#health-checks');
    if (!box || plan !== 'private') return;
    if (!s.count) { box.innerHTML = blank.checks; $('#health-empty').hidden = false; return; }
    $('#health-empty').hidden = true;
    (P.health(s) || []).forEach(function (c) {
      var row = $('[data-check="' + c.key + '"]', box);
      if (!row) return;
      $('p', row).textContent = c.text;
      var em = $('em', row);
      em.textContent = c.status;
      em.className = 'd-check-' + c.level;
    });
  }

  // ---------- Performance chart ----------
  var perfDays = 366, perfPts = [], hist = null;
  function renderPerf(s) {
    var box = $('#perf-chart'), read = $('#perf-read');
    if (!box) return;
    if (!s.count) { box.innerHTML = blank.chart; box.className = 'd-chart'; read.hidden = true; perfPts = []; return; }
    if (!$('.p-line', box)) {
      box.innerHTML =
        '<div class="d-perf-plot"><svg viewBox="0 0 600 170" preserveAspectRatio="none" aria-hidden="true">' +
          '<defs><linearGradient id="perf-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".2"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>' +
          '<g stroke="#1E2632" stroke-width="1" stroke-dasharray="2 6" vector-effect="non-scaling-stroke"><line x1="0" y1="42" x2="600" y2="42"/><line x1="0" y1="85" x2="600" y2="85"/><line x1="0" y1="128" x2="600" y2="128"/></g>' +
          '<path class="p-area" fill="url(#perf-fill)"/>' +
          '<path class="p-inv" fill="none" stroke="#A49D90" stroke-width="1.2" stroke-dasharray="4 5" vector-effect="non-scaling-stroke"/>' +
          '<path class="p-line" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
        '</svg>' +
        '<span class="s-hair" hidden></span><span class="s-dot" hidden></span>' +
        '<div class="d-chart-msg"><span>Loading chart</span></div></div>' +
        '<div class="d-perf-axis"><span id="perf-from"></span><span class="d-perf-key"><i></i>Value<i class="inv"></i>Invested</span><span>Today</span></div>';
      box.className = 'd-chart d-perf';
      box.tabIndex = 0;
      box.setAttribute('role', 'img');
    }
    function draw() {
      perfPts = P.series(hist, perfDays);
      var msg = $('.d-chart-msg', box);
      if (perfPts.length < 2) { msg.hidden = false; $('span', msg).textContent = 'Not enough history yet'; return; }
      msg.hidden = true;
      var lo = Infinity, hi = -Infinity;
      perfPts.forEach(function (p) { lo = Math.min(lo, p.v, p.inv); hi = Math.max(hi, p.v, p.inv); });
      var pad = (hi - lo) * 0.12 || hi * 0.02 || 1; lo -= pad; hi += pad;
      var d0 = perfPts[0].d, span = (perfPts[perfPts.length - 1].d - d0) || 1;
      var X = function (p) { return (p.d - d0) / span * 600; }, Y = function (v) { return 10 + (1 - (v - lo) / (hi - lo)) * 150; };
      var line = perfPts.map(function (p, k) { return (k ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p.v).toFixed(1); }).join('');
      $('.p-line', box).setAttribute('d', line);
      $('.p-area', box).setAttribute('d', line + 'L600 170L0 170Z');
      $('.p-inv', box).setAttribute('d', perfPts.map(function (p, k) { return (k ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p.inv).toFixed(1); }).join(''));
      var a = perfPts[0], b = perfPts[perfPts.length - 1];
      var gain = (b.v - a.v) - (b.inv - a.inv);
      var base = a.v + Math.max(0, b.inv - a.inv);
      var gp = base > 0 ? gain / base * 100 : null;
      box.classList.toggle('up', gain >= 0); box.classList.toggle('down', gain < 0);
      var label = perfDays <= 7 ? 'past week' : perfDays <= 31 ? 'past month' : perfDays <= 92 ? 'past 3 months' : 'past year';
      if (a.d > todayDay() - perfDays + 1) label = 'since ' + dateOf(a.d);
      box._read = '<b class="' + dir(gain) + '">' + audS(gain) + '</b> <b class="' + dir(gain) + '">' + pct(gp) + '</b> ' + label + '<span class="d-quiet"> · market gain, not counting money you added</span>';
      read.innerHTML = box._read; read.hidden = false;
      $('#perf-from').textContent = dateOf(a.d);
      box.setAttribute('aria-label', 'Portfolio value, ' + label + ': ' + aud(a.v) + ' to ' + aud(b.v) + '. Gain ' + audS(gain) + '. Use the arrow keys to read each day.');
      box._geo = { X: X, Y: Y };
      hover(-1);
    }
    if (hist) draw();
    else if (window.TA_STOCK && window.TA_STOCK.history) window.TA_STOCK.history().then(function (h) { hist = h || { items: {} }; draw(); });
    else { hist = { items: {} }; draw(); }
  }
  var perfAt = -1;
  function hover(k) {
    var box = $('#perf-chart'), read = $('#perf-read');
    perfAt = k;
    var hair = $('.s-hair', box), dot = $('.s-dot', box);
    if (!hair) return;
    if (k < 0 || !perfPts[k] || !box._geo) { hair.hidden = dot.hidden = true; if (box._read) read.innerHTML = box._read; return; }
    var p = perfPts[k], x = box._geo.X(p) / 6, y = box._geo.Y(p.v) / 170 * 100;
    hair.style.left = dot.style.left = x + '%';
    dot.style.top = y + '%';
    read.innerHTML = '<b class="s-at">' + aud(p.v) + '</b> ' + (k === perfPts.length - 1 ? 'now' : dateOf(p.d)) + '<span class="d-quiet"> · invested ' + aud(p.inv) + '</span>';
    hair.hidden = dot.hidden = false;
  }
  (function wireChart() {
    var box = $('#perf-chart');
    if (!box) return;
    function at(x) {
      var r = box.getBoundingClientRect();
      if (!perfPts.length || !r.width) return;
      var f = Math.min(1, Math.max(0, (x - r.left) / r.width));
      hover(Math.round(f * (perfPts.length - 1)));
    }
    box.addEventListener('pointermove', function (e) { at(e.clientX); });
    box.addEventListener('pointerdown', function (e) { at(e.clientX); });
    box.addEventListener('pointerleave', function () { hover(-1); });
    box.addEventListener('blur', function () { hover(-1); });
    box.addEventListener('keydown', function (e) {
      if (!perfPts.length || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      var k = perfAt < 0 ? perfPts.length - 1 : perfAt + (e.key === 'ArrowRight' ? 1 : -1);
      hover(Math.min(perfPts.length - 1, Math.max(0, k)));
    });
    $$('#perf-periods button').forEach(function (b) {
      b.addEventListener('click', function () { perfDays = +b.getAttribute('data-days'); renderPerf(P.compute()); });
    });
  })();

  // ---------- Everything ----------
  function renderAll(fresh) {
    if (plan === 'free') return;
    var s = P.compute();
    renderHero(s, fresh);
    renderHoldings(s);
    renderAlloc(s);
    renderInsight(s);
    renderHealth(s);
    renderPerf(s);
    var bootLast = $('#boot-log li:nth-child(4) b');
    if (bootLast) bootLast.textContent = s.count + (s.count === 1 ? ' holding' : ' holdings');
    var bar = $('.d-setup-bar');
    if (bar) {
      var step = s.count ? 2 : 1;
      bar.setAttribute('aria-valuenow', String(step));
      $('i', bar).style.width = (step * 25) + '%';
      bar.nextElementSibling.textContent = 'Setup ' + step + ' of 4';
    }
  }
  renderAll(false);
  document.addEventListener('ta-portfolio', function () { renderAll(true); });

  // =====================================================================
  // Import window
  // =====================================================================
  var dlg = $('#import'), note = $('#import-note'), preview = $('#import-preview');
  var pending = null, mode = 'add';
  function method() { var b = $('.d-method[aria-pressed="true"]', dlg); return b ? b.getAttribute('data-method') : 'csv'; }
  function reset() {
    pending = null; mode = 'add';
    preview.hidden = true; preview.innerHTML = '';
    $('#file-row').hidden = true;
    $('#file').value = '';
    note.textContent = '';
    $('#m-date').value = '';
    $('#m-date').max = new Date().toISOString().slice(0, 10);
  }
  $$('[data-open-import]').forEach(function (b) { b.addEventListener('click', reset); });

  // ----- Reading a file -----
  function showReport(rep, title) {
    pending = rep;
    if (rep.error) {
      preview.innerHTML = '<p class="i-error">' + esc(rep.error) + '</p>';
      preview.hidden = false; pending = null;
      return;
    }
    var by = {};
    rep.trades.forEach(function (tr) {
      var h = by[tr.t] || (by[tr.t] = { t: tr.t, n: tr.n, k: tr.k, qty: 0, buys: 0, sells: 0 });
      if (tr.side === 'buy') { h.qty += tr.qty; h.buys++; } else { h.qty -= tr.qty; h.sells++; }
    });
    var list = Object.keys(by).map(function (k) { return by[k]; });
    var noDate = rep.trades.filter(function (tr) { return tr.day == null; }).length;
    var has = P.trades().length;
    preview.innerHTML =
      '<div class="i-sum"><b>' + esc(title || 'Ready to import') + '</b><span>' + rep.trades.length + (rep.trades.length === 1 ? ' trade' : ' trades') + ' in ' + list.length + (list.length === 1 ? ' holding' : ' holdings') +
        (rep.skipped.length ? ' · ' + rep.skipped.length + ' row' + (rep.skipped.length === 1 ? '' : 's') + ' skipped' : '') + '</span></div>' +
      '<div class="i-list">' + list.map(function (h) {
        var known = !!bySym[h.t] || h.t === 'CASH';
        return '<div class="i-row"><span class="d-tk"><i>' + esc(h.t.slice(0, 4)) + '</i><span>' + esc(h.n) + '<small>' + esc(h.t) + ' · ' + h.buys + ' buy' + (h.buys === 1 ? '' : 's') + (h.sells ? ', ' + h.sells + ' sell' + (h.sells === 1 ? '' : 's') : '') + '</small></span></span>' +
          '<span class="i-qty">' + (h.qty > 1e-9 ? (h.t === 'CASH' ? aud(h.qty) : units(h.qty) + ' units') : 'sold out') + '</span>' +
          '<span class="i-tag ' + (known ? 'ok' : 'warn') + '">' + (known ? 'Live price' : 'No live price') + '</span></div>';
      }).join('') + '</div>' +
      (rep.unknown && rep.unknown.length ? '<p class="i-warn">We don\'t have live prices for ' + rep.unknown.map(esc).join(', ') + ' yet. ' + (rep.unknown.length === 1 ? 'It\'s' : 'They\'re') + ' valued at your last trade price.</p>' : '') +
      (rep.converted ? '<p class="i-warn">' + rep.converted + ' trade' + (rep.converted === 1 ? ' was' : 's were') + ' priced in a different currency to the one we track ' + (rep.converted === 1 ? 'it' : 'them') + ' in, so we converted at today\'s AUD/USD rate.</p>' : '') +
      (noDate ? '<p class="i-warn">' + noDate + ' trade' + (noDate === 1 ? ' has' : 's have') + ' no date. The chart treats ' + (noDate === 1 ? 'it' : 'them') + ' as held for the past year.</p>' : '') +
      (rep.skipped.length ? '<details class="i-skip"><summary>Skipped rows</summary><ul>' + rep.skipped.slice(0, 30).map(function (x) { return '<li>Row ' + x.row + ': ' + esc(x.why) + '</li>'; }).join('') + (rep.skipped.length > 30 ? '<li>and ' + (rep.skipped.length - 30) + ' more</li>' : '') + '</ul></details>' : '') +
      (has ? '<fieldset class="i-mode"><legend>You already have ' + has + ' trades here</legend>' +
        '<label><input type="radio" name="i-mode" value="add" checked> Add these (we skip exact repeats)</label>' +
        '<label><input type="radio" name="i-mode" value="replace"> Replace my portfolio with this file</label></fieldset>' : '');
    preview.hidden = false;
    if (!rep.trades.length) { pending = null; note.textContent = 'There are no buys or sells in this file that we could read.'; }
    else note.textContent = '';
  }
  preview.addEventListener('change', function (e) { if (e.target.name === 'i-mode') mode = e.target.value; });

  function readFile(f) {
    if (!f) return;
    $('#file-name').textContent = f.name;
    $('#file-size').textContent = f.size < 1024 ? f.size + ' B' : (f.size / 1024).toFixed(1) + ' KB';
    $('#file-row').hidden = false;
    if (f.size > 5 * 1024 * 1024) { showReport({ error: 'That file is over 5 MB. Export just your trades (not the full statement) and try again.' }); return; }
    if (/\.(xlsx?|numbers|pdf)$/i.test(f.name)) { showReport({ error: 'That looks like a ' + f.name.split('.').pop().toUpperCase() + ' file. Export or save it as CSV first (in Excel or Numbers: File > Save As / Export > CSV).' }); return; }
    var r = new FileReader();
    r.onload = function () { showReport(IM.read(String(r.result))); };
    r.onerror = function () { showReport({ error: 'We couldn\'t open that file.' }); };
    r.readAsText(f);
  }
  $('#file').addEventListener('change', function (e) { readFile(e.target.files[0]); });
  var drop = $('#drop');
  ['dragenter', 'dragover'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { readFile(e.dataTransfer && e.dataTransfer.files[0]); });

  // ----- Sample file and sample portfolio -----
  $('#import-sample-file').addEventListener('click', function () {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([IM.SAMPLE], { type: 'text/csv' }));
    a.download = 'the-allocation-sample-trades.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  var DEMO = [['BHP', 'buy', 150, 330], ['CBA', 'buy', 25, 300], ['VAS', 'buy', 90, 280], ['NVDA', 'buy', 40, 250], ['AAPL', 'buy', 12, 210],
    ['BTC', 'buy', 0.06, 160], ['GLD', 'buy', 10, 120], ['CASH', 'buy', 5000, 330], ['BHP', 'sell', 30, 45]];
  $('#import-demo').addEventListener('click', function () {
    var go = function (h) {
      var today = todayDay(), trades = [];
      DEMO.forEach(function (x) {
        var inf = P.info(x[0]);
        if (!inf) return;
        var day = today - x[3], price = 1;
        if (x[0] !== 'CASH') {
          var pts = window.TA_STOCK.points(inf, h), c = null;
          pts.forEach(function (p) { if (p.d <= day) c = p.c; });
          price = c != null ? c : inf.p;
          if (price == null) return;
        }
        trades.push({ t: inf.t, n: inf.n, k: inf.k, cur: inf.cur, side: x[1], qty: x[2], price: price, fees: x[0] === 'CASH' ? 0 : 9.5, day: day });
      });
      $('#file-row').hidden = true;
      showReport({ trades: trades, skipped: [], unknown: [] }, 'Sample portfolio');
      note.textContent = 'Made-up trades at real past prices, so you can see how it works. Clear it any time.';
    };
    window.TA_STOCK.history().then(function (h) { go(h || { items: {} }); });
  });

  // ----- Manual entry -----
  var mSym = $('#m-sym'), mKind = $('#m-kind'), mQty = $('#m-qty'), mPrice = $('#m-price');
  $('#m-syms').innerHTML = syms.map(function (i) { return '<option value="' + esc(i.t) + '">' + esc(i.n) + ' · ' + esc(P.KIND_ONE[i.k] || '') + ' · ' + esc(i.x) + '</option>'; }).join('');
  function resolve(v) {
    v = String(v || '').trim();
    if (!v) return null;
    var u = v.toUpperCase().replace(/\s*[·—-].*$/, '');
    if (bySym[u]) return bySym[u];
    var l = v.toLowerCase();
    return syms.filter(function (i) { return i.n.toLowerCase() === l; })[0] ||
      syms.filter(function (i) { return i.n.toLowerCase().indexOf(l) === 0; })[0] || null;
  }
  function syncManual() {
    var cash = mKind.value === 'cash';
    var i = cash ? null : resolve(mSym.value);
    if (i) mKind.value = i.k;
    var curr = i ? i.cur : 'A$';
    $('#m-qty-label').textContent = cash ? 'Amount (A$)' : 'Quantity';
    $('#m-price-wrap').hidden = cash;
    $('#m-fees-wrap').hidden = cash;
    $('#m-price-label').textContent = 'Price per unit (' + curr + ')';
    mPrice.placeholder = i && i.p != null ? String(i.p) : '0.00';
    mSym.disabled = cash;
    if (cash) mSym.value = 'Cash';
    else if (mSym.value === 'Cash') mSym.value = '';
  }
  mSym.addEventListener('change', syncManual);
  mSym.addEventListener('input', function () { if (resolve(mSym.value) && bySym[mSym.value.trim().toUpperCase()]) syncManual(); });
  mKind.addEventListener('change', syncManual);
  $('#manual-form').addEventListener('submit', function (e) { e.preventDefault(); $('#import-go').click(); });

  function addManual() {
    var cash = mKind.value === 'cash';
    var i = cash ? P.info('CASH') : resolve(mSym.value);
    var raw = mSym.value.trim();
    if (!cash && !raw) { note.textContent = 'Type a stock, ETF or coin.'; mSym.focus(); return; }
    var qty = IM.num(mQty.value), price = cash ? 1 : IM.num(mPrice.value);
    if (!qty || qty <= 0) { note.textContent = cash ? 'Enter an amount.' : 'Enter how many units.'; mQty.focus(); return; }
    if (!cash && (!price || price <= 0)) {
      if (i && i.p != null && !mPrice.value.trim()) price = i.p;
      else { note.textContent = 'Enter the price per unit.'; mPrice.focus(); return; }
    }
    var day = $('#m-date').value ? IM.parseDate($('#m-date').value) : todayDay();
    if (day > todayDay()) { note.textContent = 'The date can\'t be in the future.'; return; }
    var t = i ? i.t : raw.toUpperCase().replace(/\s+/g, '').slice(0, 12);
    var tr = { t: t, n: i ? i.n : raw, k: i ? i.k : mKind.value, cur: i ? i.cur : 'A$', side: cash ? 'buy' : $('#m-side').value, qty: qty, price: price, fees: cash ? 0 : Math.abs(IM.num($('#m-fees').value) || 0), day: day };
    P.add([tr], 'add');
    note.textContent = 'Added ' + (cash ? aud(qty) + ' cash' : (tr.side === 'buy' ? 'a buy' : 'a sale') + ' of ' + units(qty) + ' ' + t) + '.' +
      (i ? '' : ' We don\'t have live prices for ' + t + ' yet, so it\'s valued at the price you entered.') + ' Add another, or close.';
    mQty.value = ''; mPrice.value = ''; $('#m-fees').value = '';
    if (!cash) { mSym.value = ''; mSym.focus(); }
  }

  // A short message at the bottom of the screen
  var toastEl = null, toastTimer = 0;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('p');
      toastEl.className = 'd-toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 5000);
  }

  // ----- The Import / Add button -----
  $('#import-go').addEventListener('click', function () {
    var m = method();
    if (m === 'manual') { addManual(); return; }
    if (m === 'broker') { note.textContent = 'Direct broker connections are coming. For now, export a CSV of your trades from your broker and upload it.'; return; }
    if (!pending || !pending.trades.length) { note.textContent = 'Choose a CSV file first, or try the sample portfolio.'; return; }
    var count = pending.trades.length;
    var res = P.add(pending.trades, mode);
    if (!res.added && res.dupes) { note.textContent = 'All ' + res.dupes + ' trades in this file are already in your portfolio.'; return; }
    pending = null;
    dlg.close();
    toast('Imported ' + (count - res.dupes) + ' trade' + (count - res.dupes === 1 ? '' : 's') + '.' +
      (res.dupes ? ' ' + res.dupes + ' ' + (res.dupes === 1 ? 'was' : 'were') + ' already here, so we skipped ' + (res.dupes === 1 ? 'it' : 'them') + '.' : ''));
    var top = $('#d-content'); if (top && top.scrollTo) top.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
