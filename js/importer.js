// The Allocation — reads a broker's trade file (CSV) into trades for js/portfolio.js.
// It looks for columns by name, so exports from most brokers work as they are:
// CommSec, Stake, Selfwealth, Sharesight, CoinSpot, Interactive Brokers, or a simple spreadsheet.
// Everything happens in the browser; the file never leaves the device.
(function () {
  'use strict';
  var DAY = 864e5;
  var data = window.TA_SYMBOLS;
  var bySym = {};
  ((data && data.items) || []).forEach(function (i) { bySym[i.t] = i; });

  // ---------- CSV text -> rows ----------
  function rows(text) {
    text = String(text || '').replace(/^﻿/, '');
    var firstLines = text.split(/\r?\n/).slice(0, 12).join('\n');
    var counts = { ',': 0, ';': 0, '\t': 0 };
    for (var i = 0; i < firstLines.length; i++) if (counts[firstLines[i]] != null) counts[firstLines[i]]++;
    var sep = counts['\t'] > counts[','] && counts['\t'] > counts[';'] ? '\t' : counts[';'] > counts[','] ? ';' : ',';
    var out = [], row = [], cell = '', q = false;
    for (var k = 0; k < text.length; k++) {
      var ch = text[k];
      if (q) {
        if (ch === '"') { if (text[k + 1] === '"') { cell += '"'; k++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[k + 1] === '\n') k++;
        row.push(cell); out.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); out.push(row); }
    return out.map(function (r) { return r.map(function (c) { return c.trim(); }); })
      .filter(function (r) { return r.some(function (c) { return c !== ''; }); });
  }

  // ---------- Finding the columns ----------
  var FIELDS = {
    symbol: ['symbol', 'ticker', 'code', 'security code', 'asx code', 'stock code', 'instrument code', 'ticker symbol', 'security', 'stock', 'instrument', 'asset', 'coin', 'pair', 'holding', 'investment', 'market'],
    name: ['name', 'security name', 'company', 'company name', 'instrument name', 'asset name', 'investment name', 'stock name', 'description'],
    side: ['side', 'buy sell', 'buysell', 'b s', 'action', 'type', 'transaction type', 'trade type', 'order type', 'direction', 'transaction'],
    qty: ['quantity', 'qty', 'units', 'shares', 'no of units', 'number of units', 'number of shares', 'unit', 'volume', 'filled quantity', 'size', 'amount'],
    price: ['price', 'avg price', 'average price', 'unit price', 'trade price', 'effective price', 'execution price', 'fill price', 'share price', 'price per share', 'price per unit', 'rate ex fee', 'rate inc fee', 'rate', 'purchase price', 'buy price', 'price paid', 'cost price', 'cost per unit', 'cost per share', 'unit cost', 'avg cost', 'average cost', 'average cost price', 'avg buy price', 't price'],
    total: ['consideration', 'value', 'total', 'total value', 'trade value', 'gross amount', 'net amount', 'proceeds', 'total cost', 'cost', 'amount aud', 'amount usd', 'aud', 'debit', 'credit'],
    fees: ['brokerage', 'fees', 'fee', 'commission', 'brokerage fee', 'comm fee', 'charges', 'gst'],
    date: ['trade date', 'transaction date', 'date', 'date time', 'execution date', 'executed', 'time', 'date bought', 'purchase date', 'created at', 'timestamp', 'settlement date'],
    currency: ['currency', 'ccy', 'trade currency', 'price currency'],
    exchange: ['exchange', 'market', 'venue', 'listing exchange'],
    details: ['details', 'narrative', 'transaction details', 'description']
  };
  function norm(h) { return String(h || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }

  function mapColumns(header) {
    var hs = header.map(norm), used = {}, map = {};
    function find(field, exactOnly) {
      var syns = FIELDS[field];
      for (var s = 0; s < syns.length; s++) {
        for (var c = 0; c < hs.length; c++) {
          if (used[c] || !hs[c]) continue;
          if (hs[c] === syns[s] || (!exactOnly && syns[s].length >= 4 && (' ' + hs[c] + ' ').indexOf(' ' + syns[s] + ' ') > -1)) return c;
        }
      }
      return -1;
    }
    // Exact matches first for every field, then looser "contains" matches
    ['symbol', 'qty', 'price', 'side', 'date', 'fees', 'total', 'details', 'name', 'currency', 'exchange'].forEach(function (f) {
      var c = find(f, true);
      if (c > -1) { map[f] = c; used[c] = true; }
    });
    ['symbol', 'qty', 'price', 'side', 'date', 'fees', 'total', 'details', 'name', 'currency'].forEach(function (f) {
      if (map[f] != null) return;
      var c = find(f, false);
      if (c > -1) { map[f] = c; used[c] = true; }
    });
    return map;
  }

  // ---------- Values ----------
  function num(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return null;
    var neg = /^\(.*\)$/.test(s) || /^-|−/.test(s) || /-$/.test(s);
    s = s.replace(/[^0-9.,]/g, '');
    if (!s) return null;
    if (s.indexOf(',') > -1 && s.indexOf('.') > -1) {
      s = s.lastIndexOf('.') > s.lastIndexOf(',') ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    } else if (s.indexOf(',') > -1) {
      s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
    }
    var n = parseFloat(s);
    return isNaN(n) ? null : neg ? -n : n;
  }

  var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function dayOf(y, m, d) {
    if (y < 100) y += 2000;
    if (m < 0 || m > 11 || d < 1 || d > 31 || y < 1970 || y > 2100) return null;
    return Math.floor(Date.UTC(y, m, d) / DAY);
  }
  // order: 'dmy' (Australian, the default) or 'mdy' (American), decided from the whole file
  function parseDate(v, order) {
    var s = String(v || '').trim();
    if (!s) return null;
    var m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (m) return dayOf(+m[1], +m[2] - 1, +m[3]);
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/);
    if (m) return order === 'mdy' ? dayOf(+m[3], +m[1] - 1, +m[2]) : dayOf(+m[3], +m[2] - 1, +m[1]);
    m = s.match(/^(\d{1,2})[ \-]([A-Za-z]{3})[a-z]*[ \-,]+(\d{2,4})/);
    if (m && MONTHS[m[2].toLowerCase()] != null) return dayOf(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
    m = s.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/);
    if (m && MONTHS[m[1].toLowerCase()] != null) return dayOf(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
    if (/^\d{8}$/.test(s)) return dayOf(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
    var t = Date.parse(s);
    if (isNaN(t)) return null;
    var dt = new Date(t);
    return dayOf(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }
  function dateOrder(values) {
    var dmy = 0, mdy = 0;
    values.forEach(function (v) {
      var m = String(v || '').match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/);
      if (!m) return;
      if (+m[1] > 12) dmy++;
      if (+m[2] > 12) mdy++;
    });
    return mdy > dmy ? 'mdy' : 'dmy';
  }

  function side(v) {
    var s = String(v || '').trim().toLowerCase();
    if (!s) return null;
    if (/^(b|buy|bought|purchase|purchased|buy to open|market buy|limit buy)\b/.test(s) || /\bbuy\b|\bbought\b|\bpurchase/.test(s)) return 'buy';
    if (/^(s|sell|sold|sale|sell to close|market sell|limit sell)\b/.test(s) || /\bsell\b|\bsold\b|\bsale\b/.test(s)) return 'sell';
    return 'other';
  }

  // "BHP.AX", "ASX:BHP", "BTC/AUD", "BTC-USD", "AAPL.US" -> our ticker, plus what the text says about the market
  function symbol(raw) {
    var s = String(raw || '').trim().toUpperCase();
    var hint = null;
    if (!s) return { t: '', hint: null };
    if (/^(ASX)[:\s]/.test(s) || /\.(AX|ASX|AU)$/.test(s) || / AU$/.test(s)) hint = 'ASX';
    if (/^(NYSE|NASDAQ|NYSEARCA|ARCA|BATS|CBOE|US)[:\s]/.test(s) || /\.(US|N|O|OQ)$/.test(s) || / US$/.test(s)) hint = 'US';
    s = s.replace(/^[A-Z]+:\s*/, '').replace(/\.(AX|ASX|AU|US|N|O|OQ)$/, '').replace(/ (AU|US|EQUITY)$/, '').trim();
    var pair = s.match(/^([A-Z0-9]{2,10})\s*[\/\-]\s*(AUD|USD|USDT|USDC)$/) || s.match(/^([A-Z0-9]{2,6})(AUD|USDT|USDC|USD)$/);
    if (pair && bySym[pair[1]] && bySym[pair[1]].k === 'crypto') return { t: pair[1], hint: 'Crypto', quote: pair[2] === 'AUD' ? 'A$' : 'US$' };
    if (s === 'XBT') s = 'BTC';
    return { t: s, hint: hint };
  }

  // Older CommSec style: "B 100 BHP @ 45.120000" in a Details column
  var DETAILS = /\b(B|S|BUY|SELL|BOUGHT|SOLD)\s+([\d,]+(?:\.\d+)?)\s+([A-Z0-9.\-]{1,10})\s*@\s*\$?([\d,]+(?:\.\d+)?)/i;

  function cur(v) {
    var s = String(v || '').toUpperCase();
    return /USD|US\$/.test(s) ? 'US$' : /AUD|A\$/.test(s) ? 'A$' : null;
  }

  function fx() {
    var m = window.TA_MARKETS;
    var it = m && m.items && m.items.filter(function (x) { return x.label === 'AUD/USD'; })[0];
    return it && it.price ? it.price : 0.65;
  }

  // ---------- The whole file ----------
  // Returns { trades: [...], skipped: [{row, why}], columns: {...}, rows: n }
  function read(text, opts) {
    opts = opts || {};
    var all = rows(text);
    var report = { trades: [], skipped: [], columns: {}, rows: 0, unknown: {} };
    if (!all.length) { report.error = 'The file is empty.'; return report; }

    // The header is the first of the opening rows that names a quantity or a details column
    var at = -1, map = null;
    for (var r = 0; r < Math.min(all.length, 15); r++) {
      var m = mapColumns(all[r]);
      if ((m.symbol != null && (m.qty != null || m.total != null)) || m.details != null) { at = r; map = m; break; }
    }
    if (at < 0) {
      report.error = 'We couldn\'t find the columns in this file. It needs at least a symbol (or code) and a quantity (or units) column.';
      return report;
    }
    report.columns = map;
    var body = all.slice(at + 1);
    report.rows = body.length;
    var order = map.date != null ? dateOrder(body.map(function (row) { return row[map.date]; })) : 'dmy';
    var header = all[at];
    var looksCoinSpot = map.symbol != null && /market|pair/.test(norm(header[map.symbol]));

    body.forEach(function (row, idx) {
      var line = at + idx + 2;   // as a spreadsheet would number it
      function get(f) { return map[f] != null ? row[map[f]] : ''; }
      var tr = null;

      if ((map.qty == null || map.symbol == null) && map.details != null) {
        var d = String(get('details')).match(DETAILS);
        if (!d) { report.skipped.push({ row: line, why: 'Not a trade' + (get('details') ? ' (' + String(get('details')).slice(0, 40) + ')' : '') }); return; }
        var sd = symbol(d[3]);
        tr = { t: sd.t, hint: sd.hint || 'ASX', side: /^b/i.test(d[1]) ? 'buy' : 'sell', qty: num(d[2]), price: num(d[4]), fees: 0 };
      } else {
        var sm = symbol(get('symbol'));
        if (!sm.t) { report.skipped.push({ row: line, why: 'No symbol' }); return; }
        var q = num(get('qty')), total = num(get('total')), price = num(get('price'));
        var sdv = map.side != null ? side(get('side')) : null;
        if (sdv === 'other') { report.skipped.push({ row: line, why: 'Not a buy or sell (' + String(get('side')).slice(0, 30) + ')' }); return; }
        if (!sdv) sdv = (q != null && q < 0) || (map.qty == null && total != null && total > 0 && map.total != null && /credit|proceeds/.test(norm(header[map.total]))) ? 'sell' : 'buy';
        if (q == null && price && total) q = Math.abs(total) / price;
        q = q == null ? null : Math.abs(q);
        if (!q) { report.skipped.push({ row: line, why: 'No quantity' }); return; }
        if (price == null && total != null) price = Math.abs(total) / q;
        tr = { t: sm.t, hint: sm.hint || (looksCoinSpot ? 'Crypto' : null), side: sdv, qty: q, price: price == null ? null : Math.abs(price), fees: Math.abs(num(get('fees')) || 0), name: get('name'),
          cur: sm.quote || cur(get('currency')) || (map.price != null ? cur(header[map.price]) : null) || (map.total != null ? cur(header[map.total]) : null) };
        var ex = String(get('exchange') || '').toUpperCase();
        if (!tr.hint && /ASX|AUS/.test(ex)) tr.hint = 'ASX';
        else if (!tr.hint && /NYSE|NASDAQ|NMS|ARCA|BATS|US/.test(ex)) tr.hint = 'US';
      }

      if (!tr.qty) { report.skipped.push({ row: line, why: 'No quantity' }); return; }
      if (tr.price == null || isNaN(tr.price)) { report.skipped.push({ row: line, why: 'No price for ' + tr.t }); return; }

      var known = bySym[tr.t];
      // Prices recorded in the other currency (e.g. Bitcoin bought in A$ on CoinSpot): convert to how we price it
      if (known && tr.cur && tr.cur !== known.cur) {
        var r = fx();
        var k = tr.cur === 'A$' ? r : 1 / r;        // A$ -> US$ multiplies by AUD/USD
        tr.price *= k; tr.fees *= k;
        report.converted = (report.converted || 0) + 1;
      }
      var out = {
        t: tr.t,
        n: known ? known.n : (tr.name || tr.t),
        k: known ? known.k : (tr.hint === 'Crypto' ? 'crypto' : 'stock'),
        cur: known ? known.cur : (tr.cur || (tr.hint === 'US' || tr.hint === 'Crypto' ? 'US$' : opts.defaultCur || 'A$')),
        side: tr.side, qty: tr.qty, price: tr.price, fees: tr.fees || 0,
        day: map.date != null ? parseDate(get('date'), order) : null
      };
      if (!known) report.unknown[out.t] = true;
      report.trades.push(out);
    });
    report.unknown = Object.keys(report.unknown);
    return report;
  }

  // A sample file people can download to see the layout
  var SAMPLE = 'Date,Symbol,Side,Quantity,Price,Fees\n' +
    '12/01/2026,BHP,Buy,120,44.10,9.50\n' +
    '03/02/2026,VAS,Buy,80,104.20,9.50\n' +
    '17/03/2026,NVDA,Buy,25,118.40,3.00\n' +
    '02/06/2026,BTC,Buy,0.05,96500,0\n' +
    '14/08/2026,BHP,Sell,20,52.30,9.50\n';

  window.TA_IMPORT = { read: read, parseDate: parseDate, num: num, symbol: symbol, SAMPLE: SAMPLE };
})();
