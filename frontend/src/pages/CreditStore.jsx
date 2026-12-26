import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Star, Coins, CalendarClock, Gift, Ticket, CircleCheck } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import CreditArt from "@/components/CreditArt";
import { api, money, getErrorMessage } from "@/lib/api";
import { track } from "@/lib/analytics";
import { IS_PLAY } from "@/lib/site";
import { buyCredits, safeBack } from "@/lib/creditStore";
import { useCredits, creditsChanged } from "@/contexts/CreditsContext";
import "@/credit-store.css";

// Credit store (/credits, both sites, 2026-12-26): a game-style shop menu for everything that adds or gives credits.
// The balance history and usage moved to /usage. Monthly plans can't be bought yet, so they show as Soon.
const MENU = [["recommended", "Recommended", Star], ["topup", "Top up", Coins], ["plans", "Monthly plans", CalendarClock],
              ["gift", "Gift credits", Gift], ["redeem", "Redeem a code", Ticket], ["free", "Free credit", CircleCheck]];
const WHY = { mini: "Try it out", small: "A small project", starter: "A good first top-up", builder: "For bigger projects", max: "The biggest bonus" };
const num = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const cr = (n) => `${num(n)} credit${Number(n) === 1 ? "" : "s"}`;
const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
const newId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

function PackCard({ pack, level, busy, onBuy }) {
  const bonus = Math.round((pack.credits - pack.price_usd) * 100) / 100;
  return (
    <button type="button" className="cst-card" onClick={() => onBuy(pack)} disabled={!!busy || !pack.available} data-testid={`pack-${pack.id}`}>
      {bonus > 0 && <span className="cst-bonus">+{num(bonus)} bonus</span>}
      <span className="cst-art"><CreditArt level={level} /></span>
      <strong>{cr(pack.credits)}</strong>
      <small>{WHY[pack.id]}</small>
      <span className="cst-price">{busy === pack.id ? "Opening…" : pack.available ? <>{money(pack.price_usd)} <i>{rupees(pack.inr)}</i></> : "Not on sale yet"}</span>
    </button>
  );
}

function GiftForm({ gift, onSent }) {
  const [f, setF] = useState({ to: "", credits: "5", message: "" });
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const id = useRef(newId());                       // one per gift: sending twice by accident still sends once
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setSure(false); setErr(""); };
  const n = Number(f.credits);
  const review = (e) => {
    e.preventDefault();
    if (!Number.isInteger(n) || n < 1 || n > gift.max) return setErr(`Send a whole number from 1 to ${gift.max}.`);
    if (n > gift.giftable) return setErr(`You can gift credits you've bought. You have ${num(gift.giftable)} of those right now.`);
    return setSure(true);
  };
  const send = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/credits/gift", { to: f.to.trim(), credits: n, message: f.message, request_id: id.current });
      toast.success(`${cr(data.sent)} sent to ${data.to}.`);
      track("gift_sent");
      id.current = newId();
      setF({ to: "", credits: "5", message: "" });
      creditsChanged();
      onSent();
    } catch (e) {
      const s = e?.response?.status;
      if (s >= 400 && s < 500 && s !== 409) id.current = newId();   // refused outright; after a dropped connection the same id is safe
      setErr(getErrorMessage(e, s >= 400 && s < 500 ? "Nothing was sent." : "Couldn't confirm the gift. Check your usage before trying again."));
    } finally {
      setBusy(false);
      setSure(false);
    }
  };
  return (
    <div className="cst-two">
      <form className="cst-form" onSubmit={review}>
        <label>Their Productify email<input type="email" required value={f.to} onChange={(e) => set("to", e.target.value)} placeholder="friend@example.com" autoComplete="off" /></label>
        <label>Credits to send<input type="number" min="1" max={gift.max} step="1" required value={f.credits} onChange={(e) => set("credits", e.target.value)} /></label>
        <div className="cst-chips" role="group" aria-label="Quick amounts">{[2, 5, 10, 20, 50].map((a) => <button type="button" key={a} aria-pressed={n === a} onClick={() => set("credits", String(a))}>{a}</button>)}</div>
        <label>Message (optional)<input maxLength={80} value={f.message} onChange={(e) => set("message", e.target.value)} placeholder="Enjoy the weekend!" /></label>
        {err && <p className="cst-err" role="alert">{err}</p>}
        {sure ? (
          <div className="cst-sure" role="alert">
            <p>Send <b>{cr(n)}</b> to <b>{f.to.trim()}</b>? Gifts can't be taken back.</p>
            <button type="button" className="cst-btn go" onClick={send} disabled={busy}>{busy ? "Sending…" : "Send gift"}</button>
            <button type="button" className="cst-btn" onClick={() => setSure(false)} disabled={busy}>Cancel</button>
          </div>
        ) : <button className="cst-btn go">Review gift</button>}
        <p className="cst-small">You can gift {cr(gift.giftable)} now. Free, gifted and code credits can't be sent. Limits: {gift.max} a gift, {gift.daily_max} in 24 hours ({num(gift.sent_today)} sent).</p>
      </form>
      <div className="cst-giftcard"><CreditArt level={3} /><p>What your friend gets</p><strong>{cr(n || 0)}</strong><p>{f.message || "Ready to use on every Productify service"}</p></div>
    </div>
  );
}

function RedeemForm({ onDone }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const { data } = await api.post("/credits/redeem", { code });
      toast.success(`${cr(data.added)} added.`);
      track("code_redeemed");
      setCode("");
      creditsChanged();
      onDone();
    } catch (x) {
      setErr(getErrorMessage(x, "No credits were added."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="cst-form cst-narrow" onSubmit={go}>
      <label>Code<input required maxLength={40} value={code} onChange={(e) => { setCode(e.target.value); setErr(""); }} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label>
      {err && <p className="cst-err" role="alert">{err}</p>}
      <button className="cst-btn go" disabled={busy}>{busy ? "Checking…" : "Redeem"}</button>
    </form>
  );
}

export default function CreditStore() {
  const { live: balance } = useCredits();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [store, setStore] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [custom, setCustom] = useState("30");
  const menuRef = useRef(null);

  const h = hash.slice(1);
  const sec = h === "credit-packs" ? "topup" : MENU.some(([k]) => k === h) ? h : "recommended";   // #credit-packs: links from before the store
  const back = safeBack(params.get("back")), what = (params.get("for") || "").slice(0, 60);
  const need = Math.min(Math.max(Number(params.get("need")) || 0, 0), 500);
  const [start] = useState(() => ({ at: null }));
  if (start.at === null && balance != null) start.at = balance;          // so a top-up on this page counts towards `need`
  const short = Math.max(0, Math.round((need - ((balance ?? 0) - (start.at ?? 0))) * 100) / 100);

  const load = useCallback(() => api.get("/credits/store").then((r) => { setStore(r.data); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const m = menuRef.current, a = m?.querySelector('[aria-current="page"]');
    if (a) m.scrollLeft = a.offsetLeft - 60;
  }, [sec]);
  const go = (k) => navigate({ search: window.location.search, hash: k });

  const buy = async (pack) => {
    setBusy(pack.id);
    try {
      const r = await buyCredits({ plan_id: pack.id, amount_usd: pack.id === "custom" ? pack.price_usd : undefined, name: pack.name || "Credit pack", credits: num(pack.credits) });
      if (r.status === "paid") toast.success(`${cr(r.added)} added.`, back ? { action: { label: "Go back", onClick: () => navigate(back) } } : undefined);
      if (r.status === "waiting") toast("We're still confirming your payment. If it went through, your credits arrive within about 15 minutes, even if you close this page.");
      if (r.status === "cancelled") toast("Payment cancelled.");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };
  const claim = async () => {
    setBusy("free");
    try {
      const { data } = await api.post("/credits/claim-free");
      toast.success(`${cr(data.added)} added.`);
      track("free_credits_claimed");
      creditsChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't add credits"));
    } finally {
      setBusy("");
      load();
    }
  };

  const packs = store?.packs || [];
  const card = (p) => p && <PackCard key={p.id} pack={p} level={packs.indexOf(p) + 1} busy={busy} onBuy={buy} />;
  const pick = (id) => packs.find((p) => p.id === id);
  const fits = packs.find((p) => p.credits >= short) || packs[packs.length - 1];
  const amount = Number(custom), okAmount = store && Number.isInteger(amount) && amount >= store.custom.min && amount <= store.custom.max;

  const panes = store && {
    recommended: () => (
      <>
        {need > 0 && (
          <div className="cst-need" data-testid="store-need">
            <div><h2>{short > 0 ? `You need ${cr(short)} more${what ? ` for ${what}` : ""}` : `You have enough${what ? ` for ${what}` : ""}`}</h2>
              <p>{short > 0 ? "Pick any pack that covers it. We'll take you back afterwards." : "Your credits are ready."}</p></div>
            {short > 0 ? <button type="button" className="cst-btn dark" onClick={() => buy(fits)} disabled={!!busy || !fits?.available}>Add {cr(fits.credits)}</button>
              : back && <Link to={back} className="cst-btn dark">Go back</Link>}
          </div>
        )}
        <section className="cst-hero">
          <div><h1>Top up once, use it anywhere</h1>
            <p>The same credits work for {IS_PLAY ? "Gamezone sessions, Originals and GPU rentals" : "GPU rentals, Gamezone sessions and Originals"}. 1 credit = US$1.</p>
            <button type="button" className="cst-btn dark" onClick={() => go("topup")}>See all packs</button></div>
          <CreditArt level={5} />
        </section>
        <div className="cst-cards">
          {card(pick("starter"))}{card(pick("small"))}
          <button type="button" className="cst-card" onClick={() => go("gift")}><span className="cst-art"><CreditArt level={2} /></span><strong>Gift a friend</strong><small>From 1 to {store.gift.max} credits</small><span className="cst-price">Send a gift</span></button>
        </div>
      </>
    ),
    topup: () => (
      <>
        <header className="cst-head"><h1>Top up</h1><p>Pay once with UPI, card or netbanking. Credits don't expire.</p></header>
        <div className="cst-cards">
          {packs.map(card)}
          <form className="cst-card cst-custom" onSubmit={(e) => { e.preventDefault(); if (okAmount) buy({ id: "custom", name: "Custom amount", price_usd: amount, credits: amount }); }}>
            <h2>Custom amount</h2>
            <label>US dollars, {store.custom.min} to {store.custom.max}<input type="number" inputMode="numeric" min={store.custom.min} max={store.custom.max} step="1" required value={custom} onChange={(e) => setCustom(e.target.value)} /></label>
            <p className="cst-small">{okAmount ? `${cr(amount)} for about ${rupees(Math.ceil(amount * store.inr_rate))}. No bonus.` : `Enter a whole amount from ${store.custom.min} to ${store.custom.max}.`}</p>
            <button className="cst-btn go" disabled={!!busy || !store.custom.available || !okAmount}>{busy === "custom" ? "Opening…" : store.custom.available ? "Buy this amount" : "Not on sale yet"}</button>
          </form>
        </div>
        <p className="cst-small">You're charged in Indian rupees at the day's rate through Razorpay. See the <Link to="/legal/refunds">Refund Policy</Link>.</p>
      </>
    ),
    plans: () => (
      <>
        <header className="cst-head"><h1>Monthly plans</h1><p>Credits every month with a bigger bonus. These aren't on sale yet, and the prices may still change.</p></header>
        <div className="cst-cards">
          {store.monthly_plans.map((p) => (
            <div className="cst-plan" key={p.id}><h2>{p.name}</h2><strong>{money(p.price_usd)}<small> a month</small></strong>
              <ul><li><b>{cr(p.credits)}</b> every month</li><li>{num(p.credits - p.price_usd)} more than you pay for</li><li>{p.about}</li></ul>
              <button type="button" className="cst-btn" disabled>Soon</button></div>))}
        </div>
        <div><button type="button" className="cst-btn go" onClick={() => go("topup")}>Top up now instead</button></div>
      </>
    ),
    gift: () => (
      <>
        <header className="cst-head"><h1>Gift credits</h1><p>Send credits you've bought to another Productify user. They can spend them on any service, but can't cash them out or pass them on.</p></header>
        <GiftForm gift={store.gift} onSent={load} />
      </>
    ),
    redeem: () => (
      <>
        <header className="cst-head"><h1>Redeem a code</h1><p>Got a code from an event or giveaway? Each one works once per account.</p></header>
        <RedeemForm onDone={load} />
      </>
    ),
    free: () => (
      <>
        <header className="cst-head"><h1>Free credit</h1><p>Every account with a confirmed email gets {cr(store.free.credits)} once, to try things out.</p></header>
        <div className="cst-form cst-narrow"><CreditArt level={1} /><h2>{num(store.free.credits)} free credits</h2>
          <button type="button" className="cst-btn go" onClick={claim} disabled={!!busy || store.free.claimed}>{store.free.claimed ? "Already claimed" : busy === "free" ? "Adding…" : `Claim ${cr(store.free.credits)}`}</button>
          <p className="cst-small">Free credit is spent before credits you've bought, and can't be gifted.</p></div>
      </>
    ),
  };

  return (
    <main className="cst" data-testid="credit-store">
      <SEO title={IS_PLAY ? "Credit store · Gamezone" : "Credit store · Productify"} path="/credits"
           description="Top up Productify credits, choose a custom amount, gift credits to a friend or redeem a code. One balance for every service." />
      <nav className="cst-menu" aria-label="Credit store" ref={menuRef}>
        {MENU.map(([k, label, Icon]) => <button type="button" key={k} aria-current={sec === k ? "page" : undefined} onClick={() => go(k)}><Icon size={20} aria-hidden="true" />{label}</button>)}
      </nav>
      <div className="cst-pane">
        <div className="cst-bar"><span>Your balance <b data-testid="store-balance">{balance == null ? "…" : num(balance)}</b> credits</span><Link to="/usage">Usage and history</Link></div>
        {store?.test_mode && <p className="cst-test"><b>Test mode:</b> payments here are Razorpay tests and no real money is charged.</p>}
        {store ? panes[sec]() : failed
          ? <div className="cst-form cst-narrow"><p>Couldn't load the store.</p><button type="button" className="cst-btn go" onClick={load}>Try again</button></div>
          : <p className="cst-small" role="status">Loading the store…</p>}
      </div>
    </main>
  );
}
