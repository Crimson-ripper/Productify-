import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Wallet, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import SEO from "@/components/SEO";
import CreditPlans from "@/components/CreditPlans";
import { api, money } from "@/lib/api";
import { IS_PLAY } from "@/lib/site";
import { useCredits } from "@/contexts/CreditsContext";

const when = (iso) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// One credit balance for every Productify service (GPU rentals, Gamezone, Originals): buy, see, track (2026-12-07).
export default function Credits() {
  const { live: balance, running, refreshCredits } = useCredits();
  const [freeClaimed, setFreeClaimed] = useState(false);
  const [hist, setHist] = useState(null);

  const load = useCallback(() => {
    refreshCredits();
    api.get("/credits/balance").then((r) => setFreeClaimed(!!r.data.free_credits_claimed)).catch(() => {});
    api.get("/credits/history").then((r) => setHist(r.data)).catch(() => setHist({ entries: [], payments: [] }));
  }, [refreshCredits]);
  useEffect(() => { load(); }, [load]);

  const unpaid = (hist?.payments || []).filter((p) => p.payment_status !== "paid").slice(0, 3);
  return (
    <main className="credits-page">
      <SEO title={IS_PLAY ? "Credits · Gamezone" : "Credits · Productify"} path="/credits"
           description="Your Productify credit balance, credit packs and history. One balance for GPU rentals, Gamezone and Originals." />
      <section className="credits-hero">
        <div className="credits-balance" data-testid="credits-balance">
          <span className="credits-label"><Wallet size={16} aria-hidden="true" /> Your credit balance</span>
          <b>{balance == null ? "…" : money(balance)}</b>
          <p>One balance for every Productify service: {IS_PLAY ? "Gamezone sessions, Originals and GPU rentals on productifynow.com" : "GPU rentals, and Gamezone sessions and games on play.productifynow.com"}. 1 credit = US$1. Time is charged by the second while a machine runs.{running ? " A machine is running now, so this balance already takes off what it has used." : ""}</p>
        </div>
        <div className="credits-quick">
          <Link to={IS_PLAY ? "/" : "/rentals"} className="primary-button">{IS_PLAY ? "Start playing" : "Rent a GPU"}</Link>
          <a href="#credit-packs" className="secondary-button">Add credits</a>
        </div>
      </section>

      <section id="credit-packs" className="credits-section">
        <h2>Add credits</h2>
        <CreditPlans claimed={freeClaimed} onBalance={() => load()} />
      </section>

      <section className="credits-section">
        <h2>History</h2>
        {unpaid.length > 0 && (
          <p className="credits-note">Payment started but not finished: {unpaid.map((p) => `${p.plan_id} (${when(p.created_at)})`).join(", ")}. If money left your account, it is refunded automatically by Razorpay, or email <a href="mailto:billing@productifynow.com">billing@productifynow.com</a>.</p>
        )}
        {!hist ? <p className="credits-note">Loading…</p> : hist.entries.length === 0 ? (
          <p className="credits-note">No credit changes yet. Purchases, free credit and usage will appear here.</p>
        ) : (
          <ul className="credits-list">
            {hist.entries.map((e) => (
              <li key={e.id}>
                <span className={e.delta > 0 ? "credits-ico plus" : "credits-ico"}>{e.delta > 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}</span>
                <span className="credits-what"><b>{e.label}</b><small>{when(e.at)}</small></span>
                <span className={e.delta > 0 ? "credits-amt plus" : "credits-amt"}>{e.delta > 0 ? "+" : "−"}{money(Math.abs(e.delta))}</span>
                <small className="credits-after">{money(e.balance_after)}</small>
              </li>
            ))}
          </ul>
        )}
        <p className="credits-note">Questions about a charge? See the <Link to="/legal/refunds">Refund Policy</Link> or email <a href="mailto:billing@productifynow.com">billing@productifynow.com</a>.</p>
      </section>
    </main>
  );
}
