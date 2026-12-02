// The Allocation — dashboard behaviour (Plus tier, empty state before any data is imported).
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

  // ---------- Spoken-style line, typed out ----------
  function typeLine() {
    var el = $('#say-typed');
    if (!el) return;
    var text = $('#say').getAttribute('data-text'), i = 0;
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

  // Upgrade to Private (Allo) — preview only, no billing yet
  var upgrade = $('#upgrade');
  $$('[data-open-upgrade]').forEach(function (b) {
    b.addEventListener('click', function (e) { e.preventDefault(); $('#upgrade-note').textContent = ''; open(upgrade); });
  });
  $('#upgrade-go').addEventListener('click', function () {
    $('#upgrade-note').textContent = 'Upgrades open when billing is connected. This is a preview.';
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
