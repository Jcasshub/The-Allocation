#!/usr/bin/env python3
"""The Allocation — hourly data updater. Free sources only: no sign-ups, no keys.

Runs on GitHub Actions every hour (see .github/workflows/update-and-deploy.yml).
It reads the latest headlines and prices and rewrites two files the website reads:

  js/feed-data.js    window.TA_FEED     news feed posts
  js/market-data.js  window.TA_MARKETS  market overview prices
  js/symbols-data.js window.TA_SYMBOLS  everything searchable (shares, ETFs, coins, metals)
  data/history.json                     a year of daily closes per symbol, for the stock charts
                                        (refreshed once a day, loaded only when a chart opens)
                                       with its latest price, for search and watchlists

Sources
  News    Public RSS headlines from CNBC, ABC News (Business), Motley Fool Australia,
          CoinDesk and Cointelegraph. The feed shows each publisher's headline and short
          teaser and links out to the full story on their site.
  Prices  Yahoo Finance public chart data (indices, shares, ETFs, metals, AUD/USD)
          CoinGecko public API (crypto)

These free sources suit a personal, non-commercial project. Before charging
customers, move to news and price data licensed for commercial use.

Uses only the Python standard library, so there is nothing to install.
If a source fails, the script skips it and keeps the existing data; the site
keeps showing what it had.
"""
import datetime as dt
import email.utils
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.environ.get("TA_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED_JS = os.path.join(ROOT, "js", "feed-data.js")
MARKETS_JS = os.path.join(ROOT, "js", "market-data.js")
SYMBOLS_JS = os.path.join(ROOT, "js", "symbols-data.js")
HISTORY_JSON = os.path.join(ROOT, "data", "history.json")

USER_AGENT = "Mozilla/5.0 (compatible; news-reader/2.0)"
MAX_POSTS = 80           # posts kept in the feed
MAX_AGE_HOURS = 72       # older posts drop off
PER_SOURCE = 12          # newest items taken from each feed per run
MAX_PRICE_LOOKUPS = 260  # Yahoo lookups per run (one per symbol, ~1 minute), kept polite
HISTORY_EVERY_HOURS = 20  # price history is refreshed about once a day
HISTORY_DAILY_DAYS = 100  # the last ~3 months keep every day; older points are thinned to about weekly

# ---------------------------------------------------------------- sources

# "kind" is what a story counts as when nothing more specific is found in it.
FEEDS = [
    {"source": "CNBC", "kind": "markets", "url": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258"},
    {"source": "CNBC", "kind": "markets", "url": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114"},
    {"source": "ABC News", "kind": "markets", "url": "https://www.abc.net.au/news/feed/51892/rss.xml"},
    {"source": "Motley Fool Australia", "kind": "markets", "url": "https://www.fool.com.au/feed/"},
    {"source": "CoinDesk", "kind": "crypto", "url": "https://www.coindesk.com/arc/outboundfeeds/rss/"},
    {"source": "Cointelegraph", "kind": "crypto", "url": "https://cointelegraph.com/rss"},
]
CREDITS_NEWS = "Headlines from CNBC, ABC News, Motley Fool, CoinDesk and Cointelegraph"
CREDITS_MARKETS = "Prices from Yahoo Finance and CoinGecko"

# Market overview strip. "prefix" goes before the price; indices are points, so none.
MARKETS = [
    {"label": "S&P 500", "symbol": "^GSPC", "prefix": "", "note": "index"},
    {"label": "Nasdaq", "symbol": "^IXIC", "prefix": "", "note": "index"},
    {"label": "Dow Jones", "symbol": "^DJI", "prefix": "", "note": "index"},
    {"label": "ASX 200", "symbol": "^AXJO", "prefix": "", "note": "index"},
    {"label": "Gold", "symbol": "GC=F", "prefix": "$", "note": "US$ / oz"},
    {"label": "Silver", "symbol": "SI=F", "prefix": "$", "note": "US$ / oz"},
    {"label": "AUD/USD", "symbol": "AUDUSD=X", "prefix": "", "note": "US$ per A$", "dp": 4},
    {"label": "Bitcoin", "coin": "bitcoin", "prefix": "$", "note": "USD"},
    {"label": "Ether", "coin": "ethereum", "prefix": "$", "note": "USD"},
]

# ---------------------------------------------------------------- what a story is about

# Company names that mark a story as being about one share.
# (pattern, ticker shown, company name, Yahoo symbol). Matched in the headline, case-sensitive.
COMPANIES = [
    # United States
    (r"Apple", "AAPL", "Apple", "AAPL"), (r"Microsoft", "MSFT", "Microsoft", "MSFT"),
    (r"Nvidia|NVIDIA", "NVDA", "Nvidia", "NVDA"), (r"Amazon", "AMZN", "Amazon", "AMZN"),
    (r"Alphabet|Google", "GOOGL", "Alphabet", "GOOGL"), (r"Meta", "META", "Meta Platforms", "META"),
    (r"Tesla", "TSLA", "Tesla", "TSLA"), (r"Berkshire", "BRK.B", "Berkshire Hathaway", "BRK-B"),
    (r"JPMorgan|JP Morgan", "JPM", "JPMorgan Chase", "JPM"), (r"Netflix", "NFLX", "Netflix", "NFLX"),
    (r"Broadcom", "AVGO", "Broadcom", "AVGO"), (r"AMD", "AMD", "AMD", "AMD"), (r"Intel", "INTC", "Intel", "INTC"),
    (r"Oracle(?! of)", "ORCL", "Oracle", "ORCL"), (r"Salesforce", "CRM", "Salesforce", "CRM"),
    (r"Walmart", "WMT", "Walmart", "WMT"), (r"Costco", "COST", "Costco", "COST"), (r"Disney", "DIS", "Disney", "DIS"),
    (r"Boeing", "BA", "Boeing", "BA"), (r"Nike", "NKE", "Nike", "NKE"), (r"Coca-Cola", "KO", "Coca-Cola", "KO"),
    (r"PepsiCo|Pepsi", "PEP", "PepsiCo", "PEP"), (r"McDonald's|McDonald’s", "MCD", "McDonald's", "MCD"),
    (r"Mastercard", "MA", "Mastercard", "MA"), (r"Goldman Sachs|Goldman", "GS", "Goldman Sachs", "GS"),
    (r"Morgan Stanley", "MS", "Morgan Stanley", "MS"), (r"Bank of America", "BAC", "Bank of America", "BAC"),
    (r"Exxon|ExxonMobil", "XOM", "ExxonMobil", "XOM"), (r"Chevron", "CVX", "Chevron", "CVX"),
    (r"Pfizer", "PFE", "Pfizer", "PFE"), (r"Eli Lilly|Lilly", "LLY", "Eli Lilly", "LLY"),
    (r"Novo Nordisk", "NVO", "Novo Nordisk", "NVO"), (r"UnitedHealth", "UNH", "UnitedHealth", "UNH"),
    (r"Palantir", "PLTR", "Palantir", "PLTR"), (r"Uber", "UBER", "Uber", "UBER"), (r"Starbucks", "SBUX", "Starbucks", "SBUX"),
    (r"General Motors|GM", "GM", "General Motors", "GM"), (r"Ford", "F", "Ford", "F"), (r"Micron", "MU", "Micron", "MU"),
    (r"Qualcomm", "QCOM", "Qualcomm", "QCOM"), (r"Adobe", "ADBE", "Adobe", "ADBE"), (r"IBM", "IBM", "IBM", "IBM"),
    (r"Coinbase", "COIN", "Coinbase", "COIN"), (r"MicroStrategy", "MSTR", "Strategy", "MSTR"),
    (r"TSMC|Taiwan Semiconductor", "TSM", "TSMC", "TSM"), (r"Alibaba", "BABA", "Alibaba", "BABA"),
    (r"Shopify", "SHOP", "Shopify", "SHOP"), (r"Spotify", "SPOT", "Spotify", "SPOT"), (r"Airbnb", "ABNB", "Airbnb", "ABNB"),
    (r"PayPal", "PYPL", "PayPal", "PYPL"), (r"CrowdStrike", "CRWD", "CrowdStrike", "CRWD"), (r"Dell", "DELL", "Dell", "DELL"),
    # Australia (ASX)
    (r"BHP", "BHP", "BHP Group", "BHP.AX"), (r"Commonwealth Bank|CommBank|CBA", "CBA", "Commonwealth Bank", "CBA.AX"),
    (r"CSL", "CSL", "CSL", "CSL.AX"), (r"Westpac", "WBC", "Westpac", "WBC.AX"), (r"NAB", "NAB", "National Australia Bank", "NAB.AX"),
    (r"ANZ", "ANZ", "ANZ", "ANZ.AX"), (r"Macquarie", "MQG", "Macquarie Group", "MQG.AX"),
    (r"Wesfarmers", "WES", "Wesfarmers", "WES.AX"), (r"Woolworths", "WOW", "Woolworths", "WOW.AX"),
    (r"Coles", "COL", "Coles", "COL.AX"), (r"Fortescue", "FMG", "Fortescue", "FMG.AX"),
    (r"Rio Tinto", "RIO", "Rio Tinto", "RIO.AX"), (r"Telstra", "TLS", "Telstra", "TLS.AX"),
    (r"Woodside", "WDS", "Woodside Energy", "WDS.AX"), (r"Santos", "STO", "Santos", "STO.AX"),
    (r"Qantas", "QAN", "Qantas", "QAN.AX"), (r"WiseTech", "WTC", "WiseTech Global", "WTC.AX"),
    (r"Xero", "XRO", "Xero", "XRO.AX"), (r"Pilbara Minerals", "PLS", "Pilbara Minerals", "PLS.AX"),
    (r"Northern Star", "NST", "Northern Star", "NST.AX"), (r"Transurban", "TCL", "Transurban", "TCL.AX"),
    (r"Goodman Group", "GMG", "Goodman Group", "GMG.AX"), (r"Origin Energy", "ORG", "Origin Energy", "ORG.AX"),
    (r"Lynas", "LYC", "Lynas Rare Earths", "LYC.AX"), (r"Mineral Resources", "MIN", "Mineral Resources", "MIN.AX"),
    (r"JB Hi-Fi", "JBH", "JB Hi-Fi", "JBH.AX"), (r"Treasury Wine", "TWE", "Treasury Wine Estates", "TWE.AX"),
    (r"Aristocrat", "ALL", "Aristocrat Leisure", "ALL.AX"), (r"Computershare", "CPU", "Computershare", "CPU.AX"),
    (r"Medibank", "MPL", "Medibank", "MPL.AX"), (r"Suncorp", "SUN", "Suncorp", "SUN.AX"), (r"QBE", "QBE", "QBE Insurance", "QBE.AX"),
    (r"ResMed", "RMD", "ResMed", "RMD.AX"), (r"Lendlease", "LLC", "Lendlease", "LLC.AX"), (r"Zip", "ZIP", "Zip Co", "ZIP.AX"),
    (r"DroneShield", "DRO", "DroneShield", "DRO.AX"), (r"Pro Medicus", "PME", "Pro Medicus", "PME.AX"),
    (r"Brambles", "BXB", "Brambles", "BXB.AX"), (r"Cochlear", "COH", "Cochlear", "COH.AX"), (r"Ramsay", "RHC", "Ramsay Health Care", "RHC.AX"),
    (r"Sonic Healthcare", "SHL", "Sonic Healthcare", "SHL.AX"), (r"Mirvac", "MGR", "Mirvac", "MGR.AX"), (r"Stockland", "SGP", "Stockland", "SGP.AX"),
    (r"Scentre", "SCG", "Scentre Group", "SCG.AX"), (r"Evolution Mining", "EVN", "Evolution Mining", "EVN.AX"),
    (r"South32", "S32", "South32", "S32.AX"), (r"IGO", "IGO", "IGO", "IGO.AX"), (r"Liontown", "LTR", "Liontown Resources", "LTR.AX"),
    (r"Paladin", "PDN", "Paladin Energy", "PDN.AX"), (r"Bendigo", "BEN", "Bendigo and Adelaide Bank", "BEN.AX"),
    (r"Bank of Queensland", "BOQ", "Bank of Queensland", "BOQ.AX"), (r"Seek", "SEK", "Seek", "SEK.AX"), (r"CAR Group", "CAR", "CAR Group", "CAR.AX"),
    (r"Domino's|Domino’s", "DMP", "Domino's Pizza Enterprises", "DMP.AX"), (r"Flight Centre", "FLT", "Flight Centre", "FLT.AX"),
    (r"Temple & Webster", "TPW", "Temple & Webster", "TPW.AX"), (r"Breville", "BRG", "Breville", "BRG.AX"),
    (r"Orica", "ORI", "Orica", "ORI.AX"), (r"Amcor", "AMC", "Amcor", "AMC.AX"), (r"Iluka", "ILU", "Iluka Resources", "ILU.AX"),
    (r"Whitehaven", "WHC", "Whitehaven Coal", "WHC.AX"), (r"Life360", "360", "Life360", "360.AX"), (r"NextDC|NEXTDC", "NXT", "NextDC", "NXT.AX"),
    (r"Ampol", "ALD", "Ampol", "ALD.AX"), (r"a2 Milk", "A2M", "a2 Milk", "A2M.AX"), (r"Endeavour Group", "EDV", "Endeavour Group", "EDV.AX"),
    (r"AMP", "AMP", "AMP", "AMP.AX"), (r"Magellan", "MFG", "Magellan", "MFG.AX"), (r"HUB24", "HUB", "HUB24", "HUB.AX"),
    (r"Netwealth", "NWL", "Netwealth", "NWL.AX"), (r"Telix", "TLX", "Telix Pharmaceuticals", "TLX.AX"), (r"Mesoblast", "MSB", "Mesoblast", "MSB.AX"),
    (r"Newmont", "NEM", "Newmont", "NEM"),
]
COMPANY_RES = [(re.compile(r"\b(?:" + p + r")\b"), t, n, y) for p, t, n, y in COMPANIES]
COMPANY_NAMES = {t: n for _, t, n, _ in COMPANIES}

# "(ASX: BHP)", "(NASDAQ: NVDA)" style tags, common in Motley Fool headlines and teasers.
EXCHANGE_TAG = re.compile(r"\((ASX|NYSE|NASDAQ|Nasdaq|NYSEARCA|NYSE Arca|CBOE|Cboe)\s*:\s*([A-Z][A-Z0-9.\-]{0,5})\)")

# Coin names -> (ticker, name, CoinGecko id). Matched in the headline.
COINS = [
    (r"Bitcoin|BTC", "BTC", "Bitcoin", "bitcoin"), (r"Ether|Ethereum|ETH", "ETH", "Ether", "ethereum"),
    (r"Solana|SOL", "SOL", "Solana", "solana"), (r"XRP|Ripple", "XRP", "XRP", "ripple"),
    (r"Cardano", "ADA", "Cardano", "cardano"), (r"Dogecoin|DOGE", "DOGE", "Dogecoin", "dogecoin"),
    (r"BNB", "BNB", "BNB", "binancecoin"), (r"Polkadot", "DOT", "Polkadot", "polkadot"),
    (r"Avalanche|AVAX", "AVAX", "Avalanche", "avalanche-2"), (r"Litecoin", "LTC", "Litecoin", "litecoin"),
    (r"Chainlink", "LINK", "Chainlink", "chainlink"), (r"Tron|TRX", "TRX", "Tron", "tron"),
    (r"Toncoin|TON", "TON", "Toncoin", "the-open-network"), (r"Hyperliquid|HYPE", "HYPE", "Hyperliquid", "hyperliquid"),
    (r"Sui", "SUI", "Sui", "sui"),
]
COIN_RES = [(re.compile(r"\b(?:" + p + r")\b"), t, n, c) for p, t, n, c in COINS]
COIN_IDS = {t: c for _, t, _, c in COINS}

# Well-known ETFs (ticker -> name, Yahoo symbol)
ETFS = {
    "SPY": ("SPDR S&P 500 ETF", "SPY"), "VOO": ("Vanguard S&P 500 ETF", "VOO"), "IVV": ("iShares Core S&P 500 ETF", "IVV"),
    "QQQ": ("Invesco QQQ", "QQQ"), "VTI": ("Vanguard Total Stock Market ETF", "VTI"),
    "VAS": ("Vanguard Australian Shares ETF", "VAS.AX"), "VGS": ("Vanguard International Shares ETF", "VGS.AX"),
    "A200": ("Betashares Australia 200 ETF", "A200.AX"), "NDQ": ("Betashares Nasdaq 100 ETF", "NDQ.AX"),
    "IBIT": ("iShares Bitcoin Trust", "IBIT"), "GLD": ("SPDR Gold Shares", "GLD"),
}

METALS = [(re.compile(r"\bsilver\b", re.I), "XAG", "Silver", "SI=F"),
          (re.compile(r"\bplatinum\b", re.I), "XPT", "Platinum", "PL=F"),
          (re.compile(r"\bgold\b", re.I), "XAU", "Gold", "GC=F")]

# A general story only makes the feed if it is about money or markets.
FINANCE = re.compile(r"\b(shares?|stocks?|markets?|investors?|investing|invest|prices?|profits?|earnings|revenue|dividends?|"
                     r"banks?|banking|compan(y|ies)|billion|million|ASX|Wall Street|Nasdaq|S&P|Dow|economy|IPO|listing|valuation|"
                     r"funds?|merger|acquisition|takeover|CEO|tariffs?|bonds?|super|superannuation|property|housing)\b|\$\d", re.I)


def symbol_universe():
    """Everything people can search for and watch: (ticker, name, kind, exchange, quote symbol or coin id)."""
    out, seen = [], set()
    for _, t, n, q in COMPANIES:
        if t in seen:
            continue
        seen.add(t)
        out.append((t, n, "stock", "ASX" if q.endswith(".AX") else "US", q))
    for t, (n, q) in ETFS.items():
        out.append((t, n, "etf", "ASX" if q.endswith(".AX") else "US", q))
    for _, t, n, cid in COINS:
        out.append((t, n, "crypto", "Crypto", cid))
    for _, t, n, q in METALS:
        out.append((t, n, "metal", "Metal", q))
    return out


# Broad topics for stories that aren't about one holding.
TOPICS = [
    (re.compile(r"\b(rate cuts?|rate hikes?|interest rates?|inflation|CPI|Fed|Federal Reserve|RBA|Reserve Bank|central bank|bond yields?|Treasury yields?)\b", re.I), "RATES", "Rates"),
    (re.compile(r"\b(oil|crude|OPEC|Brent|natural gas|LNG)\b", re.I), "OIL", "Energy"),
    (re.compile(r"\b(dollar|currency|currencies|yen|euro|forex)\b", re.I), "FX", "Currencies"),
    (re.compile(r"\b(GDP|economy|economic|jobs|unemployment|payrolls|recession|tariffs?|trade war)\b", re.I), "ECON", "Economy"),
]

HEADER = """// The Allocation — {what}.
// Written automatically every hour by scripts/update_data.py (GitHub Actions).
// Do not edit by hand: changes are overwritten on the next run.
"""


def log(msg):
    print(msg, flush=True)


def now_utc():
    return dt.datetime.now(dt.timezone.utc)


def iso(t):
    return t.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_time(s):
    if not s:
        return None
    s = s.strip()
    try:
        t = email.utils.parsedate_to_datetime(s)          # RSS: "Wed, 02 Dec 2026 07:04:12 +0000"
    except (TypeError, ValueError):
        try:
            t = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)


def fetch(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def get_json(url, timeout=15):
    return json.loads(fetch(url, timeout).decode("utf-8"))


def read_js(path, var):
    """Read an existing data file. Returns None for the sample files or anything unreadable."""
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except OSError:
        return None
    m = re.search(r"window\." + var + r"\s*=\s*(\{.*\})\s*;?\s*$", text, re.S)
    if not m:
        return None
    try:
        data = json.loads(m.group(1))
    except ValueError:
        return None
    return None if data.get("sample") else data


def write_js(path, var, what, data):
    body = HEADER.format(what=what) + "window." + var + " = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n"
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(body)
    os.replace(tmp, path)


def clean(text, limit):
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    text = re.sub(r"The post .* appeared first on .*$", "", text, flags=re.S)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0]
    return cut.rstrip(",.;:") + "…"


# ---------------------------------------------------------------- news

def read_feed(feed):
    """Return [{title, summary, url, published}] from one RSS feed, newest first."""
    try:
        root = ET.fromstring(fetch(feed["url"]))
    except (urllib.error.URLError, TimeoutError, ET.ParseError, ValueError) as e:
        log("%s feed failed: %s" % (feed["source"], e))
        return []
    items = []
    for it in root.iter("item"):
        title = clean(it.findtext("title"), 160)
        link = (it.findtext("link") or "").strip()
        if not title or not link.startswith("http"):
            continue
        link = re.sub(r"[?&]utm_[^&]+", "", link).rstrip("?&")
        items.append({
            "title": title,
            "summary": clean(it.findtext("description"), 280),
            "url": link,
            "published": parse_time(it.findtext("pubDate")),
        })
    items.sort(key=lambda a: a["published"] or dt.datetime.min.replace(tzinfo=dt.timezone.utc), reverse=True)
    log("%s: %d items" % (feed["source"], len(items)))
    return items[:PER_SOURCE]


def first_match(text, patterns):
    """Data for the earliest match in text among (regex, *data) patterns."""
    best = None
    for rx, *data in patterns:
        m = rx.search(text)
        if m and (best is None or m.start() < best[0]):
            best = (m.start(), data)
    return best[1] if best else None


def classify(feed, a):
    """Work out what a story is about: (type, ticker, name, quote symbol, tags)."""
    title, both = a["title"], a["title"] + " " + a["summary"]

    tag = EXCHANGE_TAG.search(both)
    if tag:
        exch, code = tag.group(1).upper(), tag.group(2)
        if code in ETFS:
            return "etf", code, ETFS[code][0], ETFS[code][1], [code, "ETFs"]
        quote = code + ".AX" if exch == "ASX" else code.replace(".", "-")
        return "stock", code, COMPANY_NAMES.get(code, code), quote, [code, exch]

    coin = first_match(title, COIN_RES)
    if coin:
        t, n, _ = coin
        return "crypto", t, n, None, [t, "Crypto"]
    if feed["kind"] == "crypto":
        # Crypto sites also cover companies (Nvidia, Coinbase...): file those under the share.
        company = first_match(title, COMPANY_RES)
        if company:
            t, n, q = company
            return "stock", t, n, q, [t, "Crypto"]
        return "crypto", "CRYPTO", "Crypto market", None, ["Crypto"]

    if re.search(r"\bETFs?\b", title):
        code = next((c for c in ETFS if re.search(r"\b" + c + r"\b", title)), None)
        if code:
            return "etf", code, ETFS[code][0], ETFS[code][1], [code, "ETFs"]
        return "etf", "ETFs", "ETFs", None, ["ETFs"]

    metal = first_match(title, METALS)
    if metal:
        t, n, q = metal
        return "metal", t, n, q, [n, "Metals"]

    company = first_match(title, COMPANY_RES)
    if company:
        t, n, q = company
        return "stock", t, n, q, [t]

    topic = next(((t, n) for rx, t, n in TOPICS if rx.search(both)), None)   # first topic in list order wins
    if topic:
        t, n = topic
        return "markets", t, n, None, [n, "Markets"]
    if not FINANCE.search(both):
        return None                      # general news (sport, entertainment...): leave it out
    return "markets", "MKTS", "Markets", None, ["Markets"]


def to_post(feed, a, fetched_at):
    what = classify(feed, a)
    if not what:
        return None
    ptype, ticker, name, quote, tags = what
    return {
        "id": a["url"],
        "type": ptype,
        "ticker": ticker[:12],
        "name": clean(name, 60),
        "change": None,
        "headline": a["title"],
        "summary": a["summary"],
        "source": feed["source"],
        "url": a["url"],
        "published": iso(a["published"] or fetched_at),
        "tags": tags[:3],
        "quote": quote,
    }


# ---------------------------------------------------------------- prices

def yahoo_quote(symbol):
    url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol) + "?range=1d&interval=1d"
    try:
        meta = get_json(url)["chart"]["result"][0]["meta"]
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, IndexError, TypeError) as e:
        log("Yahoo %s failed: %s" % (symbol, e))
        return None
    price = meta.get("regularMarketPrice")
    if not price:
        return None
    pct = meta.get("regularMarketChangePercent")
    prev = meta.get("chartPreviousClose") or meta.get("previousClose")
    if pct is None and prev:
        pct = (float(price) / float(prev) - 1) * 100
    out = {"price": float(price), "change": None if pct is None else round(float(pct), 2)}
    for key, field in (("h", "regularMarketDayHigh"), ("l", "regularMarketDayLow"), ("v", "regularMarketVolume"),
                       ("yh", "fiftyTwoWeekHigh"), ("yl", "fiftyTwoWeekLow")):
        if meta.get(field) is not None:
            out[key] = float(meta[field])
    return out


def coingecko_prices(ids):
    ids = sorted(set(i for i in ids if i))
    if not ids:
        return {}
    url = "https://api.coingecko.com/api/v3/simple/price?" + urllib.parse.urlencode(
        {"ids": ",".join(ids), "vs_currencies": "usd", "include_24hr_change": "true",
         "include_24hr_vol": "true", "include_market_cap": "true"})
    try:
        data = get_json(url)
    except (urllib.error.URLError, TimeoutError, ValueError) as e:
        log("CoinGecko failed: %s" % e)
        return {}
    out = {}
    for cid, v in data.items():
        if isinstance(v, dict) and v.get("usd") is not None:
            ch = v.get("usd_24h_change")
            out[cid] = {"price": float(v["usd"]), "change": None if ch is None else round(float(ch), 2)}
            if v.get("usd_24h_vol"):
                out[cid]["v"] = float(v["usd_24h_vol"])
            if v.get("usd_market_cap"):
                out[cid]["mc"] = float(v["usd_market_cap"])
    return out


# ---------------------------------------------------------------- price history (charts)

def sig(x):
    """Round a price to 5 significant figures: plenty for a chart, and keeps the file small."""
    return float("%.5g" % x)


def chart_points(r):
    """(day, close) pairs from one Yahoo chart result, dated in the exchange's own time zone."""
    off = (r.get("meta") or {}).get("gmtoffset") or 0
    closes = r["indicators"]["quote"][0].get("close") or []
    return [((ts + off) // 86400, float(c)) for ts, c in zip(r.get("timestamp") or [], closes) if c is not None]


def yahoo_history(symbol):
    url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol) + "?range=1y&interval=1d"
    return chart_points(get_json(url)["chart"]["result"][0])


def yahoo_history_batch(symbols):
    """A year of daily closes for up to 20 symbols in one request."""
    url = ("https://query1.finance.yahoo.com/v7/finance/spark?" +
           urllib.parse.urlencode({"symbols": ",".join(symbols), "range": "1y", "interval": "1d"}))
    out = {}
    for r in get_json(url, timeout=30).get("spark", {}).get("result") or []:
        try:
            out[r["symbol"]] = chart_points(r["response"][0])
        except (KeyError, IndexError, TypeError):
            pass
    return out


def coingecko_history(cid):
    url = ("https://api.coingecko.com/api/v3/coins/" + urllib.parse.quote(cid) +
           "/market_chart?vs_currency=usd&days=365&interval=daily")
    for attempt in (1, 2):
        try:
            data = get_json(url)
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 2:
                raise
            time.sleep(40)                          # free tier rate limit: wait, then try once more
    return [(int(ms // 1000) // 86400, float(p)) for ms, p in data.get("prices", []) if p is not None]


# Yahoo symbols for coins whose symbol isn't simply TICKER-USD (Toncoin isn't on Yahoo: CoinGecko is used)
YAHOO_COINS = {"HYPE": "HYPE32196-USD", "SUI": "SUI20947-USD", "TON": "TON11419-USD"}

B36 = "0123456789abcdefghijklmnopqrstuvwxyz"


def pack_history(points):
    """Compact form: first day (days since 1970), gaps between days as base-36 characters, and closes."""
    by_day = {}
    for d, c in points:
        by_day[d] = c                               # one close per day; the latest wins
    days = sorted(by_day)
    if len(days) < 5:
        return None
    hi, lo = max(by_day.values()), min(by_day.values())
    cut = days[-1] - HISTORY_DAILY_DAYS
    older = [d for d in days if d < cut]
    keep = older[::5] + [d for d in days if d >= cut]
    gaps = [b - a for a, b in zip(keep, keep[1:])]
    while gaps and max(gaps) > 35:                  # a long trading halt: keep only the part after it
        i = max(i for i, g in enumerate(gaps) if g > 35)
        keep, gaps = keep[i + 1:], gaps[i + 1:]
    if len(keep) < 5:
        return None
    return {"d0": keep[0], "dd": "".join(B36[g] for g in gaps), "c": [sig(by_day[d]) for d in keep],
            "hi": sig(hi), "lo": sig(lo)}


def update_history(universe, started):
    old = None
    try:
        with open(HISTORY_JSON, encoding="utf-8") as fh:
            old = json.load(fh)
    except (OSError, ValueError):
        pass
    last = parse_time(old.get("updated")) if old else None
    if last and started - last < dt.timedelta(hours=HISTORY_EVERY_HOURS) and not os.environ.get("TA_HISTORY"):
        log("Price history is fresh (from %s); not refetched." % old.get("updated"))
        return False
    old_items = (old or {}).get("items", {})
    errors = (urllib.error.URLError, TimeoutError, ValueError, KeyError, IndexError, TypeError)
    ysym = {t: (YAHOO_COINS.get(t, t + "-USD") if kind == "crypto" else q) for t, _, kind, _, q in universe}

    # Most symbols: 20 at a time (about 8 requests in all)
    wanted = list(dict.fromkeys(ysym.values()))
    got = {}
    for i in range(0, len(wanted), 20):
        try:
            got.update(yahoo_history_batch(wanted[i:i + 20]))
        except errors as e:
            log("History batch %d failed: %s" % (i // 20 + 1, e))
        time.sleep(1)

    items = {}
    for t, _, kind, _, q in universe:
        packed = pack_history(got.get(ysym[t]) or [])
        if not packed:                              # missed by the batch: try on its own
            try:
                packed = pack_history(yahoo_history(ysym[t]))
            except errors as e:
                log("History %s failed: %s" % (t, e))
            time.sleep(0.3)
        if not packed and kind == "crypto":         # coins Yahoo lacks: CoinGecko (rate limited, so used sparingly)
            try:
                packed = pack_history(coingecko_history(q))
            except errors as e:
                log("History %s (CoinGecko) failed: %s" % (t, e))
            time.sleep(3)
        if packed:
            items[t] = packed
        elif t in old_items:
            items[t] = old_items[t]                 # keep yesterday's chart rather than none
    if len(items) < len(universe) // 2:
        log("History: only %d of %d fetched; keeping the old file." % (len(items), len(universe)))
        return False
    os.makedirs(os.path.dirname(HISTORY_JSON), exist_ok=True)
    with open(HISTORY_JSON, "w", encoding="utf-8") as fh:
        json.dump({"updated": iso(started), "credits": CREDITS_MARKETS, "items": items}, fh, separators=(",", ":"))
        fh.write("\n")
    log("History written: %d symbols" % len(items))
    return True


# ---------------------------------------------------------------- main

def main():
    started = now_utc()

    # ---- news feed: keep recent posts from earlier runs, add new ones
    old_feed = read_js(FEED_JS, "TA_FEED") or {"posts": []}
    posts = {p["id"]: p for p in old_feed.get("posts", []) if p.get("id")}
    seen_titles = {p["headline"].lower() for p in posts.values()}
    new = 0
    for feed in FEEDS:
        for a in read_feed(feed):
            if a["url"] in posts or a["title"].lower() in seen_titles:
                continue
            p = to_post(feed, a, started)
            if not p:
                continue
            posts[p["id"]] = p
            seen_titles.add(p["headline"].lower())
            new += 1
    log("New stories: %d" % new)

    cutoff = started - dt.timedelta(hours=MAX_AGE_HOURS)
    feed = [p for p in posts.values() if (parse_time(p.get("published")) or started) >= cutoff]
    feed.sort(key=lambda p: p.get("published", ""), reverse=True)
    feed = feed[:MAX_POSTS]

    # ---- prices: market overview first, then the holdings the feed mentions
    wanted = [m["symbol"] for m in MARKETS if m.get("symbol")]
    wanted += [p["quote"] for p in feed if p.get("quote")]
    universe = symbol_universe()
    wanted += [q for _, _, kind, _, q in universe if kind != "crypto"]
    lookups = list(dict.fromkeys(wanted))[:MAX_PRICE_LOOKUPS]
    quotes = {}
    for s in lookups:
        q = yahoo_quote(s)
        if q:
            quotes[s] = q
        time.sleep(0.3)
    log("Yahoo prices: %d of %d" % (len(quotes), len(lookups)))

    coin_ids = [m["coin"] for m in MARKETS if m.get("coin")]
    coin_ids += [COIN_IDS.get(p["ticker"]) for p in feed if p["type"] == "crypto"]
    coin_ids += [cid for _, _, kind, _, cid in universe if kind == "crypto"]
    coins = coingecko_prices(coin_ids)
    log("CoinGecko prices: %d" % len(coins))

    for p in feed:
        q = coins.get(COIN_IDS.get(p["ticker"])) if p["type"] == "crypto" else quotes.get(p.get("quote"))
        if q:
            p["change"] = q["change"]

    changed = False
    if feed:
        write_js(FEED_JS, "TA_FEED", "news feed data", {
            "updated": iso(started), "sample": False, "credits": CREDITS_NEWS, "posts": feed,
        })
        log("Feed written: %d posts" % len(feed))
        changed = True

    items = []
    for m in MARKETS:
        q = quotes.get(m["symbol"]) if m.get("symbol") else coins.get(m.get("coin"))
        if q:
            item = {"label": m["label"], "price": round(q["price"], m.get("dp", 2)), "change": q["change"],
                    "prefix": m["prefix"], "note": m["note"]}
            if "dp" in m:
                item["dp"] = m["dp"]
            items.append(item)
    if items:
        write_js(MARKETS_JS, "TA_MARKETS", "market overview data", {
            "updated": iso(started), "sample": False, "credits": CREDITS_MARKETS, "items": items,
        })
        log("Markets written: %d items" % len(items))
        changed = True

    symbols = []
    for t, n, kind, exch, q in universe:
        quote = coins.get(q) if kind == "crypto" else quotes.get(q)
        item = {"t": t, "n": n, "k": kind, "x": exch, "cur": "A$" if exch == "ASX" else "US$"}
        if quote:
            item["p"] = round(quote["price"], 4 if quote["price"] < 1 else 2)
            item["c"] = quote["change"]
            for key in ("h", "l", "yh", "yl"):
                if key in quote:
                    item[key] = sig(quote[key])
            for key in ("v", "mc"):
                if quote.get(key):
                    item[key] = int(quote[key])
        symbols.append(item)
    if any("p" in i for i in symbols):
        write_js(SYMBOLS_JS, "TA_SYMBOLS", "searchable symbols with latest prices", {
            "updated": iso(started), "sample": False, "credits": CREDITS_MARKETS, "items": symbols,
        })
        log("Symbols written: %d (%d priced)" % (len(symbols), sum(1 for i in symbols if "p" in i)))
        changed = True

    if update_history(universe, started):
        changed = True

    if not changed:
        log("Nothing new written; the site keeps its current data.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
