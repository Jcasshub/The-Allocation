// The Allocation — dashboard behaviour for all three plans (Free, Plus, Private).
// The plan is on <html data-plan>, set in the page head.
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var plan = document.documentElement.getAttribute('data-plan') || 'free';

  // ---------- Plan labels and the preview switch ----------
  var PLAN_LABEL = { free: 'Free', plus: 'Plus · Trial', private: 'Private · Trial' };
  var PLAN_NOW = { free: "You're on Free.", plus: "You're on Plus.", private: "You're on Private." };
  $$('[data-plan-label]').forEach(function (el) { el.textContent = PLAN_LABEL[plan]; });
  $$('[data-plan-now]').forEach(function (el) { el.textContent = PLAN_NOW[plan]; });
  $$('[data-plan-pick]').forEach(function (b) {
    var pick = b.getAttribute('data-plan-pick');
    b.setAttribute('aria-pressed', String(pick === plan));
    b.addEventListener('click', function () { location.href = location.pathname + '?plan=' + pick; });
  });

  // ---------- Who's signed in (set by the log-in / sign-up pages for now) ----------
  var name = '';
  try { name = sessionStorage.getItem('ta-name') || ''; } catch (e) {}
  if (name) {
    if ($('#greet-name')) $('#greet-name').textContent = ', ' + name;
    $$('[data-name]').forEach(function (el) { el.textContent = name; });
    $$('[data-initials]').forEach(function (el) { el.textContent = name.slice(0, 2).toUpperCase(); });
  }

  // ---------- Greeting by time of day ----------
  var h = new Date().getHours();
  if ($('#greet')) $('#greet').textContent = h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening';
  $('#boot-hello').textContent = name ? 'Welcome back, ' + name + '.' : 'Welcome back.';
  if (plan === 'free') {
    var last = $('#boot-log li:last-child');
    var watching = 0;
    try { watching = JSON.parse(localStorage.getItem('ta-mine') || '[]').length; } catch (e) {}
    if (last) last.innerHTML = '<span>Loading watchlist</span><b>' + watching + (watching === 1 ? ' name' : ' names') + '</b>';
  }

  if (plan === 'private') {
    var log = $('#boot-log');
    if (log) { var li = document.createElement('li'); li.innerHTML = '<span>Waking Allo</span><b>Online</b>'; log.appendChild(li); }
    // Next Sunday for The Allocation Weekly
    var nx = $('#weekly-next');
    if (nx) {
      var d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
      nx.textContent = 'Next: ' + new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
    }
  }

  // ---------- Free: the core shows today's markets instead of an empty portfolio ----------
  function fmtPrice(it) {
    var dp = it.dp != null ? it.dp : (it.price >= 1000 ? 0 : 2);
    return (it.prefix != null ? it.prefix : '$') + Number(it.price).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function fmtPct(n) { return (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + '%'; }
  if (plan === 'free' && $('#core-val')) {
    var m = window.TA_MARKETS;
    var moves = m && !m.sample && m.items ? m.items.filter(function (it) { return it.change != null; }) : [];
    $('#core-label').textContent = 'Markets today';
    if (moves.length) {
      var avg = moves.reduce(function (a, it) { return a + it.change; }, 0) / moves.length;
      var ups = moves.filter(function (it) { return it.change >= 0; }).length;
      var val = $('#core-val');
      val.textContent = fmtPct(avg);
      val.classList.remove('d-glow');
      val.classList.add(avg >= 0 ? 'up' : 'down');
      $('#core-sub').textContent = 'avg. move · ' + ups + ' of ' + moves.length + ' up';
      var pickOrder = ['S&P 500', 'ASX 200', 'Gold', 'Bitcoin'];
      $('#core-figs').innerHTML = pickOrder.map(function (label) {
        var it = m.items.filter(function (x) { return x.label === label; })[0];
        if (!it) return '';
        return '<div class="d-fig"><span class="d-label">' + label + '</span><b class="live">' + fmtPrice(it) +
          (it.change == null ? '' : '<em class="' + (it.change >= 0 ? 'up' : 'down') + '">' + fmtPct(it.change) + '</em>') + '</b></div>';
      }).join('');
    } else {
      $('#core-val').textContent = '—';
      $('#core-sub').textContent = 'prices refresh hourly';
    }
  }

  // ---------- Spoken-style line, typed out ----------
  function typeLine() {
    var el = $('#say-typed');
    if (!el) return;
    var say = $('#say');
    var text = say.getAttribute('data-text-' + plan) || say.getAttribute('data-text'), i = 0;
    var sr = $('.sr-only', say);
    if (sr) sr.textContent = text;
    if (reduced) { el.textContent = text; return; }
    (function tick() {
      el.textContent = text.slice(0, ++i);
      var ch = text.charAt(i - 1);
      if (i < text.length) setTimeout(tick, ch === '.' || ch === '?' ? 320 : 24);
    })();
  }

  // ---------- Clock ----------
  var tFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  var dFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  function clock() {
    var d = new Date();
    $('#clock-time').textContent = tFmt.format(d);
    $('#clock-date').textContent = dFmt.format(d).toUpperCase();
  }
  clock(); setInterval(clock, 1000);

  // ---------- Boot sequence (right after log-in / sign-up, or with ?boot) ----------
  var boot = $('#boot');
  var wantBoot = /[?&]boot\b/.test(location.search);
  try { if (sessionStorage.getItem('ta-boot') === '1') { wantBoot = true; sessionStorage.removeItem('ta-boot'); } } catch (e) {}

  function finishBoot() {
    if (boot.hidden || boot.classList.contains('done')) return;
    boot.classList.add('done');
    setTimeout(function () { boot.hidden = true; }, 700);
    typeLine();
  }
  if (wantBoot && !reduced) {
    boot.hidden = false;
    var lines = $$('#boot-log li'), step = 380, start = 450;
    lines.forEach(function (li, i) { setTimeout(function () { li.classList.add('on'); }, start + i * step); });
    setTimeout(function () { $('#boot-hello').classList.add('on'); }, start + lines.length * step + 200);
    setTimeout(finishBoot, start + lines.length * step + 1500);
    $('#boot-skip').addEventListener('click', finishBoot);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') finishBoot(); });
  } else {
    typeLine();
  }

  // ---------- Sidebar drawer (opened from the avatar below 1100px) ----------
  var side = $('#side'), scrim = $('#scrim'), menuBtn = $('#menu-btn');
  function setMenu(open) {
    side.classList.toggle('open', open);
    scrim.classList.toggle('show', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  }
  menuBtn.addEventListener('click', function () { setMenu(!side.classList.contains('open')); });
  scrim.addEventListener('click', function () { setMenu(false); });
  $$('.d-nav a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });

  // ---------- Search focus (⌘K / Ctrl+K and "Add" buttons) ----------
  var search = $('#search');
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.focus(); }
  });
  $$('[data-focus-search]').forEach(function (el) {
    el.addEventListener('click', function (e) { e.preventDefault(); setMenu(false); search.focus(); });
  });

  // ---------- Chart period buttons (visual only until data exists) ----------
  $$('.d-periods button').forEach(function (b, _, all) {
    b.addEventListener('click', function () { all.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); });
  });

  // ---------- Dialogs ----------
  function open(dlg) { setMenu(false); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  $$('.d-dialog').forEach(function (dlg) {
    $$('[data-close]', dlg).forEach(function (b) { b.addEventListener('click', function () { dlg.close(); }); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  });

  // Upgrade dialogs — preview only, no billing yet.
  // data-open-upgrade="plus" opens the Plus window (Free users); a bare data-open-upgrade opens Private (Allo).
  var upPrivate = $('#upgrade'), upPlus = $('#upgrade-plus');
  function openUpgrade(which) {
    // On Private, the Allo buttons open Allo itself
    if (plan === 'private' && which !== 'plus' && window.TA_ALLO) { setMenu(false); window.TA_ALLO.open(); return; }
    var dlg = which === 'plus' && upPlus ? upPlus : upPrivate;
    if (!dlg) return;
    $$('.d-note', dlg).forEach(function (n) { n.textContent = ''; });
    open(dlg);
  }
  $$('[data-open-upgrade]').forEach(function (b) {
    b.addEventListener('click', function (e) { e.preventDefault(); openUpgrade(b.getAttribute('data-open-upgrade')); });
  });
  // Portfolio links on Free open the Plus window instead of an empty page
  if (plan === 'free') {
    $$('[data-need="plus"]').forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); openUpgrade('plus'); });
    });
  }
  $$('[data-upgrade-go]').forEach(function (b) {
    b.addEventListener('click', function () {
      var foot = b.closest('.d-dlg-foot');
      var note = foot && $('.d-note', foot);
      if (note) note.textContent = 'Upgrades open when billing is connected. This is a preview.';
    });
  });

  // Import — look only for now
  var dlg = $('#import'), importNote = $('#import-note');
  function showMethod(m) {
    $$('.d-method', dlg).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-method') === m)); });
    $$('.d-pane', dlg).forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== m; });
    $('#import-go').textContent = m === 'manual' ? 'Add holding' : m === 'broker' ? 'Notify me' : 'Import';
    importNote.textContent = '';
  }
  $$('[data-open-import]').forEach(function (b) {
    b.addEventListener('click', function () { showMethod(b.getAttribute('data-open-import') || 'csv'); open(dlg); });
  });
  $$('.d-method', dlg).forEach(function (b) {
    b.addEventListener('click', function () { showMethod(b.getAttribute('data-method')); });
  });

  function showFile(f) {
    if (!f) return;
    $('#file-name').textContent = f.name;
    $('#file-size').textContent = f.size < 1024 ? f.size + ' B' : (f.size / 1024).toFixed(1) + ' KB';
    $('#file-row').hidden = false;
  }
  $('#file').addEventListener('change', function (e) { showFile(e.target.files[0]); });
  var drop = $('#drop');
  ['dragenter', 'dragover'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { showFile(e.dataTransfer && e.dataTransfer.files[0]); });

  $('#import-go').addEventListener('click', function () {
    importNote.textContent = 'Importing isn’t switched on yet. This screen is a preview of the import flow.';
  });

  // dashboard.html?import opens the import window straight away (used by the feed page)
  if (/[?&]import\b/.test(location.search)) { showMethod('csv'); open(dlg); }
})();
