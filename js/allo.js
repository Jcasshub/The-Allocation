// The Allocation — Allo, the AI market guide (Private plan).
//
// PREVIEW ENGINE: this version costs nothing to run. It doesn't call an AI model;
// it answers from the site's own live data (js/market-data.js, js/feed-data.js,
// js/symbols-data.js and the watchlist) plus built-in plain-English explanations.
// At launch, ask() is the one place to swap in a real AI model behind a server.
//
// Allo gives general information only. It never tells anyone what to buy or sell.
(function () {
  'use strict';
  var plan = document.documentElement.getAttribute('data-plan');
  if (plan !== 'private') return;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- data
  function markets() { var m = window.TA_MARKETS; return m && !m.sample && m.items ? m.items : []; }
  function posts() { var f = window.TA_FEED; return f && !f.sample && f.posts ? f.posts : []; }
  function symbols() { var s = window.TA_SYMBOLS; return s && s.items ? s.items : []; }
  function watching() {
    try { var a = JSON.parse(localStorage.getItem('ta-mine') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function sym(t) { return symbols().filter(function (i) { return i.t === t; })[0]; }

  function pct(n) { return n == null ? 'unchanged' : (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + '%'; }
  function pctHtml(n) { return '<b class="' + (n == null ? '' : n >= 0 ? 'up' : 'down') + '">' + pct(n) + '</b>'; }
  function money(i) {
    if (i.p == null) return 'no recent price';
    var dp = i.p >= 1000 ? 0 : i.p < 1 ? 4 : 2;
    return (i.cur || 'US$') + Number(i.p).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function mkPrice(it) {
    var dp = it.dp != null ? it.dp : (it.price >= 1000 ? 0 : 2);
    return (it.prefix != null ? it.prefix : '$') + Number(it.price).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function ago(iso) {
    var m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago';
  }
  var KIND = { stock: 'share', etf: 'ETF', crypto: 'coin', metal: 'precious metal' };
  var EXCH = function (i) { return i.x === 'ASX' ? 'ASX' : i.x === 'US' ? 'US' : i.x; };

  // ---------------------------------------------------------------- plain-English explanations
  var GLOSSARY = [
    [/\betfs?\b|exchange[- ]traded fund/i, 'ETF',
      'An <b>ETF (exchange-traded fund)</b> is a single investment that holds a basket of others, like the 200 biggest ASX companies or the S&amp;P 500. You buy and sell it on the share market like a normal share. People use ETFs to spread their money across many companies in one go, usually for a low yearly fee.'],
    [/dividend/i, 'Dividends',
      'A <b>dividend</b> is a share of a company\'s profit paid out to its shareholders, usually in cash once or twice a year. Not every company pays one: younger, fast-growing companies often reinvest their profit instead. In Australia many dividends come with <b>franking credits</b>, which reflect tax the company has already paid.'],
    [/franking/i, 'Franking credits',
      '<b>Franking credits</b> are an Australian feature. When a company pays tax on its profit and then pays you a dividend, the credit for that tax can pass to you, so the same profit isn\'t taxed twice. How much they\'re worth to you depends on your own tax situation.'],
    [/\bp\/?e\b|price[- ]to[- ]earnings|pe ratio/i, 'P/E ratio',
      'The <b>P/E ratio</b> compares a company\'s share price with its profit per share. A P/E of 20 means investors are paying $20 for every $1 of yearly profit. A high P/E usually means people expect strong growth; a low one can mean the opposite, or that a company is out of favour. It\'s most useful for comparing similar companies.'],
    [/market cap/i, 'Market capitalisation',
      '<b>Market capitalisation</b> is the total value of a company on the share market: its share price multiplied by the number of shares. It\'s how companies are ranked by size, from "large cap" giants like BHP or Apple to "small caps".'],
    [/diversif/i, 'Diversification',
      '<b>Diversification</b> means spreading your money across different investments, industries, countries or asset types, so one bad result doesn\'t sink everything. It doesn\'t remove risk, but it smooths out the ride.'],
    [/dollar[- ]cost|\bdca\b/i, 'Dollar-cost averaging',
      '<b>Dollar-cost averaging</b> means investing a set amount on a regular schedule, say every month, whatever the price. You buy more when prices are low and less when they\'re high, and you avoid trying to time the market.'],
    [/\bindex\b|indices|index fund/i, 'Indices',
      'An <b>index</b> tracks a group of shares to show how a market is doing. The ASX 200 follows Australia\'s 200 largest listed companies; the S&amp;P 500 does the same for 500 big US companies. An index fund or ETF simply copies an index.'],
    [/\byield|bond/i, 'Bonds and yields',
      'A <b>bond</b> is a loan to a government or company that pays interest. Its <b>yield</b> is the return you get for holding it. When bond yields rise, borrowing gets more expensive across the economy, and that often weighs on share prices.'],
    [/inflation|\bcpi\b/i, 'Inflation',
      '<b>Inflation</b> is how fast everyday prices are rising, often measured by the Consumer Price Index (CPI). Central banks like the RBA and the US Federal Reserve raise interest rates to slow it down, which tends to affect shares, property and the dollar.'],
    [/interest rate|\brba\b|reserve bank|\bfed\b|federal reserve|rate (cut|hike)/i, 'Interest rates',
      'Central banks set a cash <b>interest rate</b> to steer the economy: the RBA in Australia, the Federal Reserve in the US. Higher rates make borrowing costlier and cool spending; lower rates do the opposite. Markets watch every decision because rates affect company profits and how shares are valued.'],
    [/volatil/i, 'Volatility',
      '<b>Volatility</b> is how much and how quickly a price swings. Crypto and small companies are usually more volatile than big, established companies or broad ETFs. Higher volatility means bigger possible gains and bigger possible falls.'],
    [/\bbull|\bbear/i, 'Bull and bear markets',
      'A <b>bull market</b> is a long stretch of rising prices; a <b>bear market</b> is usually defined as a fall of 20% or more from a recent high. Both are normal parts of the market cycle.'],
    [/stablecoin/i, 'Stablecoins',
      'A <b>stablecoin</b> is a cryptocurrency designed to hold a steady value, usually one US dollar, backed by cash or similar assets. They\'re used to move money around crypto markets rather than as an investment that grows.'],
    [/blue[- ]chip/i, 'Blue chips',
      '<b>Blue-chip</b> companies are large, well-established businesses with a long record, like CBA, BHP or Microsoft. They\'re generally seen as steadier than smaller companies, though their prices still go up and down.']
  ];

  // ---------------------------------------------------------------- answers
  var SUGGEST = {
    start: ['How are markets today?', 'What\'s in the news?', 'Tell me about BHP', 'What is an ETF?', 'How\'s my watchlist?'],
    after: ['How are markets today?', 'What\'s in the news?', 'How\'s my watchlist?', 'What is a P/E ratio?']
  };
  if (window.TA_PORTFOLIO && window.TA_PORTFOLIO.compute().count) {
    SUGGEST.start = ['How\'s my portfolio?', 'Am I diversified?', 'How are markets today?', 'What\'s in the news?'];
    SUGGEST.after = ['How\'s my portfolio?', 'How are markets today?', 'What\'s in the news?', 'What is a P/E ratio?'];
  }

  function answerMarkets() {
    var items = markets().filter(function (i) { return i.change != null; });
    if (!items.length) return { html: '<p>Market prices haven\'t loaded yet. They refresh every hour, so try again shortly.</p>' };
    var sorted = items.slice().sort(function (a, b) { return b.change - a.change; });
    var best = sorted[0], worst = sorted[sorted.length - 1];
    var ups = items.filter(function (i) { return i.change >= 0; }).length;
    var get = function (l) { return items.filter(function (i) { return i.label === l; })[0]; };
    var line = function (l) { var i = get(l); return i ? '<li>' + esc(l) + ' ' + mkPrice(i) + ' ' + pctHtml(i.change) + '</li>' : ''; };
    var mood = ups >= items.length * 0.7 ? 'a broadly positive day' : ups <= items.length * 0.3 ? 'a broadly weak day' : 'a mixed day';
    return {
      html: '<p>It\'s ' + mood + ': <b>' + ups + ' of ' + items.length + '</b> of the markets I track are up. The strongest is <b>' + esc(best.label) + '</b> (' + pctHtml(best.change) + '), the weakest <b>' + esc(worst.label) + '</b> (' + pctHtml(worst.change) + ').</p>' +
        '<ul class="a-list">' + line('ASX 200') + line('S&P 500') + line('Nasdaq') + line('Gold') + line('Bitcoin') + line('AUD/USD') + '</ul>' +
        '<p class="a-meta">Prices updated ' + ago(window.TA_MARKETS.updated) + '.</p>',
      chips: ['What\'s in the news?', 'What moves the ASX?', 'What is an index?']
    };
  }

  function answerNews() {
    var list = posts().slice(0, 3);
    if (!list.length) return { html: '<p>The news feed hasn\'t loaded yet. It refreshes every hour.</p>' };
    return {
      html: '<p>Here are the three newest stories in your feed:</p><ol class="a-list">' + list.map(function (p) {
        return '<li><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.headline) + '</a>' +
          '<span class="a-meta"> ' + esc(p.source) + ' · ' + ago(p.published) + (p.change != null ? ' · ' + esc(p.ticker) + ' ' + pct(p.change) : '') + '</span></li>';
      }).join('') + '</ol><p>The <a href="feed.html">full feed</a> has the rest, filtered by shares, ETFs, crypto, metals and markets.</p>',
      chips: ['How are markets today?', 'How\'s my watchlist?']
    };
  }

  function answerWatchlist() {
    var mine = watching().map(sym).filter(Boolean);
    if (!mine.length) {
      return {
        html: '<p>Your watchlist is empty. Search for a company, ETF, coin or metal at the top of the page and tap <b>Watch</b>, and I\'ll keep track of how each one is doing and what\'s being said about it.</p>',
        chips: ['Tell me about BHP', 'Tell me about Bitcoin']
      };
    }
    var priced = mine.filter(function (i) { return i.c != null; }).sort(function (a, b) { return b.c - a.c; });
    var inNews = mine.filter(function (i) { return posts().some(function (p) { return p.ticker === i.t; }); });
    var html = '<p>You\'re watching <b>' + mine.length + '</b> name' + (mine.length > 1 ? 's' : '') + '.';
    if (priced.length) {
      var up = priced.filter(function (i) { return i.c >= 0; }).length;
      html += ' Today ' + up + ' ' + (up === 1 ? 'is' : 'are') + ' up and ' + (priced.length - up) + ' down.';
    }
    html += '</p>';
    if (priced.length > 1) {
      html += '<ul class="a-list"><li>Strongest: <b>' + esc(priced[0].n) + '</b> ' + pctHtml(priced[0].c) + '</li>' +
        '<li>Weakest: <b>' + esc(priced[priced.length - 1].n) + '</b> ' + pctHtml(priced[priced.length - 1].c) + '</li></ul>';
    }
    html += inNews.length
      ? '<p>In the news right now: ' + inNews.map(function (i) { return '<b>' + esc(i.n) + '</b>'; }).join(', ') + '. Your feed\'s <a href="feed.html#foryou">For you</a> tab has those stories.</p>'
      : '<p>None of them are in today\'s headlines yet.</p>';
    return { html: html, chips: priced.length ? ['Tell me about ' + priced[0].n, 'What\'s in the news?'] : ['What\'s in the news?'] };
  }

  function answerSymbol(i) {
    var news = posts().filter(function (p) { return p.ticker === i.t; });
    var on = watching().indexOf(i.t) > -1;
    var html = '<p><b>' + esc(i.n) + '</b> (' + esc(EXCH(i)) + ': ' + esc(i.t) + ') is a ' + KIND[i.k] + ' trading at <b>' + money(i) + '</b>, ' + pctHtml(i.c) + ' today.</p>';
    if (news.length) {
      var p = news[0];
      html += '<p>It\'s in ' + news.length + ' stor' + (news.length > 1 ? 'ies' : 'y') + ' in your feed. Latest, from ' + esc(p.source) + ' (' + ago(p.published) + '): ' +
        '<a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.headline) + '</a></p>';
    } else {
      html += '<p>There\'s nothing about it in today\'s headlines.</p>';
    }
    var context = {
      stock: 'Day-to-day moves in a share often follow company news, results and the mood of the wider market. Over time, profits and growth matter most.',
      etf: 'An ETF moves with the basket of investments it holds, so its daily change mostly reflects the market it tracks.',
      crypto: 'Crypto prices can swing sharply in a single day and trade around the clock, including weekends.',
      metal: 'Precious metal prices often respond to interest rates, the US dollar and how nervous investors feel.'
    }[i.k];
    if (context) html += '<p class="a-meta">' + context + '</p>';
    html += '<p class="a-acts"><button class="a-act" type="button" data-stock="' + esc(i.t) + '">View chart</button>' +
      '<button class="a-act" type="button" data-allo-watch="' + esc(i.t) + '">' + (on ? 'On your watchlist ✓' : '+ Add to watchlist') + '</button></p>';
    return { html: html, chips: ['What\'s in the news?', 'How are markets today?'] };
  }

  // ---------- The imported portfolio (js/portfolio.js) ----------
  function answerPortfolio(t) {
    var P = window.TA_PORTFOLIO;
    var s = P && P.compute();
    if (!s || !s.count) return null;
    var aud = function (n) { return (n < 0 ? '−' : '') + 'A$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var signed = function (n) { return '<b class="' + (n >= 0 ? 'up' : 'down') + '">' + (n >= 0 ? '+' : '−') + aud(Math.abs(n)) + '</b>'; };
    var checks = P.health(s) || [];
    var html;
    if (/diversif|concentrat|health|biggest|largest/i.test(t)) {
      html = '<p>Here\'s this morning\'s health check on your ' + s.count + ' holdings:</p><ul class="a-list">' +
        checks.map(function (c) { return '<li><b>' + (c.level === 'warn' ? 'Worth a look: ' : '') + { concentration: 'Concentration', diversification: 'Diversification', currency: 'Currency', risk: 'Risk mix' }[c.key] + '.</b> ' + esc(c.text) + '</li>'; }).join('') + '</ul>' +
        '<p class="a-meta">These are general observations about how your portfolio is spread, not advice on what to change.</p>';
    } else {
      html = '<p>Your portfolio is worth <b>' + aud(s.value) + '</b> across ' + s.count + ' holding' + (s.count === 1 ? '' : 's') + '. ' +
        (s.todayPct != null ? 'Today it\'s ' + signed(s.today) + ' (' + pctHtml(s.todayPct) + '). ' : '') +
        'Since you bought, it\'s ' + signed(s.ret) + (s.retPct != null ? ' (' + pctHtml(s.retPct) + ')' : '') + ' on a cost base of ' + aud(s.cost) + '.</p>';
      var top = s.holdings.slice(0, 3).map(function (h) {
        return '<li><b>' + esc(h.n) + '</b> ' + aud(h.value) + ' · ' + h.weight.toFixed(0) + '% of the total' + (h.c != null && h.k !== 'cash' ? ' · ' + pctHtml(h.c) + ' today' : '') + '</li>';
      }).join('');
      html += '<p>Your biggest holdings:</p><ul class="a-list">' + top + '</ul>';
      var warn = checks.filter(function (c) { return c.level === 'warn'; });
      if (warn.length) html += '<p class="a-meta">Health check: ' + esc(warn[0].text) + '</p>';
    }
    return { html: html, chips: ['Am I diversified?', 'What\'s in the news?', 'How are markets today?'] };
  }

  function answerStory(p) {
    var i = sym(p.ticker);
    var html = '<p><b>The gist</b> (' + esc(p.source) + ', ' + ago(p.published) + '): ' + esc(p.summary || p.headline) + '</p>';
    if (i) html += '<p>It\'s about <b>' + esc(i.n) + '</b> (' + esc(i.t) + '), now at ' + money(i) + ', ' + pctHtml(i.c) + ' today.</p>';
    else if (p.type === 'markets') html += '<p>This is a broader <b>' + esc(p.name.toLowerCase()) + '</b> story: it can move many investments at once rather than one company.</p>';
    else if (p.type === 'crypto') html += '<p>It\'s a <b>crypto market</b> story, so it may affect sentiment across coins rather than one in particular.</p>';
    var why = {
      stock: 'Why it can matter: company news like this can change what investors expect from future profits.',
      etf: 'Why it can matter: flows in and out of ETFs show where investors are putting their money.',
      crypto: 'Why it can matter: crypto reacts quickly to regulation, big holders and risk appetite.',
      metal: 'Why it can matter: metals often move on rates, the US dollar and global uncertainty.',
      markets: 'Why it can matter: rates, growth and policy news can move whole markets at once.'
    }[p.type];
    if (why) html += '<p class="a-meta">' + why + '</p>';
    html += '<p><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">Read the full story at ' + esc(p.source) + ' ↗</a></p>';
    return { html: html, chips: i ? ['Tell me about ' + i.n, 'How are markets today?'] : ['How are markets today?', 'What\'s in the news?'] };
  }

  function findSymbol(q) {
    var items = symbols(), best = null;
    items.forEach(function (i) {
      var tick = i.t.length >= 2 && new RegExp('(^|[^A-Za-z])' + i.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^A-Za-z])').test(q);
      // Short names that are also everyday words ("Seek", "Zip") only count when capitalised.
      var name = i.n.length >= 3 && new RegExp('\\b' + i.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', i.n.length >= 5 ? 'i' : '').test(q);
      if ((tick && i.t.length >= 3) || name) { if (!best || i.n.length > best.n.length) best = i; }
    });
    return best;
  }

  function ask(q) {
    var t = q.trim(), low = t.toLowerCase();
    if (!t) return null;

    if (/\b(should i|shall i|is it a good (time|idea|buy)|worth buying|good investment|price target|recommend|tips?\b|what (should|to) (i )?buy|best (stock|share|coin|etf)s? to)/i.test(t) || /\bwill .{1,40}\b(go up|rise|fall|crash|moon)\b/i.test(t)) {
      return {
        html: '<p>I can\'t tell you what to buy, sell or hold, or predict where a price will go. That would be personal financial advice, and I don\'t know your goals or situation.</p>' +
          '<p>What I can do: show you how something is trading, what\'s in the news about it, and explain the ideas behind it. For a personal recommendation, a licensed financial adviser is the right person to ask.</p>',
        chips: ['What is diversification?', 'How are markets today?']
      };
    }
    if (/\b(my portfolio|my holdings|portfolio|my shares|my investments|am i diversified|diversified|health check|concentrat|how am i doing|how much have i (made|lost)|my returns?|biggest holding|largest holding)/i.test(t)) {
      var mine = answerPortfolio(t);
      if (mine) return mine;
      return {
        html: '<p>I can\'t see a portfolio yet. Once you import your trades, I\'ll check it every morning: how concentrated it is, how it\'s spread across shares, ETFs, crypto, metals and cash, and how much is in A$ versus US$. I\'ll alert you if any single holding grows past 20%.</p>' +
          '<p><button class="a-act" type="button" data-allo-import>Import your portfolio</button></p>',
        chips: ['How\'s my watchlist?', 'What is diversification?']
      };
    }
    if (/\b(hi|hello|hey|g'?day|thanks|thank you|cheers)\b/i.test(low) && t.length < 30) {
      return { html: '<p>Hi. Ask me about today\'s markets, a company, coin or ETF, the latest news, your watchlist, or what an investing term means.</p>', chips: SUGGEST.start };
    }
    var defining = /^(what('?s| is| are| does)|explain|define|meaning of|how do(es)?)\b/i.test(t);
    var gloss = GLOSSARY.filter(function (g) { return g[0].test(t); })[0];
    if (gloss && defining) return { html: '<p>' + gloss[2] + '</p>', chips: ['What is diversification?', 'How are markets today?'] };
    if (/\bwatch ?list|watching|my (names|stocks)\b/i.test(t)) return answerWatchlist();
    var s = findSymbol(t);
    if (s) return answerSymbol(s);
    if (gloss) return { html: '<p>' + gloss[2] + '</p>', chips: ['How are markets today?', 'What\'s in the news?'] };
    if (/\bwhat moves the asx\b/i.test(t)) {
      return {
        html: '<p>The ASX 200 is weighted towards <b>banks</b> (CBA, Westpac, NAB, ANZ) and <b>miners</b> (BHP, Rio Tinto, Fortescue). So it often moves with interest-rate expectations, the RBA, iron ore prices and demand from China, as well as the lead from Wall Street overnight.</p>',
        chips: ['How are markets today?', 'What are interest rates?']
      };
    }
    if (/\b(news|headlines?|stories|story|happening|going on)\b/i.test(t)) return answerNews();
    if (/\b(markets?|today|asx|s&p|nasdaq|dow|stocks|shares|up or down|moving)\b/i.test(t)) return answerMarkets();
    return {
      html: '<p>I can\'t answer that one in this preview. Right now I know about today\'s markets, the news feed, 150+ popular US and ASX shares, ETFs, coins and metals, your watchlist, and common investing terms.</p>',
      chips: SUGGEST.after
    };
  }

  // ---------------------------------------------------------------- panel
  var CLOSE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var SEND_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  var dlg = document.createElement('dialog');
  dlg.className = 'd-dialog a-panel';
  dlg.id = 'allo';
  dlg.setAttribute('aria-labelledby', 'allo-title');
  dlg.innerHTML =
    '<div class="a-inner">' +
      '<div class="a-head">' +
        '<span class="allo-dot a-dot" aria-hidden="true">A</span>' +
        '<div><h2 id="allo-title">Allo</h2><p>Your AI market guide <span class="a-live">Online</span></p></div>' +
        '<button class="d-close" type="button" data-close aria-label="Close Allo">' + CLOSE_ICON + '</button>' +
      '</div>' +
      '<div class="a-msgs" id="allo-msgs" role="log" aria-live="polite"></div>' +
      '<div class="a-chips" id="allo-chips"></div>' +
      '<form class="a-form" id="allo-form" autocomplete="off">' +
        '<label class="sr-only" for="allo-input">Ask Allo</label>' +
        '<input class="input" id="allo-input" type="text" placeholder="Ask about a stock, the market or a term" maxlength="300">' +
        '<button class="btn btn-primary" type="submit" aria-label="Send">' + SEND_ICON + '</button>' +
      '</form>' +
      '<p class="a-note">General information only, not financial advice. Preview: Allo answers from The Allocation\'s live data and built-in explanations.</p>' +
    '</div>';
  document.body.appendChild(dlg);

  var msgs = $('#allo-msgs', dlg), chipsEl = $('#allo-chips', dlg), form = $('#allo-form', dlg), input = $('#allo-input', dlg);
  var started = false, busy = false;

  function scroll() { msgs.scrollTop = msgs.scrollHeight; }
  function add(who, html) {
    var el = document.createElement('div');
    el.className = 'a-msg ' + who;
    el.innerHTML = who === 'allo' ? '<span class="allo-dot" aria-hidden="true">A</span><div class="a-body">' + html + '</div>' : '<div class="a-body">' + html + '</div>';
    msgs.appendChild(el);
    scroll();
    return el;
  }
  function chips(list) {
    chipsEl.innerHTML = (list || []).slice(0, 4).map(function (c) {
      return '<button type="button" data-allo-chip="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('');
  }
  function reply(answer) {
    var thinking = add('allo', '<span class="a-dots" aria-label="Allo is thinking"><i></i><i></i><i></i></span>');
    busy = true;
    chips([]);
    setTimeout(function () {
      $('.a-body', thinking).innerHTML = answer.html;
      thinking.classList.add('in');
      busy = false;
      chips(answer.chips || SUGGEST.after);
      scroll();
    }, reduced ? 0 : 650 + Math.random() * 350);
  }
  function send(q) {
    q = (q || '').trim();
    if (!q || busy) return;
    add('me', esc(q));
    reply(ask(q));
  }
  function greet() {
    if (started) return;
    started = true;
    var name = '';
    try { name = sessionStorage.getItem('ta-name') || ''; } catch (e) {}
    add('allo', '<p>Hi' + (name ? ' ' + esc(name) : '') + ', I\'m Allo. Ask me how the markets are doing, about a company, coin or ETF, what\'s in the news, how your watchlist is going, or what an investing term means.</p>');
    chips(SUGGEST.start);
  }
  function open(q, answer) {
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    greet();
    if (answer) { add('me', esc(q)); reply(answer); }
    else if (q) send(q);
    setTimeout(function () { input.focus(); }, 50);
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); var q = input.value; input.value = ''; send(q); });
  dlg.addEventListener('click', function (e) {
    if (e.target === dlg) { dlg.close(); return; }
    if (e.target.closest('[data-close]')) { dlg.close(); return; }
    var chip = e.target.closest('[data-allo-chip]');
    if (chip) { send(chip.getAttribute('data-allo-chip')); return; }
    var w = e.target.closest('[data-allo-watch]');
    if (w && window.TA_WATCH) {
      var t = w.getAttribute('data-allo-watch');
      if (!window.TA_WATCH.has(t)) { window.TA_WATCH.toggle(t); w.textContent = 'On your watchlist ✓'; }
      return;
    }
    if (e.target.closest('[data-allo-import]')) {
      dlg.close();
      var imp = $('[data-open-import]');
      if (imp) imp.click(); else location.href = 'dashboard.html?import';
    }
  });

  // Anywhere on the page: suggestion buttons, the dashboard card's ask box, and "Ask Allo" on feed stories
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-allo-ask]');
    if (a) { e.preventDefault(); open(a.getAttribute('data-allo-ask')); return; }
    var s = e.target.closest && e.target.closest('[data-allo-post]');
    if (s) {
      var id = s.getAttribute('data-allo-post');
      var p = posts().filter(function (x) { return x.id === id; })[0];
      if (p) open('Explain this story: ' + p.headline, answerStory(p));
    }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest && e.target.closest('[data-allo-form]');
    if (!f) return;
    e.preventDefault();
    var field = $('input', f), q = field.value;
    field.value = '';
    open(q);
  });

  window.TA_ALLO = { open: open, ask: ask };
})();
