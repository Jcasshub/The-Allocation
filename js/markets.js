// The Allocation — market overview rendering.
// Reads window.TA_MARKETS (js/market-data.js, rewritten hourly by the updater).
// Until real prices exist, the X,XXX.XX placeholders in the page stay as they are.
(function () {
  'use strict';
  var m = window.TA_MARKETS;
  if (!m || m.sample || !m.items || !m.items.length) return;

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // it.prefix: "$" for prices, "" for index points and exchange rates. it.dp: decimals to show.
  function price(n, it) {
    var dp = it && it.dp != null ? it.dp : (n >= 1000 ? 0 : 2);
    var prefix = it && it.prefix != null ? it.prefix : '$';
    return prefix + Number(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function pct(n) {
    if (n == null) return '';
    return (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + '%';
  }
  function ago(iso) {
    var mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    return mins < 60 ? mins + 'm ago' : Math.round(mins / 60) + 'h ago';
  }

  // Ticker strip (dashboard and feed)
  var track = document.querySelector('.d-ticker-track');
  if (track) {
    var li = '<li class="note">Updated ' + ago(m.updated) + '</li>' + m.items.map(function (it) {
      return '<li title="' + esc(it.note || '') + '"><span>' + esc(it.label.toUpperCase()) + '</span><b>' + price(it.price, it) + '</b>' +
        '<em class="' + (it.change >= 0 ? 'up' : 'down') + '">' + pct(it.change) + '</em></li>';
    }).join('');
    track.innerHTML = '<ul>' + li + '</ul><ul>' + li + '</ul>';
    var strip = document.querySelector('.d-ticker');
    if (strip) strip.setAttribute('aria-label', 'Markets, updated ' + ago(m.updated) + ': ' + m.items.map(function (it) {
      return it.label + ' ' + price(it.price, it) + ' ' + pct(it.change);
    }).join(', '));
  }

  // Feed sidebar list
  var rail = document.getElementById('rail-markets');
  if (rail) {
    rail.removeAttribute('aria-hidden');
    rail.innerHTML = m.items.map(function (it) {
      return '<div class="d-row"><span>' + esc(it.label) + ' <span class="d-quiet" style="font-size:12px">' + esc(it.note || '') + '</span></span>' +
        '<span class="mono" style="color:var(--ivory-2)">' + price(it.price, it) + ' <span class="' + (it.change >= 0 ? 'up' : 'down') + '">' + pct(it.change) + '</span></span></div>';
    }).join('');
    var when = document.getElementById('rail-markets-when');
    if (when) when.textContent = ago(m.updated);
  }

  document.querySelectorAll('[data-market-credits]').forEach(function (el) { el.textContent = m.credits || ''; });
})();
