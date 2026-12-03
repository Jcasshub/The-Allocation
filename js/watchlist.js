// The Allocation — stock search and watchlist (all plans; Free is capped at 15 names).
// Choosing a name opens its chart and details (js/stock.js); "+ Watch" adds it straight away.
// Search reads window.TA_SYMBOLS (js/symbols-data.js, rewritten hourly by the updater).
// Until accounts exist, the watchlist lives in this browser (localStorage "ta-mine");
// the feed's "For you" tab reads the same list.
(function () {
  'use strict';
  var data = window.TA_SYMBOLS;
  var items = (data && data.items) || [];
  var plan = document.documentElement.getAttribute('data-plan') || 'free';
  var LIMIT = plan === 'free' ? 15 : Infinity;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var KIND = { stock: 'Share', etf: 'ETF', crypto: 'Crypto', metal: 'Metal' };
  var X_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  var bySym = {};
  items.forEach(function (i) { bySym[i.t] = i; });

  function load() {
    try {
      var a = JSON.parse(localStorage.getItem('ta-mine') || '[]');
      return Array.isArray(a) ? a.filter(function (t) { return typeof t === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function save() { try { localStorage.setItem('ta-mine', JSON.stringify(mine)); } catch (e) {} }
  var mine = load();

  function money(i) {
    if (i.p == null) return '—';
    var dp = i.p >= 1000 ? 0 : i.p < 1 ? 4 : 2;
    return (i.cur || 'US$') + Number(i.p).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function pct(n) { return n == null ? '' : (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + '%'; }
  function dir(n) { return n == null ? '' : n >= 0 ? 'up' : 'down'; }
  function where(i) { return (KIND[i.k] || '') + (i.x && i.x !== 'Crypto' && i.x !== 'Metal' ? ' · ' + i.x : ''); }
  function stories(t) {
    var f = window.TA_FEED;
    if (!f || !f.posts || f.sample) return 0;
    return f.posts.filter(function (p) { return p.ticker === t; }).length;
  }
  function openPlus() {
    var b = $('[data-open-upgrade="plus"]');
    if (b) b.click();
  }

  // ---------- Watch / unwatch ----------
  var note = '';   // message shown under search results (e.g. list full)
  function toggle(t) {
    var at = mine.indexOf(t);
    if (at > -1) { mine.splice(at, 1); note = ''; }
    else if (mine.length >= LIMIT) { note = 'full'; return false; }
    else { mine.push(t); note = ''; }
    save();
    renderWatch();
    try { document.dispatchEvent(new CustomEvent('ta-watch')); } catch (e) {}
    return true;
  }

  // ---------- Watchlist section (dashboard) ----------
  function renderWatch() {
    var list = $('#watch-list');
    if (!list) return;
    list.innerHTML = mine.map(function (t) {
      var i = bySym[t] || { t: t, n: t };
      var n = stories(t);
      return '<div class="d-row">' +
        '<span class="d-tk"><i>' + esc(t.slice(0, 4)) + '</i><span><button class="d-watch-name" type="button" data-stock="' + esc(t) + '">' + esc(i.n) + '</button>' +
          '<small>' + esc(t) + (where(i) ? ' · ' + esc(where(i)) : '') +
          (n ? ' · <a class="d-watch-news" href="feed.html#foryou">' + n + (n > 1 ? ' stories' : ' story') + '</a>' : '') +
        '</small></span></span>' +
        '<span class="d-watch-px">' + money(i) + '<em class="' + dir(i.c) + '">' + pct(i.c) + '</em></span>' +
        '<button class="d-watch-x" type="button" data-unwatch="' + esc(t) + '" aria-label="Remove ' + esc(i.n) + ' from your watchlist">' + X_ICON + '</button>' +
      '</div>';
    }).join('');
    var empty = !mine.length;
    if ($('#watch-empty')) $('#watch-empty').hidden = !empty;
    if ($('#watch-ghost')) $('#watch-ghost').hidden = !empty;
    var count = $('#watch-count');
    if (count) count.textContent = LIMIT === Infinity ? (mine.length ? mine.length + (mine.length > 1 ? ' names' : ' name') : '') : mine.length + ' / ' + LIMIT;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-unwatch]');
    if (b) { toggle(b.getAttribute('data-unwatch')); if (results && !results.hidden) render(); }
  });

  // ---------- Search ----------
  var input = $('#search');
  var label = input && input.closest('.d-search');
  var results = null, found = [], active = -1;
  if (label) {
    var wrap = document.createElement('div');
    wrap.className = 'd-search-wrap';
    label.parentNode.insertBefore(wrap, label);
    wrap.appendChild(label);
    results = document.createElement('div');
    results.className = 'd-results';
    results.id = 'search-results';
    results.setAttribute('role', 'listbox');
    results.setAttribute('aria-label', 'Search results');
    results.hidden = true;
    wrap.appendChild(results);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-controls', 'search-results');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-autocomplete', 'list');
  }

  function match(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    var scored = [];
    items.forEach(function (i) {
      var t = i.t.toLowerCase(), n = i.n.toLowerCase(), s = -1;
      if (t === q) s = 0;
      else if (t.indexOf(q) === 0) s = 1;
      else if (n.indexOf(q) === 0) s = 2;
      else if ((' ' + n).indexOf(' ' + q) > -1) s = 3;
      else if (n.indexOf(q) > -1) s = 4;
      if (s > -1) scored.push([s, i]);
    });
    scored.sort(function (a, b) { return a[0] - b[0] || a[1].t.length - b[1].t.length; });
    return scored.slice(0, 8).map(function (x) { return x[1]; });
  }

  function render() {
    if (!results) return;
    var q = input.value;
    found = match(q);
    if (!q.trim()) { close(); return; }
    var html;
    if (!items.length) {
      html = '<p class="d-res-empty">Search opens once prices have loaded. Try again in a moment.</p>';
    } else if (!found.length) {
      html = '<p class="d-res-empty">No match for "' + esc(q.trim()) + '". For now we cover 150+ popular US and ASX shares, ETFs, coins and metals.</p>';
    } else {
      html = found.map(function (i, k) {
        var on = mine.indexOf(i.t) > -1;
        return '<div class="d-res" role="option" id="res-' + k + '" aria-selected="' + (k === active) + '" data-pick="' + esc(i.t) + '">' +
          '<span class="d-tk"><i>' + esc(i.t.slice(0, 4)) + '</i><span>' + esc(i.n) + '<small>' + esc(i.t) + ' · ' + esc(where(i)) + '</small></span></span>' +
          '<span class="d-res-px">' + money(i) + '<em class="' + dir(i.c) + '">' + pct(i.c) + '</em></span>' +
          '<button class="d-res-btn" type="button" tabindex="-1" aria-pressed="' + on + '">' + (on ? 'Watching ✓' : '+ Watch') + '</button>' +
        '</div>';
      }).join('');
    }
    if (note === 'full') {
      html += '<p class="d-res-note">Your Free watchlist is full (15 names). Remove one, or <button class="d-link" type="button" data-res-plus>try Plus</button> for unlimited watchlists.</p>';
    } else if (found.length) {
      html += '<p class="d-res-note">Select a name for its chart and details.' +
        (LIMIT !== Infinity ? ' Free plan: ' + mine.length + ' of ' + LIMIT + ' watchlist spots used.' : '') + '</p>';
    }
    results.innerHTML = html;
    results.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-activedescendant', active > -1 ? 'res-' + active : '');
  }
  function show(t) {
    if (!window.TA_STOCK) { toggle(t); render(); return; }
    close();
    input.blur();
    window.TA_STOCK.open(t);
  }
  function close() {
    if (!results) return;
    results.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  if (input && results) {
    input.addEventListener('input', function () { active = -1; note = ''; render(); });
    input.addEventListener('focus', function () { if (input.value.trim()) render(); });
    input.addEventListener('keydown', function (e) {
      if (results.hidden && e.key !== 'Escape') return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!found.length) return;
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length;
        render();
        var el = $('#res-' + active);
        if (el) el.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        var pick = found[active > -1 ? active : 0];
        if (pick) show(pick.t);
      } else if (e.key === 'Escape') {
        close();
        input.blur();
      }
    });
    results.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep focus in the search box
    results.addEventListener('click', function (e) {
      if (e.target.closest('[data-res-plus]')) { close(); openPlus(); return; }
      var row = e.target.closest('[data-pick]');
      if (!row) return;
      if (e.target.closest('.d-res-btn')) { toggle(row.getAttribute('data-pick')); render(); }
      else show(row.getAttribute('data-pick'));
    });
    document.addEventListener('click', function (e) {
      if (!results.hidden && !e.target.closest('.d-search-wrap')) close();
    });
  }

  renderWatch();

  // Used by Allo ("+ Add to watchlist" in an answer)
  window.TA_WATCH = {
    has: function (t) { return mine.indexOf(t) > -1; },
    toggle: function (t) { var ok = toggle(t); if (results && !results.hidden) render(); return ok; }
  };
})();
