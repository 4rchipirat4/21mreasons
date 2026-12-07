import { useState, useEffect, useCallback, useRef, createContext, useContext } from "react";
import WorkWithUs from "./WorkWithUs.jsx";

const O  = "#F7931A";
const BK = "#000000";
const D1 = "#0A0A0A";
const D2 = "#111111";
const D3 = "#1A1A1A";
const G0 = "#2A2A2A";
const G1 = "#444444";
const G2 = "#666666";
const G3 = "#8A8A8A";
const G4 = "#B0B0B0";
const W2 = "#E8E8E8";
const W  = "#FFFFFF";
const E  = "#00E5FF";

/* ─── SPLASH SCREEN ─── */
function SplashScreen({ onComplete }) {
  const videoRef = useRef(null);
  const [fadeOut, setFadeOut] = useState(false);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    
    const handleEnd = () => {
      setFadeOut(true);
      setTimeout(onComplete, 1200);
    };

    vid.addEventListener("ended", handleEnd);
    vid.play().catch(() => {
      // Autoplay blocked — skip splash after 2s
      setTimeout(() => { setFadeOut(true); setTimeout(onComplete, 1200); }, 2000);
    });

    return () => vid.removeEventListener("ended", handleEnd);
  }, [onComplete]);

  return (
    <div
      onClick={() => { setFadeOut(true); setTimeout(onComplete, 800); }}
      style={{
        position: "fixed", inset: 0, zIndex: 9999, background: BK,
        display: "flex", alignItems: "center", justifyContent: "center",
        opacity: fadeOut ? 0 : 1,
        transition: "opacity 1.2s ease",
        cursor: "pointer",
      }}
    >
      <video
        ref={videoRef}
        src="/intro.mp4"
        muted
        playsInline
        preload="auto"
        style={{
          maxWidth: "100%", maxHeight: "100vh",
          objectFit: "contain", display: "block",
        }}
      />
      <div style={{
        position: "absolute", bottom: 30, left: 0, right: 0, textAlign: "center",
        fontSize: 11, color: G2, fontFamily: "'JetBrains Mono', monospace",
        letterSpacing: "0.1em", opacity: fadeOut ? 0 : 0.6,
        transition: "opacity 0.5s ease",
      }}>
        TAP TO SKIP
      </div>
    </div>
  );
}

function shouldSkipSplash() {
  try {
    const loc = window.location.search + window.location.hash;
    return /(?:[?&]page=work\b|#work\b)/i.test(loc);
  } catch (e) {
    return false;
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(() => !shouldSkipSplash());

  if (showSplash) {
    return <SplashScreen onComplete={() => setShowSplash(false)} />;
  }
  return <MainPortal />;
}

/* ─── LIVE BTC PRICE ───
   Free, keyless, CORS-enabled sources tried in order. Each returns { price, change24h|null }.
   Refreshes every 60s while the tab is visible; keeps the last good price (and caches it
   in localStorage) if every source fails, so the header never shows a fake number. */
const BTC_SOURCES = [
  {
    name: "Coinbase",
    url: "https://api.exchange.coinbase.com/products/BTC-USD/stats",
    parse: (j) => {
      const last = parseFloat(j.last), open = parseFloat(j.open);
      return { price: last, change24h: open > 0 ? ((last - open) / open) * 100 : null };
    },
  },
  {
    name: "CoinGecko",
    url: "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true",
    parse: (j) => ({ price: Number(j?.bitcoin?.usd), change24h: Number.isFinite(j?.bitcoin?.usd_24h_change) ? j.bitcoin.usd_24h_change : null }),
  },
  {
    name: "Kraken",
    url: "https://api.kraken.com/0/public/Ticker?pair=XBTUSD",
    parse: (j) => {
      const t = j?.result && Object.values(j.result)[0];
      return { price: parseFloat(t?.c?.[0]), change24h: null };
    },
  },
  {
    name: "mempool.space",
    url: "https://mempool.space/api/v1/prices",
    parse: (j) => ({ price: Number(j?.USD), change24h: null }),
  },
];
const BTC_REFRESH_MS = 60000;
const BTC_CACHE_KEY = "21m_btc_last";

async function fetchWithTimeout(url, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

async function fetchBTCPrice() {
  for (const src of BTC_SOURCES) {
    try {
      const j = await fetchWithTimeout(src.url);
      const { price, change24h } = src.parse(j);
      if (Number.isFinite(price) && price > 1000 && price < 10000000) {
        return { price, change24h: Number.isFinite(change24h) ? change24h : null, source: src.name, at: Date.now() };
      }
    } catch (e) { /* try next source */ }
  }
  throw new Error("All BTC price sources failed");
}

function readCachedBTC() {
  try {
    const c = JSON.parse(localStorage.getItem(BTC_CACHE_KEY) || "null");
    if (c && Number.isFinite(c.price)) return c;
  } catch (e) { /* ignore */ }
  return null;
}

const useBTC = () => {
  const cached = useRef(readCachedBTC());
  const [state, setState] = useState(() => ({
    price: cached.current ? cached.current.price : null,
    prev: cached.current ? cached.current.price : null,
    change24h: cached.current ? cached.current.change24h : null,
    source: cached.current ? cached.current.source : null,
    at: cached.current ? cached.current.at : null,
    status: "loading", // loading | live | stale
  }));

  useEffect(() => {
    let alive = true;
    let timer = null;
    const load = async () => {
      try {
        const d = await fetchBTCPrice();
        if (!alive) return;
        setState((s) => ({ ...d, prev: s.price ?? d.price, status: "live" }));
        try { localStorage.setItem(BTC_CACHE_KEY, JSON.stringify(d)); } catch (e) { /* ignore */ }
      } catch (e) {
        if (!alive) return;
        setState((s) => ({ ...s, status: "stale" }));
      }
    };
    const start = () => { if (!timer) { load(); timer = setInterval(load, BTC_REFRESH_MS); } };
    const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
    const onVis = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; stop(); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  return state;
};

const BTCContext = createContext({ price: null, prev: null, change24h: null, status: "loading" });

function PriceDisplay({ btc, size, labelSize }) {
  const { price, prev, change24h, status, source, at } = btc;
  const up = price != null && prev != null ? price >= prev : true;
  const fmt = (v) => "$" + v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const title = price == null
    ? (status === "stale" ? "Live price unavailable right now" : "Loading live price…")
    : `${status === "stale" ? "Last known price (live feed unavailable)" : "Live price"}${source ? " via " + source : ""}${at ? " · updated " + new Date(at).toLocaleTimeString() : ""}`;
  return (
    <div title={title} style={{ fontFamily: "var(--mono)", fontSize: size, fontWeight: 800, color: price == null ? G3 : up ? E : O, transition: "color 0.3s", letterSpacing: "-0.5px", display: "flex", alignItems: "baseline", gap: 6, whiteSpace: "nowrap" }}>
      <span>{price == null ? (status === "stale" ? "—" : "…") : fmt(price)}</span>
      {change24h != null && price != null && (
        <span style={{ fontSize: labelSize + 1, fontWeight: 700, color: change24h >= 0 ? "#00CC66" : "#FF4444" }}>
          {change24h >= 0 ? "▲" : "▼"} {Math.abs(change24h).toFixed(2)}%
        </span>
      )}
      <span style={{ fontSize: labelSize, color: G3, fontWeight: 400 }}>
        BTC/USD{status === "stale" && price != null ? " · DELAYED" : ""}
      </span>
    </div>
  );
}

function LiveDot({ status, size, font }) {
  const col = status === "live" ? "#00CC66" : status === "stale" ? "#FF4444" : G2;
  const label = status === "live" ? "LIVE" : status === "stale" ? "OFFLINE" : "CONNECTING";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: 6 }}>
      <div style={{ width: size, height: size, borderRadius: "50%", background: col }} />
      <span style={{ fontSize: font, color: G3, fontFamily: "var(--mono)" }}>{label}</span>
    </div>
  );
}

const SCHEMES = [
  { bg: O, heading: BK, body: G0, tag: "rgba(0,0,0,0.22)", tagText: BK, meta: G1, dots: BK, dotsOff: "rgba(0,0,0,0.18)" },
  { bg: BK, heading: O, body: G4, tag: "rgba(247,147,26,0.12)", tagText: O, meta: G2, dots: O, dotsOff: "rgba(255,255,255,0.1)" },
  { bg: "#B85F00", heading: W, body: "rgba(255,255,255,0.82)", tag: "rgba(0,0,0,0.2)", tagText: W, meta: "rgba(255,255,255,0.55)", dots: W, dotsOff: "rgba(255,255,255,0.22)" },
  { bg: G0, heading: O, body: G4, tag: "rgba(247,147,26,0.1)", tagText: O, meta: G3, dots: O, dotsOff: "rgba(255,255,255,0.08)" },
];

const POSTS = [
  { tag: "REASON #1", headline: "BITCOIN IS SOVEREIGN. IT ISN'T CONTROLLED BY ANY GOVERNMENT OR CENTRAL AUTHORITY", body: "No state or institution can influence, print more of, or change the policy of Bitcoin." },
  { tag: "REASON #2", headline: "BTC HAS A CAP OF 21M COINS WHICH MAKES IT THE FIRST EVER AND ONLY TRULY SCARCE ASSET", body: "Every other commodity on the planet has an unfixed supply. Gold, silver, oil — all can be mined or extracted in greater quantities. Bitcoin cannot." },
  { tag: "REASON #3", headline: "BITCOIN IS BORDERLESS WEALTH ACCESSIBLE BY YOU AND ONLY YOU WHEREVER YOU ARE IN THE WORLD", body: "Bitcoin has given refugees around the world the ability to retain their wealth and ensure financial sovereignty across any border." },
  { tag: "REASON #4", headline: "EVERY TRANSACTION IS IMMUTABLE AND CANNOT BE STOPPED, CHANGED, OR REVERSED BY ANYONE", body: "Nobody can change the ledger, stop or withhold the funds. Once confirmed, it is final." },
  { tag: "REASON #5", headline: "LIKE GOLD, BITCOIN IS SEEN BY BLACKROCK AND OTHERS AS A WAY TO PRESERVE WEALTH AND PROTECT AGAINST INFLATION", body: "'Bitcoin is digital gold' — Larry Fink (BlackRock). Institutional validation of Bitcoin as a store of value continues to accelerate." },
  { tag: "REASON #6", headline: "BITCOIN IS A HEDGE AGAINST INFLATION, FISCAL IRRESPONSIBILITY AND CURRENCY DEBASEMENT", body: "USD is the strongest currency in the world and has lost 40% of its purchasing power in 20 years. Every fiat currency trends toward zero." },
  { tag: "REASON #7", headline: "BITCOIN IS ONE OF THE 20 LARGEST ASSETS ON EARTH — IN THE SAME LEAGUE AS WALMART, BERKSHIRE HATHAWAY AND SAMSUNG", body: "A ~$1 trillion asset built in under 18 years, with no company, no CEO and no marketing budget. Only gold, silver and a handful of mega-cap companies are bigger." },
  { tag: "REASON #8", headline: "THE BITCOIN ETF IS THE MOST SUCCESSFUL IN HISTORY — 20X FASTER THAN GOLD ETFS", body: "Despite gold ETFs being available for 20+ years, Bitcoin ETF took only weeks to surpass expectations. Fastest growing ETF product ever launched." },
  { tag: "REASON #9", headline: "BITCOIN STILL REPRESENTS WELL UNDER 1% OF GLOBAL ASSETS AND ITS SUPERIOR QUALITIES WILL CAPTURE EVEN MORE IN THE NEXT DECADES", body: "Bitcoin has arrived as a globally recognised asset with superior properties: scarcity, portability, divisibility, verifiability, and censorship resistance." },
  { tag: "REASON #10", headline: "BITCOIN IS AN UNHACKABLE BANK ACCOUNT THAT ANYONE IN THE WORLD CAN USE — NO PERMISSION, NO ACCOUNT FEES", body: "'You can't crack that at all.' The government can't get in. Everyone is walking around with a Swiss bank account in their pocket." },
  { tag: "REASON #11", headline: "TOTAL GLOBAL ASSET VALUE TREBLES EVERY 10 YEARS — $8.1 QUADRILLION (2045) BTC @ 20% OF TGA = $81M/BTC", body: "Even if total global assets is only $4 quadrillion by 2045 and BTC only 2.5% (alongside gold), the price per Bitcoin would exceed $1M." },
  { tag: "REASON #12", headline: "BITCOIN IS A COMPLETELY INDEPENDENT MONETARY SYSTEM — UNHACKABLE, UNSEIZABLE, UNCONTROLLABLE", body: "Nobody can gain access. No government can seize funds or shut down your bank account. True financial independence for every individual." },
  { tag: "REASON #13", headline: "BITCOIN DOES NOT NEED THE INTERNET AND WOULD REMAIN FUNCTIONAL IN AN ENERGY OR INTERNET BLACKOUT", body: "The network can be broadcast over radiowave, mesh network, shortwave, ham radio, or SMS text. It is resilient by design." },
  { tag: "REASON #14", headline: "NO HACKER HAS EVER STOLEN BITCOIN FUNDS DESPITE THERE BEING A TRILLION-DOLLAR BOUNTY FOR DOING SO", body: "Governments, intelligence agencies and hackers from around the world have had since 2009 to try. The protocol remains unbroken. (Exchanges and careless custodians get hacked — Bitcoin itself never has.)" },
  { tag: "REASON #15", headline: "VANGUARD U-TURN: AFTER REFUSING TO OFFER BITCOIN ETFS, IT OPENED ITS PLATFORM TO THEM IN DEC 2025", body: "Vanguard famously sat out as BlackRock and others launched ETFs in Jan '24 — while its index funds became some of the largest holders of Strategy (MSTR) stock. In December 2025 it finally let its clients buy spot Bitcoin ETFs." },
  { tag: "REASON #16", headline: "SAB 121 REPEALED IN JAN '25 TO ALLOW BANKS TO CUSTODY BITCOIN AS AN ASSET RATHER THAN TREATING IT AS A LIABILITY", body: "Previously, if banks were to custody BTC they would need to hold the equivalent amount in reserves. This regulatory change unlocks institutional custody." },
  { tag: "REASON #17", headline: "BITCOIN IS A REVOLUTION: A MOVEMENT THAT IS BRINGING PEOPLE TOGETHER TO WORK TOWARD A BETTER FUTURE", body: "There is no blue or red, black or white in Bitcoin. There is just enthusiasm to collaborate with like-minded people for sound money." },
  { tag: "REASON #18", headline: "BITCOIN UTILIZES FLARED GAS AS WELL AS OTHER TYPES OF TRAPPED AND WASTED POTENTIAL ENERGY THAT WOULD OTHERWISE BE WASTED", body: "Flared gas used to power BTC miners is harnessing energy and saving companies an economic loss while reducing emissions." },
  { tag: "REASON #19", headline: "BEING ABLE TO TAKE YOUR WEALTH ANYWHERE IN THE WORLD WITH 12 OR 24 WORDS IN YOUR HEAD IS IMMENSELY EMPOWERING", body: "No need to take physical gold, diamonds, or cash on you or in your luggage. Just a string of words grants access to your entire wealth." },
  { tag: "REASON #20", headline: "BITCOIN MINING IS AN UPGRADE TO EXISTING ENERGY INFRASTRUCTURE AS IT STABILIZES THE GRID WHEN THE POWERLOAD VARIES", body: "This not only provides more stability to the energy grid but also provides a floor buyer for energy, encouraging more investment in generation capacity." },
  { tag: "REASON #21", headline: "BITCOIN MINING PROVIDES A WAY TO CAPTURE ENERGY IN REMOTE AND STRATEGICALLY ISOLATED AREAS", body: "Lots of energy is inaccessible due to the prohibitive cost of the infrastructure required to transport it. Bitcoin mining monetizes stranded energy." },
  { tag: "REASON #22", headline: "TRUMP SIGNED AN EXECUTIVE ORDER TO CREATE A STRATEGIC BITCOIN RESERVE USING TREASURY-HELD BITCOIN", body: "Trump has said he wants America to become the Bitcoin capital of the world and is making bold and unprecedented moves to achieve it." },
  { tag: "REASON #23", headline: "'BITCOIN IS OVERWHELMINGLY THE NUMBER ONE PRIORITY, DRIVEN BY ITS SCARCITY AND DECENTRALIZED NATURE'", body: "Robert Mitchnick (Head of Digital Assets, BlackRock). The world's largest asset manager, with over $15T AUM, runs the largest Bitcoin ETF on Earth." },
  { tag: "REASON #24", headline: "AI AGENTS WILL NEED BITCOIN WALLETS TO OPERATE AND ACT AUTONOMOUSLY. NOTHING ELSE IS SECURE ENOUGH TO ENSURE SAFE TRADE", body: "The next version of the digital economy is built with agentic AI, and they will need ways to transact without human intermediaries." },
  { tag: "REASON #25", headline: "MONEY, IN THE SIMPLEST TERMS IS A VEHICLE FOR STORING ENERGY AND TRANSFERRING IT ACROSS SPACE AND TIME EFFICIENTLY", body: "Bitcoin is the most efficient and useful battery ever created. Taking energy with minimal loss, storing it indefinitely, and transferring it instantly." },
  { tag: "REASON #26", headline: "BITCOIN IS A PEACEFUL PROTEST AGAINST THE BANKS AND GOVERNMENTS THAT HAVE STOLEN YOUR HARD-EARNED TIME AND MONEY", body: "Shortly after the 2008 financial crisis a new technology was born. Occupy Wall St. wasn't enough. Bitcoin is the peaceful financial revolution." },
  { tag: "REASON #27", headline: "THE EU IS PREPARING A DIGITAL EURO — A CENTRAL BANK DIGITAL CURRENCY THAT COULD BE ISSUED AS SOON AS 2029", body: "Programmable state money opens the door to limits on where, when and how you spend your own money. Bitcoin is the antidote: money no central bank can program." },
  { tag: "REASON #28", headline: "MONEY SHOULD BE BUILT ON UNBREAKABLE UNCHANGEABLE INCORRUPTIBLE FUNDAMENTALS LIKE MATH AND PHYSICS", body: "It should not be built on flawed human judgment or political expediency. Bitcoin's rules are enforced by mathematics, not institutions." },
  { tag: "REASON #29", headline: "THE NEW ISSUANCE RATE OF BTC IS ALREADY BELOW GOLD'S AND WILL CONTINUE TO BE MORE AND MORE SCARCE", body: "Gold's above-ground stock grows ~1.7% a year (3,672t mined in 2025 on ~220,000t). New BTC issuance is ~0.8% a year — and halves again in 2028." },
  { tag: "REASON #30", headline: "US STATES ARE COMPETING FOR BITCOIN — NEW HAMPSHIRE, ARIZONA AND TEXAS PASSED STATE BITCOIN RESERVE LAWS IN 2025", body: "Other states will follow or see wealth outflows. Jurisdictional competition is accelerating Bitcoin adoption nationwide." },
  { tag: "REASON #31", headline: "'BITCOIN CRITICS ARE WRONG... IT IS A WAY OF STORING VALUE IN A MODERN DIGITAL AGE. BITCOIN HAS A CHAMPION AND ALLY IN THE WHITE HOUSE.'", body: "'We want our fellow Americans to know that crypto, digital assets, and Bitcoin... are part of the future.'" },
  { tag: "REASON #32", headline: "BITCOIN IS ALREADY BIGGER THAN THE MONEY SUPPLY OF MOST OF THE WORLD'S 150+ NATIONAL CURRENCIES", body: "Measured against broad money, only around a dozen currencies — the dollar, euro, yuan, yen, pound and a handful more — are still larger. Bitcoin got here in under 18 years." },
  { tag: "REASON #33", headline: "PAKISTAN ANNOUNCED A STRATEGIC BITCOIN RESERVE IN 2025, FOLLOWING THE USA — WHILE EL SALVADOR AND BHUTAN ALREADY HOLD BTC", body: "The first country to adopt Bitcoin was El Salvador, but since then nations around the world have followed. Nation-state game theory is playing out." },
  { tag: "REASON #34", headline: "SINGAPORE, HONG KONG, UAE AND SEVERAL OTHER COUNTRIES OFFER 0% CAPITAL GAINS TAX TO ATTRACT CRYPTO INVESTORS", body: "El Salvador, Malta, Malaysia, Puerto Rico, Monaco, Switzerland, Bermuda, Georgia and many more. Jurisdictional competition is fierce." },
  { tag: "REASON #35", headline: "BITCOIN IS COMPLETELY DECENTRALISED AS ANYONE CAN RUN A NODE FOR A VERY LOW COST AND WITH FEW TECHNICAL SKILLS", body: "It is technically possible for any person to run Bitcoin code and verify the transactions on the network. True decentralization." },
  { tag: "REASON #36", headline: "BITCOIN'S NETWORK SIZE AND ADOPTION, PRICE AND HASHRATE ARE POWER LAWS CONSISTENT WITH SCALE SYSTEMS SEEN IN NATURE", body: "The phenomenon shows calculable and observable regularities in the presumably random system. Like cities, earthquakes, and biological networks." },
  { tag: "REASON #37", headline: "GERMANY SOLD ~50,000 BTC IN 2024 FOR ABOUT $2.9B — AT THE OCTOBER 2025 PEAK THOSE SAME COINS WERE WORTH OVER $6 BILLION", body: "Saxony dumped 49,858 BTC at an average of roughly $57,700. A monumental blunder: the coins it sold have been worth far more ever since." },
  { tag: "REASON #39", headline: "US DEBT HAS GONE FROM ~$8T IN 2005 TO OVER $40T IN 2026 — MORE THAN 120% OF THE ENTIRE ECONOMY", body: "If the US was a person on a $50,000 salary, their debt would be over $60,000. Interest on the debt now costs more than the entire defence budget." },
  { tag: "REASON #40", headline: "BTC HAS NO COUNTER-PARTY RISK OR REHYPOTHECATION — THERE IS NO THIRD PARTY CUSTODIAN TO SEIZE, DEFAULT ON OR DENY DELIVERY", body: "Even governments fail to commit to their agreements and many assets have been reneged upon or seized. Bitcoin is bearer money." },
  { tag: "REASON #42", headline: "PRESIDENT TRUMP SIGNS EXECUTIVE ORDER TO ESTABLISH BITCOIN STRATEGIC RESERVE. OTHER COUNTRIES HAVE OR HAVE ANNOUNCED TO FOLLOW", body: "The US is not the first but it is the most significant. As the richest, largest economy and world reserve currency holder." },
  { tag: "REASON #43", headline: "BITCOIN IS THE LARGEST DECENTRALISED NETWORK IN THE WORLD WITH NO SINGLE POINT OF FAILURE", body: "No government, power outage, or cyber attack can take down BTC. It will always be running and would take an impossibly coordinated global effort to stop." },
  { tag: "REASON #44", headline: "GOLD IS HARD TO DIVIDE UP OR SHAVE THE EXACT AMOUNT OFF TO PAY YOUR BILL. BITCOIN IS DIVISIBLE TO 100 MILLION PARTS CALLED SATOSHIS", body: "Even fiat currency cannot divide up more than 100 parts per whole. More divisibility, more granularity, more usability for micro-transactions." },
  { tag: "REASON #45", headline: "'ULTIMATELY, THE WORLD, THE INTERNET WILL HAVE A SINGLE CURRENCY. I PERSONALLY BELIEVE THAT IT WILL BE BITCOIN'", body: "Jack Dorsey (creator of Twitter) is among the most knowledgeable tech creators of our generation. He has bet his career on Bitcoin." },
  { tag: "REASON #47", headline: "BITCOIN IS THE ULTIMATE PROTEST AGAINST OPPRESSIVE GOVERNMENTS AND TYRANNICAL INSTITUTIONS AS IT CANNOT BE PRESSURED", body: "They have no power here. Where lies the control of money, lies the power. BTC is the right to dissent with your wallet." },
  { tag: "REASON #48", headline: "FAST SETTLEMENT, NO INTERMEDIARY — BITCOIN LIGHTNING PAYMENTS SETTLE IN SECONDS FOR FRACTIONS OF A CENT", body: "No weekend or bank holiday delays. No freezing or holding of funds. Because Lightning payments happen off-chain, capacity isn't capped by block size. Instant, global, 24/7/365." },
  { tag: "REASON #49", headline: "THE US GOVERNMENT ARE PASSING NUMEROUS LEGISLATION TO MAKE THE USA THE 'CRYPTO CAPITAL OF THE WORLD'", body: "The GENIUS Act, Strategic Bitcoin Reserve, allowing BTC in 401k retirement schemes, and dozens more bills in various stages." },
  { tag: "REASON #50", headline: "THE US$ IS FAILING AND CANNOT SUSTAIN AS THE WORLD RESERVE CURRENCY — GOLD AND BTC ARE EMERGING AS MUTUAL RESERVE ASSETS", body: "The next version of the Plaza Accords is likely to take place to establish a new global reserve structure. Bitcoin is part of that conversation." },
  { tag: "REASON #51", headline: "THE GENIUS ACT IS PASSED INTO LAW — REGULATES STABLECOINS, REQUIRING 1:1 RESERVE BACKING, AUDITS", body: "In effect, the industry has been given green light to go mainstream and expand the size of the crypto industry enormously." },
  { tag: "REASON #52", headline: "'I'D ADVISE PUTTING 15% (OF NET WORTH) IN EITHER BITCOIN OR GOLD TO PROTECT AGAINST DEBT CRISIS AND CURRENCY DEVALUATION'", body: "Ray Dalio (author of 'Principles' and one of the world's most famous investors with net worth of $15B+) on portfolio allocation." },
  { tag: "REASON #54", headline: "TRUMP SIGNED AN EXECUTIVE ORDER IN AUG 2025 OPENING 401(K) RETIREMENT PLANS TO BITCOIN AND OTHER ALTERNATIVE ASSETS", body: "This opens the door for millions of Americans to hold BTC in their retirement savings. Potentially enormous passive demand." },
  { tag: "REASON #55", headline: "DJT SIGNED AN EXECUTIVE ORDER 'GUARANTEEING FAIR BANKING FOR ALL AMERICANS' — ENDING POLITICALLY MOTIVATED DEBANKING", body: "This comes as a complete U-turn from previous policies including Operation Chokepoint 2.0, which saw crypto businesses and individuals debanked or refused service." },
  { tag: "REASON #56", headline: "CAPITULATION EVENTS — WHEN BILLIONS IN LOSSES ARE REALISED IN DAYS — HAVE HISTORICALLY MARKED MAJOR BOTTOMS. WEAK HANDS OUT, STRONG HANDS IN.", body: "The rotation of supply from weak hands to conviction investors has historically marked the beginning of the next leg up." },
  { tag: "REASON #57", headline: "WHEN THE CRYPTO FEAR & GREED INDEX HITS 'EXTREME FEAR', BTC HAS USUALLY BEEN HIGHER 12 MONTHS LATER", body: "Markets are driven by emotion. When the crowd panics and sells, the smart money accumulates. Fear is temporary. Fundamentals are permanent." },
  { tag: "REASON #58", headline: "US SPOT BITCOIN ETFS HAVE TAKEN IN ~$49 BILLION OF NET INFLOWS SINCE JAN 2024 — LONG-TERM INVESTORS ARE NOT LEAVING", body: "Even after months of redemptions during the 2026 drawdown, the net position remains overwhelmingly positive. Speculators trim. Conviction holders add." },
  { tag: "REASON #59", headline: "THE CFTC HAS PACKED ITS INNOVATION ADVISORY COMMITTEE WITH 35 MEMBERS INCLUDING CEOS OF COINBASE, RIPPLE AND GEMINI", body: "The most powerful commodity regulator in the world is building crypto into its infrastructure. This is not the behaviour of a government about to ban anything." },
  { tag: "REASON #60", headline: "THE FEDERAL RESERVE PUBLISHED A WORKING PAPER PROPOSING CRYPTO BE TREATED AS A DISTINCT ASSET CLASS FOR MARGIN REQUIREMENTS", body: "The Fed is acknowledging crypto's maturity at the institutional level. Separate margin frameworks mean they expect it to be a permanent part of the financial system." },
  { tag: "REASON #61", headline: "BTC FELL ABOUT 68% FROM ITS OCT 2025 ATH BY DEC 2026 — EVERY CYCLE HAS HAD A DRAWDOWN LIKE THIS. EVERY PREVIOUS ONE RECOVERED AND EXCEEDED THE OLD HIGH.", body: "2011: -93%. 2014: -86%. 2018: -84%. 2022: -77%. 2026 so far: -68% (~$126.2K on 6 Oct 2025 to ~$40.7K on 5 Dec 2026, Kraken). The pattern is undefeated across 4 previous cycles. Zoom out." },
  { tag: "REASON #62", headline: "BITCOIN TREASURY FIRMS HELD THROUGH THE 2026 DRAWDOWN — STRATEGY KEPT BUYING, TO OVER 850,000 BTC", body: "Strategy Inc. and others absorbed the drawdown without selling. Corporate conviction was tested in real time and it held firm." },
  { tag: "REASON #63", headline: "BITWISE CIO CITES 'THE FOUR-YEAR CYCLE' AS THE NO.1 REASON FOR THE CURRENT DECLINE — NOT A FAILURE OF BITCOIN", body: "2026 is the bear leg. This is expected. The halving cycle has repeated with remarkable consistency since 2012. The next bull phase follows." },
  { tag: "REASON #64", headline: "PROTECT PROGRESS HAS EARMARKED $1.5M TO UNSEAT ANTI-CRYPTO POLITICIANS — THE INDUSTRY IS FUNDING ITS OWN FUTURE", body: "Crypto PACs are reshaping US elections. Politicians who oppose the industry are being outspent and replaced. The political infrastructure is now permanent." },
  { tag: "REASON #65", headline: "WHEN GOLD MASSIVELY OUTPERFORMS BTC, THE DIVERGENCE HAS HISTORICALLY REVERSED IN BITCOIN'S FAVOUR", body: "Gold leads in fear. Bitcoin leads in recovery. The last time gold massively outperformed BTC was 2022. Within 18 months, BTC had 4x'd from its low." },
  { tag: "REASON #66", headline: "BITCOIN HAS ZERO COUNTERPARTY RISK — IT IS THE ONLY MAJOR ASSET THAT IS SIMULTANEOUSLY BEARER AND DIGITAL", body: "Bonds depend on governments. Stocks depend on companies. Property depends on legal systems. Bitcoin depends on mathematics alone." },
  { tag: "REASON #67", headline: "BITCOIN USES ROUGHLY 0.5% OF THE WORLD'S ELECTRICITY — A SMALL PRICE TO SECURE A ~$1 TRILLION GLOBAL MONETARY NETWORK", body: "Cambridge (CCAF, 2025) estimates ~138 TWh a year, about 0.54% of global electricity — and a growing share of it is stranded or surplus power that would otherwise be wasted." },
  { tag: "REASON #68", headline: "MILLIONS IN AFRICA, LATIN AMERICA AND SOUTHEAST ASIA ARE USING BITCOIN WHERE BANKS NEVER REACHED", body: "Financial inclusion isn't a slogan for Bitcoin — it's a measurable reality. The unbanked are banking themselves, on their own terms." },
  { tag: "REASON #69", headline: "'YOU NEVER CHANGE THINGS BY FIGHTING THE EXISTING REALITY. TO CHANGE SOMETHING, BUILD A NEW MODEL THAT MAKES THE EXISTING MODEL OBSOLETE.'", body: "Buckminster Fuller. Bitcoin doesn't petition banks for reform. It replaces them with something better." },
  { tag: "REASON #70", headline: "BITCOIN'S HASH RATE HAS HIT NEW ALL-TIME HIGHS IN EVERY CYCLE — EVEN AFTER 80%+ DRAWDOWNS", body: "Miners don't stop building during bear markets. The infrastructure keeps growing regardless of price. Security keeps climbing." },
  { tag: "REASON #71", headline: "A SINGLE BITCOIN TRANSACTION CAN SETTLE BILLIONS OF DOLLARS IN UNDER 10 MINUTES FOR LESS THAN $1", body: "Try moving $1 billion through the banking system. It takes days, costs tens of thousands, and requires dozens of intermediaries. Bitcoin: one transaction, one fee, final settlement." },
  { tag: "REASON #72", headline: "'BITCOIN IS A REMARKABLE CRYPTOGRAPHIC ACHIEVEMENT AND THE ABILITY TO CREATE SOMETHING NOT DUPLICABLE IN THE DIGITAL WORLD HAS ENORMOUS VALUE.'", body: "Eric Schmidt, former CEO of Google. The man who built the internet's search engine recognises that Bitcoin solved digital scarcity." },
  { tag: "REASON #73", headline: "OVER HALF OF BITCOIN MINING NOW RUNS ON SUSTAINABLE ENERGY — AND THE SHARE IS RISING", body: "Cambridge's 2025 industry study found 52.4% of mining power comes from renewables and nuclear, up from 37.6% in 2022. Miners go where power is cheapest — increasingly hydro, wind and solar." },
  { tag: "REASON #74", headline: "THE LIGHTNING NETWORK LETS BITCOIN SCALE IN LAYERS — COUNTLESS PAYMENTS SETTLE OFF-CHAIN AND ONLY THE NET RESULT HITS THE BLOCKCHAIN", body: "Layer 1 is for settlement. Layer 2 is for speed. Bitcoin scales in layers, just like the internet scaled from TCP/IP to HTTP to apps." },
  { tag: "REASON #75", headline: "'I THINK BITCOIN IS REALLY ON THE VERGE OF GETTING BROAD ACCEPTANCE BY CONVENTIONAL FINANCE PEOPLE.'", body: "Elon Musk, January 2021. A week later Tesla revealed it had bought $1.5 billion of Bitcoin. When the world's best-known entrepreneur says 'broad acceptance', the floodgates are opening." },
  { tag: "REASON #76", headline: "BITCOIN HAS RISEN FROM ABOUT $0.08 IN 2010 TO TENS OF THOUSANDS OF DOLLARS — ROUGHLY A MILLION-FOLD. NO OTHER ASSET IN HUMAN HISTORY HAS COME CLOSE", body: "$1 invested in Bitcoin in mid-2010 would be worth around a million dollars today. Not stocks, not real estate, not gold, not venture capital. Nothing else." },
  { tag: "REASON #77", headline: "EVERY ~10 MINUTES, A NEW BLOCK IS ADDED — THE NETWORK HAS RUN WITHOUT DOWNTIME SINCE 2013", body: "99.98% uptime since January 3, 2009. No maintenance windows, no server reboots, no scheduled downtime. The most reliable financial network ever built." },
  { tag: "REASON #78", headline: "YOU CAN SEND $1 OR $1 BILLION ACROSS THE WORLD ON A SUNDAY AT 3AM WITH NO PERMISSION FROM ANYONE", body: "Banks close. Borders close. Governments sleep. Bitcoin never does. 24/7/365 settlement with no gatekeepers, no holidays, no restrictions." },
  { tag: "REASON #79", headline: "'BITCOIN IS DIGITAL GOLD — HARDER, STRONGER, FASTER, AND SMARTER THAN ANY MONEY THAT HAS PRECEDED IT.'", body: "Michael Saylor, Executive Chairman of Strategy Inc. The man who put over 850,000 BTC on a corporate balance sheet. Not words — conviction backed by capital." },
  { tag: "REASON #80", headline: "MOST BITCOIN HASN'T MOVED IN OVER A YEAR — HOLDERS ACCUMULATE, THEY DON'T TRADE", body: "Bitcoiners don't trade. They accumulate. On-chain data shows the majority of coins sitting still for 12 months or more. Diamond hands are real." },
  { tag: "REASON #81", headline: "BITCOIN SOLVED THE DOUBLE-SPEND PROBLEM — THE BYZANTINE GENERALS PROBLEM, SOLVED IN PRODUCTION SINCE 2009", body: "Computer scientists said it was impossible. Satoshi proved them wrong. A trustless consensus mechanism that has secured the ledger for well over a decade." },
  { tag: "REASON #82", headline: "'BITCOIN IS ONE HELL OF AN INVENTION.'", body: "Ray Dalio, founder of Bridgewater Associates (2021). Dalio went from skeptic to allocator. The trajectory of every serious investor is the same: dismissal, curiosity, understanding, conviction." },
  { tag: "REASON #83", headline: "NEARLY 200 PUBLICLY TRADED COMPANIES NOW HOLD BITCOIN ON THEIR BALANCE SHEETS — UP FROM A HANDFUL IN 2020", body: "Strategy, Metaplanet, MARA, Coinbase, Tesla, Block and many more hold over 1.2 million BTC between them. Corporate treasury adoption is accelerating. This is not a retail phenomenon anymore." },
  { tag: "REASON #84", headline: "THE ENTIRE BITCOIN CODEBASE IS OPEN SOURCE — ANYONE CAN READ, AUDIT, AND VERIFY EVERY LINE", body: "No black boxes. No proprietary algorithms. No hidden backdoors. The most transparent financial system ever created, maintained by thousands of developers worldwide." },
  { tag: "REASON #85", headline: "'I DO THINK BITCOIN IS THE FIRST ENCRYPTED MONEY THAT HAS THE POTENTIAL TO DO SOMETHING LIKE CHANGE THE WORLD.'", body: "Peter Thiel, co-founder of PayPal. The man who built digital payments recognises that Bitcoin is the next evolution." },
  { tag: "REASON #86", headline: "BITCOIN MINING TURNS METHANE — A GREENHOUSE GAS 80X WORSE THAN CO2 — INTO ECONOMIC VALUE AND CLEANER EMISSIONS", body: "Landfills, oil wells, and farms vent methane into the atmosphere. Bitcoin miners capture it and convert it to CO2 (80x less harmful) while generating revenue." },
  { tag: "REASON #87", headline: "THERE ARE ONLY 21 MILLION BITCOIN BUT NEARLY 60 MILLION MILLIONAIRES — THERE ISN'T ENOUGH FOR EACH ONE TO OWN A SINGLE COIN", body: "If every millionaire on Earth wanted just one Bitcoin, there wouldn't be enough. Factor in lost coins and the actual available supply is closer to 15 million." },
  { tag: "REASON #88", headline: "BITCOIN IS THE FIRST ASSET IN HISTORY WHERE INCREASED DEMAND CANNOT INCREASE SUPPLY", body: "Gold miners dig faster when prices rise. Oil companies drill more. Central banks print more. Bitcoin's issuance schedule is immovable. Demand can only affect price." },
  { tag: "REASON #89", headline: "'WE HAVE ELECTED TO PUT OUR MONEY AND FAITH IN A MATHEMATICAL FRAMEWORK THAT IS FREE OF POLITICS AND HUMAN ERROR.'", body: "Tyler Winklevoss, co-founder of Gemini. Bitcoin's monetary policy isn't decided in boardrooms or parliaments. It's enforced by code." },
  { tag: "REASON #90", headline: "BITCOIN HAS SURVIVED CHINA BANNING IT 11 TIMES, DOZENS OF 'OBITUARIES', AND EVERY CRISIS THROWN AT IT", body: "Covid crash, exchange collapses, regulatory crackdowns, hash rate migrations. Every attack has made the network stronger. Antifragile by nature." },
  { tag: "REASON #91", headline: "ATTACKING THE BITCOIN NETWORK (51% ATTACK) WOULD COST TENS OF BILLIONS OF DOLLARS IN SPECIALISED HARDWARE — AND RISING", body: "You would need more hashing power than the entire honest network — over 1 zettahash per second — plus gigawatts of power. And even then, you could only disrupt — not destroy." },
  { tag: "REASON #92", headline: "'THE GOVERNMENTS OF THE WORLD HAVE SPENT TRILLIONS BAILING OUT A DECAYING SYSTEM. BITCOIN IS THE EXIT.'", body: "Raoul Pal, CEO of Real Vision. The macro strategist who sees Bitcoin not as speculation but as the escape hatch from a broken monetary system." },
  { tag: "REASON #93", headline: "BITCOIN'S DIFFICULTY ADJUSTMENT IS THE MOST ELEGANT ECONOMIC MECHANISM EVER DESIGNED", body: "Every 2,016 blocks, the network automatically adjusts mining difficulty. Too many miners? Harder. Too few? Easier. Self-regulating, self-balancing. No committee needed." },
  { tag: "REASON #94", headline: "SOVEREIGN WEALTH FUNDS ARE ALREADY IN — ABU DHABI'S MUBADALA HOLDS BITCOIN ETF SHARES AND NORWAY'S FUND IS EXPOSED VIA EQUITIES", body: "The biggest pools of capital on Earth can't ignore a ~$1 trillion asset class. Indirect exposure came first. Direct allocation has begun." },
  { tag: "REASON #95", headline: "'AT ITS CORE, BITCOIN IS A SMART CURRENCY DESIGNED BY VERY FORWARD-THINKING ENGINEERS.'", body: "Peter Diamandis, founder of XPRIZE. The man who incentivizes moonshots recognises Bitcoin as one of the most consequential engineering achievements of our time." },
  { tag: "REASON #96", headline: "THE BITCOIN WHITEPAPER IS 9 PAGES LONG — THE ENTIRE MONETARY REVOLUTION FITS ON A NAPKIN", body: "Satoshi didn't need 10,000 pages of regulation. Nine pages of elegant mathematics. Open source. Peer reviewed. Launched. Never stopped." },
  { tag: "REASON #97", headline: "EVERY FOUR YEARS, BITCOIN'S NEW SUPPLY IS CUT IN HALF — THE NEXT HALVING IS EXPECTED ~APRIL 2028 AND WILL REDUCE ISSUANCE TO 1.5625 BTC PER BLOCK", body: "Supply shock is mathematically programmed. Every halving has preceded a massive bull run. 2012, 2016, 2020, 2024. The pattern repeats." },
  { tag: "REASON #98", headline: "BITCOIN SETTLES TRILLIONS OF DOLLARS A YEAR — WITH NO COMPANY, NO EMPLOYEES AND NO BUSINESS HOURS", body: "It's not a toy. It's a global settlement network that runs 24/7/365, open to anyone, owned by no one." },
  { tag: "REASON #99", headline: "'BITCOIN IS A SWARM OF CYBER HORNETS SERVING THE GODDESS OF WISDOM, FEEDING ON THE FIRE OF TRUTH.'", body: "Michael Saylor. Poetic, but accurate. A decentralized army of economically incentivized participants protecting an immutable truth." },
  { tag: "REASON #100", headline: "YOU ARE STILL EARLY — ONLY AROUND 1 IN 14 PEOPLE ON EARTH OWN ANY CRYPTO AT ALL, AND FEWER STILL HOLD BITCOIN", body: "The internet had 3% adoption in 1995. Smartphones had 3% in 2007. Every network technology that crossed this threshold went on to reach billions." },
  { tag: "REASON #101", headline: "EL SALVADOR BECAME THE FIRST NATION TO MAKE BITCOIN LEGAL TENDER IN 2021 — AND NOW HOLDS OVER 7,800 BTC IN ITS NATIONAL RESERVE", body: "The first domino has fallen. Strategic reserves are being established worldwide. The game theory is playing out exactly as predicted." },
  { tag: "REASON #102", headline: "'THE FUTURE OF MONEY IS DIGITAL CURRENCY.'", body: "Bill Gates, co-founder of Microsoft. The man who put a computer on every desk sees digital money on every phone. The only question is which one. Bitcoin got there first." },
  { tag: "REASON #103", headline: "BITCOIN'S VOLATILITY DECREASES WITH EVERY CYCLE — IT IS MATURING INTO A STABLE STORE OF VALUE", body: "2011: 175% annualized volatility. 2015: 85%. 2019: 65%. 2024: 45%. The arc is clear. As market cap grows, volatility compresses. Stability is earned." },
  { tag: "REASON #104", headline: "THE BITCOIN NETWORK HAS PROCESSED OVER 1 BILLION TRANSACTIONS WITHOUT A SINGLE CHARGEBACK", body: "No fraud disputes. No reversals. No 'we'll get back to you in 5-7 business days.' Finality is a feature, not a bug." },
  { tag: "REASON #105", headline: "'EVERY INFORMED PERSON NEEDS TO KNOW ABOUT BITCOIN BECAUSE IT MIGHT BE ONE OF THE WORLD'S MOST IMPORTANT DEVELOPMENTS.'", body: "Leon Louw, Nobel Peace Prize nominee. Not a tech bro. Not a speculator. A human rights advocate who sees Bitcoin as a tool for freedom." },
  { tag: "REASON #106", headline: "BITCOIN MINERS ARE BECOMING THE LARGEST BUYERS OF RENEWABLE ENERGY IN THE WORLD", body: "They go where energy is cheapest. Cheapest energy is increasingly solar, wind, and hydro. Bitcoin is funding the green transition faster than any subsidy programme." },
  { tag: "REASON #107", headline: "THE US DOLLAR HAS LOST 97% OF ITS PURCHASING POWER SINCE THE FEDERAL RESERVE WAS CREATED IN 1913", body: "Every fiat currency in history has gone to zero. Bitcoin is the first money designed to do the opposite — gain purchasing power over time through deflation." },
  { tag: "REASON #108", headline: "'STAY HUMBLE. STACK SATS.'", body: "The Bitcoin community mantra. Don't try to time it. Don't trade it. Just accumulate steadily and let mathematics and time do the rest." },
  { tag: "REASON #109", headline: "THERE IS NO CEO OF BITCOIN. NO BOARD. NO HEADQUARTERS. NO SINGLE POINT OF FAILURE OR CORRUPTION", body: "You can't subpoena Bitcoin. You can't lobby it. You can't bribe it. You can't threaten it. The protocol doesn't care about power — it only responds to proof of work." },
  { tag: "REASON #110", headline: "BITCOIN'S STOCK-TO-FLOW RATIO OVERTOOK GOLD'S AT THE 2024 HALVING — AND DOUBLES AGAIN IN 2028", body: "Stock-to-flow measures scarcity: existing supply divided by new production. Bitcoin's is now ~120 vs gold's ~60. Bitcoin is already mathematically scarcer than the scarcest precious metal on Earth." },
  { tag: "REASON #111", headline: "'ENERGY IS THE TRUE CURRENCY. THIS IS WHY I SAID BITCOIN IS BASED ON ENERGY.'", body: "Elon Musk, CEO of Tesla & SpaceX (2025). The man building the future of energy and space recognises that Bitcoin is fundamentally about energy — you can print fiat, but you can't fake energy." },
  { tag: "REASON #112", headline: "CENTRAL BANKS HOLD GOLD AS A RESERVE ASSET BECAUSE IT CANNOT BE PRINTED — BITCOIN IS GOLD WITH A TELEPORTER", body: "Everything gold does, Bitcoin does better. Except you can't send gold through the internet in 10 minutes. Bitcoin is a strict upgrade." },
  { tag: "REASON #113", headline: "'BITCOIN IS AN ASSET CLASS AS A LEGITIMATE FINANCIAL INSTRUMENT.'", body: "Larry Fink, CEO of BlackRock — the world's largest asset manager with over $15 trillion under management. When he speaks, trillions of dollars listen." },
  { tag: "REASON #114", headline: "THE BITCOIN MEMPOOL CLEARS EVERY SINGLE DAY — THE NETWORK HAS NEVER HAD A PERMANENT BACKLOG", body: "Transactions may queue temporarily during peak demand, but the system always clears. Self-regulating fee markets ensure efficiency without central planning." },
  { tag: "REASON #115", headline: "MILLIONS OF BITCOIN SIT IN WALLETS THAT HAVE NEVER SOLD A SINGLE SATOSHI", body: "Diamond hands aren't a meme — they're measurable on-chain data. A growing percentage of supply is permanently removed from circulation by conviction holders." },
  { tag: "REASON #116", headline: "'BITCOIN'S STRUCTURE IS VERY INGENIOUS. THE PAPER CURRENCY IS BEING ELIMINATED AND CRYPTO IS WHAT WILL REPLACE IT.'", body: "Elon Musk. The transition from paper to digital money is inevitable. The only question is whether it's controlled by governments or by mathematics." },
  { tag: "REASON #117", headline: "BITCOIN CAN BE TRANSMITTED VIA SATELLITE, RADIO WAVES, MESH NETWORKS, AND EVEN SOUND WAVES", body: "Blockstream satellites broadcast the blockchain globally for free. No internet required. The network is designed to survive anything short of the end of civilization." },
  { tag: "REASON #118", headline: "THE AVERAGE COST OF A BITCOIN TRANSACTION IS LESS THAN A WIRE TRANSFER FEE — BUT SETTLES IN MINUTES, NOT DAYS", body: "International wire: $25-50, 3-5 business days. Bitcoin: typically a dollar or less, ~10 minutes per confirmation, final settlement. The banking system charges more for a worse service." },
  { tag: "REASON #119", headline: "'I THINK THE INTERNET IS GOING TO BE ONE OF THE MAJOR FORCES FOR REDUCING THE ROLE OF GOVERNMENT. THE ONE THING MISSING IS RELIABLE E-CASH.'", body: "Milton Friedman, Nobel Laureate in Economics. He predicted Bitcoin in 1999 — a decade before Satoshi made it real." },
  { tag: "REASON #120", headline: "IF YOU DON'T OWN BITCOIN, YOU ARE BETTING AGAINST IT WITH EVERYTHING YOU DO OWN", body: "Every dollar, euro, or pound you hold is a position — a bet that fiat will outperform the hardest, scarcest, most secure asset ever created. A roughly million-fold return since 2010. Are you sure you want to be on the other side of that trade?" },
  { tag: "REASON #121", headline: "AN ESTIMATED 590 MILLION PEOPLE NOW HOLD CRYPTOCURRENCY WORLDWIDE — AND BITCOIN IS THE BIGGEST BY FAR", body: "That's around 1 in 14 people on Earth. Bitcoin is the largest crypto asset and the No.1 fiat on-ramp. This isn't a niche hobby. It's a global movement." },
  { tag: "REASON #122", headline: "BITCOIN HAS NEVER BEEN HACKED, HAS HAD NO DOWNTIME SINCE 2013, AND HAS PRODUCED OVER 970,000 BLOCKS", body: "99.98% uptime since January 3, 2009. Few systems in the history of computing can match this track record." },
  { tag: "REASON #123", headline: "FAMILY OFFICES AND WEALTH MANAGERS ARE INCREASINGLY ALLOCATING TO BITCOIN — THE CONVERSATION HAS MOVED FROM 'WHETHER' TO 'HOW MUCH'", body: "The smart money isn't debating whether to buy Bitcoin. They're debating how much. Family offices manage generational wealth — they think in decades, not days." },
  { tag: "REASON #124", headline: "JAPAN — THE WORLD'S 4TH-LARGEST ECONOMY — HAS LEGALLY RECOGNISED BITCOIN AS A MEANS OF PAYMENT SINCE 2017", body: "Japan was one of the first major economies to put Bitcoin inside its payments law. Regulated exchanges, legal clarity, real-world use." },
  { tag: "REASON #125", headline: "EL SALVADOR KEPT BUILDING ITS NATIONAL BITCOIN RESERVE EVEN UNDER AN IMF DEAL — NOW ~7,800 BTC", body: "The first Bitcoin nation is proving that a country can hold hard money on its balance sheet. Every nation that follows makes the next one more likely." },
  { tag: "REASON #126", headline: "THERE ARE OVER 27,000 BITCOIN ATMS WORLDWIDE — THE US HOSTS MORE THAN 70% OF THEM", body: "In big US cities you're rarely far from a Bitcoin ATM. The physical on-ramps are already built." },
  { tag: "REASON #127", headline: "IN ARGENTINA AND TURKEY, CITIZENS HAVE TURNED TO CRYPTO TO PROTECT THEMSELVES FROM RUNAWAY INFLATION", body: "When your currency loses half its value in a year, Bitcoin isn't speculation — it's survival. The people who need sound money the most are adopting it the fastest." },
  { tag: "REASON #128", headline: "WALL STREET BANKS THAT ONCE DISMISSED BITCOIN NOW OFFER IT — JPMORGAN SAID IN 2025 IT WILL LET CLIENTS BUY BITCOIN", body: "The banks aren't fighting Bitcoin anymore. They're building on it. The rails are being laid inside the very institutions that once tried to stop it." },
  { tag: "REASON #129", headline: "NIGERIA IS AFRICA'S LARGEST CRYPTO MARKET — AND ONE OF THE BIGGEST PEER-TO-PEER BITCOIN MARKETS IN THE WORLD", body: "In a country where tens of millions of adults are unbanked, Bitcoin isn't a luxury — it's a banking system. P2P adoption is solving real problems for real people." },
  { tag: "REASON #130", headline: "THE US GOVERNMENT IS THE LARGEST KNOWN SOVEREIGN HOLDER OF BITCOIN — ~200,000+ BTC, NOW BARRED FROM SALE BY A STRATEGIC BITCOIN RESERVE", body: "Trackers attribute over 300,000 BTC to US-linked wallets, including coins still in forfeiture cases. The government that once tried to kill Bitcoin now hoards it. You can't ban what you hoard." },
  { tag: "REASON #131", headline: "BLACKROCK'S BITCOIN ETF ALONE HOLDS ~709,500 BTC — ABOUT 3.5% OF ALL BITCOIN IN CIRCULATION", body: "Wall Street is absorbing supply that miners can't replace. When demand is institutional and supply is mathematically fixed, there's only one direction for price." },
  { tag: "REASON #132", headline: "COINBASE, AN AMERICAN BITCOIN EXCHANGE, JOINED THE S&P 500 IN MAY 2025", body: "A company that exists because of Bitcoin now sits in the world's most-tracked stock index. Every S&P 500 index fund owns a piece of it. The financial system isn't being disrupted. It's being absorbed." },
  { tag: "REASON #133", headline: "ABOUT 1 IN 7 AMERICAN ADULTS NOW OWNS CRYPTO — AND AMERICA IS CHAINALYSIS'S NO.2 COUNTRY FOR ADOPTION", body: "Gallup (2025) found 14% of US adults own crypto. Bitcoin has crossed into the mainstream in the world's largest economy. And there's a long way to go." },
  { tag: "REASON #134", headline: "BITCOIN WAS THE NO.1 WAY PEOPLE ENTERED CRYPTO — $4.6 TRILLION OF FIAT ON-RAMPED INTO BTC IN 12 MONTHS", body: "Chainalysis (2025): Bitcoin led all fiat on-ramps, July 2024 to June 2025 — more than double the next category. It's not a toy, a meme, or a gamble. It's the front door." },
  { tag: "REASON #135", headline: "THERE ARE NEARLY 60 MILLION MILLIONAIRES ON EARTH BUT ONLY 21 MILLION BITCOIN — EVEN IF NONE WERE LOST, THERE ISN'T ENOUGH", body: "Factor in the estimated 4 million permanently lost coins and the math gets even more extreme. Scarcity isn't a narrative. It's arithmetic." },
  { tag: "REASON #136", headline: "THE CRYPTO MARKET IS PROJECTED TO REACH $7.98 TRILLION BY 2030 — AND BITCOIN DOMINATES WITH 60%+ MARKET SHARE", body: "That implies a Bitcoin market cap of nearly $5 trillion within 4 years. At 21 million coins, that's ~$230K per BTC. And that's a conservative estimate." },
  { tag: "REASON #137", headline: "61% OF CURRENT CRYPTO OWNERS PLAN TO INCREASE THEIR HOLDINGS IN 2026 — CONVICTION IS GROWING, NOT SHRINKING", body: "Bear markets don't destroy belief — they concentrate it. The people who understand Bitcoin are buying more. The people who don't are selling." },
  { tag: "REASON #138", headline: "ASIA-PACIFIC WAS THE FASTEST-GROWING CRYPTO REGION IN 2025 — ON-CHAIN VALUE RECEIVED UP 69% IN A YEAR", body: "Chainalysis: led by India, Pakistan and Vietnam. Billions of people discovering financial sovereignty for the first time. The next billion users won't come from Wall Street." },
  { tag: "REASON #139", headline: "BITCOIN IS THE GATEWAY — $4.6 TRILLION OF FIAT ON-RAMP VOLUME FROM JULY 2024 TO JUNE 2025, MORE THAN DOUBLE THE NEXT ASSET CLASS", body: "When people convert fiat to crypto, they overwhelmingly choose Bitcoin first (Chainalysis 2025). It is the gateway, the anchor, and the foundation of the entire ecosystem." },
  { tag: "REASON #140", headline: "VISA AND MASTERCARD NOW SUPPORT CRYPTO-LINKED CARDS AND STABLECOIN SETTLEMENT ON THEIR NETWORKS", body: "The world's largest payment networks have integrated crypto. They didn't do this because they like Bitcoin. They did it because their customers demanded it." },
  { tag: "REASON #141", headline: "EVERY FIAT CURRENCY IN HISTORY HAS EVENTUALLY GONE TO ZERO. EVERY SINGLE ONE. BITCOIN IS DESIGNED TO DO THE OPPOSITE.", body: "The Roman denarius. The Weimar mark. The Zimbabwe dollar. The Venezuelan bolivar. 100% failure rate over millennia. Bitcoin's monetary policy cannot be changed by any human." },
  { tag: "REASON #142", headline: "A NIGERIAN FARMER AND A SWISS BANKER USE THE SAME NETWORK, THE SAME RULES, AND THE SAME MONEY — FOR THE FIRST TIME IN HISTORY", body: "No other financial system treats all participants equally regardless of nationality, wealth, status, or geography. Bitcoin doesn't know who you are. It only knows math." },
  { tag: "REASON #143", headline: "BITCOIN'S ENERGY USE IS FULLY TRANSPARENT AND MEASURABLE — THE BANKING SYSTEM'S AND GOLD MINING'S ARE NOT", body: "The 'energy waste' narrative ignores what that energy buys: final settlement and security for a ~$1 trillion network, using about half a percent of global electricity." },
  { tag: "REASON #144", headline: "THE LIGHTNING NETWORK MAKES BITCOIN PAYMENTS INSTANT AND NEAR-FREE — AND IS NOW BUILT INTO MAJOR EXCHANGES AND WALLETS", body: "Coinbase, Kraken, Cash App, Strike and more support Lightning. Micropayments, instant settlement, near-zero fees. Bitcoin scales in layers, just like the internet did." },
  { tag: "REASON #145", headline: "BITCOIN HAS BEEN THE BEST-PERFORMING MAJOR ASSET OF THE PAST 15 YEARS", body: "Stocks, bonds, real estate, gold, commodities. Over the long run nothing comes close — and most 4-year holding periods in Bitcoin's history have beaten them all." },
  { tag: "REASON #146", headline: "THE BITCOIN NETWORK IS SECURED BY MORE HASHING POWER THAN ANY COMPUTING NETWORK EVER BUILT", body: "Over 1,000 exahashes per second — more than 1 zettahash. The most powerful computational network ever assembled by humanity, all pointed at one purpose: securing the ledger." },
  { tag: "REASON #147", headline: "YOU CAN RUN A FULL BITCOIN NODE ON A $300 RASPBERRY PI — ANYONE CAN VERIFY THE ENTIRE MONETARY SYSTEM", body: "No other financial system allows any citizen to independently audit the entire ledger. Total transparency. Total verifiability. For $300." },
  { tag: "REASON #148", headline: "SATOSHI NAKAMOTO'S ESTIMATED ~1 MILLION BTC HAVE SAT UNTOUCHED SINCE 2010", body: "The creator walked away. No spending, no selling, no influence. The most valuable act of restraint in financial history. The protocol belongs to everyone." },
  { tag: "REASON #149", headline: "BLACKROCK HAS TAKEN BITCOIN GLOBAL — IBIT IN THE US, A BITCOIN ETP IN EUROPE, AND A LONDON LISTING FOR UK RETAIL INVESTORS IN OCT 2025", body: "The world's largest asset manager is not just buying Bitcoin — they're building the infrastructure for everyone else to buy it too." },
  { tag: "REASON #150", headline: "WHEN YOU HOLD BITCOIN, YOU OWN A PIECE OF THE MOST SECURE NETWORK, THE HARDEST MONEY, AND THE MOST ALIGNED COMMUNITY ON EARTH", body: "It's not just an investment. It's a statement. A protest. A savings account. A pension. A transfer system. A philosophy. All in 12 words." },
  { tag: "REASON #151", headline: "BITCOIN GIVES WOMEN IN OPPRESSIVE REGIMES FINANCIAL INDEPENDENCE FOR THE FIRST TIME — NO MALE GUARDIAN REQUIRED", body: "In countries where women cannot open bank accounts without male permission, Bitcoin requires no permission from anyone. Economic freedom is human freedom." },
  { tag: "REASON #152", headline: "TOKENISED REAL-WORLD ASSETS ON PUBLIC BLOCKCHAINS HAVE GROWN INTO A TENS-OF-BILLIONS-OF-DOLLARS MARKET", body: "Treasuries, bonds, funds, commodities — all being tokenised on blockchain rails, with BlackRock and others leading. Bitcoin is the hardest base money of the tokenised future." },
  { tag: "REASON #153", headline: "BITCOIN MILLIONAIRES ROSE 70% IN A YEAR TO 145,100 (HENLEY & PARTNERS, 2025)", body: "Even in a volatile market, Bitcoin continues to generate life-changing wealth for those with conviction. The asymmetry of the opportunity remains extraordinary." },
  { tag: "REASON #154", headline: "BITCOIN DOESN'T CARE ABOUT YOUR POLITICS, YOUR RELIGION, YOUR RACE, OR YOUR PASSPORT. IT ONLY CARES ABOUT YOUR KEYS.", body: "The most egalitarian financial system ever designed. No discrimination. No bias. No exclusion. Access for all 8 billion humans, equally." },
  { tag: "REASON #155", headline: "STABLECOINS HAVE PASSED $300 BILLION IN SUPPLY — AND THEY ALL RUN ON BLOCKCHAIN TECHNOLOGY THAT BITCOIN PIONEERED", body: "Every stablecoin transaction validates the technology Bitcoin invented. The entire crypto ecosystem stands on Satoshi's shoulders." },
  { tag: "REASON #156", headline: "GEN Z IS THE FASTEST-ADOPTING DEMOGRAPHIC FOR BITCOIN — THE GENERATION THAT WILL INHERIT THE WORLD IS CHOOSING BTC", body: "They've watched their parents' savings erode to inflation. They've seen banks fail. They don't trust institutions. They trust code. And they're right." },
  { tag: "REASON #157", headline: "BITCOIN'S DIFFICULTY ADJUSTMENT MEANS IT CANNOT BE 'OVERPRODUCED' — THE SUPPLY SCHEDULE IS IMMUNE TO DEMAND PRESSURE", body: "When gold prices rise, miners dig faster and increase supply. When Bitcoin prices rise, the network gets more secure — but supply stays exactly the same." },
  { tag: "REASON #158", headline: "UKRAINE RAISED OVER $100 MILLION IN CRYPTO DONATIONS, INCLUDING BITCOIN, IN THE FIRST WEEKS OF THE 2022 INVASION", body: "When the banking system was disrupted by war, crypto worked. Borderless, instant, uncensorable donations reached those in need within minutes." },
  { tag: "REASON #159", headline: "THERE IS NO 'BITCOIN COMPANY' THAT CAN GO BANKRUPT, NO CEO WHO CAN COMMIT FRAUD, NO BOARD THAT CAN MAKE BAD DECISIONS", body: "Every other financial system has a human point of failure. Bitcoin's monetary policy is enforced by consensus, not by people. Code doesn't lie. Code doesn't steal." },
  { tag: "REASON #160", headline: "BITCOIN'S MARKET CAP WENT FROM $0 TO A PEAK OF OVER $2.5 TRILLION (OCT 2025) WITH ZERO MARKETING BUDGET, ZERO EMPLOYEES, AND ZERO HEADQUARTERS", body: "No advertising. No sales team. No office. No PR department. Pure organic adoption driven by the strength of the idea alone. Nothing else in history has done this." },
  { tag: "REASON #161", headline: "IN COUNTRIES WHERE MOST ADULTS ARE UNBANKED, A PHONE WALLET CAN LEAPFROG THE BANK BRANCH ENTIRELY", body: "Bitcoin doesn't have to compete with the banking system where there isn't one. Financial inclusion delivered by technology, not charity." },
  { tag: "REASON #162", headline: "SUB-SAHARAN AFRICA IS THE MOST EXPENSIVE REGION ON EARTH TO SEND MONEY TO — BITCOIN CUTS OUT THE MIDDLEMEN", body: "World Bank data puts average remittance fees to the region around 8%. Lightning reduces that to near zero. The savings go directly to families who need it most." },
  { tag: "REASON #163", headline: "EVERY 10 MINUTES, BITCOIN SETTLES TRANSACTIONS WORTH MORE THAN THE GDP OF SOME SMALL NATIONS", body: "A network with no CEO, no office, and no employees processes more value per hour than entire economies produce in a year. That is the power of decentralization." },
  { tag: "REASON #164", headline: "YOUR BANK CAN FREEZE YOUR ACCOUNT. YOUR GOVERNMENT CAN SEIZE YOUR PROPERTY. NO ONE CAN TOUCH YOUR BITCOIN.", body: "In Canada, during the trucker protests, bank accounts were frozen without trial. In China, accounts are frozen for political speech. Bitcoin is immune to all of this." },
  { tag: "REASON #165", headline: "BITCOIN IS THE ONLY ASSET WHERE EVERY HOLDER'S INCENTIVES ARE PERFECTLY ALIGNED — MY SUCCESS IS YOUR SUCCESS", body: "In stocks, insiders dump on retail. In real estate, your gain is your neighbour's loss. In Bitcoin, every holder benefits from every other holder's conviction." },
  { tag: "REASON #166", headline: "THE INTERNET GAVE US FREEDOM OF INFORMATION. BITCOIN GIVES US FREEDOM OF VALUE. THE REVOLUTION ISN'T COMING — IT'S HERE.", body: "Email disrupted postal services. Streaming disrupted media. Bitcoin disrupts money itself. The most fundamental layer of human coordination." },
  { tag: "REASON #167", headline: "BITCOIN MINING IS TURNING LANDFILL METHANE INTO REVENUE AND REDUCING GREENHOUSE GAS EMISSIONS SIMULTANEOUSLY", body: "Landfills emit methane 80x more harmful than CO2. Bitcoin miners capture it, burn it for energy, reduce emissions, and get paid. Environmental good + profit." },
  { tag: "REASON #168", headline: "US SPOT BITCOIN ETFS HOLD ABOUT 1.16 MILLION BTC — ROUGHLY 5.5% OF ALL THE BITCOIN THAT WILL EVER EXIST", body: "Even after ~$6.2 billion of outflows in November 2026 and $1.8 billion more in the first week of December, the 13 US spot Bitcoin ETFs still held 1,162,436 BTC on 4 Dec. Pension funds, endowments, financial advisers, family offices and sovereign wealth funds have all bought in. The biggest pools of capital on Earth are here." },
  { tag: "REASON #169", headline: "TENS OF MILLIONS OF BITCOIN ADDRESSES HOLD A BALANCE — EACH ONE A VOLUNTARY OPT-IN", body: "Each wallet represents a person, a family, a business that chose to opt into a new financial system. Voluntarily. Without anyone's permission." },
  { tag: "REASON #170", headline: "BITCOIN HAS SURVIVED EVERY 'BITCOIN IS DEAD' HEADLINE — OVER 470 OBITUARIES AND COUNTING", body: "Declared dead by mainstream media 470+ times. Each time it came back stronger. The most resilient idea in the history of technology and finance." },
  { tag: "REASON #171", headline: "THERE ARE NOW 36 CRYPTO BILLIONAIRES AND 241,700 CRYPTO MILLIONAIRES GLOBALLY — UP 40% IN ONE YEAR", body: "Henley & Partners Crypto Wealth Report 2025. Bitcoin isn't just preserving wealth — it's creating it. A new generation of financially sovereign individuals, built on conviction and patience." },
  { tag: "REASON #172", headline: "BITCOIN WORKS EVEN WITHOUT THE INTERNET — BLOCKSTREAM SATELLITES BROADCAST THE BLOCKCHAIN FOR FREE, GLOBALLY, 24/7", body: "Even if the internet went down in your entire country, you could still receive and verify Bitcoin transactions via satellite. The network is designed to survive anything." },
  { tag: "REASON #173", headline: "THE UAE, SINGAPORE, AND SWITZERLAND ARE COMPETING TO BE THE WORLD'S CRYPTO HUB — CREATING A RACE TO ATTRACT BITCOIN WEALTH", body: "Jurisdictional competition is a one-way ratchet. Once one country offers 0% crypto tax, others must follow or lose their wealthiest citizens. Game theory in action." },
  { tag: "REASON #174", headline: "IN VENEZUELA, BITCOIN ISN'T AN INVESTMENT — IT'S HOW PEOPLE EAT. WHEN CURRENCY COLLAPSES, BTC BECOMES A LIFELINE.", body: "Hyperinflation destroyed the bolivar. Bitcoin let Venezuelans store value, receive remittances, and buy food. This isn't theory. This is survival." },
  { tag: "REASON #175", headline: "BITCOIN IS THE ONLY TECHNOLOGY THAT GETS MORE SECURE AS IT GETS MORE VALUABLE — SECURITY AND PRICE ARE DIRECTLY LINKED", body: "Higher price = more mining revenue = more hash rate = more security. A virtuous cycle unlike any other system. The bigger it gets, the harder it is to attack." },
  { tag: "REASON #176", headline: "ABOUT 1.3 BILLION ADULTS WORLDWIDE HAVE NO BANK ACCOUNT — BITCOIN ONLY REQUIRES A PHONE TO PROVIDE FULL FINANCIAL SERVICES", body: "World Bank Findex 2025: nearly 900 million of them already own a mobile phone. No branch visits. No credit checks. No paperwork. That's the barrier to entry. It's almost nothing." },
  { tag: "REASON #177", headline: "THE FIRST EMAIL WAS SENT IN 1971 AND TOOK DECADES TO REACH MAINSTREAM. BITCOIN WAS BORN IN 2009 AND CRYPTO ALREADY HAS ~590M OWNERS.", body: "Technology adoption is accelerating. What took the internet decades, Bitcoin is doing in under 20 years. And we're still early on the S-curve." },
  { tag: "REASON #178", headline: "BITCOIN'S CODE HAS BEEN REVIEWED BY MORE PEOPLE THAN ANY SOFTWARE IN HISTORY — THOUSANDS OF DEVELOPERS, ZERO FATAL BUGS", body: "Open source means everyone can audit it. And everyone has. Governments, corporations, universities, hackers. All have looked. None have found a way to break it." },
  { tag: "REASON #179", headline: "WHEN THE BANKING SYSTEM FAILED IN GREECE IN 2015, CITIZENS WERE LIMITED TO €60/DAY FROM ATMS — BITCOIN USERS HAD NO LIMITS", body: "Capital controls happen in developed nations too. Your money in a bank isn't your money. It's the bank's money with a promise to give it back. Sometimes they don't." },
  { tag: "REASON #180", headline: "BITCOIN IS THE FIRST TECHNOLOGY THAT MAKES IT CHEAPER TO VERIFY THAN TO FALSIFY", body: "In every previous system, creating fake money was easier than detecting it. Bitcoin inverts this. Verifying a transaction costs almost nothing. Faking one costs everything." },
  { tag: "REASON #181", headline: "THE WORLD'S REMITTANCE MARKET IS ~$900 BILLION A YEAR — MIGRANTS LOSE TENS OF BILLIONS TO FEES. BITCOIN REDUCES THAT TO NEAR ZERO.", body: "A worker abroad sending money home typically loses around 6% to fees, and far more on some corridors. Bitcoin Lightning: virtually free, instant, 24/7." },
  { tag: "REASON #182", headline: "BITCOIN ENFORCES PROPERTY RIGHTS THROUGH MATHEMATICS — NOT THROUGH COURTS, POLICE, OR GOVERNMENTS THAT CAN BE CORRUPTED", body: "In most of the world, property rights are only as strong as the institutions defending them. Bitcoin's property rights are defended by physics. They cannot be corrupted." },
  { tag: "REASON #183", headline: "THE HALVINGS ARE THE MOST PREDICTABLE SUPPLY SHOCKS IN ANY MARKET — AND THE MARKET STILL UNDERPRICES THEM EVERY TIME", body: "2012, 2016, 2020, 2024 — every halving preceded a massive price increase. The next is 2028. The supply shock is calculable. The opportunity is mathematical." },
  { tag: "REASON #184", headline: "BITCOIN COULD BECOME THE SETTLEMENT LAYER FOR ALL GLOBAL TRADE — NEUTRAL, BORDERLESS, AND TRUSTED BY ALL PARTIES", body: "No country trusts another's currency for settlement. But both parties can trust mathematics. Bitcoin is the neutral settlement layer the world has been waiting for." },
  { tag: "REASON #185", headline: "IF JUST 1% OF GLOBAL BOND MARKET CAPITAL MOVES TO BITCOIN, THAT'S ~$1.4 TRILLION IN NEW DEMAND — MORE THAN ITS ENTIRE MARKET CAP IN DEC 2026 (~$1 TRILLION)", body: "The global bond market is around $140 trillion. A 1% rotation would more than double Bitcoin's market cap. And bonds have often yielded less than inflation. The incentive is there." },
  { tag: "REASON #186", headline: "BITCOIN MINING HAS CREATED ECONOMIC OPPORTUNITY IN SOME OF THE POOREST AND MOST REMOTE COMMUNITIES ON EARTH", body: "From rural Texas to Congo to Paraguay to Iceland — communities with stranded energy now have a global buyer. Bitcoin turns geographic disadvantage into economic advantage." },
  { tag: "REASON #187", headline: "EVERY AMERICAN BORN TODAY INHERITS A SHARE OF NATIONAL DEBT WORTH OVER $110,000 THEY NEVER AGREED TO", body: "$40 trillion+ divided by ~340 million people. Governments spend. Citizens pay. Across generations. Without consent. Bitcoin is the first opt-out." },
  { tag: "REASON #188", headline: "THE BITCOIN PROTOCOL HAS BEEN RUNNING CONTINUOUSLY SINCE BLOCK #0 ON JANUARY 3, 2009 — THE LONGEST UNINTERRUPTED FINANCIAL SYSTEM IN THE DIGITAL AGE", body: "No maintenance windows. No downtime since 2013. The genesis block is still part of the living chain. Well over 15 years of operation." },
  { tag: "REASON #189", headline: "IN 2009, ONE BITCOIN WAS WORTH LESS THAN A PENNY. TODAY IT SECURES A ~$1 TRILLION NETWORK. THE JOURNEY IS FAR FROM OVER.", body: "From cypherpunk experiment to global financial infrastructure in under 18 years. The adoption curve isn't flattening. And you're still early." },
  { tag: "REASON #190", headline: "BITCOIN ALIGNS THE INCENTIVES OF SAVERS AND INVESTORS FOR THE FIRST TIME — WHAT'S GOOD FOR YOU IS GOOD FOR ME", body: "Inflation punishes savers to benefit borrowers. Bitcoin rewards savers equally. No insider advantage. No front-running. The most fair financial system ever created." },
  { tag: "REASON #191", headline: "MORE PEOPLE OWN CRYPTO THAN SUBSCRIBE TO NETFLIX — DIGITAL MONEY IS ALREADY A MAINSTREAM TECHNOLOGY", body: "An estimated 590 million crypto owners vs. around 300 million Netflix subscribers. The adoption battle is well under way." },
  { tag: "REASON #192", headline: "GOLD TOOK 5,000 YEARS TO BECOME THE WORLD'S BIGGEST ASSET. BITCOIN PASSED $2.5 TRILLION IN UNDER 17 YEARS.", body: "At the current rate of adoption, Bitcoin doesn't need centuries. It needs decades. And the trajectory is accelerating, not slowing." },
  { tag: "REASON #193", headline: "BITCOIN TRANSACTIONS ARE PSEUDONYMOUS — YOU DON'T NEED TO REVEAL YOUR IDENTITY TO PARTICIPATE IN THE FINANCIAL SYSTEM", body: "Privacy isn't a crime. It's a right. Bitcoin lets you transact without surrendering your personal data to corporations and governments who monetize or surveil it." },
  { tag: "REASON #194", headline: "THE BITCOIN NETWORK CANNOT BE SHUT DOWN WITHOUT SIMULTANEOUSLY SHUTTING DOWN THE ENTIRE GLOBAL INTERNET", body: "And even then it would survive via satellite, radio, and mesh networks. There is no kill switch. There is no off button. The network is everywhere and nowhere." },
  { tag: "REASON #195", headline: "BITCOIN IS THE GREATEST TRANSFER OF WEALTH FROM THE IMPATIENT TO THE PATIENT IN HUMAN HISTORY", body: "Every crash shakes out the speculators and transfers their coins to the convicted. Time preference is the only filter that matters. Low time preference wins." },
  { tag: "REASON #196", headline: "THE FED MORE THAN DOUBLED ITS BALANCE SHEET FROM ~$4T TO ~$9T IN TWO YEARS AFTER 2020. BITCOIN PRINTED EXACTLY WHAT ITS CODE SAID IT WOULD.", body: "One system makes up the rules as it goes. The other followed the same rules since day one. Predictability isn't boring. It's the foundation of trust." },
  { tag: "REASON #197", headline: "BITCOIN GIVES EVERY HUMAN BEING THE ABILITY TO SAVE IN AN ASSET THAT CANNOT BE DEBASED — FOR THE FIRST TIME IN HISTORY", body: "For 5,000 years, rulers have debased money. Gold was clipped. Coins were diluted. Currency was printed. Bitcoin ends this cycle. Permanently." },
  { tag: "REASON #198", headline: "THE MOST SUCCESSFUL INVESTORS OF OUR TIME — DRUCKENMILLER, TUDOR JONES, DALIO, FINK — ALL HOLD OR RECOMMEND BITCOIN", body: "This isn't a retail fad. The greatest investors alive have done their research and allocated capital. Follow the money. Follow the conviction." },
  { tag: "REASON #199", headline: "BITCOIN IS HOPE. FOR THE UNBANKED, THE OPPRESSED, THE INFLATED, AND THE FORGOTTEN. HOPE ENCODED IN MATHEMATICS.", body: "It's not just technology. It's not just money. It's the first system that gives every human being on Earth equal access to financial freedom. And no one can take it away." },
  { tag: "REASON #200", headline: "THE QUESTION ISN'T 'WHY BITCOIN?' THE QUESTION IS 'WHY NOT?' — AND NOBODY HAS EVER HAD A GOOD ANSWER.", body: "Every objection has been answered. Every attack has failed. Every obituary has been wrong. Since 2009. ~$1 trillion. Hundreds of millions of users. The case is closed." },
  { tag: "REASON #201", headline: "IN TURKEY, WHERE INFLATION PEAKED ABOVE 85% IN 2022, CRYPTO OWNERSHIP IS AMONG THE HIGHEST IN THE WORLD", body: "When your government destroys your currency, you find an alternative. Necessity is the mother of adoption." },
  { tag: "REASON #202", headline: "BITCOIN IS THE ONLY ASSET THAT CAN BE SELF-CUSTODIED, INSTANTLY VERIFIED, AND GLOBALLY TRANSFERRED — ALL AT ONCE", body: "Gold can be self-custodied but not transferred digitally. Stocks can be transferred but not self-custodied. Cash can be held but not verified. Bitcoin does all three." },
  { tag: "REASON #203", headline: "THE BITCOIN WHITEPAPER HAS BEEN TRANSLATED INTO OVER 40 LANGUAGES — THE IDEA BELONGS TO EVERYONE", body: "No copyright. No patent. No intellectual property restrictions. Anyone can read it, build on it, improve it. The most important open-source document since Wikipedia." },
  { tag: "REASON #204", headline: "EVERY FOUR YEARS, THE BITCOIN COMMUNITY PROVES THAT A DECENTRALIZED NETWORK CAN COORDINATE WITHOUT A LEADER", body: "Halvings, soft forks, protocol upgrades — all achieved through voluntary consensus. No CEO. No vote. No coercion. Just aligned incentives and rough consensus." },
  { tag: "REASON #205", headline: "IN KENYA, AN ESTIMATED 4 MILLION+ PEOPLE — ~8.5% OF THE POPULATION — OWN CRYPTO, MOSTLY FOR REMITTANCES AND PAYMENTS", body: "Not for speculation. For sending money to family. For buying goods. Bitcoin in Africa is the most practical, least speculative adoption on Earth." },
  { tag: "REASON #206", headline: "THE BITCOIN NETWORK SETTLES IN MINUTES WHAT TAKES THE TRADITIONAL BANKING SYSTEM DAYS — WITH NO BUSINESS HOURS", body: "SWIFT takes 3-5 days. ACH takes 2-3 days. Both require banks to be open. Bitcoin settles final in ~10 minutes. Saturday at 2am. Christmas Day. Always." },
  { tag: "REASON #207", headline: "PUBLIC COMPANIES COLLECTIVELY HOLD OVER 1.2 MILLION BITCOIN — AROUND 6% OF ALL SUPPLY LOCKED IN CORPORATE TREASURIES", body: "Strategy alone holds over 850,000 BTC. Metaplanet, MARA, Coinbase, Tesla, Block and nearly 200 others hold the rest. Bitcoin is becoming standard corporate treasury practice." },
  { tag: "REASON #208", headline: "BITCOIN DOESN'T NEED YOU TO BELIEVE IN IT. IT WORKS WHETHER YOU BELIEVE IN IT OR NOT. JUST LIKE GRAVITY.", body: "The protocol doesn't care about sentiment, opinion, or narrative. Blocks are mined. Transactions settle. Supply decreases. The math doesn't negotiate." },
  { tag: "REASON #209", headline: "BRAZIL — LATIN AMERICA'S LARGEST ECONOMY — IS ONE OF THE WORLD'S TOP 10 COUNTRIES FOR CRYPTO ADOPTION", body: "Brazil is building Bitcoin infrastructure at the merchant and consumer level. This isn't top-down adoption. It's bottom-up demand." },
  { tag: "REASON #210", headline: "BITCOIN HAS CREATED MORE MILLIONAIRES PER UNIT OF TIME THAN ANY ASSET IN HISTORY — AND THE OPPORTUNITY ISN'T OVER", body: "There are still only around 1 million addresses holding a full Bitcoin. Global adoption is still in single digits. The S-curve hasn't peaked. The best asymmetric bet in the world is still open." },
  { tag: "REASON #211", headline: "WHEN YOU UNDERSTAND BITCOIN, YOU DON'T NEED CONVINCING. WHEN YOU DON'T UNDERSTAND IT, NO AMOUNT OF CONVINCING WORKS.", body: "The orange pill isn't a sales pitch. It's an invitation to learn. Every Bitcoiner started as a skeptic. The journey from doubt to conviction is always the same." },
  { tag: "REASON #212", headline: "83% OF CURRENT CRYPTO OWNERS EXPECT THE MARKET TO GROW — THE PEOPLE CLOSEST TO THE TECHNOLOGY ARE THE MOST BULLISH", body: "Only 3% expect a decline. The more you understand Bitcoin, the more bullish you become. That's not delusion — that's education." },
  { tag: "REASON #213", headline: "BITCOIN GIVES EVERY PERSON ON EARTH A SWISS BANK ACCOUNT IN THEIR POCKET — BUT BETTER, BECAUSE NO ONE CAN FREEZE IT", body: "Switzerland built its reputation on financial privacy and security. Bitcoin offers the same properties — but without borders, without gatekeepers, and without $500K minimums." },
  { tag: "REASON #214", headline: "THERE WILL COME A DAY WHEN PEOPLE LOOK BACK AND SAY 'I CAN'T BELIEVE BITCOIN WAS AVAILABLE FOR UNDER $100,000'", body: "They said it at $1. At $100. At $1,000. At $10,000. At $60,000. Every level felt expensive at the time. Every level now looks like a gift." },
  { tag: "REASON #215", headline: "BITCOIN ISN'T JUST AN INVESTMENT. IT'S A SAVINGS TECHNOLOGY. THE DIFFERENCE IS EVERYTHING.", body: "Investments can fail. Technologies that solve fundamental problems persist. The telephone didn't fail. The internet didn't fail. Bitcoin solves money. It won't fail." },
  { tag: "REASON #216", headline: "59% OF PEOPLE PLANNING TO BUY CRYPTO IN 2026 PLAN TO BUY BITCOIN — IT REMAINS THE OVERWHELMINGLY PREFERRED ENTRY POINT", body: "Not altcoins. Not memecoins. Bitcoin. When new capital enters the ecosystem, it enters through BTC. The gravitational centre of the entire crypto universe." },
  { tag: "REASON #217", headline: "THE AVERAGE BITCOIN TRANSACTION USES LESS ENERGY THAN A GOOGLE SEARCH WHEN AMORTIZED ACROSS THE NETWORK'S TOTAL VALUE SECURED", body: "Per dollar of value secured, Bitcoin is extraordinarily energy-efficient. The narrative that it 'wastes' energy ignores the ~$1 trillion of value it protects." },
  { tag: "REASON #218", headline: "BITCOIN IS THE GREATEST PEACEFUL REVOLUTION IN HUMAN HISTORY — NO VIOLENCE, NO COERCION, JUST OPT-IN MATHEMATICS", body: "Every other monetary revolution required war, bloodshed, or political upheaval. Bitcoin asks for nothing except your voluntary participation. And hundreds of millions have said yes." },
  { tag: "REASON #219", headline: "YOU DON'T NEED TO BUY A WHOLE BITCOIN. 1,000 SATOSHIS COSTS ABOUT A DOLLAR. EVERYONE CAN START.", body: "The 'Bitcoin is too expensive' myth dies when you understand divisibility. You don't buy a whole gold bar either. Start small. Stack consistently. Time does the rest." },
  { tag: "REASON #220", headline: "BITCOIN IS THE EXIT. FROM INFLATION. FROM SURVEILLANCE. FROM CONTROL. FROM A SYSTEM THAT WASN'T BUILT FOR YOU.", body: "You don't have to fight the system. You don't have to protest. You just have to leave. Bitcoin is the door. And it's open to everyone." },
  { tag: "REASON #221", headline: "BY 2030 THERE WILL BE BILLIONS OF AI AGENTS OPERATING AUTONOMOUSLY — EVERY ONE OF THEM WILL NEED A WALLET. BITCOIN IS THE ONLY ANSWER.", body: "AI agents can't open bank accounts. They can't sign contracts. They can't wait 3 business days for a wire. They need programmable, permissionless, instant money. That's Bitcoin." },
  { tag: "REASON #222", headline: "MACHINES WILL TRADE WITH MACHINES. ROBOTS WILL PAY ROBOTS. THE ECONOMY OF THE FUTURE RUNS ON MACHINE-READABLE MONEY.", body: "When your self-driving car pays a toll, your robot orders parts, or your AI assistant subscribes to a service — they won't use a credit card. They'll use satoshis." },
  { tag: "REASON #223", headline: "AI CAN GENERATE INFINITE CONTENT, INFINITE CODE, INFINITE FAKES — BITCOIN IS ONE OF THE FEW THINGS AI CANNOT COUNTERFEIT", body: "In a world where everything digital can be faked, proof-of-work is proof of reality. Bitcoin is the unforgeable anchor in an age of synthetic everything." },
  { tag: "REASON #224", headline: "SPACEX IS BUILDING A MULTI-PLANETARY CIVILISATION — A MARS COLONY CANNOT USE EARTH'S BANKING SYSTEM WITH 22-MINUTE SIGNAL DELAYS", body: "You can't call your bank on Mars. SWIFT doesn't work at lightspeed delay. But Bitcoin's protocol doesn't care about distance. It only cares about blocks." },
  { tag: "REASON #225", headline: "STARLINK IS BRINGING INTERNET TO EVERY CORNER OF EARTH — AND WITH IT, BITCOIN ACCESS TO THE 1.3 BILLION STILL UNBANKED", body: "Satellite internet + Bitcoin = financial inclusion for every human with a phone. No bank branch needed. No government permission needed. Just a signal from space." },
  { tag: "REASON #226", headline: "THE MACHINE-TO-MACHINE ECONOMY COULD BE WORTH TRILLIONS — AND IT NEEDS A NATIVE CURRENCY", body: "IoT devices, autonomous vehicles, smart grids, robotic supply chains. Trillions of microtransactions per day between machines. Only Bitcoin Lightning can handle this at scale." },
  { tag: "REASON #227", headline: "HUMANOID ROBOTS WILL ENTER THE WORKFORCE THIS DECADE — THEY WILL NEED TO EARN, SAVE, AND SPEND. BITCOIN IS THEIR MONEY.", body: "Tesla Optimus, Figure, Boston Dynamics. When robots do labour, who holds their earnings? They can't have bank accounts. They need self-custodied digital bearer assets." },
  { tag: "REASON #228", headline: "AI + BITCOIN CREATES THE FIRST AUTONOMOUS ECONOMIC AGENTS — SOFTWARE THAT CAN OWN ASSETS, PAY FOR SERVICES, AND EARN REVENUE", body: "For the first time in history, non-human entities can be economically sovereign. AI agents with Bitcoin wallets can operate businesses without any human involvement." },
  { tag: "REASON #229", headline: "QUANTUM COMPUTING THREATENS TRADITIONAL ENCRYPTION — BUT BITCOIN'S CRYPTOGRAPHY CAN BE UPGRADED. THE PROTOCOL IS DESIGNED TO EVOLVE.", body: "Bitcoin uses SHA-256 and ECDSA/Schnorr today. If quantum computing advances, the network can soft-fork to quantum-resistant signatures — proposals such as BIP-360 are already being worked on. The threat is anticipated." },
  { tag: "REASON #230", headline: "IN THE AGE OF DEEPFAKES, SYNTHETIC MEDIA, AND AI-GENERATED REALITY, BITCOIN'S BLOCKCHAIN IS AN IMMUTABLE RECORD OF TRUTH", body: "When you can no longer trust your eyes or ears, you can still trust the ledger. Timestamped, cryptographically sealed, impossible to alter. Truth in a post-truth world." },
  { tag: "REASON #231", headline: "ASTEROID MINING COULD FLOOD EARTH WITH GOLD AND RARE METALS — DESTROYING THEIR SCARCITY. BITCOIN'S SCARCITY IS IMMUNE TO SPACE RESOURCES.", body: "NASA estimates asteroid 16 Psyche contains $10 quintillion in metals. When space mining makes gold abundant, only Bitcoin's mathematically enforced cap holds. 21 million. Forever." },
  { tag: "REASON #232", headline: "AUTONOMOUS DRONES DELIVERING PACKAGES WILL NEED TO PAY FOR AIRSPACE, CHARGING, AND MAINTENANCE — IN REAL TIME, WITH NO HUMAN.", body: "Amazon and Wing drones don't queue at banks. They need micropayment rails that settle instantly between machines. Lightning Network was built for exactly this." },
  { tag: "REASON #233", headline: "SMART GRIDS AND ENERGY MARKETS ARE MOVING TO REAL-TIME, PEER-TO-PEER SETTLEMENT — YOUR SOLAR PANEL WILL SELL EXCESS ENERGY FOR SATS", body: "Your home produces solar energy. Your neighbour's EV needs charging. Bitcoin enables direct, automated, instant settlement between the two. No utility company in the middle." },
  { tag: "REASON #234", headline: "3D PRINTING IS DECENTRALISING MANUFACTURING — BITCOIN IS DECENTRALISING MONEY. TOGETHER THEY CREATE A TRULY PEER-TO-PEER ECONOMY.", body: "Design a product anywhere. Print it anywhere. Pay for it with Bitcoin. No factories, no banks, no borders. The entire supply chain — from idea to payment — decentralised." },
  { tag: "REASON #235", headline: "SELF-DRIVING CARS WILL EARN MONEY AS ROBOTAXIS, PAY FOR FUEL, INSURANCE, AND TOLLS — ALL AUTONOMOUSLY, ALL IN BITCOIN", body: "A Tesla with no human driver earns revenue, pays its own costs, and accumulates savings. The car is its own economic agent. It needs money that doesn't require a human signer." },
  { tag: "REASON #236", headline: "AI DATA MARKETS WILL NEED TRUSTLESS PAYMENT SYSTEMS — MODELS WILL PAY FOR TRAINING DATA IN SATOSHIS, MICROPAYMENT BY MICROPAYMENT", body: "AI needs data. Data owners need compensation. Bitcoin Lightning enables pay-per-query, pay-per-token, pay-per-byte. Micropayments at a scale that credit cards cannot touch." },
  { tag: "REASON #237", headline: "THE METAVERSE, VIRTUAL WORLDS, AND DIGITAL ECONOMIES ALL NEED A NATIVE, BORDERLESS, UNCENSORABLE CURRENCY — BITCOIN WINS BY DEFAULT", body: "Virtual worlds don't respect national borders. Their economies can't run on dollars or euros. They need money that is as native to the internet as they are. That's Bitcoin." },
  { tag: "REASON #238", headline: "BRAIN-COMPUTER INTERFACES WILL LET YOU SEND BITCOIN WITH A THOUGHT — THE ULTIMATE FRICTIONLESS PAYMENT", body: "Neuralink and others are building direct neural interfaces. When thought-to-action latency approaches zero, Bitcoin becomes the first money you can spend at the speed of thought." },
  { tag: "REASON #284", headline: "EVERY MAJOR TECHNOLOGICAL REVOLUTION HAS REQUIRED A NEW FORM OF MONEY — AGRICULTURE GOT COINS. INDUSTRY GOT BANKS. THE DIGITAL AGE GETS BITCOIN.", body: "Money evolves with civilisation. Shells, metals, paper, digits. Each era demands money native to its technology. AI, space, and robotics demand money native to the internet. Bitcoin." },
  { tag: "REASON #304", headline: "THE CONVERGENCE OF AI, ROBOTICS, SPACE, AND BITCOIN ISN'T SCIENCE FICTION — IT'S THE NEXT 10 YEARS. AND BITCOIN IS THE ECONOMIC FOUNDATION FOR ALL OF IT.", body: "Every emerging technology needs a settlement layer. Permissionless. Borderless. Instant. Trustless. Scarce. There is only one candidate. There has only ever been one." },
  { tag: "REASON #305", headline: "BINANCE LOST AN ESTIMATED $6.3 BILLION IN A HOT-WALLET HACK IN OCT 2026 — THE BITCOIN NETWORK DIDN'T MISS A SINGLE BLOCK", body: "The largest crypto theft on record hit an exchange, not the protocol. Withdrawals were paused; Bitcoin kept producing blocks every ~10 minutes. Exchanges are banks with a crypto logo. Not your keys, not your coins — self-custody is the whole point." },
  { tag: "REASON #306", headline: "GALAXY RESEARCH: THE 2026 SELL-OFF WAS A HEDGE-FUND ARBITRAGE UNWIND — ETF HOLDINGS FELL JUST 11% WHILE THE PRICE FELL 53%", body: "Nine funds, including Millennium, Goldman Sachs and Tudor, cut 68,000 BTC of ETF exposure as the futures basis trade dried up. Everyone else added. Since the June low, US spot ETFs have added ~87,000 BTC. Hot money left; patient money stayed." },
  { tag: "REASON #307", headline: "SOUTH AFRICA'S FNB OPENED BITCOIN TO NEARLY 9 MILLION BANK CLIENTS IN OCT 2026 — FROM JUST R10 (ABOUT 60 CENTS)", body: "South Africa's second-largest bank now lets customers buy Bitcoin 24/7 straight from their banking app. When a bank this size moves, it's because its customers are demanding it. Buy wherever is easiest — then learn to hold your own keys." },
  { tag: "REASON #308", headline: "GERMANY'S SPARKASSEN SAVINGS BANKS STARTED SELLING BITCOIN IN THEIR APP IN OCT 2026", body: "Via DekaBank, participating Sparkassen launched Bitcoin trading on 19 Oct for €0.99 per order, rolling out bank by bank over the coming months. The most conservative savers in Europe can now buy Bitcoin where they keep their current account." },
  { tag: "REASON #309", headline: "STANDARD CHARTERED NOW LETS WEALTHY CLIENTS BUY BITCOIN DIRECTLY FROM THEIR BANK ACCOUNT — A FIRST FOR THE BANK IN ANY MARKET", body: "Launched in the UAE in Oct 2026 under a Dubai VARA licence, starting with professional investors, with more markets planned. One of the oldest names in global banking is now a Bitcoin on-ramp." },
  { tag: "REASON #310", headline: "NORTH AMERICA'S GRID WATCHDOG NOW WRITES BITCOIN MINERS INTO ITS RELIABILITY RULES — MINING IS PART OF THE ENERGY SYSTEM", body: "On 27 Oct 2026 NERC's board adopted reliability standards for large computational loads, including crypto mining facilities, and is filing them with FERC. Grid operators don't write rules for fads. They write them for permanent infrastructure." },
  { tag: "REASON #311", headline: "BITCOIN MINERS GET PAID TO SWITCH OFF — RIOT BOOKED $31.1 MILLION IN POWER-CURTAILMENT CREDITS IN THE FIRST HALF OF 2026", body: "When Texas demand spikes, miners power down in minutes and hand the electricity back to everyone else on the grid. No other large industrial load can disappear that fast. Bitcoin mining is the grid's shock absorber." },
  { tag: "REASON #312", headline: "MINING DIFFICULTY ROSE 11.75% IN OCTOBER 2026 — WITH BTC WELL BELOW ITS HIGH, THE NETWORK STILL RUNS AT OVER 1,000 EXAHASHES PER SECOND", body: "The 29 Oct retarget took difficulty to 148.36T, the highest since Nov 2025. Miners keep plugging in machines through the bear. Price is opinion. Hashrate is commitment — and the security of the network keeps growing." },
  { tag: "REASON #313", headline: "LIGHTNING IS REACHING THE CHECKOUT — SOAP MERCHANTS NOW TAKE LIGHTNING, AND ELIGIBLE CASH APP USERS CAN PAY A LIGHTNING QR FROM THEIR DOLLAR BALANCE", body: "Launched in Oct 2026 through Voltage, alongside exchange WhiteBIT adding Lightning deposits and withdrawals. Payments in seconds for near-zero network fees, 24/7. The open network quietly connects to the apps people already use." },
  { tag: "REASON #314", headline: "US DEBT ROSE FROM $38.4T TO $40.8T IN THE 12 MONTHS TO 3 DEC 2026 — ABOUT $6.6 BILLION A DAY", body: "That's Treasury's own Debt to the Penny data. $2.4 trillion of new debt in a single year, and someone has to pay for it — through taxes or through debasing the dollar. Bitcoin's supply grew by about 0.8% over the same period, on a schedule set in 2009." },
  { tag: "REASON #315", headline: "5 OF THE WORLD'S 29 SYSTEMICALLY IMPORTANT BANKS NOW OFFER BITCOIN CUSTODY OR TRADING — DEUTSCHE BANK SWITCHED ON CUSTODY ON 11 NOV 2026", body: "The Financial Stability Board's official list of global systemically important banks is 29 names long. Germany's largest bank now holds Bitcoin keys for institutional clients under EU MiCA rules — joining BNY, Standard Chartered, Santander and Morgan Stanley. The institutions aren't coming. They're here." },
  { tag: "REASON #316", headline: "BITCOIN CUSTODY IS NOW A FEDERALLY CHARTERED BANKING ACTIVITY — THE OCC HAS APPROVED 17 DIGITAL-ASSET BANK OR TRUST CHARTERS SINCE DEC 2025", body: "The OCC, which charters America's national banks, approved 17 digital-asset bank or trust charters in under a year. Coinbase received final approval in November 2026 and can now hold Bitcoin under federal fiduciary supervision, joining names already open including Fidelity, BitGo, Ripple, Circle and Paxos. Bitcoin firms once struggled to get a bank account. Now they are becoming banks." },
  { tag: "REASON #317", headline: "STRATEGY NOW HOLDS 852,500 BTC — MORE THAN 4% OF ALL THE BITCOIN THAT WILL EVER EXIST", body: "Its 30 Nov 2026 SEC filing shows another 1,195 BTC bought from 23 to 29 Nov at an average of $59,842 — after 457 BTC the week before — while the market was falling. One public company owns over 1 in every 25 coins that can ever be mined. The 21 million cap makes every one of those coins a permanent subtraction from what's left." },
  { tag: "REASON #318", headline: "BITCOIN DIFFICULTY DROPPED 9.1% ON 14 NOV 2026 — AND THE NETWORK STILL HASHES AT ABOUT 965 EXAHASHES A SECOND, WITH NO ONE IN CHARGE", body: "When the price falls and weaker miners switch off, blocks slow down — so every 2,016 blocks the protocol retunes itself to bring them back to ~10 minutes. The 14 Nov cut took difficulty from 148.36T to 134.82T; the issuance schedule didn't budge. The network still runs at nearly 1,000 exahashes per second. A monetary system that self-heals without anyone in charge." },
  { tag: "REASON #319", headline: "OVER 20.12 MILLION BITCOIN HAVE NOW BEEN MINED — FEWER THAN 878,000 ARE LEFT, AND THEY'LL TRICKLE OUT OVER THE NEXT 114 YEARS", body: "About 95.8% of all Bitcoin that will ever exist is already in circulation. The rest arrives on a fixed, falling schedule that halves roughly every four years until around 2140. No central bank can say what its money supply will be next year. Bitcoin can tell you to the satoshi for the next century." },
  { tag: "REASON #320", headline: "BTC IS TRADING BELOW ITS 200-WEEK MOVING AVERAGE (~$69K) — BEFORE 2026, EVERY WEEKLY CLOSE BELOW IT WAS AT LEAST 2.8x HIGHER TWO YEARS LATER", body: "In Kraken's weekly price data, closes below the 200-week average came in March 2020 and through 2022–23. Two years on, every one of them was worth between 2.8x and 7.6x more. The past is no promise — but the 200-week line has marked where patient people quietly stack sats while everyone else panics." },
  { tag: "REASON #321", headline: "AI AGENTS CAN NOW PAY FOR INFERENCE IN BITCOIN — AFTER ONE APP BLOCKED $323 MILLION IN CARD FRAUD IN JUST A FEW DAYS", body: "In late August 2026, OpenCode's CEO posted a Stripe dashboard showing $323 million in blocked card fraud over a few days — the cost of selling irreversible compute on a reversible payment rail. On 12 Nov, Lightning Labs released pi402, so a coding agent can pay per request over Lightning, with no account, API key or credit card. Software is already paying software, in sats." },
  { tag: "REASON #322", headline: "A HARDWARE WALLET IS ONLY AS TRUSTWORTHY AS THE PATH IT TOOK TO REACH YOU — TREZOR FOUND SPY IMPLANTS IN THREE DEVICES AND CUT 80% OF ITS RESELLERS", body: "In Nov 2026 Trezor confirmed three Safe 5 wallets from reseller CryptoBilis had hidden boards that copied recovery phrases and tried to send them over the mobile network. Firmware 2.13.1 stops the implants that were found, and Trezor cut its reseller network by about 80%. Self-custody is the point of Bitcoin — so buy direct from the maker, verify the device, and never let anyone else see your seed words." },
  { tag: "REASON #323", headline: "THE US IS BUILDING VAULTS FOR AN ESTIMATED 198,000 TO 328,000+ BTC — ABOUT 1–1.6% OF ALL BITCOIN THAT WILL EVER EXIST, WHICH BY ORDER ISN'T TO BE SOLD", body: "Executive Order 14233 created the Strategic Bitcoin Reserve in March 2025 and bars routine sales. In Nov 2026 the former White House crypto lead said Treasury is setting up a mix of self-custody and third-party custody while agencies re-audit their holdings. Governments don't build vaults for things they plan to dump." },
  { tag: "REASON #324", headline: "INVESTIGATORS FROZE ABOUT HALF OF THE BIGGEST CRYPTO HEIST EVER — MORE THAN $2.7 BILLION — BECAUSE EVERY MOVE ON A PUBLIC LEDGER IS VISIBLE", body: "North Korea-linked actors stole more than $6 billion from Binance in late October 2026. Within two weeks the Justice Department said efforts had frozen more than $2.7 billion — about half the breach — with courts authorizing seizure or restraint of over $1.2 billion. Cash in a suitcase leaves no trail. Coins on a public ledger do. That's why 'Bitcoin is for criminals' was always backwards." },
  { tag: "REASON #325", headline: "KAZAKHSTAN IS SWAPPING ELECTRICITY FOR BITCOIN — MINERS ON A 300 MW STATE POWER QUOTA HAND 10% OF THEIR NET OUTPUT TO THE NATIONAL CRYPTO RESERVE", body: "Bitcoin is the only money you can produce directly from energy. Kazakhstan's strategic-mining rules, detailed on 17 Nov 2026, give big miners 10-year power contracts at capped prices in return for 10% of what they mine after power costs. The reserve they feed started with about $700 million; roughly $190 million (27%) was invested by the end of October. Surplus power in, an asset nobody can print out." },
  { tag: "REASON #326", headline: "WHEN WEST TEXAS POWER SPIKED IN NOV 2026, MINERS SWITCHED OFF ~65 EXAHASHES — ABOUT 71% OF THE NETWORK'S DROP — AND CAME BACK WITHIN A DAY", body: "Hashrate Index found the 14 Nov difficulty cut was driven by power prices, not the Bitcoin price. When wind output collapsed and evening prices jumped, Texas miners — about 17% of global hashrate — powered down and left the electricity to everyone else. When prices eased, hashrate climbed back near 1,100 EH/s within a day, even as BTC fell 13%. No other industrial load bends to the grid like this." },
  { tag: "REASON #327", headline: "FINANCIAL ADVISERS HAVE GROWN THEIR BITCOIN ETF HOLDINGS FOR 9 STRAIGHT QUARTERS — TO A RECORD 144,307 BTC", body: "Galaxy Research's count of Q3 2026 13F filings, published in Nov, shows US institutions held a record 356,491 BTC through spot ETFs after adding 49,229 BTC in the quarter. Advisers and wealth platforms now own 40.5% of it, and Wells Fargo became the largest reported holder with 30,553 BTC. Traders think in weeks. Wealth managers allocate for decades — and they keep adding." },
  { tag: "REASON #328", headline: "ABU DHABI'S SOVEREIGN FUNDS HELD ~$1.09 BILLION OF BLACKROCK'S BITCOIN ETF — FOR ONE OF THEM IT'S 54% OF ITS DISCLOSED US PORTFOLIO", body: "Filings in mid-Nov 2026 show Mubadala (14.7 million IBIT shares) and the Abu Dhabi Investment Council (8.2 million) didn't sell a single share in Q3. For the Council, IBIT is its largest reported US holding: $389 million of $717 million. Sovereign wealth funds invest across generations. Some have chosen Bitcoin." },
  { tag: "REASON #329", headline: "RUSSIANS CAN LEGALLY BUY BITCOIN FROM 17 NOV 2026 — THEY WERE ALREADY AN ESTIMATED 15–20% OF TRAFFIC ON ASIA'S BIGGEST CRYPTO EXCHANGES", body: "The Bank of Russia approved just three assets for retail buyers — Bitcoin, Ether and USDT — capped at ₽300,000 (about $3,600) a year per broker. A senior Finam executive estimates Russians already made up 15–20% of traffic on the largest Asian exchanges. Governments don't lead Bitcoin adoption; their citizens do, and the law follows. The network doesn't pick sides — the same rules apply to everyone." },
  { tag: "REASON #330", headline: "BITCOIN IS NOW SWITCHED ON AT SQUARE'S CHECKOUT FOR ELIGIBLE US SELLERS — ON A $20 SALE, 1% IS 20¢ VS 67¢ FOR A CARD TAP", body: "Square finished rolling out Lightning payments to eligible US sellers outside New York on 10 Nov 2026. Processing is free until 31 Dec 2026, then 1% — against 2.6% + 15¢ for an in-person card payment on Square's free plan. Sellers can keep dollars or sats, and a Bitcoin payment can't be charged back. Lower fees and final settlement: that's how Bitcoin wins the checkout." },
  { tag: "REASON #331", headline: "EVEN AFTER ITS WORST WEEK SINCE 2022, BITCOIN'S 5 DEC 2026 LOW (~$40,700) WAS 2.6x ITS NOV 2022 CYCLE LOW — ABOUT +27% A YEAR, MEASURED FROM WORST DAY TO WORST DAY", body: "On 21 Nov 2022 BTC bottomed near $15,480. On 5 Dec 2026, after a ~23% one-week fall on a cryptography scare, it bottomed near $40,700 on Kraken. Bear-market lows keep stepping up: ~$172 in 2015, ~$3,200 in 2018, ~$15,500 in 2022. Judge Bitcoin by its worst days and it is still compounding." },
  { tag: "REASON #332", headline: "UK INFLATION ROSE TO 3.6% IN OCT 2026 — £1 FROM JAN 2009, WHEN BITCOIN LAUNCHED, NOW BUYS WHAT 59P DID THEN", body: "The ONS release on 18 Nov put the CPI index at 144.9, up from 84.9 in January 2009 — prices up 71%, while the Bank of England's target is 2% a year. Every year the pound buys less, by design. Bitcoin's supply schedule hasn't changed once since 2009, and no committee can change it." },
  { tag: "REASON #333", headline: "BITCOIN'S SECURITY HAPPENS IN THE OPEN — A NODE-STALL BUG FOUND BY AN AI SCAN WAS FIXED, SHIPPED IN 3 RELEASE LINES, THEN PUBLISHED ON 20 NOV 2026", body: "CVE-2026-117348 let a peer briefly stall a node. An automated LLM scan flagged it on 8 Jul; a fix was merged on 6 Aug; Bitcoin Core 32.1, 31.3 and 30.5 shipped it; the full write-up went public on 20 Nov, 135 days after the first report. No funds at risk, no secret patches. Try reading your bank's bug reports." },
  { tag: "REASON #334", headline: "LEVERAGE GETS LIQUIDATED — BITCOIN IN YOUR OWN WALLET DOESN'T. $1.8 BILLION OF LEVERAGED CRYPTO BETS WERE WIPED OUT IN 24 HOURS ON 21 NOV 2026", body: "As BTC slid to about $55,100, CoinGlass data showed $1.8 billion of leveraged positions force-closed — $1.3 billion (about 72%) of them bets on higher prices. Nobody holding Bitcoin outright in their own wallet got a margin call. The price fell; their coins stayed exactly where they were. Skip the leverage, hold the asset, and a bad week is just a bad week." },
  { tag: "REASON #335", headline: "BANKS FOLLOW THEIR CUSTOMERS — ISRAEL DISCOUNT BANK SWITCHED ON BITCOIN ON 26 NOV 2026. WITH LEUMI DUE IN 2027, 44% OF ISRAEL'S BANK ASSETS ARE IN", body: "Bitcoin never needed a bank's permission — but banks need Bitcoin to keep their customers. Discount (15% of Israel's banking assets) now lets clients buy, hold and sell BTC in its app. Leumi, the largest (29%), plans its service for early 2027. The catch: Discount's coins can't be withdrawn to your own wallet. A bank is a fine on-ramp. Your own keys are the destination." },
  { tag: "REASON #336", headline: "SCARCITY IS A POLICY NOBODY CAN AMEND — A BILL TO LOCK US GOVERNMENT BITCOIN AWAY FOR 20 YEARS REACHED THE HOUSE FLOOR ON 24 NOV 2026", body: "H.R. 8957 cleared committee 28–21. Reserve bitcoin could not be 'sold, swapped, auctioned, encumbered, or otherwise disposed of' for at least 20 years. By then, on Bitcoin's fixed schedule, about 20.97 million of the 21 million coins — 99.9% — will already exist. It still needs the House, the Senate and a signature. But the world's largest economy is debating a 20-year hold." },
  { tag: "REASON #337", headline: "ADOPTION STARTS WITH PEOPLE, THEN THE LAW CATCHES UP — UKRAINE, 7TH OF 117 COUNTRIES FOR CRYPTO USE, VOTED 271–8 TO LEGALISE IT ON 25 NOV 2026", body: "Ukrainians used crypto long before Kyiv wrote rules for it — Chainalysis's 2026 adoption index ranks the country 7th in the world. Once signed, the law takes effect in July 2027 with an 18% income tax plus a 5% military levy. Its backers estimate up to ₴15 billion (about $330 million) a year in revenue. Governments that ignored Bitcoin are now writing it into the tax code." },
  { tag: "REASON #338", headline: "BITCOIN IS A BEARER ASSET THAT FITS ANY WRAPPER — SWITZERLAND'S FIRST SPOT BITCOIN FUND BEGAN TRADING ON 26 NOV 2026", body: "BIT Asset Management's FINMA-approved BBIT listed on SIX Swiss Exchange with 350 BTC in cold storage at AMINA Bank, for institutions whose rules only allow regulated funds. Malaysia's first spot Bitcoin ETF is set to list on 2 Dec. One open network, packaged for every rulebook — while US spot ETFs already hold about 5.7% of all the Bitcoin that will ever exist." },
  { tag: "REASON #339", headline: "NO PRICE DROP CAN MINT ONE EXTRA COIN — BTC SITS ~30% BELOW JPMORGAN'S ~$86K PRODUCTION-COST ESTIMATE, YET DIFFICULTY ROSE 7.6% ON 27 NOV 2026", body: "Gold miners dig more when the price rises. Bitcoin miners just compete harder for the same fixed reward. JPMorgan called 'capitulation' on 25 Nov, citing Strategy's record-low 0.88x NAV multiple. Two days later the retarget took difficulty from 134.82T to 145.09T — about 1,040 exahashes a second of security. Supply doesn't respond to price, panic or analysts." },
  { tag: "REASON #340", headline: "THE BASE IS BUILT WHEN MOST HOLDERS ARE UNDERWATER — A RECORD 11.6 MILLION BTC, ABOUT 58% OF SUPPLY, WAS AT A LOSS AFTER THE DROP TO ~$55K", body: "Glassnode data (CoinDesk, 24 Nov 2026). The last times this many coins were underwater — Dec 2018, Mar 2020, Nov 2022 — were major lows; two years later BTC's weekly close on Kraken was 5.8x, 7.6x and 5.7x higher. Only holders of 100–10,000 BTC were accumulating. Coins move from the impatient to the patient. The past is no promise." },
  { tag: "REASON #341", headline: "MOST QUANTUM RISK IS IN YOUR OWN HANDS — ~64% OF BITCOIN HAS NEVER SHOWN ITS PUBLIC KEY, AND 73% OF THE 7.16M 'EXPOSED' BTC IS FROM ADDRESS REUSE", body: "A reproducible census posted to the Delving Bitcoin forum on 18 Nov 2026 counted 7,164,754 BTC (35.6% of supply) behind keys already visible on-chain, close to Glassnode's 7.12 million. A visible key lets no one take coins today, and quantum-resistant upgrades (BIP 360, 361, 362) are debated in the open. Use a fresh address every time. Hold your own keys." },
  { tag: "REASON #342", headline: "BITCOIN MINING TURNS ELECTRICITY INTO MONEY AND HEAT — CANAAN'S NORDIC HASH-TO-HEAT NETWORK HIT ~12 MW ON 25 NOV 2026, ENOUGH FOR ~8,000 HOMES", body: "Two repeat customers ordered 430 more water-cooled miners that make ~80°C water for district heating, replacing heat from burning fuel. 12 MW across ~8,000 homes is about 1.5 kW of continuous heat per home. A boiler gives you heat. A miner gives you the same heat and pays you in sats — and it can throttle down when power prices spike." },
  { tag: "REASON #343", headline: "BITCOIN'S RULES CAN'T BE HIJACKED, ONLY ITS PLUMBING — A 20 NOV 2026 ATTACK DIVERTED UP TO 1.9 EH/S (~0.2% OF THE NETWORK), AND THE FIX IS FREE", body: "Braiins found attackers forging internet routes to steer miners on old, unencrypted Stratum V1 links to an imposter pool — 1,050 to 1,600 sites at a time. They skimmed some miners' rewards, but no coins from anyone's wallet and not one consensus rule. The fix — Stratum V2, or V1 over verified TLS — is open-source. Weak spots get found, published and patched in public." },
  { tag: "REASON #344", headline: "NEW SUPPLY HALVES AGAIN IN ~500 DAYS — 450 TO 225 BTC A DAY BY ABOUT APRIL 2028. IN ONE WEEK OF NOV 2026, STRATEGY ALONE BOUGHT 457 BTC", body: "That's a full day of new coins, bought by one company. Block 1,050,000 cuts the mining reward from 3.125 to 1.5625 BTC. With 71,826 blocks to go from block 978,174 (30 Nov 2026), that's about 499 days at ten minutes a block. The schedule was written in 2009 and no one can move it. Demand can rise. Supply can't." },
  { tag: "REASON #345", headline: "WHEN BITCOIN TRADES BELOW WHAT ITS HOLDERS PAID, PATIENCE HAS ALWAYS WON — ON 4 DEC 2026 BTC FELL BELOW ITS ~$52K REALISED PRICE FOR THE FIRST TIME SINCE JAN 2023", body: "Realised price is the average price at which every coin last moved — the market's total cost basis. Coin Metrics data put MVRV (market value ÷ realised value) at 0.83 on 5 Dec. It had been below 1 on 775 earlier days since 2011 — in 2011, 2014–15, 2018–19, March 2020 and 2022–23. Two years after every one of them, BTC was higher: at least 1.8x, and about 7.8x at the median. The past is no promise. But this is where patient people have bought." },
  { tag: "REASON #346", headline: "BITCOIN UPGRADES BY OPEN CONSENSUS, NOT DECREE — A DAY AFTER THE US SAID AI HAD FOUND WEAKNESSES IN SOME CRYPTOGRAPHY, 9 CORE DEVELOPERS MADE POST-QUANTUM SIGNATURES THEIR TOP PRIORITY", body: "On 3 Dec 2026, Pieter Wuille, Matt Corallo and seven others — signing as individuals — said they aim to draft a post-quantum signature scheme, its Script integration and at least one new output type by the end of January 2027. They knew of no concrete attack, and said adoption 'will depend on Bitcoin's users'. The last big signature upgrade, Taproot, went from assigned BIP (19 Jan 2020) to activation (14 Nov 2021) in under 22 months. No CEO decides. Users do." },
  { tag: "REASON #347", headline: "BITCOIN SETTLES ANY AMOUNT ON ANY DAY — ON SUNDAY 6 DEC 2026 BINANCE MOVED 248,597 BTC (~$11.7 BILLION) TO FRESH ADDRESSES IN ABOUT 3 HOURS, FOR UNDER $12 IN FEES", body: "No bank was open and none was needed. As a quantum precaution, Binance emptied a cold wallet whose public key was already on-chain — about 1.2% of all bitcoin ever mined, re-secured in one afternoon. River moved its 32,231.62 BTC the day before, and CoinDesk matched every new address to River's public reserves page. Try auditing a bank vault from your sofa." },
  { tag: "REASON #348", headline: "BITCOIN IS NEUTRAL MONEY THAT FITS ANY RULEBOOK — MALAYSIA LISTED WHAT IS BILLED AS THE WORLD'S FIRST SHARIAH-COMPLIANT SPOT BITCOIN ETF ON 2 DEC 2026. MUSLIMS ARE ~2 BILLION PEOPLE, A QUARTER OF HUMANITY", body: "The Halogen Shariah Bitcoin ETF holds physical bitcoin with BitGo, is certified by Amanie Advisors and was Bursa Malaysia's most-traded ETF on day one. A bearer asset with no issuer, no debt and no interest behind it can be structured to meet rules that interest-bearing products can't. Pew counts 2.0 billion Muslims, 25.6% of the world (2020). Scholars still differ on Bitcoin — but the door is now open on a national stock exchange." },
  { tag: "REASON #349", headline: "NEUTRAL MONEY DOESN'T PICK SIDES — ON 1 DEC 2026 RUSSIA'S BIGGEST BANK PUT BITCOIN IN ITS APP, WHICH SERVES 100M+ CUSTOMERS IN A COUNTRY OF ~144M, AND MOSCOW EXCHANGE LISTED IT", body: "Sberbank's crypto wallet lets customers buy, hold and send BTC after an eight-question test, with a ₽300,000 (~$3,600) yearly cap per broker for most retail buyers. T-Bank launched its own wallet that week, and the Moscow and SPB exchanges began trading BTC against the rouble. On 2 Dec, Slovakia's Tatra banka announced it is the first bank there to offer Bitcoin. East or West, the same 21 million coins, the same rules." },
  { tag: "REASON #350", headline: "COMPETITION MAKES BITCOIN HARDER TO ATTACK EVERY YEAR — HASHPRICE HIT A RECORD LOW UNDER 2¢ PER TERAHASH A DAY IN DEC 2026, YET THE NETWORK RUNS ~44 MILLION TIMES THE HASHPOWER OF 2013", body: "In January 2013 the whole network ran about 22.1 TH/s and a single terahash earned roughly $2,490 a day. On 5 Dec 2026 Hashrate Index put hashprice at $19.28 per PH/s — about $0.019 per TH — while mempool.space showed ~989 EH/s, or 989 million TH/s. Revenue per machine has collapsed; the security behind every coin grew 44-million-fold. Miners keep competing because the prize is fixed: 3.125 BTC a block." },
  { tag: "REASON #351", headline: "IN 1933 AMERICANS WERE ORDERED TO HAND IN THEIR GOLD AT $20.67 AN OUNCE — WITHIN A YEAR GOLD WAS RESET TO $35, A 41% CUT IN WHAT A DOLLAR COULD BUY IN GOLD", body: "Executive Order 6102 (5 Apr 1933) required gold coin, bullion and certificates to be delivered to the Federal Reserve. The Gold Reserve Act of January 1934 then reset gold to $35 an ounce. $20.67 ÷ $35 = 0.59 — each dollar bought 41% less gold, and the savers who complied took the hit. Gold must sit somewhere it can be found. Bitcoin in self-custody is 12 or 24 words you can carry in your head across any border." },
  { tag: "REASON #352", headline: "THE LONGER BITCOIN SURVIVES, THE LONGER IT'S LIKELY TO SURVIVE — 6,547 DAYS AND 979,000+ BLOCKS SINCE 3 JAN 2009, THROUGH FIVE DRAWDOWNS OF 68% TO 93%", body: "The Lindy effect: for non-perishable things like ideas and technologies, every year survived adds to the expected remaining lifespan. Bitcoin has outlasted exchange collapses, national bans, hacks, forks, a Covid crash and, in Dec 2026, a cryptography scare. Nearly 18 years in, it still produces a block roughly every ten minutes, and its supply schedule has never changed." },
  { tag: "REASON #353", headline: "PUBLIC COMPANIES NOW HOLD ~1.28 MILLION BTC — MORE THAN ALL US SPOT ETFS. ON 4 DEC 2026, AS BTC BROKE BELOW $50K, TWENTY ONE BOUGHT MORE WITH CASH", body: "Twenty One (XXI) added 93.59 BTC at ~$53,426 on 3 Dec and 100.98 BTC at ~$49,516 on 4 Dec, passing Metaplanet as the second-largest public holder with ~44,035 BTC. Not every treasury held firm — Metaplanet said it may sell up to ~15% of its coins. But CoinGecko's tally of public companies (1,282,480 BTC) tops the 1,162,436 BTC held by US spot ETFs on 4 Dec. A buyer class that barely existed before 2020 now owns over 6% of all bitcoin." },
  { tag: "REASON #354", headline: "THERE'S NOTHING ON BITCOIN'S LEDGER TO 'DECRYPT LATER' — IT'S PUBLIC BY DESIGN. THE NSA'S 2 DEC 2026 WARNING IS ABOUT HIDDEN DATA; BITCOIN'S JOB IS SIGNATURES, AND THOSE CAN BE UPGRADED", body: "The NSA warned that adversaries are stockpiling encrypted information to crack once they can. Bitcoin transactions aren't encrypted at all — they are signed and broadcast for anyone to check. What protects a coin is its signature, and most coins sit behind a hash that shows no public key until they're spent. Developers are looking at hash-based signatures, the approach behind NIST's SLH-DSA standard — and OpenAI and Anthropic said on 5 Dec their findings don't affect NIST's post-quantum standards." },
];

POSTS.forEach((p, i) => { p.scheme = i % 4; });

// Deep link: ?reason=305 or #reason-305 opens that reason first.
function initialPostIndex() {
  try {
    const m = (window.location.search + window.location.hash).match(/reason[=-](\d+)/i);
    if (m) {
      const i = POSTS.findIndex((p) => p.tag === `REASON #${m[1]}`);
      if (i >= 0) return i;
    }
  } catch (e) { /* ignore */ }
  return Math.floor(Math.random() * POSTS.length);
}

// Deep link: ?page=work or #work opens the Work with us page.
function readPage() {
  try {
    const q = new URLSearchParams(window.location.search);
    if ((q.get("page") || "").toLowerCase() === "work") return "work";
    if (/#work\b/i.test(window.location.hash)) return "work";
  } catch (e) { /* ignore */ }
  return "home";
}

const YEARLY_LOWS = [
  { y: "2012", v: 4 },{ y: "2013", v: 65 },{ y: "2014", v: 275 },{ y: "2015", v: 172 },
  { y: "2016", v: 365 },{ y: "2017", v: 780 },{ y: "2018", v: 3200 },{ y: "2019", v: 3400 },
  { y: "2020", v: 3850 },{ y: "2021", v: 28700 },{ y: "2022", v: 15480 },{ y: "2023", v: 16500 },
  { y: "2024", v: 38500 },{ y: "2025", v: 74522 },{ y: "2026", v: 40700, current: true },
];

const LINKS = [
  { label: "Power Law", url: "https://charts.bitbo.io/long-term-power-law/", icon: "📈" },
  { label: "Realized Price", url: "https://charts.bitbo.io/realized-price/", icon: "💰" },
  { label: "On-Chain", url: "https://charts.checkonchain.com/", icon: "⛓" },
  { label: "CryptoQuant", url: "https://cryptoquant.com/asset/btc/chart/market-indicator", icon: "📊" },
  { label: "Yearly Lows", url: "https://www.bitcoinmagazinepro.com/charts/bitcoin-yearly-lows/", icon: "📉" },
  { label: "Porkopolis", url: "https://www.porkopolis.io/thechart/", icon: "🐷" },
];

const FUNDAMENTALS = [
  {
    title: "ENERGY MONETIZATION",
    subtitle: "Capture. Transfer. Store.",
    body: "Bitcoin converts stranded energy — flared gas, remote hydro, volcanic geothermal, excess solar — into transferable value. A shipping container of miners and a satellite link. That's the entire infrastructure needed to monetize energy anywhere on Earth.",
    icon: "⚡",
  },
  {
    title: "ENERGY TELEPORTATION",
    subtitle: "Move value at the speed of light.",
    body: "Once energy is encoded as BTC, it can be transmitted anywhere on the planet in minutes. No wires, no pipelines, no shipping routes, no intermediaries. You are teleporting stored energy value from a volcano in El Salvador to a buyer in Tokyo.",
    icon: "🌍",
  },
  {
    title: "INCORRUPTIBLE STORAGE",
    subtitle: "Energy that doesn't leak, expire, or decay.",
    body: "Unlike batteries that degrade, BTC holds energy value indefinitely. It doesn't corrode, evaporate, or lose charge. The energy you captured today is retrievable in 50 years with zero loss. The hardest money ever created.",
    icon: "🔋",
  },
  {
    title: "UNHACKABLE & SECURE",
    subtitle: "Since 2009. Zero breaches. $1T+ bounty.",
    body: "Every nation-state, every hacker collective, every intelligence agency has had since 2009 and a trillion-dollar-plus incentive to break Bitcoin. None have succeeded. The protocol is secured by mathematics, not institutions.",
    icon: "🔒",
  },
  {
    title: "PEER TO PEER",
    subtitle: "No middlemen. No permission. No delay.",
    body: "Two people, anywhere on Earth, can exchange value directly — no bank, no payment processor, no government approval. Settlement in minutes, not days. 24/7/365. The first truly peer-to-peer monetary system.",
    icon: "🤝",
  },
  {
    title: "PROPERTY RIGHTS FOR 8 BILLION",
    subtitle: "No minimum balance. No application. No denial.",
    body: "1.3 billion adults have no bank account. Bitcoin requires only a phone. No credit check, no ID, no minimum deposit, no account fees. True financial inclusion — not as charity, but as a fundamental right enforced by code.",
    icon: "🏛",
  },
  {
    title: "UNSEIZABLE",
    subtitle: "12 words. Infinite sovereignty.",
    body: "No government, no court, no army can confiscate Bitcoin held in self-custody. 12 words in your head and you cross any border with your entire wealth intact. No other asset in human history has offered this property.",
    icon: "🛡",
  },
  {
    title: "LARGEST DECENTRALISED NETWORK",
    subtitle: "Mission-aligned. Globally coordinated. Unstoppable.",
    body: "Hundreds of thousands of nodes across every continent, secured by more computing power than any system ever built. All participants — miners, developers, holders — are aligned by the same incentive: protect the network.",
    icon: "🌐",
  },
  {
    title: "OPEN SOURCE ALIGNMENT",
    subtitle: "My win is your win. Your win is my win.",
    body: "Bitcoin is the only asset where all holders benefit from every other holder's success. A collaborative, open-source marketplace where even competitors are allies. Aligned capital — the more people who hold it, the stronger it gets for everyone.",
    icon: "🤲",
  },
  {
    title: "PERFECTLY DIVISIBLE",
    subtitle: "100,000,000 satoshis per Bitcoin.",
    body: "Each Bitcoin splits into 100 million units. You can buy $1 worth or $1 billion worth. No other hard asset offers this granularity. Gold can't be shaved to the microgram. Cash stops at the penny. Bitcoin goes 6 orders of magnitude deeper.",
    icon: "🔬",
  },
  {
    title: "INSTANTLY VERIFIABLE",
    subtitle: "Trust no one. Verify everything.",
    body: "Any person can run a node and independently verify every transaction in Bitcoin's entire history. No auditor needed. No trust required. The ledger is open, immutable, and transparent to all 8 billion people on Earth.",
    icon: "✓",
  },
  {
    title: "ABSOLUTELY SCARCE",
    subtitle: "21,000,000. Forever. No exceptions.",
    body: "No CEO can issue more. No government can inflate it. No emergency can change the cap. For the first time in human history, we have an asset with mathematically enforced absolute scarcity. Not even gold can claim this.",
    icon: "💎",
  },
  {
    title: "CENSORSHIP RESISTANT",
    subtitle: "No transaction can be blocked or reversed.",
    body: "No entity can prevent you from sending or receiving Bitcoin. No freeze orders, no sanctions lists, no bank holidays. If you have an internet connection — or even a radio — you can transact. Financial free speech.",
    icon: "📡",
  },
  {
    title: "BORDERLESS",
    subtitle: "One network. Every nation. Zero friction.",
    body: "Bitcoin doesn't recognise borders, jurisdictions, or time zones. A farmer in Nigeria and a fund manager in Zurich use the same network, the same rules, the same money. No exchange rates. No correspondent banks. No delay.",
    icon: "✈",
  },
  {
    title: "IMMUTABLE",
    subtitle: "What is written cannot be unwritten.",
    body: "Every transaction ever made is permanently recorded. No government can rewrite history. No corporation can alter the books. The ledger is final, transparent, and eternal. Truth encoded in mathematics.",
    icon: "📜",
  },
  {
    title: "PERMISSIONLESS",
    subtitle: "No gatekeeper. No application. No approval.",
    body: "Anyone can build on Bitcoin. Anyone can hold it. Anyone can send it. No terms of service, no account application, no KYC for self-custody. The only global financial network with zero barriers to entry.",
    icon: "🚪",
  },
];

function ValueTile() {
  const [vi, setVi] = useState(0);
  const [vFade, setVFade] = useState(true);
  const [vReset, setVReset] = useState(0);
  const go = useCallback((n) => {
    setVFade(false);
    setTimeout(() => { setVi(n); setVFade(true); }, 200);
  }, []);
  useEffect(() => {
    const t = setInterval(() => go((vi + 1) % FUNDAMENTALS.length), 13000);
    return () => clearInterval(t);
  }, [vi, go, vReset]);
  const f = FUNDAMENTALS[vi];
  return (
    <div
      onClick={() => { go((vi + 1) % FUNDAMENTALS.length); setVReset((k) => k + 1); }}
      style={{
        background: D2, padding: "clamp(10px, 2%, 18px)",
        overflow: "hidden", cursor: "pointer", userSelect: "none",
        display: "flex", flexDirection: "column", width: "100%", height: "100%",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <TileLabel text="Fundamental Value" accent={O} />
        <span style={{ fontSize: "clamp(9px, 0.65vw, 9px)", color: G2, fontFamily: "var(--mono)" }}>{vi + 1}/{FUNDAMENTALS.length}</span>
      </div>
      <div style={{ opacity: vFade ? 1 : 0, transition: "opacity 0.2s ease", flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: "clamp(8px, 1.5%, 14px)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "clamp(8px, 1%, 10px)" }}>
          <span style={{ fontSize: "clamp(18px, 2.5vw, 32px)" }}>{f.icon}</span>
          <div>
            <div style={{ fontSize: "clamp(13px, 1.6vw, 20px)", fontWeight: 900, color: W, fontFamily: "var(--sans)", lineHeight: 1.1 }}>{f.title}</div>
            <div style={{ fontSize: "clamp(8px, 0.85vw, 11px)", color: O, fontFamily: "var(--mono)", fontWeight: 700, marginTop: 2 }}>{f.subtitle}</div>
          </div>
        </div>
        <p style={{
          fontSize: "clamp(9px, 1.05vw, 13px)", lineHeight: 1.5, color: G4,
          fontFamily: "var(--sans)", fontWeight: 400, margin: 0,
        }}>{f.body}</p>
      </div>
      <div style={{ height: 3, background: D3, borderRadius: 2, overflow: "hidden", marginTop: "auto" }}>
        <div style={{ width: `${((vi + 1) / FUNDAMENTALS.length) * 100}%`, height: "100%", background: O, borderRadius: 2, transition: "width 0.4s ease" }} />
      </div>
    </div>
  );
}

// On-chain snapshot: values as of 30 Nov 2026 (bitcoin-data.com / BGeometrics free delayed data). Update periodically.
const METRICS_ASOF = "30 Nov 2026";
const METRICS = [
  {
    label: "TMMP", value: "$77.4K", subtitle: "True Market Mean Price",
    desc: "Average on-chain cost basis for active investors using Cointime Economics. Price below it = the average active investor is underwater.",
    rows: [{ l: "Realized Price", v: "~$52.9K", a: G4 }, { l: "STH Cost Basis", v: "~$71.5K", a: G4 }, { l: "Signal", v: "BELOW ACTIVE COST BASIS", a: O }],
    accent: E, source: "bitcoin-data.com",
  },
  {
    label: "MVRV", value: "1.13", subtitle: "Market Value to Realized Value",
    desc: "Below 1.0 = historically the best buying opportunities; above 3.7 = overheated. Low-range today, far below cycle-top levels.",
    rows: [{ l: "Overvalued", v: "> 3.7", a: G3 }, { l: "Undervalued", v: "< 1.0", a: E }, { l: "Current", v: "1.13 — LOW RANGE", a: O }],
    accent: O, source: "bitcoin-data.com",
  },
  {
    label: "NUPL", value: "0.11", subtitle: "Net Unrealized Profit/Loss",
    desc: "Measures the overall profit or loss of all BTC holders. Near zero = capitulation zone where cycles historically bottom; above 0.75 = euphoria.",
    rows: [{ l: "Euphoria", v: "> 0.75", a: G3 }, { l: "Capitulation", v: "< 0.0", a: E }, { l: "Current", v: "HOPE / FEAR", a: O }],
    accent: E, source: "bitcoin-data.com",
  },
  {
    label: "SOPR", value: "0.98", subtitle: "Spent Output Profit Ratio",
    desc: "Ratio of price sold vs price paid. Below 1.0 = holders selling at a loss. Hovering around 1.0 = coins changing hands near breakeven.",
    rows: [{ l: "Profit Taking", v: "> 1.05", a: G3 }, { l: "Loss Selling", v: "< 1.0", a: E }, { l: "Current", v: "SELLING AT A LOSS", a: O }],
    accent: O, source: "bitcoin-data.com",
  },
  {
    label: "MVRV Z", value: "0.22", subtitle: "MVRV Z-Score",
    desc: "Standard deviation of MVRV from mean. Green zone (< 0.5) has historically marked generational buying opportunities; > 7 marks tops.",
    rows: [{ l: "Overheated", v: "> 7.0 (red)", a: G3 }, { l: "Opportunity", v: "< 0.5 (green)", a: E }, { l: "Current", v: "IN THE GREEN ZONE", a: O }],
    accent: E, source: "bitcoin-data.com",
  },
  {
    label: "STH-MVRV", value: "0.83", subtitle: "Short-Term Holder MVRV",
    desc: "Price vs cost basis of recent buyers (< 155 days). Below 1.0 means new investors are underwater — a classic accumulation signal.",
    rows: [{ l: "STH Cost Basis", v: "~$71.5K", a: G4 }, { l: "Price (30 Nov)", v: "~$59.7K", a: O }, { l: "STH P/L", v: "~17% UNDERWATER", a: E }],
    accent: O, source: "bitcoin-data.com",
  },
];

function MetricsTile() {
  const [mi, setMi] = useState(0);
  const [mFade, setMFade] = useState(true);
  const go = useCallback((n) => {
    setMFade(false);
    setTimeout(() => { setMi(n); setMFade(true); }, 200);
  }, []);
  useEffect(() => {
    const t = setInterval(() => go((mi + 1) % METRICS.length), 10000);
    return () => clearInterval(t);
  }, [mi, go]);
  const m = METRICS[mi];
  return (
    <div
      onClick={() => go((mi + 1) % METRICS.length)}
      style={{ background: D2, padding: 10, overflow: "hidden", cursor: "pointer", userSelect: "none", display: "flex", flexDirection: "column", width: "100%", height: "100%" }}
    >
      <div style={{ opacity: mFade ? 1 : 0, transition: "opacity 0.2s ease", flex: 1, display: "flex", flexDirection: "column" }}>
        <TileLabel text={m.label} accent={m.accent} />
        <div style={{ textAlign: "center", padding: "2px 0" }}>
          <div style={{ fontSize: "clamp(16px, 2.2vw, 22px)", fontWeight: 800, color: O, fontFamily: "var(--mono)" }}>{m.value}</div>
          <div style={{ fontSize: "clamp(8px, 0.65vw, 8px)", color: G4, fontFamily: "var(--mono)", marginTop: 1 }}>{m.subtitle}</div>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          {m.rows.map((r) => (
            <div key={r.l} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", borderBottom: `1px solid ${D3}` }}>
              <span style={{ color: G3, fontSize: "clamp(9px, 0.7vw, 9px)", fontFamily: "var(--mono)" }}>{r.l}</span>
              <span style={{ color: r.a, fontSize: "clamp(9px, 0.7vw, 9px)", fontWeight: 600, fontFamily: "var(--mono)" }}>{r.v}</span>
            </div>
          ))}
        </div>
        <div style={{ fontSize: "clamp(8px, 0.55vw, 7px)", color: G2, fontFamily: "var(--mono)", marginTop: 2 }}>{m.source} · as of {METRICS_ASOF}</div>
      </div>
    </div>
  );
}

const QUOTES = [
  { text: "If you can't crack that at all, if the government can't get in, then everybody is walking around with a Swiss bank account in their pocket.", author: "Barack Obama", role: "44th President, United States" },
  { text: "If everybody adopted that conversation — should we have a 2% or 5% allocation — it would be $500,000, $600,000, $700,000 for Bitcoin.", author: "Larry Fink", role: "CEO, BlackRock ($15T+ AUM)" },
  { text: "I am a big believer in Bitcoin. If you're frightened of the debasement of your currency, you can have an international instrument called Bitcoin to overcome those fears.", author: "Larry Fink", role: "CEO, BlackRock" },
  { text: "Bitcoin is a remarkable cryptographic achievement and the ability to create something that is not duplicable in the digital world has enormous value.", author: "Eric Schmidt", role: "Former CEO, Google" },
  { text: "I think Bitcoin is really on the verge of getting broad acceptance by conventional finance people.", author: "Elon Musk", role: "CEO, Tesla & SpaceX (2021)" },
  { text: "Bitcoin is a technological tour de force.", author: "Bill Gates", role: "Co-founder, Microsoft" },
  { text: "Bitcoin is digital gold — harder, stronger, faster, and smarter than any money that has preceded it.", author: "Michael Saylor", role: "Chairman, Strategy Inc." },
  { text: "The Bitcoin whitepaper is one of the most seminal works of computer science in the last several decades. It reads like poetry.", author: "Jack Dorsey", role: "Co-founder, Twitter & Block" },
  { text: "I'm a big believer in Bitcoin. I think it's going to be the future currency of the world.", author: "Jack Dorsey", role: "Co-founder, Twitter & Block" },
  { text: "Bitcoin's structure is very ingenious. The paper currency is being eliminated and crypto is what will replace it.", author: "Elon Musk", role: "CEO, Tesla & SpaceX" },
  { text: "You never change things by fighting the existing reality. To change something, build a new model that makes the existing model obsolete.", author: "Buckminster Fuller", role: "Architect, Systems Theorist" },
  { text: "Energy is the true currency. This is why I said Bitcoin is based on energy.", author: "Elon Musk", role: "CEO, Tesla & SpaceX (2025)" },
  { text: "Bitcoin is overwhelmingly the number one priority, driven by its scarcity and decentralized nature.", author: "Robert Mitchnick", role: "Head of Digital Assets, BlackRock" },
  { text: "I'd advise putting 15% in either Bitcoin or gold to protect against debt crisis and currency devaluation.", author: "Ray Dalio", role: "Founder, Bridgewater Associates" },
  { text: "Only Bitcoin is pure digital gold.", author: "Steve Wozniak", role: "Co-founder, Apple" },
  { text: "I went from thinking Bitcoin was a scam to mass-acquiring it. I was wrong and I'm not afraid to say it. The math changed my mind.", author: "Grant Cardone", role: "CEO, Cardone Capital — $4.5B Portfolio" },
  { text: "Bitcoin is one hell of an invention.", author: "Ray Dalio", role: "Founder, Bridgewater Associates (2021)" },
  { text: "I do think Bitcoin is the first encrypted money that has the potential to do something like change the world.", author: "Peter Thiel", role: "Co-founder, PayPal" },
  { text: "The governments of the world have spent hundreds of trillions bailing out a decaying system just to kick the can down the road. Bitcoin is the exit.", author: "Raoul Pal", role: "CEO, Real Vision" },
  { text: "Bitcoin is a swarm of cyber hornets serving the goddess of wisdom, feeding on the fire of truth.", author: "Michael Saylor", role: "Chairman, Strategy Inc." },
  { text: "I think the internet is going to be one of the major forces for reducing the role of government. The one thing that's missing is a reliable e-cash.", author: "Milton Friedman", role: "Nobel Laureate, Economics (1999)" },
  { text: "Bitcoin forces you to think longer term. It changes the way you see money, time, energy, and what's worth building.", author: "Gary Cardone", role: "Entrepreneur & Bitcoin Advocate" },
  { text: "Every informed person needs to know about Bitcoin because it might be one of the world's most important developments.", author: "Leon Louw", role: "Nobel Peace Prize Nominee" },
  { text: "We have elected to put our money and faith in a mathematical framework that is free of politics and human error.", author: "Tyler Winklevoss", role: "Co-founder, Gemini" },
  { text: "At its core, Bitcoin is a smart currency designed by very forward-thinking engineers.", author: "Peter Diamandis", role: "Founder, XPRIZE" },
  { text: "You can't stop things like Bitcoin. It's like trying to stop gunpowder. It will be everywhere and the world will have to readjust.", author: "John McAfee", role: "Founder, McAfee" },
  { text: "Bitcoin may be the TCP/IP of money.", author: "Paul Buchheit", role: "Creator of Gmail" },
  { text: "Virgin Galactic is a bold entrepreneurial technology. It's driving a revolution. And Bitcoin is doing just the same when it comes to inventing a new currency.", author: "Richard Branson", role: "Founder, Virgin Group" },
  { text: "Stay humble. Stack sats.", author: "Matt Odell", role: "Bitcoin Advocate" },
];

function QuoteTile() {
  const [qi, setQi] = useState(() => Math.floor(Math.random() * QUOTES.length));
  const [qFade, setQFade] = useState(true);
  useEffect(() => {
    const t = setInterval(() => {
      setQFade(false);
      setTimeout(() => { setQi(Math.floor(Math.random() * QUOTES.length)); setQFade(true); }, 200);
    }, 12000);
    return () => clearInterval(t);
  }, []);
  const q = QUOTES[qi];
  return (
    <div
      onClick={() => { setQFade(false); setTimeout(() => { setQi((qi + 1) % QUOTES.length); setQFade(true); }, 200); }}
      style={{ background: D2, padding: 10, overflow: "hidden", cursor: "pointer", userSelect: "none", display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%" }}
    >
      <div style={{ opacity: qFade ? 1 : 0, transition: "opacity 0.2s ease" }}>
        <div style={{ fontSize: "clamp(10px, 1.2vw, 15px)", color: W2, fontFamily: "var(--sans)", fontStyle: "italic", lineHeight: 1.4, marginBottom: 6, fontWeight: 600 }}>
          "{q.text}"
        </div>
        <div style={{ fontSize: "clamp(10px, 1.1vw, 14px)", color: O, fontFamily: "var(--mono)", fontWeight: 800 }}>{q.author}</div>
        <div style={{ fontSize: "clamp(8px, 0.85vw, 11px)", color: G3, fontFamily: "var(--mono)", fontWeight: 500 }}>{q.role}</div>
      </div>
    </div>
  );
}

/* ─── SQUARE POST TILE ─── */
function PostTile() {
  const [idx, setIdx] = useState(initialPostIndex);
  const [fade, setFade] = useState(true);
  const [resetKey, setResetKey] = useState(0);
  const [copied, setCopied] = useState(false);

  const goTo = useCallback((newIdx) => {
    setFade(false);
    setTimeout(() => { setIdx(newIdx); setFade(true); }, 200);
  }, []);

  const cycle = useCallback(() => {
    let next;
    do { next = Math.floor(Math.random() * POSTS.length); } while (next === idx && POSTS.length > 1);
    goTo(next);
    setResetKey((k) => k + 1);
  }, [idx, goTo]);

  useEffect(() => {
    const timer = setInterval(() => {
      goTo(Math.floor(Math.random() * POSTS.length));
    }, 15000);
    return () => clearInterval(timer);
  }, [goTo, resetKey]);

  const p = POSTS[idx];
  const s = SCHEMES[p.scheme];

  return (
    <div
      onClick={cycle}
      style={{
        width: "100%", aspectRatio: "1 / 1", background: s.bg,
        padding: "clamp(20px, 5.5%, 44px)",
        display: "flex", flexDirection: "column", justifyContent: "space-between",
        cursor: "pointer", userSelect: "none", overflow: "hidden",
        transition: "background 0.3s ease",
      }}
    >
      {/* TOP: Tag */}
      <div style={{ opacity: fade ? 1 : 0, transition: "opacity 0.2s ease" }}>
        <div style={{
          display: "inline-block", padding: "6px 14px", background: s.tag, borderRadius: 2,
          fontSize: "clamp(14px, 1.8vw, 20px)", fontWeight: 800, letterSpacing: "0.12em",
          color: s.tagText, fontFamily: "var(--mono)",
        }}>{p.tag}</div>
      </div>

      {/* MIDDLE: Headline + Body stacked */}
      <div style={{
        opacity: fade ? 1 : 0, transition: "opacity 0.2s ease 0.02s",
        flex: 1, display: "flex", flexDirection: "column",
        justifyContent: "center",
        paddingTop: "clamp(10px, 3%, 24px)",
        paddingBottom: "clamp(10px, 3%, 24px)",
        gap: "clamp(12px, 3%, 28px)",
      }}>
        <h1 style={{
          fontSize: "clamp(16px, 2.8vw, 40px)", fontWeight: 900, lineHeight: 1.06,
          color: s.heading, letterSpacing: "-0.02em", margin: 0, fontFamily: "var(--sans)",
        }}>{p.headline}</h1>

        <p style={{
          fontSize: "clamp(11px, 1.5vw, 18px)", lineHeight: 1.5,
          color: s.body, margin: 0,
          fontFamily: "var(--sans)", fontWeight: 400, maxWidth: "94%",
        }}>{p.body}</p>
      </div>

      {/* BOTTOM: Nav */}
      <div style={{ opacity: fade ? 1 : 0, transition: "opacity 0.2s ease 0.04s" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "clamp(4px, 0.8%, 8px)" }}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              const n = p.tag.replace(/\D/g, "");
              const url = `${window.location.origin}/?reason=${n}`;
              const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1600); };
              if (navigator.share && window.matchMedia("(max-width: 768px)").matches) {
                navigator.share({ title: `21M Reasons — ${p.tag}`, url }).catch(() => {});
              } else if (navigator.clipboard) {
                navigator.clipboard.writeText(url).then(done, done);
              }
            }}
            aria-label="Copy link to this reason"
            style={{
              background: "transparent", border: `1px solid ${s.meta}`, color: s.heading, borderRadius: 3,
              padding: "5px 10px", fontSize: "clamp(9px, 0.85vw, 11px)", fontFamily: "var(--mono)", fontWeight: 700,
              letterSpacing: "0.08em", cursor: "pointer",
            }}
          >{copied ? "✓ LINK COPIED" : "🔗 COPY LINK"}</button>
          <span style={{ color: s.meta, fontSize: "clamp(8px, 0.8vw, 10px)", fontFamily: "var(--mono)" }}>TAP FOR NEXT →</span>
        </div>
        <div style={{ height: 3, background: s.dotsOff, borderRadius: 2, overflow: "hidden" }}>
          <div style={{
            width: `${((idx + 1) / POSTS.length) * 100}%`, height: "100%",
            background: s.dots, borderRadius: 2, transition: "width 0.4s ease",
          }} />
        </div>
      </div>
    </div>
  );
}

/* ─── Helpers ─── */
function TileLabel({ text, accent = O }) {
  return (
    <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: accent, marginBottom: 6, fontFamily: "var(--mono)", display: "flex", alignItems: "center", gap: 5 }}>
      <span style={{ width: 5, height: 5, background: accent, borderRadius: 1, display: "inline-block" }} />{text}
    </div>
  );
}
function MR({ label, value, accent }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: `1px solid ${D3}` }}>
      <span style={{ color: G3, fontSize: 10, fontFamily: "var(--mono)" }}>{label}</span>
      <span style={{ color: accent || W2, fontSize: 11, fontWeight: 600, fontFamily: "var(--mono)" }}>{value}</span>
    </div>
  );
}
/* Santostasi power law: fair value = 1.0117e-17 × (days since genesis)^5.82; support ≈ 0.42 × fair value */
const GENESIS_MS = Date.UTC(2009, 0, 3);
const powerLawFair = (t = Date.now()) => 1.0117e-17 * Math.pow((t - GENESIS_MS) / 86400000, 5.82);
const MA200_USD = 68700; // 200-week moving average, 7 Dec 2026 (last 200 completed Kraken weekly closes)
const fmtK = (v) => "$" + (v >= 1000 ? Math.round(v / 1000) + "K" : Math.round(v));
const fmtPctSigned = (v) => `${v >= 0 ? "+" : ""}${Math.round(v)}%`;

function PowerLawSVG({ deviation }) {
  const w = 300, h = 120;
  const pts = [], upper = [], lower = [];
  for (let i = 0; i <= 100; i++) {
    const x = (i / 100) * w, t = i / 100;
    const base = h - Math.pow(t, 2.2) * h * 0.7 - 8;
    pts.push(`${x},${base}`);
    upper.push(`${x},${base - 4 - t * 16}`);
    lower.push(`${x},${base + 4 + t * 16}`);
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="bf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={O} stopOpacity="0.18" />
          <stop offset="100%" stopColor={O} stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id="corr" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={E} stopOpacity="0.08" />
          <stop offset="100%" stopColor={E} stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Corridor fill */}
      <polygon points={[...upper, ...[...lower].reverse()].join(" ")} fill="url(#bf)" />
      {/* Upper band */}
      <polyline points={upper.join(" ")} fill="none" stroke={O} strokeWidth="0.6" opacity="0.35" strokeDasharray="3,2" />
      {/* Lower band */}
      <polyline points={lower.join(" ")} fill="none" stroke={O} strokeWidth="0.6" opacity="0.35" strokeDasharray="3,2" />
      {/* Fair value line */}
      <polyline points={pts.join(" ")} fill="none" stroke={O} strokeWidth="1.5" opacity="0.95" />
      {/* Grid lines */}
      {[0.25, 0.5, 0.75].map((y) => (
        <line key={y} x1="0" y1={h * y} x2={w} y2={h * y} stroke={G1} strokeWidth="0.3" opacity="0.3" />
      ))}
      {/* Current position — below the line */}
      <circle cx={w * 0.9} cy={h * 0.52} r="3.5" fill={E}>
        <animate attributeName="opacity" values="1;0.3;1" dur="2s" repeatCount="indefinite" />
      </circle>
      <line x1={w * 0.9} y1={h * 0.52} x2={w * 0.9} y2={h * 0.28} stroke={E} strokeWidth="0.5" opacity="0.4" strokeDasharray="2,2" />
      <text x={w * 0.9 + 6} y={h * 0.55} fill={E} fontSize="8" fontFamily="monospace" fontWeight="700">NOW</text>
      <text x={w - 2} y={h * 0.63} fill={G3} fontSize="6" fontFamily="monospace" textAnchor="end">{deviation == null ? "vs fair value" : `${fmtPctSigned(deviation)} vs fair value`}</text>
      {/* Labels */}
      <text x="4" y="14" fill={G2} fontSize="6" fontFamily="monospace">Giovanni Santostasi Power Law Corridor</text>
    </svg>
  );
}
function YearlyLowsBars() {
  const max = 80000;
  const w = 300, h = 130;
  const rows = YEARLY_LOWS;
  const rowH = (h - 4) / rows.length;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%" }}>
      {rows.map((d, i) => {
        const barW = Math.max(4, (d.v / max) * (w - 80));
        const y = 2 + i * rowH;
        const isCurrent = d.current;
        const is2025 = d.y === "2025";
        const col = isCurrent ? O : is2025 ? G3 : G1;
        const textCol = isCurrent ? O : is2025 ? G4 : G3;
        return (
          <g key={d.y}>
            <text x="28" y={y + rowH * 0.72} fill={textCol} fontSize="7.5" fontFamily="monospace" textAnchor="end" fontWeight={isCurrent || is2025 ? "700" : "400"}>{d.y}</text>
            <rect x="32" y={y + 1} width={barW} height={rowH - 2.5} fill={col} rx="1.5" opacity={isCurrent ? 1 : is2025 ? 0.7 : 0.5} />
            <text x={36 + barW} y={y + rowH * 0.72} fill={textCol} fontSize="7.5" fontFamily="monospace" fontWeight={isCurrent || is2025 ? "700" : "400"}>
              ${d.v >= 1000 ? (d.v / 1000).toFixed(1) + "K" : d.v}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ─── MODEL VIEWS for carousel ─── */
const MODEL_VIEWS = [
  {
    label: "Power Law Corridor",
    source: "Santostasi — P = a · t^b",
    stats: [
      { l: "Fair Value", v: "LIVE", a: O },
      { l: "Floor", v: "LIVE", a: G4 },
      { l: "Deviation", v: "LIVE", a: E },
      { l: "Model", v: "P = a · t^b", a: G3 },
    ],
    render: "powerlaw",
  },
  {
    label: "BTC Yearly Lows",
    source: "Every bear-market low has been higher than the last: $172 → $3.2K → $15.5K → $40.7K",
    stats: [
      { l: "2024 Low", v: "$38.5K", a: G4 },
      { l: "2025 Low", v: "$74.5K", a: O },
      { l: "2026 Low", v: "$40.7K", a: E },
      { l: "Cycle Lows", v: "HIGHER", a: O },
    ],
    render: "yearlylows",
  },
  {
    label: "Rainbow Price Bands",
    source: "Logarithmic growth — valuation zones",
    stats: [
      { l: "Fire Sale", v: "< $52K", a: "#0066CC" },
      { l: "Accumulate", v: "$52–80K", a: "#00CC66" },
      { l: "Fair Value", v: "$80–140K", a: "#FFD700" },
      { l: "Bubble", v: "> $280K", a: "#FF0000" },
    ],
    render: "rainbow",
  },
  {
    label: "200-Week Moving Average",
    source: "BTC has never closed a cycle below it",
    stats: [
      { l: "200W MA", v: "~$68.7K", a: E },
      { l: "Price", v: "LIVE", a: O },
      { l: "Multiple", v: "LIVE", a: G4 },
      { l: "Signal", v: "LIVE", a: "#00CC66" },
    ],
    render: "ma200",
  },
  {
    label: "MVRV Z-Score",
    source: "On-chain: market value vs realised value",
    stats: [
      { l: "Z-Score", v: "0.22", a: E },
      { l: "Overvalued", v: "> 7.0", a: "#FF4444" },
      { l: "Undervalued", v: "< 0.5", a: "#00CC66" },
      { l: "Signal", v: "GREEN ZONE", a: O },
    ],
    render: "mvrv",
  },
  {
    label: "BTC vs Assets — Annual Returns",
    source: "BTC outperforms in 8 of 10 years",
    stats: [
      { l: "BTC Avg", v: "+210%", a: O },
      { l: "Gold Avg", v: "+9%", a: "#FFD700" },
      { l: "S&P Avg", v: "+14%", a: "#4A9EFF" },
      { l: "Winner", v: "BTC 8/10", a: "#00CC66" },
    ],
    render: "annual",
  },
  {
    label: "XAU/BTC Ratio — Gold vs Bitcoin",
    source: "Gold priced in BTC — down ~98.9% since 2013",
    stats: [
      { l: "2013", v: "7.2 BTC/oz", a: "#FFD700" },
      { l: "Dec 2026", v: "0.077 BTC/oz", a: O },
      { l: "Decline", v: "-98.9%", a: "#FF4444" },
      { l: "Verdict", v: "BTC WINS", a: "#00CC66" },
    ],
    render: "xaubtc",
  },
  {
    label: "$50/Month DCA — 4-Year Periods",
    source: "$50/month for 4 years — every period profitable",
    stats: [
      { l: "Monthly", v: "$50", a: G4 },
      { l: "Total In", v: "$2,400", a: G4 },
      { l: "Best Period", v: "2017–21", a: "#00CC66" },
      { l: "Result", v: "ALL GREEN", a: O },
    ],
    render: "fifty",
  },
  {
    label: "4-Year HODL Returns",
    source: "Buy any year, hold 4 years — 100% win rate",
    stats: [
      { l: "Entries", v: "12", a: G4 },
      { l: "All Positive", v: "YES", a: "#00CC66" },
      { l: "Best", v: "45x", a: O },
      { l: "Worst", v: "+104%", a: E },
    ],
    render: "hodl",
  },
];

function ModelCarousel() {
  const [mi, setMi] = useState(0);
  const [fade, setFade] = useState(true);
  const [resetKey, setResetKey] = useState(0);

  const go = useCallback((n) => {
    setFade(false);
    setTimeout(() => { setMi(n); setFade(true); }, 200);
  }, []);

  useEffect(() => {
    const t = setInterval(() => go((mi + 1) % MODEL_VIEWS.length), 14000);
    return () => clearInterval(t);
  }, [mi, go, resetKey]);

  const btc = useContext(BTCContext);
  const fair = powerLawFair();
  const deviation = btc.price ? (btc.price / fair - 1) * 100 : null;
  const base = MODEL_VIEWS[mi];
  let m = base;
  if (base.render === "powerlaw") {
    m = { ...base, stats: [
      { l: "Fair Value", v: "~" + fmtK(fair), a: O },
      { l: "Floor (0.42x)", v: "~" + fmtK(fair * 0.42), a: G4 },
      { l: "Deviation", v: deviation == null ? "…" : fmtPctSigned(deviation), a: E },
      base.stats[3],
    ] };
  } else if (base.render === "ma200") {
    const mult = btc.price ? btc.price / MA200_USD : null;
    m = { ...base, stats: [
      { l: "200W MA", v: "~" + fmtK(MA200_USD), a: E },
      { l: "Price", v: btc.price ? fmtK(btc.price) : "…", a: O },
      { l: "Multiple", v: mult ? mult.toFixed(2) + "x" : "…", a: G4 },
      { l: "Signal", v: mult == null ? "…" : mult >= 1 ? "ABOVE" : "BELOW", a: mult == null || mult >= 1 ? "#00CC66" : "#FF4444" },
    ] };
  }

  return (
    <div
      style={{ background: D2, padding: 12, overflow: "hidden", display: "flex", flexDirection: "column", width: "100%", height: "100%", cursor: "pointer", userSelect: "none" }}
      onClick={() => { go((mi + 1) % MODEL_VIEWS.length); setResetKey(k => k + 1); }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <TileLabel text={m.label} />
        <div style={{ display: "flex", gap: 3, alignItems: "center" }}>
          {MODEL_VIEWS.map((_, i) => (
            <div key={i} style={{ width: i === mi ? 12 : 4, height: 4, borderRadius: 2, background: i === mi ? O : G1, transition: "all 0.3s" }} />
          ))}
        </div>
      </div>
      <div style={{ opacity: fade ? 1 : 0, transition: "opacity 0.2s ease", flex: 1, minHeight: 0, position: "relative" }}>
        {m.render === "powerlaw" && <PowerLawSVG deviation={deviation} />}
        {m.render === "yearlylows" && <YearlyLowsBars />}
        {m.render === "rainbow" && <RainbowSVG />}
        {m.render === "ma200" && <MA200SVG />}
        {m.render === "mvrv" && <MVRVBars />}
        {m.render === "annual" && <AnnualReturns />}
        {m.render === "xaubtc" && <XAUBTCLine />}
        {m.render === "fifty" && <FiftyDollarsAgo />}
        {m.render === "hodl" && <HODLReturns />}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 6, marginTop: 6 }}>
        {m.stats.map((d) => (
          <div key={d.l} style={{ textAlign: "center" }}>
            <div style={{ fontSize: "clamp(10px, 1.2vw, 15px)", fontWeight: 800, color: d.a, fontFamily: "var(--mono)" }}>{d.v}</div>
            <div style={{ fontSize: "clamp(8px, 0.6vw, 8px)", color: G2, fontFamily: "var(--mono)", marginTop: 1 }}>{d.l}</div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: "clamp(5px, 0.5vw, 7px)", color: G2, fontFamily: "var(--mono)", marginTop: 4, textAlign: "center" }}>{m.source}</div>
    </div>
  );
}

/* ─── ADDITIONAL SVG CHARTS FOR CAROUSEL ─── */
function RainbowSVG() {
  const w = 300, h = 120;
  const colors = ["#FF0000","#FF6600","#FFAA00","#FFD700","#AAFF00","#00CC66","#0066CC"];
  const labels = ["Max Bubble","Bubble","FOMO","Fair Value","Accumulate","Buy","Fire Sale"];
  const bands = colors.map((c, bi) => {
    const pts = [];
    for (let i = 0; i <= 100; i++) {
      const x = (i / 100) * w, t = i / 100;
      const base = h - Math.pow(t, 2.2) * h * 0.65 - 6;
      const offset = (bi - 3) * (4 + t * 8);
      pts.push(`${x},${base + offset}`);
    }
    return pts;
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%" }}>
      {bands.map((pts, i) => (
        <polyline key={i} points={pts.join(" ")} fill="none" stroke={colors[i]} strokeWidth="1.8" opacity="0.7" />
      ))}
      <circle cx={w * 0.9} cy={h * 0.38} r="3" fill={E}>
        <animate attributeName="opacity" values="1;0.3;1" dur="2s" repeatCount="indefinite" />
      </circle>
      <text x={w * 0.9 + 6} y={h * 0.42} fill={E} fontSize="7" fontFamily="monospace" fontWeight="700">NOW</text>
      <text x="4" y="12" fill={G2} fontSize="6" fontFamily="monospace">Rainbow Price Bands — Log Growth Curve</text>
      {labels.map((l, i) => (
        <text key={l} x={w - 4} y={h * 0.18 + i * 12} fill={colors[i]} fontSize="5" fontFamily="monospace" textAnchor="end" opacity="0.7">{l}</text>
      ))}
    </svg>
  );
}

function MA200SVG() {
  const w = 300, h = 120;
  // Year-end closes / 200-week MA (2015–2025), last point = 7 Dec 2026 (Kraken data)
  const priceData = [310,960,13900,3700,7200,29000,47500,16500,42800,94400,87500,48700];
  const maData = [280,420,2200,5800,4500,6800,17500,24000,30000,43000,57100,68700];
  const maxP = 100000;
  const toY = (v) => h - 8 - (Math.log10(Math.max(v, 1)) / Math.log10(maxP)) * (h - 16);
  const pricePts = priceData.map((v, i) => `${(i / (priceData.length - 1)) * w},${toY(v)}`);
  const maPts = maData.map((v, i) => `${(i / (maData.length - 1)) * w},${toY(v)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%" }}>
      {[0.25, 0.5, 0.75].map(y => (
        <line key={y} x1="0" y1={h * y} x2={w} y2={h * y} stroke={G1} strokeWidth="0.3" opacity="0.2" />
      ))}
      <polyline points={maPts.join(" ")} fill="none" stroke="#00CC66" strokeWidth="2" opacity="0.8" />
      <polyline points={pricePts.join(" ")} fill="none" stroke={O} strokeWidth="1.5" opacity="0.9" />
      {priceData.map((v, i) => (
        <circle key={i} cx={(i / (priceData.length - 1)) * w} cy={toY(v)} r="2" fill={O} opacity="0.6" />
      ))}
      <text x="4" y="12" fill={G2} fontSize="6" fontFamily="monospace">200-Week Moving Average (2015–2026)</text>
      <text x={w - 4} y="12" fill="#00CC66" fontSize="6" fontFamily="monospace" textAnchor="end">— 200W MA</text>
      <text x={w - 4} y="20" fill={O} fontSize="6" fontFamily="monospace" textAnchor="end">— BTC Price</text>
    </svg>
  );
}

function MVRVBars() {
  const data = [
    { y: "2013", z: 8.5 }, { y: "2014", z: 1.2 }, { y: "2015", z: -0.2 },
    { y: "2016", z: 0.8 }, { y: "2017", z: 9.5 }, { y: "2018", z: 0.1 },
    { y: "2019", z: 2.5 }, { y: "2020", z: 3.8 }, { y: "2021", z: 7.2 },
    { y: "2022", z: -0.5 }, { y: "2023", z: 1.8 }, { y: "2024", z: 3.2 },
    { y: "2025", z: 2.4 }, { y: "2026", z: 0.22 },
  ];
  const w = 300, h = 120;
  const maxZ = 10, minZ = -1;
  const range = maxZ - minZ;
  const zeroY = h - 10 - ((0 - minZ) / range) * (h - 22);
  const overY = h - 10 - ((7 - minZ) / range) * (h - 22);
  const barW = (w - 40) / data.length;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%" }}>
      {/* Y-axis labels */}
      {[0, 2, 4, 7, 10].map(v => {
        const y = h - 10 - ((v - minZ) / range) * (h - 22);
        return (
          <g key={v}>
            <line x1="22" y1={y} x2={w} y2={y} stroke={G1} strokeWidth="0.3" opacity="0.25" />
            <text x="18" y={y + 3} fill={G2} fontSize="5.5" fontFamily="monospace" textAnchor="end">{v}</text>
          </g>
        );
      })}
      {/* Overvalued zone */}
      <line x1="22" y1={overY} x2={w} y2={overY} stroke="#FF4444" strokeWidth="0.6" strokeDasharray="3,2" opacity="0.6" />
      <text x={w - 2} y={overY - 3} fill="#FF4444" fontSize="5" fontFamily="monospace" textAnchor="end">Overvalued &gt;7</text>
      {/* Zero line */}
      <line x1="22" y1={zeroY} x2={w} y2={zeroY} stroke="#00CC66" strokeWidth="0.6" strokeDasharray="3,2" opacity="0.6" />
      <text x={w - 2} y={zeroY + 8} fill="#00CC66" fontSize="5" fontFamily="monospace" textAnchor="end">Undervalued &lt;0.5</text>
      {/* Bars */}
      {data.map((d, i) => {
        const x = 24 + i * barW;
        const barTop = h - 10 - ((Math.max(d.z, 0) - minZ) / range) * (h - 22);
        const barBot = zeroY;
        const barH = Math.abs(barBot - barTop);
        const col = d.z > 7 ? "#FF4444" : d.z < 0.5 ? "#00CC66" : O;
        const opacity = d.z > 7 ? 0.9 : d.z < 0.5 ? 0.8 : 0.4 + Math.min(d.z / 10, 0.5);
        return (
          <g key={d.y}>
            {d.z >= 0 ? (
              <rect x={x + 1} y={barTop} width={barW - 2} height={Math.max(barH, 1)} fill={col} opacity={opacity} rx="1" />
            ) : (
              <rect x={x + 1} y={zeroY} width={barW - 2} height={Math.max(((0 - d.z) / range) * (h - 22), 2)} fill="#00CC66" opacity="0.7" rx="1" />
            )}
            <text x={x + barW / 2} y={h - 1} fill={i === data.length - 1 ? O : G2} fontSize="5" fontFamily="monospace" textAnchor="middle" fontWeight={i === data.length - 1 ? "700" : "400"}>
              {d.y.slice(2)}
            </text>
          </g>
        );
      })}
      <text x="4" y="10" fill={G2} fontSize="6" fontFamily="monospace">MVRV Z-Score (2013–2026)</text>
    </svg>
  );
}

/* ─── XAU/BTC LINE CHART ─── */
function XAUBTCLine() {
  const data = [
    { y: "2011", r: 200 }, { y: "2012", r: 130 }, { y: "2013", r: 7.2 },
    { y: "2014", r: 2.4 }, { y: "2015", r: 4.5 }, { y: "2016", r: 1.35 },
    { y: "2017", r: 0.093 }, { y: "2018", r: 0.34 }, { y: "2019", r: 0.20 },
    { y: "2020", r: 0.065 }, { y: "2021", r: 0.039 }, { y: "2022", r: 0.11 },
    { y: "2023", r: 0.048 }, { y: "2024", r: 0.028 }, { y: "2025", r: 0.030 }, { y: "2026", r: 0.077 },
  ];
  const w = 300, h = 120;
  // Log scale so the decline from 200 → 0.03 is visible
  const logMin = Math.log10(0.02), logMax = Math.log10(250);
  const toY = (v) => h - 10 - ((Math.log10(v) - logMin) / (logMax - logMin)) * (h - 22);
  const pts = data.map((d, i) => `${12 + (i / (data.length - 1)) * (w - 16)},${toY(d.r)}`);
  const fillPts = [...pts, `${12 + (w - 16)},${h - 10}`, `12,${h - 10}`];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="xauFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFD700" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#FFD700" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map(y => (
        <line key={y} x1="12" y1={h * y} x2={w} y2={h * y} stroke={G1} strokeWidth="0.3" opacity="0.15" />
      ))}
      {/* Y-axis labels */}
      {[0.03, 1, 10, 100].map(v => {
        const y = toY(v);
        return <text key={v} x="10" y={y + 3} fill={G2} fontSize="5" fontFamily="monospace" textAnchor="end">{v >= 1 ? v : v}</text>;
      })}
      {/* Fill */}
      <polygon points={fillPts.join(" ")} fill="url(#xauFill)" />
      {/* Line */}
      <polyline points={pts.join(" ")} fill="none" stroke="#FFD700" strokeWidth="1.8" />
      {/* Dots */}
      {data.map((d, i) => (
        <circle key={d.y} cx={12 + (i / (data.length - 1)) * (w - 16)} cy={toY(d.r)} r="2" fill={i >= data.length - 2 ? O : "#FFD700"} opacity="0.8" />
      ))}
      {/* Year labels */}
      {data.filter((_, i) => i % 2 === 0 || i === data.length - 1).map((d, _, arr) => {
        const idx = data.indexOf(d);
        return <text key={d.y} x={12 + (idx / (data.length - 1)) * (w - 16)} y={h - 1} fill={G2} fontSize="5" fontFamily="monospace" textAnchor="middle">{d.y.slice(2)}</text>;
      })}
      {/* Annotations */}
      <text x="14" y="12" fill={G2} fontSize="6" fontFamily="monospace">XAU/BTC Ratio — Gold priced in Bitcoin (log scale)</text>
      <text x={w - 4} y="18" fill="#FFD700" fontSize="6" fontFamily="monospace" textAnchor="end">200 BTC/oz → 0.08 BTC/oz</text>
      <text x={w - 4} y="26" fill="#FF4444" fontSize="5.5" fontFamily="monospace" textAnchor="end">↓ 99.96% decline</text>
    </svg>
  );
}

/* ─── $50/MONTH DCA OVER 4-YEAR PERIODS ─── */
function FiftyDollarsAgo() {
  const yearPrices = {
    2012: 8, 2013: 530, 2014: 530, 2015: 275, 2016: 570, 2017: 4000,
    2018: 7500, 2019: 7200, 2020: 11000, 2021: 47000, 2022: 19300,
    2023: 28500, 2024: 63000, 2025: 101600,
  };
  const periods = [
    { s: 2012, e: 2016 }, { s: 2013, e: 2017 }, { s: 2014, e: 2018 },
    { s: 2015, e: 2019 }, { s: 2016, e: 2020 }, { s: 2017, e: 2021 },
    { s: 2018, e: 2022 }, { s: 2019, e: 2023 }, { s: 2020, e: 2024 },
    { s: 2021, e: 2025 },
  ];
  const invested = 50 * 12 * 4; // $2,400
  const data = periods.map(p => {
    let totalBtc = 0;
    for (let y = p.s; y < p.e; y++) totalBtc += (50 * 12) / yearPrices[y];
    const endValue = Math.round(totalBtc * yearPrices[p.e]);
    const roi = Math.round((endValue / invested - 1) * 100);
    return { label: `'${String(p.s).slice(2)}–'${String(p.e).slice(2)}`, endValue, roi };
  });

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4 }}>
        {data.map(d => (
          <div key={d.label} style={{ background: D3, borderRadius: 3, padding: "clamp(3px, 0.5%, 6px)", textAlign: "center" }}>
            <div style={{ fontSize: "clamp(8px, 0.6vw, 8px)", color: G3, fontFamily: "var(--mono)" }}>{d.label}</div>
            <div style={{ fontSize: "clamp(10px, 1.15vw, 15px)", fontWeight: 800, color: d.roi > 0 ? "#00CC66" : "#FF4444", fontFamily: "var(--mono)", margin: "2px 0" }}>
              ${d.endValue >= 10000 ? (d.endValue / 1000).toFixed(0) + "K" : d.endValue.toLocaleString()}
            </div>
            <div style={{ fontSize: "clamp(5px, 0.5vw, 7px)", color: d.roi > 0 ? "rgba(0,204,102,0.7)" : "rgba(255,68,68,0.7)", fontFamily: "var(--mono)" }}>
              {d.roi > 0 ? "+" : ""}{d.roi}%
            </div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: "clamp(8px, 0.6vw, 8px)", color: G4, fontFamily: "var(--mono)", marginTop: 6, textAlign: "center" }}>
        <span style={{ color: "#00CC66", fontWeight: 700 }}>100% WIN RATE</span> — $50/month × 48 months = <span style={{ color: O }}>$2,400</span> invested per period
      </div>
    </div>
  );
}

function AnnualReturns() {
  const data = [
    { y: "2015", btc: 35, gold: -10, sp: 1 }, { y: "2016", btc: 125, gold: 8, sp: 12 },
    { y: "2017", btc: 1350, gold: 13, sp: 22 }, { y: "2018", btc: -73, gold: -2, sp: -4 },
    { y: "2019", btc: 95, gold: 18, sp: 31 }, { y: "2020", btc: 305, gold: 25, sp: 18 },
    { y: "2021", btc: 60, gold: -4, sp: 29 }, { y: "2022", btc: -65, gold: -1, sp: -18 },
    { y: "2023", btc: 155, gold: 13, sp: 26 }, { y: "2024", btc: 120, gold: 27, sp: 23 },
  ];
  const fmtBtc = (v) => v > 200 ? `${(v/100).toFixed(0)}x` : `${v > 0 ? "+" : ""}${v}%`;
  const fmtPct = (v) => `${v > 0 ? "+" : ""}${v}%`;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "3px 4px", fontFamily: "var(--mono)" }}>
      {data.map(d => {
        const btcWins = d.btc > d.gold && d.btc > d.sp;
        return (
          <div key={d.y} style={{ background: D3, borderRadius: 3, padding: "clamp(3px, 0.5%, 6px) clamp(2px, 0.3%, 4px)", textAlign: "center" }}>
            <div style={{ fontSize: "clamp(9px, 0.7vw, 9px)", color: G3, fontWeight: 600, marginBottom: 2 }}>{d.y}</div>
            <div style={{ fontSize: "clamp(9px, 1.1vw, 14px)", fontWeight: 800, color: d.btc > 0 ? O : "#FF4444", lineHeight: 1.2 }}>{fmtBtc(d.btc)}</div>
            <div style={{ fontSize: "clamp(8px, 0.55vw, 7px)", color: "#FFD700", marginTop: 1 }}>{fmtPct(d.gold)}</div>
            <div style={{ fontSize: "clamp(8px, 0.55vw, 7px)", color: "#4A9EFF" }}>{fmtPct(d.sp)}</div>
            {btcWins && <div style={{ fontSize: "clamp(5px, 0.4vw, 6px)", color: "#00CC66", fontWeight: 700, marginTop: 1 }}>BTC ✓</div>}
          </div>
        );
      })}
      <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "center", gap: 12, fontSize: "clamp(8px, 0.55vw, 8px)", marginTop: 2 }}>
        <span style={{ color: O, fontWeight: 700 }}>■ BTC</span>
        <span style={{ color: "#FFD700" }}>■ Gold</span>
        <span style={{ color: "#4A9EFF" }}>■ S&P 500</span>
      </div>
    </div>
  );
}

function HODLReturns() {
  // Average annual BTC prices (approx mid-year or yearly average)
  const avgPrices = {
    2011: 6, 2012: 8, 2013: 530, 2014: 530, 2015: 275, 2016: 570,
    2017: 4000, 2018: 7500, 2019: 7200, 2020: 11000, 2021: 47000,
    2022: 19300, 2023: 28500, 2024: 63000, 2025: 101600, 2026: 74000,
  };
  // Calculate: buy at avg price of entry year, sell at avg price 4 years later
  const data = [
    { y: "2011", sell: "2015" }, { y: "2012", sell: "2016" }, { y: "2013", sell: "2017" },
    { y: "2014", sell: "2018" }, { y: "2015", sell: "2019" }, { y: "2016", sell: "2020" },
    { y: "2017", sell: "2021" }, { y: "2018", sell: "2022" }, { y: "2019", sell: "2023" },
    { y: "2020", sell: "2024" }, { y: "2021", sell: "2025" }, { y: "2022", sell: "2026" },
  ].map(d => {
    const buyP = avgPrices[parseInt(d.y)];
    const sellP = avgPrices[parseInt(d.sell)];
    const ret = ((sellP / buyP - 1) * 100);
    const retStr = ret >= 1000 ? `${(ret / 100).toFixed(0)}x` : `${Math.round(ret)}%`;
    return { y: d.y, sell: d.sell, ret, retStr, positive: ret > 0 };
  });

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
        {data.map(d => (
          <div key={d.y} style={{ background: D3, borderRadius: 3, padding: "clamp(4px, 0.8%, 8px)", textAlign: "center" }}>
            <div style={{ fontSize: "clamp(8px, 0.55vw, 7px)", color: G2, fontFamily: "var(--mono)" }}>Buy {d.y}</div>
            <div style={{ fontSize: "clamp(10px, 1.1vw, 14px)", fontWeight: 800, color: d.positive ? "#00CC66" : "#FF4444", fontFamily: "var(--mono)", margin: "2px 0" }}>
              {d.positive ? "+" : ""}{d.retStr}
            </div>
            <div style={{ fontSize: "clamp(5px, 0.45vw, 6px)", color: G3, fontFamily: "var(--mono)" }}>Sell {d.sell}</div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: "clamp(9px, 0.65vw, 9px)", color: G4, fontFamily: "var(--mono)", marginTop: 8, textAlign: "center" }}>
        <span style={{ color: "#00CC66", fontWeight: 700 }}>100% WIN RATE</span> — Every 4-year hold in Bitcoin's history has been profitable. Based on avg annual prices.
      </div>
    </div>
  );
}

function MainPortal() {
  const btc = useBTC();
  const [page, setPage] = useState(readPage);

  useEffect(() => {
    const onPop = () => setPage(readPage());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    document.title = page === "work" ? "Work with us — 21M Reasons" : "21M Reasons — Why Bitcoin";
  }, [page]);

  const goTo = (next) => {
    const url = next === "work" ? "/?page=work" : "/";
    if (`${window.location.pathname}${window.location.search}` !== url) {
      window.history.pushState({ page: next }, "", url);
    }
    setPage(next);
    window.scrollTo(0, 0);
  };

  const workLinkStyle = (active) => ({
    fontSize: 11,
    fontWeight: 600,
    fontFamily: "var(--mono)",
    letterSpacing: "0.02em",
    color: active ? O : G3,
    textDecoration: "none",
    whiteSpace: "nowrap",
  });

  const onWorkClick = (e) => { e.preventDefault(); goTo("work"); };
  const onHomeClick = (e) => { e.preventDefault(); goTo("home"); };

  return (
    <BTCContext.Provider value={btc}>
    <div style={{ minHeight: "100vh", background: D1, color: W2, fontFamily: "var(--sans)" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700;800&family=IBM+Plex+Sans:wght@300;400;500;600;700;800;900&display=swap');
        :root { --mono: 'JetBrains Mono', 'SF Mono', monospace; --sans: 'IBM Plex Sans', -apple-system, sans-serif; }
        * { box-sizing: border-box; margin: 0; }
        ::-webkit-scrollbar { width: 3px; }
        ::-webkit-scrollbar-thumb { background: ${G1}; border-radius: 2px; }
        ::-webkit-scrollbar-track { background: transparent; }
        a { color: ${O}; text-decoration: none; }
        a:hover { color: ${W}; }

        @keyframes progressFill {
          0% { width: 0%; }
          100% { width: 100%; }
        }

        /* ── DESKTOP (default) ── */
        .main-layout {
          display: flex;
          gap: 2px;
          padding: 2px;
          background: ${BK};
          overflow: hidden;
        }
        .post-col {
          flex-shrink: 0;
          width: min(calc(100vh - 90px), 50vw);
          height: min(calc(100vh - 90px), 50vw);
        }
        .right-grid {
          flex: 1;
          min-width: 0;
          display: grid;
          grid-template-columns: 38.2% 61.8%;
          grid-template-rows: 48% 32% 20%;
          grid-template-areas:
            "powerlaw powerlaw"
            "metrics  value"
            "quote    value";
          gap: 2px;
          height: min(calc(100vh - 90px), 50vw);
        }
        .tile-powerlaw { grid-area: powerlaw; }
        .tile-metrics  { grid-area: metrics; }
        .tile-value    { grid-area: value; }
        .tile-quote    { grid-area: quote; }

        .header-bar { display: flex; }
        .header-bar-mobile { display: none; }
        .ticker-bar { font-size: clamp(8px, 0.85vw, 11px); }
        .footer-links { display: flex; }

        /* ── TABLET (≤ 1024px) ── */
        @media (max-width: 1024px) {
          .post-col {
            width: min(calc(100vh - 90px), 50vw);
            height: min(calc(100vh - 90px), 50vw);
          }
        }

        /* ── MOBILE (≤ 768px) ── */
        @media (max-width: 768px) {
          .main-layout {
            flex-direction: column;
            gap: 2px;
            padding: 2px;
            overflow: visible;
          }
          .post-col {
            width: 100%;
            height: auto;
          }
          .right-grid {
            display: flex;
            flex-direction: column;
            gap: 2px;
            height: auto;
          }
          /* Tiles stretch to fill their row, so no black gaps under short content */
          .right-grid > div { display: flex; flex-direction: column; }
          .right-grid > div > * { flex: 1 1 auto; height: auto !important; }
          /* Reorder: quotes first, fundamentals second, then power law, then metrics */
          .tile-quote    { order: 1; min-height: 150px; }
          .tile-value    { order: 2; min-height: 0; }
          .tile-powerlaw { order: 3; min-height: 220px; }
          .tile-metrics  { order: 4; min-height: 240px; }

          .header-bar { display: none; }
          .header-bar-mobile { display: flex; }
          .ticker-bar { font-size: 9px; }
          .footer-links { flex-wrap: wrap; gap: 10px !important; }
        }

        /* ── SMALL MOBILE (≤ 480px) ── */
        @media (max-width: 480px) {
          .tile-powerlaw { min-height: 200px; }
          .tile-metrics  { min-height: 260px; }
          .tile-quote    { min-height: 150px; }
          .tile-value    { min-height: 0; }
        }
      `}</style>
      {/* Top progress bar */}
      <div style={{ height: 2, background: D3, overflow: "hidden" }}>
        <div style={{ height: "100%", background: O, animation: "progressFill 15s linear infinite" }} />
      </div>

      {/* Desktop Header */}
      <div className="header-bar" style={{ justifyContent: "space-between", alignItems: "center", padding: "7px 14px", borderBottom: `1px solid ${D3}`, background: BK }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <a href="/" onClick={onHomeClick} style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none", color: "inherit" }}>
            <div style={{ width: 22, height: 22, borderRadius: "50%", background: O, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: BK, fontFamily: "var(--mono)" }}>₿</div>
            <span style={{ fontSize: 12, fontWeight: 700, color: W }}>21M REASONS</span>
          </a>
          <LiveDot status={btc.status} size={5} font={8} />
          <a href="/?page=work" onClick={onWorkClick} style={workLinkStyle(page === "work")}
            onMouseEnter={(e) => { e.currentTarget.style.color = O; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = page === "work" ? O : G3; }}
          >Work with us</a>
        </div>
        <PriceDisplay btc={btc} size="clamp(15px, 2.2vw, 22px)" labelSize={9} />
      </div>

      {/* Mobile Header */}
      <div className="header-bar-mobile" style={{ flexDirection: "column", borderBottom: `1px solid ${D3}`, background: BK }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <a href="/" onClick={onHomeClick} style={{ display: "flex", alignItems: "center", gap: 6, textDecoration: "none", color: "inherit" }}>
              <div style={{ width: 20, height: 20, borderRadius: "50%", background: O, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, color: BK, fontFamily: "var(--mono)" }}>₿</div>
              <span style={{ fontSize: 13, fontWeight: 700, color: W }}>21M REASONS</span>
            </a>
            <LiveDot status={btc.status} size={4} font={7} />
            <a href="/?page=work" onClick={onWorkClick} style={workLinkStyle(page === "work")}
              onMouseEnter={(e) => { e.currentTarget.style.color = O; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = page === "work" ? O : G3; }}
            >Work with us</a>
          </div>
          <PriceDisplay btc={btc} size={16} labelSize={8} />
        </div>
      </div>

      {/* Rolling Ticker Bar — pauses on hover, all links clickable */}
      <div className="ticker-bar" 
        style={{ overflow: "hidden", background: D2, borderBottom: `1px solid ${D3}`, padding: "5px 0", whiteSpace: "nowrap" }}
        onMouseEnter={(e) => { const el = e.currentTarget.querySelector('.ticker-track'); if (el) el.style.animationPlayState = 'paused'; }}
        onMouseLeave={(e) => { const el = e.currentTarget.querySelector('.ticker-track'); if (el) el.style.animationPlayState = 'running'; }}
      >
        <style>{`
          @keyframes tickerScroll {
            0% { transform: translateX(0); }
            100% { transform: translateX(-50%); }
          }
          .ticker-track a { color: inherit; text-decoration: none; }
          .ticker-track a:hover { text-decoration: underline; color: ${O} !important; }
        `}</style>
        <div className="ticker-track" style={{ display: "inline-block", animation: "tickerScroll 120s linear infinite" }}>
          {[0, 1].map((copy) => (
            <span key={copy} style={{ fontSize: "clamp(8px, 0.85vw, 11px)", fontFamily: "var(--mono)", letterSpacing: "0.02em" }}>
              <span style={{ color: O, fontWeight: 700 }}>CHAMPIONS</span><span style={{ color: G1 }}> ░ </span>
              {[
                { n: "Michael Saylor", d: "Executive Chairman, Strategy Inc. — 850K+ BTC Treasury", u: "https://x.com/saylor" },
                { n: "Larry Fink", d: "CEO, BlackRock — Launched IBIT, $15T+ AUM", u: "https://x.com/BlackRock" },
                { n: "Jack Mallers", d: "CEO, Strike — Lightning Payments Pioneer", u: "https://x.com/jackmallers" },
                { n: "Saifedean Ammous", d: "Author, The Bitcoin Standard", u: "https://saifedean.com" },
                { n: "Lyn Alden", d: "Author, Broken Money — Macro Analyst", u: "https://x.com/LynAldenContact" },
                { n: "Jeff Booth", d: "Author, The Price of Tomorrow", u: "https://x.com/JeffBooth" },
                { n: "Adam Back", d: "CEO, Blockstream — Hashcash Inventor", u: "https://x.com/adam3us" },
                { n: "James Check", d: "Founder, Checkonchain — On-chain Analyst", u: "https://x.com/_checkonchain" },
                { n: "Jason Lowery", d: "Author, Softwar — National Defence Thesis (MIT)", u: "https://x.com/JasonPLowery" },
                { n: "Parker Lewis", d: "Author, Gradually Then Suddenly", u: "https://x.com/parkeralewis" },
                { n: "Luke Gromen", d: "Founder, FFTT — Macro Strategist", u: "https://x.com/LukeGromen" },
                { n: "Larry Lepard", d: "Managing Partner, EMA — Sound Money Advocate", u: "https://x.com/LawrenceLepard" },
                { n: "Greg Foss", d: "Credit Analyst — Bitcoin as Credit Default Swap", u: "https://x.com/FossGregfoss" },
                { n: "Preston Pysh", d: "Host, The Investor's Podcast Network", u: "https://x.com/PrestonPysh" },
                { n: "Mark Moss", d: "Macro Analyst & Educator", u: "https://x.com/1MarkMoss" },
                { n: "James Lavish", d: "Fund Manager, The Informationist", u: "https://x.com/jameslavish" },
                { n: "Matt Odell", d: "Privacy Advocate, Citadel Dispatch", u: "https://x.com/ODELL" },
                { n: "Alex Gladstein", d: "CSO, Human Rights Foundation", u: "https://x.com/gladstein" },
                { n: "Giovanni Santostasi", d: "Creator, Bitcoin Power Law Model", u: "https://x.com/Giovann35084111" },
                { n: "Matthew Mezinskis", d: "Porkopolis Economics — Money Supply Analyst", u: "https://x.com/MatthewMezinskis" },
                { n: "Robert Breedlove", d: "Host, What Is Money? Podcast", u: "https://x.com/Breedlove22" },
                { n: "Natalie Brunell", d: "Host, Coin Stories Podcast", u: "https://x.com/natbrunell" },
                { n: "Andreas Antonopoulos", d: "Author, Mastering Bitcoin", u: "https://x.com/aantonop" },
                { n: "Max Keiser", d: "Broadcaster & BTC Advisor to El Salvador", u: "https://x.com/maxkeiser" },
                { n: "Stacy Herbert", d: "Director, El Salvador National Bitcoin Office", u: "https://x.com/stacyherbert" },
                { n: "Mel Mattison", d: "Macro Strategist & Author", u: "https://x.com/MelMattison1" },
                { n: "Jordi Visser", d: "CIO & Macro Thinker", u: "https://x.com/JordiVisser" },
                { n: "Michael Howell", d: "CEO, CrossBorder Capital — Liquidity Analyst", u: "https://x.com/crossbordercap" },
                { n: "Erik Cason", d: "Author, Cryptosovereignty", u: "https://x.com/Erikcason" },
                { n: "Tim Draper", d: "Venture Capitalist, Draper Associates", u: "https://x.com/TimDraper" },
                { n: "Tom Luongo", d: "Macro Geopolitics, Gold Goats 'n Guns", u: "https://x.com/TFL1728" },
                { n: "Grant Cardone", d: "CEO, Cardone Capital — Real Estate & BTC", u: "https://x.com/GrantCardone" },
                { n: "Gary Cardone", d: "Entrepreneur & Bitcoin Advocate", u: "https://x.com/iamgarycardone" },
                { n: "Hal Finney", d: "Pioneer — First BTC Transaction Recipient ✝", u: "https://en.wikipedia.org/wiki/Hal_Finney_(computer_scientist)" },
                { n: "Raoul Pal", d: "CEO, Real Vision — Macro & Digital Assets", u: "https://x.com/RaoulGMI" },
              ].map((c, i) => (
                <span key={`c${copy}-${i}`}>
                  <a href={c.u} target="_blank" rel="noopener noreferrer" style={{ color: W2 }}>{c.n}</a>
                  <span style={{ color: G2 }}> — {c.d}</span><span style={{ color: G1 }}> ◆ </span>
                </span>
              ))}
              <span style={{ color: G1 }}> ░░░ </span>
              <span style={{ color: E, fontWeight: 700 }}>PRO-BITCOIN HEADS OF STATE</span><span style={{ color: G1 }}> ░ </span>
              {[
                { n: "President Donald Trump", d: "USA — Strategic Bitcoin Reserve, Executive Orders" },
                { n: "President Nayib Bukele", d: "El Salvador — First nation to adopt BTC as legal tender" },
                { n: "PM Shehbaz Sharif", d: "Pakistan — Announced Strategic Bitcoin Reserve 2025" },
                { n: "King Jigme Khesar", d: "Bhutan — State-linked hydroelectric BTC mining" },
                { n: "President Faustin-Archange Touadéra", d: "Central African Republic — Made BTC legal tender in 2022" },
                { n: "President Javier Milei", d: "Argentina — Pro-crypto deregulation" },
                { n: "President Bola Tinubu", d: "Nigeria — 2025 law recognising digital assets as securities" },
                { n: "Diet Member Satoshi Hamada", d: "Japan — Proposed national Bitcoin reserve" },
              ].map((h, i) => (
                <span key={`h${copy}-${i}`}>
                  <span style={{ color: W2 }}>{h.n}</span>
                  <span style={{ color: G2 }}> — {h.d}</span><span style={{ color: G1 }}> ◆ </span>
                </span>
              ))}
              <span style={{ color: G1 }}> ░░░ </span>
              <span style={{ color: E, fontWeight: 700 }}>ESSENTIAL READING</span><span style={{ color: G1 }}> ░ </span>
              {[
                { t: "The Bitcoin Standard", a: "Saifedean Ammous", u: "https://www.amazon.com/Bitcoin-Standard-Decentralized-Alternative-Central/dp/1119473861" },
                { t: "Broken Money", a: "Lyn Alden", u: "https://www.amazon.com/Broken-Money-Financial-System-Failing/dp/B0CG86LWMR" },
                { t: "The Price of Tomorrow", a: "Jeff Booth", u: "https://www.amazon.com/Price-Tomorrow-Deflation-Abundant-Future/dp/1999257405" },
                { t: "The Fiat Standard", a: "Saifedean Ammous", u: "https://www.amazon.com/Fiat-Standard-Slavery-Alternative-Civilization/dp/1544526474" },
                { t: "Softwar", a: "Jason Lowery (MIT)", u: "https://www.amazon.com/Softwar-Novel-Theory-Power-Projection/dp/B0BW35F1TJ" },
                { t: "Gradually, Then Suddenly", a: "Parker Lewis", u: "https://www.amazon.com/Gradually-Then-Suddenly-Parker-Lewis/dp/B0CV3TP1MH" },
                { t: "Mastering Bitcoin", a: "Andreas Antonopoulos", u: "https://www.amazon.com/Mastering-Bitcoin-Programming-Open-Blockchain/dp/1098150090" },
                { t: "Layered Money", a: "Nik Bhatia", u: "https://www.amazon.com/Layered-Money-Dollars-Bitcoin-Currencies/dp/1736110527" },
                { t: "Principles of Economics", a: "Saifedean Ammous", u: "https://www.amazon.com/Principles-Economics-Saifedean-Ammous/dp/1544526660" },
                { t: "Check Your Financial Privilege", a: "Alex Gladstein", u: "https://www.amazon.com/Check-Your-Financial-Privilege-Alex/dp/B0B48HKQ27" },
                { t: "The Sovereign Individual", a: "Davidson & Rees-Mogg", u: "https://www.amazon.com/Sovereign-Individual-Mastering-Transition-Information/dp/0684832720" },
                { t: "Inventing Bitcoin", a: "Yan Pritzker", u: "https://www.amazon.com/Inventing-Bitcoin-Technology-Decentralized-Explained/dp/B087C4BCJ2" },
                { t: "Thank God for Bitcoin", a: "Jimmy Song et al.", u: "https://www.amazon.com/Thank-God-Bitcoin-Creation-Redemption/dp/1641991216" },
                { t: "Bitcoin: Hard Money", a: "Jason Williams", u: "https://www.amazon.com/Bitcoin-Hard-Money-Cant-Fck/dp/B085BGKP3B" },
                { t: "The Internet of Money", a: "Andreas Antonopoulos", u: "https://www.amazon.com/Internet-Money-Andreas-M-Antonopoulos/dp/1537000454" },
                { t: "21 Lessons", a: "Gigi", u: "https://21lessons.com" },
                { t: "The Bitcoin Standard Podcast", a: "Saifedean Ammous", u: "https://open.spotify.com/show/691nFDIWWmhFFAz7xp3wAr" },
              ].map((b, i) => (
                <span key={`b${copy}-${i}`}>
                  <a href={b.u} target="_blank" rel="noopener noreferrer" style={{ color: O, fontWeight: 600 }}>{b.t}</a>
                  <span style={{ color: G2 }}> — {b.a}</span><span style={{ color: G1 }}> ◆ </span>
                </span>
              ))}
              <span style={{ color: G1 }}> ░░░ </span>
              <span style={{ color: E, fontWeight: 700 }}>RESOURCES</span><span style={{ color: G1 }}> ░ </span>
              {[
                { t: "Clark Moody Dashboard", d: "Live BTC Metrics", u: "https://bitcoin.clarkmoody.com/dashboard/" },
                { t: "checkonchain.com", d: "On-chain Analytics", u: "https://charts.checkonchain.com/" },
                { t: "bitcoinmagazinepro.com", d: "Charts & Data", u: "https://www.bitcoinmagazinepro.com/" },
                { t: "charts.bitbo.io", d: "Power Law & Pricing Models", u: "https://charts.bitbo.io/long-term-power-law/" },
                { t: "porkopolis.io", d: "Power Law Chart", u: "https://www.porkopolis.io/thechart/" },
                { t: "bgeometrics.com", d: "Power Law Analytics", u: "https://charts.bgeometrics.com/" },
                { t: "mempool.space", d: "Block Explorer & Fees", u: "https://mempool.space/" },
                { t: "cryptoquant.com", d: "On-chain Intelligence", u: "https://cryptoquant.com/" },
                { t: "newhedge.io", d: "BTC vs Traditional Assets", u: "https://newhedge.io/bitcoin" },
                { t: "dcabtc.com", d: "DCA Calculator", u: "https://dcabtc.com/" },
                { t: "river.com/learn", d: "Bitcoin Education", u: "https://river.com/learn" },
                { t: "hope.com", d: "Bitcoin for Beginners", u: "https://hope.com/" },
                { t: "nakamotoinstitute.org", d: "Satoshi's Writings & History", u: "https://nakamotoinstitute.org/" },
                { t: "wtfhappenedin1971.com", d: "The Fiat Experiment", u: "https://wtfhappenedin1971.com/" },
                { t: "bitcoin.org", d: "Official Bitcoin Site", u: "https://bitcoin.org/" },
              ].map((r, i) => (
                <span key={`r${copy}-${i}`}>
                  <a href={r.u} target="_blank" rel="noopener noreferrer" style={{ color: O, fontWeight: 600 }}>{r.t}</a>
                  <span style={{ color: G2 }}> — {r.d}</span><span style={{ color: G1 }}> ◆ </span>
                </span>
              ))}
              <span style={{ color: G1 }}> ░░░░░░ </span>
            </span>
          ))}
        </div>
      </div>

      {page === "work" ? (
        <WorkWithUs />
      ) : (
      <div className="main-layout">
        <div className="post-col"><PostTile /></div>
        <div className="right-grid">
          <div className="tile-powerlaw"><ModelCarousel /></div>
          <div className="tile-metrics"><MetricsTile /></div>
          <div className="tile-value"><ValueTile /></div>
          <div className="tile-quote"><QuoteTile /></div>
        </div>
      </div>
      )}

      {/* Footer */}
      <div style={{
        background: BK, borderTop: `1px solid ${D3}`, padding: "10px 14px",
        display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <a href="/" onClick={onHomeClick} style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none" }}>
            <div style={{ width: 16, height: 16, borderRadius: "50%", background: O, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 8, fontWeight: 800, color: BK, fontFamily: "var(--mono)" }}>₿</div>
            <span style={{ fontSize: "clamp(9px, 0.9vw, 11px)", color: G3, fontFamily: "var(--mono)" }}>
              21M REASONS — <span style={{ color: O, fontWeight: 700 }}>{POSTS.length} reasons</span> and counting
            </span>
          </a>
          <a href="/?page=work" onClick={onWorkClick}
            style={{ fontSize: "clamp(9px, 0.7vw, 9px)", fontFamily: "var(--mono)", color: page === "work" ? O : G3, textDecoration: "none", fontWeight: 600 }}
            onMouseEnter={(e) => (e.currentTarget.style.color = O)}
            onMouseLeave={(e) => (e.currentTarget.style.color = page === "work" ? O : G3)}
          >work with us</a>
        </div>
        <div className="footer-links" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          {[
            { label: "clark moody", url: "https://bitcoin.clarkmoody.com/dashboard/" },
            { label: "mempool.space", url: "https://mempool.space/" },
            { label: "bitcoin.org", url: "https://bitcoin.org/" },
            { label: "btc.com", url: "https://btc.com/" },
            { label: "bitbo.io", url: "https://charts.bitbo.io/long-term-power-law/" },
            { label: "btc mag pro", url: "https://www.bitcoinmagazinepro.com/charts/" },
            { label: "porkopolis.io", url: "https://www.porkopolis.io/thechart/" },
            { label: "checkonchain", url: "https://charts.checkonchain.com/" },
            { label: "bgeometrics", url: "https://charts.bgeometrics.com/" },
            { label: "dcabtc.com", url: "https://dcabtc.com/" },
            { label: "newhedge.io", url: "https://newhedge.io/bitcoin" },
            { label: "river learn", url: "https://river.com/learn" },
            { label: "hope.com", url: "https://hope.com/" },
            { label: "nakamoto inst.", url: "https://nakamotoinstitute.org/" },
            { label: "wtfhappenedin1971", url: "https://wtfhappenedin1971.com/" },
          ].map((l) => (
            <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer"
              style={{ fontSize: "clamp(9px, 0.7vw, 9px)", fontFamily: "var(--mono)", color: G2, textDecoration: "none" }}
              onMouseEnter={(e) => (e.currentTarget.style.color = O)}
              onMouseLeave={(e) => (e.currentTarget.style.color = G2)}
            >{l.label}</a>
          ))}
        </div>
      </div>
    </div>
    </BTCContext.Provider>
  );
}
