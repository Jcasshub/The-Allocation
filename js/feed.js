// The Allocation — news feed rendering.
// Reads window.TA_FEED (js/feed-data.js). Renders the full feed on feed.html (#feed)
// and a short preview on the dashboard (#feed-preview).
(function () {
  'use strict';
  var data = window.TA_FEED;
  if (!data || !data.posts) return;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var TYPES = {
    stock:   { label: 'Stock',   color: '#C9A45C' },
    etf:     { label: 'ETF',     color: '#E6D6AE' },
    crypto:  { label: 'Crypto',  color: '#7C93B5' },
    metal:   { label: 'Metals',  color: '#BFB6A0' },
    markets: { label: 'Markets', color: '#6F86A8' }
  };

  // Holdings and watchlist drive "For you". Empty until import / watchlist exists.
  var mine = [];
  try { mine = JSON.parse(localStorage.getItem('ta-mine') || '[]'); } catch (e) {}
  if (window.TA_PORTFOLIO && document.documentElement.getAttribute('data-plan') !== 'free') mine = mine.concat(window.TA_PORTFOLIO.tickers());

  function postTime(p) { return p.published ? new Date(p.published).getTime() : Date.now() - (p.ago || 0) * 60000; }
  function rel(t) {
    var m = Math.max(1, Math.round((Date.now() - t) / 60000));
    if (m < 60) return m + 'm';
    var h = Math.round(m / 60);
    return h < 24 ? h + 'h' : Math.round(h / 24) + 'd';
  }
  function pct(n) { return (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(1) + '%'; }

  // Small seeded random so each post's chart stays the same between visits.
  function seeded(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
    return function () {
      h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }
  function chartPath(p) {
    var rnd = seeded(p.id + p.ticker), n = 28, pts = [], v = 0;
    var drift = p.change == null ? 0 : (p.change >= 0 ? 0.35 : -0.35);
    for (var i = 0; i < n; i++) { v += (rnd() - 0.5) * 2 + drift; pts.push(v); }
    var min = Math.min.apply(null, pts), max = Math.max.apply(null, pts), span = max - min || 1;
    var line = pts.map(function (y, i) {
      var x = (i / (n - 1)) * 400, yy = 170 - ((y - min) / span) * 120;
      return (i ? 'L' : 'M') + x.toFixed(1) + ',' + yy.toFixed(1);
    }).join(' ');
    return { line: line, area: line + ' L400,200 L0,200 Z' };
  }

  function cover(p) {
    var t = TYPES[p.type] || TYPES.markets, c = chartPath(p), gid = 'g-' + esc(p.id);
    var chg = p.change == null ? '' :
      '<span class="f-chg ' + (p.change >= 0 ? 'up' : 'down') + '">' + pct(p.change) + '</span>';
    return '<div class="f-cover" style="--c:' + t.color + '" aria-hidden="true">' +
      '<svg viewBox="0 0 400 200" preserveAspectRatio="none">' +
        '<defs><linearGradient id="' + gid + '" x1="0" x2="0" y1="0" y2="1">' +
        '<stop offset="0" stop-color="' + t.color + '" stop-opacity=".30"/><stop offset="1" stop-color="' + t.color + '" stop-opacity="0"/></linearGradient></defs>' +
        '<path d="' + c.area + '" fill="url(#' + gid + ')"/>' +
        '<path d="' + c.line + '" fill="none" stroke="' + t.color + '" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>' +
      '</svg>' +
      '<span class="f-cover-type">' + esc(t.label) + '</span>' +
      '<span class="f-cover-tk">' + esc(p.ticker) + '</span>' +
      chg +
    '</div>';
  }

  function post(p) {
    var t = TYPES[p.type] || TYPES.markets;
    var initials = esc(String(p.ticker || p.name).slice(0, 2));
    var link = p.url
      ? '<a class="f-read" href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">Read at ' + esc(p.source) + ' →</a>'
      : '<span class="f-read muted">Sample post</span>';
    return '<article class="f-post" data-type="' + esc(p.type) + '">' +
      '<header class="f-head">' +
        '<span class="f-av" style="--c:' + t.color + '">' + initials + '</span>' +
        '<span class="f-who"><b>' + esc(p.name) + '</b><span>' + esc(p.ticker) + ' · ' + esc(p.source) + ' · <time datetime="' + new Date(postTime(p)).toISOString() + '">' + rel(postTime(p)) + '</time></span></span>' +
        '<span class="f-type">' + esc(t.label) + '</span>' +
      '</header>' +
      cover(p) +
      '<h3 class="f-title">' + esc(p.headline) + '</h3>' +
      '<p class="f-sum">' + esc(p.summary) + '</p>' +
      '<footer class="f-foot"><span class="f-tags">' + (p.tags || []).map(function (x) { return '#' + esc(x); }).join(' ') + '</span>' +
        (p.url ? '<button class="f-ask only-private" type="button" data-allo-post="' + esc(p.id) + '"><span class="allo-dot" aria-hidden="true">A</span>Ask Allo</button>' : '') +
        link + '</footer>' +
    '</article>';
  }

  var posts = data.posts.slice().sort(function (a, b) { return postTime(b) - postTime(a); });

  // ---------- Full feed (feed.html) ----------
  var feed = $('#feed');
  if (feed) {
    var current = 'all';
    function render() {
      var list = posts.filter(function (p) {
        if (current === 'all') return true;
        if (current === 'foryou') return mine.indexOf(p.ticker) > -1;
        return p.type === current;
      });
      if (!list.length && current === 'foryou') {
        feed.innerHTML = '<div class="f-empty"><h3>Your feed, built around you</h3>' +
          '<p>Import your portfolio or add names to your watchlist, and stories about them land here first.</p>' +
          '<a class="btn btn-primary" href="dashboard.html?import">Import portfolio</a></div>';
        return;
      }
      feed.innerHTML = list.map(post).join('') +
        '<div class="f-end"><span></span>You’re all caught up<span></span></div>';
    }
    $$('.f-tabs button').forEach(function (b, _, all) {
      b.addEventListener('click', function () {
        current = b.getAttribute('data-filter');
        all.forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
        render();
        var top = $('.f-tabs').getBoundingClientRect().top + window.scrollY - 70;
        if (window.scrollY > top) window.scrollTo({ top: top });
      });
    });
    render();
    // feed.html#foryou opens on the "For you" tab (linked from the watchlist)
    if (location.hash === '#foryou') {
      var fy = $('.f-tabs button[data-filter="foryou"]');
      if (fy) fy.click();
    }

    // Right rail: what the feed is talking about
    var trend = $('#trending');
    if (trend) {
      trend.innerHTML = posts.filter(function (p) { return p.change != null; }).slice(0, 5).map(function (p) {
        return '<div class="d-row"><span class="d-tk"><i style="border-style:solid;border-color:' + (TYPES[p.type] || TYPES.markets).color + '55;color:var(--ivory-2)">' + esc(p.ticker.slice(0, 4)) + '</i><span style="color:var(--ivory)">' + esc(p.name) + '</span></span>' +
          '<span class="mono ' + (p.change >= 0 ? 'up' : 'down') + '">' + pct(p.change) + '</span></div>';
      }).join('');
    }
  }

  // ---------- Dashboard preview ----------
  var prev = $('#feed-preview');
  if (prev) {
    var free = document.documentElement.getAttribute('data-plan') === 'free';
    var count = parseInt(prev.getAttribute(free ? 'data-count-free' : 'data-count'), 10) || 3;
    prev.innerHTML = posts.slice(0, count).map(function (p) {
      var t = TYPES[p.type] || TYPES.markets;
      return '<a class="f-mini" href="feed.html">' +
        '<span class="f-av" style="--c:' + t.color + '">' + esc(String(p.ticker).slice(0, 2)) + '</span>' +
        '<span class="f-mini-txt"><b>' + esc(p.headline) + '</b><span>' + esc(p.ticker) + ' · ' + esc(t.label) + ' · ' + rel(postTime(p)) + '</span></span>' +
        (p.change == null ? '' : '<span class="mono ' + (p.change >= 0 ? 'up' : 'down') + '">' + pct(p.change) + '</span>') +
      '</a>';
    }).join('');
  }

  // Sample notice
  $$('[data-feed-status]').forEach(function (el) {
    el.textContent = data.sample ? 'Sample posts · live hourly at launch'
      : 'Updated ' + rel(new Date(data.updated).getTime()) + ' ago · ' + (data.credits || 'refreshes hourly');
  });
})();
