// The Allocation — stock panel: a price chart and key figures for any name in search.
// Opens from search results, the watchlist and Allo (anything with data-stock="TICKER").
// Prices come from window.TA_SYMBOLS (hourly). The chart reads data/history.json
// (a year of daily closes, rewritten once a day by the updater), downloaded the first time a chart opens.
(function () {
  'use strict';
  var data = window.TA_SYMBOLS;
  var items = (data && data.items) || [];
  var plan = document.documentElement.getAttribute('data-plan') || 'free';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var bySym = {};
  items.forEach(function (i) { bySym[i.t] = i; });

  var KIND = { stock: 'Share', etf: 'ETF', crypto: 'Crypto', metal: 'Metal' };
  var MARKET = { ASX: 'ASX', US: 'US market', Crypto: 'Trades 24/7', Metal: 'Futures price' };
  var RANGES = [['1M', 31, 'past month'], ['3M', 92, 'past 3 months'], ['6M', 183, 'past 6 months'], ['1Y', 366, 'past year']];
  var B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
  var DAY = 864e5;
  var CLOSE_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  // ---------- Formatting ----------
  function dpFor(p) { return p >= 1000 ? 0 : p < 1 ? 4 : 2; }
  function money(i, p) {
    if (p == null) return '—';
    var dp = dpFor(p);
    return (i.cur || 'US$') + Number(p).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function pct(n) { return n == null ? '—' : (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + '%'; }
  function dir(n) { return n == null ? '' : n >= 0 ? 'up' : 'down'; }
  function compact(n) { return Number(n).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }); }
  var dayFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  function dateOf(d) { return dayFmt.format(new Date(d * DAY)); }
  function ago(iso) {
    var m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 6e4));
    return m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago';
  }

  // ---------- Price history ----------
  var historyReq = null;
  function loadHistory() {
    if (!historyReq) {
      historyReq = fetch('data/history.json', { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .catch(function () { historyReq = null; return null; });
    }
    return historyReq;
  }
  function points(i, h) {
    var x = h && h.items && h.items[i.t];
    if (!x || !x.c || !x.c.length) return [];
    var d = x.d0, pts = [{ d: d, c: x.c[0] }];
    for (var k = 0; k < x.dd.length && k + 1 < x.c.length; k++) {
      d += B36.indexOf(x.dd.charAt(k));
      pts.push({ d: d, c: x.c[k + 1] });
    }
    // Bring the last point up to the hourly price
    if (i.p != null) {
      var today = Math.floor(Date.parse(data.updated) / DAY);
      var last = pts[pts.length - 1];
      if (isNaN(today) || last.d >= today) last.c = i.p;
      else pts.push({ d: today, c: i.p });
    }
    return pts;
  }

  // ---------- Panel ----------
  var dlg = null, cur = null, pts = [], range = '1Y', view = [], hoverAt = -1, rangeHtml = '';

  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'd-dialog s-panel';
    dlg.id = 'stock';
    dlg.setAttribute('aria-labelledby', 'stock-name');
    dlg.innerHTML =
      '<div class="s-inner">' +
        '<div class="s-head">' +
          '<span class="s-tile" id="stock-tile" aria-hidden="true"></span>' +
          '<div class="s-title"><h2 id="stock-name"></h2><p id="stock-sub"></p></div>' +
          '<button class="d-close" type="button" data-close aria-label="Close">' + CLOSE_ICON + '</button>' +
        '</div>' +
        '<div class="s-scroll">' +
          '<div class="s-price"><b id="stock-price"></b><em id="stock-today"></em></div>' +
          '<div class="s-chart-top">' +
            '<span class="s-range-chg" id="stock-range-chg"></span>' +
            '<div class="s-ranges" role="group" aria-label="Chart range">' +
              RANGES.map(function (r) { return '<button type="button" data-range="' + r[0] + '" aria-pressed="false">' + r[0] + '</button>'; }).join('') +
            '</div>' +
          '</div>' +
          '<div class="s-chart" id="stock-chart" tabindex="0" role="img">' +
            '<svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">' +
              '<defs><linearGradient id="s-fill" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>' +
              '</linearGradient></defs>' +
              '<path class="s-area" fill="url(#s-fill)"/><path class="s-line" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>' +
            '</svg>' +
            '<span class="s-hair" hidden></span><span class="s-dot" hidden></span>' +
            '<p class="s-chart-msg" id="stock-chart-msg"></p>' +
          '</div>' +
          '<div class="s-axis"><span id="stock-from"></span><span id="stock-to"></span></div>' +
          '<div class="s-pos" id="stock-pos" hidden></div>' +
          '<dl class="s-stats" id="stock-stats"></dl>' +
          '<div class="s-news"><h3 class="d-label">In the news</h3><div id="stock-news"></div></div>' +
        '</div>' +
        '<div class="s-foot">' +
          '<button class="btn btn-primary s-watch" type="button" id="stock-watch"></button>' +
          (plan === 'private' ? '<button class="btn s-allo" type="button" id="stock-allo"><span class="allo-dot" aria-hidden="true">A</span>Ask Allo</button>' : '') +
          '<p class="s-note" id="stock-note">Prices refresh hourly. General information, not financial advice.</p>' +
        '</div>' +
      '</div>';
    document.body.appendChild(dlg);

    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
      var r = e.target.closest('[data-range]');
      if (r) { range = r.getAttribute('data-range'); draw(); return; }
      if (e.target.closest('#stock-watch')) { watch(); return; }
      if (e.target.closest('[data-stock-remove]') && window.TA_PORTFOLIO) {
        if (window.confirm('Remove ' + cur.n + ' and all its trades from your portfolio?')) window.TA_PORTFOLIO.remove(cur.t);
        return;
      }
      if (e.target.closest('[data-stock-plus]')) {
        dlg.close();
        var up = $('[data-open-upgrade="plus"]');
        if (up) up.click();
        return;
      }
      if (e.target.closest('#stock-allo') && window.TA_ALLO) {
        var name = cur.n;
        dlg.close();
        window.TA_ALLO.open('Tell me about ' + name);
      }
    });

    // Hover / touch / keyboard on the chart
    var chart = $('#stock-chart', dlg);
    function at(clientX) {
      var b = chart.getBoundingClientRect();
      if (!view.length || !b.width) return;
      var f = Math.min(1, Math.max(0, (clientX - b.left) / b.width));
      var d0 = view[0].d, d1 = view[view.length - 1].d, target = d0 + f * (d1 - d0), best = 0;
      for (var k = 1; k < view.length; k++) if (Math.abs(view[k].d - target) < Math.abs(view[best].d - target)) best = k;
      hover(best);
    }
    chart.addEventListener('pointermove', function (e) { at(e.clientX); });
    chart.addEventListener('pointerdown', function (e) { at(e.clientX); });
    chart.addEventListener('pointerleave', function () { hover(-1); });
    chart.addEventListener('blur', function () { hover(-1); });
    chart.addEventListener('keydown', function (e) {
      if (!view.length) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        var k = hoverAt < 0 ? view.length - 1 : hoverAt + (e.key === 'ArrowRight' ? 1 : -1);
        hover(Math.min(view.length - 1, Math.max(0, k)));
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        hover(e.key === 'Home' ? 0 : view.length - 1);
      }
    });
  }

  function geometry() {
    var lo = Infinity, hi = -Infinity;
    view.forEach(function (p) { if (p.c < lo) lo = p.c; if (p.c > hi) hi = p.c; });
    var pad = (hi - lo) * 0.1 || hi * 0.01 || 1;
    lo -= pad; hi += pad;
    var d0 = view[0].d, span = (view[view.length - 1].d - d0) || 1;
    return {
      x: function (p) { return (p.d - d0) / span; },          // 0..1
      y: function (p) { return 1 - (p.c - lo) / (hi - lo); }  // 0..1, top to bottom
    };
  }

  function draw() {
    if (!dlg || !cur) return;
    var r = RANGES.filter(function (x) { return x[0] === range; })[0];
    dlg.querySelectorAll('[data-range]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-range') === range)); });
    var chart = $('#stock-chart', dlg), msg = $('#stock-chart-msg', dlg);
    if (!pts.length) {
      view = [];
      $('.s-line', dlg).setAttribute('d', '');
      $('.s-area', dlg).setAttribute('d', '');
      rangeHtml = '';
      hover(-1);
      $('#stock-from', dlg).textContent = $('#stock-to', dlg).textContent = '';
      return;
    }
    var end = pts[pts.length - 1].d;
    view = pts.filter(function (p) { return p.d >= end - r[1]; });
    if (view.length < 2) view = pts.slice(-2);
    var g = geometry();
    var line = view.map(function (p, k) { return (k ? 'L' : 'M') + (g.x(p) * 600).toFixed(1) + ' ' + (g.y(p) * 200).toFixed(1); }).join('');
    $('.s-line', dlg).setAttribute('d', line);
    $('.s-area', dlg).setAttribute('d', line + 'L600 200L0 200Z');
    var first = view[0].c, last = view[view.length - 1].c, ch = (last / first - 1) * 100;
    chart.className = 's-chart ' + dir(ch);
    msg.textContent = '';
    rangeHtml = '<b class="' + dir(ch) + '">' + pct(ch) + '</b> ' + r[2];
    $('#stock-from', dlg).textContent = dateOf(view[0].d);
    $('#stock-to', dlg).textContent = 'Today';
    hover(-1);
    chart.setAttribute('aria-label', cur.n + ' price chart, ' + r[2] + ': from ' + money(cur, first) + ' to ' + money(cur, last) + ' (' + pct(ch) + '). Use the arrow keys to read each day.');
  }

  function hover(k) {
    hoverAt = k;
    if (!dlg) return;
    // The line above the chart shows the range's change; while hovering, the day under the pointer
    var hair = $('.s-hair', dlg), dot = $('.s-dot', dlg), label = $('#stock-range-chg', dlg);
    if (k < 0 || !view[k]) { hair.hidden = dot.hidden = true; label.innerHTML = rangeHtml; return; }
    var g = geometry(), p = view[k], x = g.x(p) * 100, y = g.y(p) * 100;
    hair.style.left = dot.style.left = x + '%';
    dot.style.top = y + '%';
    var ch = (p.c / view[0].c - 1) * 100;
    label.innerHTML = '<b class="s-at">' + money(cur, p.c) + '</b> <b class="' + dir(ch) + '">' + pct(ch) + '</b> ' +
      (k === view.length - 1 ? 'now' : dateOf(p.d));
    hair.hidden = dot.hidden = false;
  }

  function stats(i) {
    var rows = [['Today', '<span class="' + dir(i.c) + '">' + pct(i.c) + '</span>']];
    if (i.l != null && i.h != null) rows.push([i.k === 'crypto' ? '24h range' : 'Day range', money(i, i.l) + ' – ' + money(i, i.h)]);
    var yl = i.yl, yh = i.yh;
    if ((yl == null || yh == null) && pts.length) {
      yl = Math.min.apply(null, pts.map(function (p) { return p.c; }));
      yh = Math.max.apply(null, pts.map(function (p) { return p.c; }));
    }
    if (yl != null && yh != null && i.p != null) {
      var at = Math.min(100, Math.max(0, (i.p - yl) / ((yh - yl) || 1) * 100));
      rows.push(['52-week range', '<span class="s-yr">' + money(i, yl) + '<i aria-hidden="true"><s style="left:' + at.toFixed(1) + '%"></s></i>' + money(i, yh) + '</span>', 's-wide']);
    }
    if (i.mc) rows.push(['Market cap', 'US$' + compact(i.mc)]);
    if (i.v) rows.push([i.k === 'crypto' ? '24h volume' : 'Volume today', (i.k === 'crypto' ? 'US$' : '') + compact(i.v)]);
    rows.push(['Type', esc(KIND[i.k] || '') + ' · ' + esc(MARKET[i.x] || i.x)]);
    // Two to a row; the 52-week bar gets a row of its own at the end
    var wide = rows.filter(function (r) { return r[2]; });
    rows = rows.filter(function (r) { return !r[2]; });
    if (rows.length % 2) rows[rows.length - 1][2] = 's-wide';
    rows = rows.concat(wide);
    return rows.map(function (r) { return '<div' + (r[2] ? ' class="' + r[2] + '"' : '') + '><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('');
  }

  function news(i) {
    var f = window.TA_FEED;
    var list = f && f.posts && !f.sample ? f.posts.filter(function (p) { return p.ticker === i.t; }).slice(0, 3) : [];
    if (!list.length) return '<p class="s-none">No stories about ' + esc(i.n) + ' in the last few days.</p>';
    return '<ul class="s-stories">' + list.map(function (p) {
      return '<li><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.headline) + '</a>' +
        '<span>' + esc(p.source) + ' · ' + ago(p.published) + '</span></li>';
    }).join('') + '</ul>';
  }

  // "Your position" when the name is in the imported portfolio
  function position() {
    var box = $('#stock-pos', dlg), P = window.TA_PORTFOLIO;
    var h = P && plan !== 'free' ? P.position(cur.t) : null;
    if (!h) { box.hidden = true; box.innerHTML = ''; return; }
    var aud = function (n) { return (n < 0 ? '−' : '') + 'A$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var units = h.qty.toLocaleString('en-US', { maximumFractionDigits: h.qty < 10 ? 6 : 2 });
    box.innerHTML = '<div class="s-pos-head"><h3 class="d-label">Your position</h3>' +
        '<button class="d-link" type="button" data-stock-remove>Remove from portfolio</button></div>' +
      '<div class="s-pos-grid">' +
        '<div><span>Units</span><b>' + units + '</b></div>' +
        '<div><span>Average cost</span><b>' + money(cur, h.avg) + '</b></div>' +
        '<div><span>Value</span><b>' + aud(h.value) + '</b></div>' +
        '<div><span>Return</span><b class="' + dir(h.ret) + '">' + (h.ret >= 0 ? '+' : '−') + aud(Math.abs(h.ret)).replace('−', '') +
          (h.retPct == null ? '' : ' · ' + pct(h.retPct)) + '</b></div>' +
      '</div>' +
      '<p class="s-pos-note">' + h.weight.toFixed(1) + '% of your portfolio' + (h.live ? '' : ' · no live price yet, valued at your last trade price') + '</p>';
    box.hidden = false;
  }

  function watchButton(note) {
    var b = $('#stock-watch', dlg), on = window.TA_WATCH && window.TA_WATCH.has(cur.t);
    b.setAttribute('aria-pressed', String(!!on));
    b.className = 'btn s-watch' + (on ? '' : ' btn-primary');
    b.textContent = on ? 'On your watchlist ✓' : '+ Add to watchlist';
    b.title = on ? 'Remove from your watchlist' : '';
    $('#stock-note', dlg).innerHTML = note ||
      (on ? 'Tap again to remove it. ' : '') + 'Prices refresh hourly. General information, not financial advice.';
  }
  function watch() {
    if (!window.TA_WATCH) return;
    var ok = window.TA_WATCH.toggle(cur.t);
    watchButton(ok === false ? 'Your Free watchlist is full (15 names). Remove one, or <button class="d-link" type="button" data-stock-plus>try Plus</button> for unlimited watchlists.' : '');
  }

  function open(t) {
    var i = bySym[t];
    if (!i) return;
    if (!dlg) build();
    cur = i; pts = []; view = [];
    var tile = $('#stock-tile', dlg);
    tile.textContent = i.t.slice(0, 4);
    $('#stock-name', dlg).textContent = i.n;
    $('#stock-sub', dlg).textContent = i.t + ' · ' + (KIND[i.k] || '') + (i.x === 'ASX' || i.x === 'US' ? ' · ' + i.x : '');
    $('#stock-price', dlg).textContent = money(i, i.p);
    var today = $('#stock-today', dlg);
    today.className = dir(i.c);
    today.textContent = i.c == null ? '' : pct(i.c) + ' today';
    $('#stock-stats', dlg).innerHTML = stats(i);
    $('#stock-news', dlg).innerHTML = news(i);
    position();
    watchButton();
    $('#stock-chart-msg', dlg).textContent = 'Loading chart…';
    draw();
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    $('.s-scroll', dlg).scrollTop = 0;
    loadHistory().then(function (h) {
      if (cur !== i) return;
      pts = points(i, h);
      $('#stock-chart-msg', dlg).textContent = pts.length ? '' : 'The chart for ' + i.n + ' isn\'t available right now.';
      $('#stock-stats', dlg).innerHTML = stats(i);
      draw();
    });
  }

  // Anything with data-stock="TICKER" opens the panel (watchlist rows, Allo answers)
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-stock]');
    if (a) { e.preventDefault(); open(a.getAttribute('data-stock')); }
  });
  // Keep the button in step if the watchlist changes elsewhere
  document.addEventListener('ta-watch', function () { if (dlg && dlg.open && cur) watchButton(); });
  document.addEventListener('ta-portfolio', function () { if (dlg && dlg.open && cur) position(); });

  // Shared with the portfolio chart (js/portfolio.js)
  window.TA_STOCK = { open: open, history: loadHistory, points: points };
})();
