import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Wallet, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import SEO from "@/components/SEO";
import CreditPlans from "@/components/CreditPlans";
import { api, money } from "@/lib/api";
import { IS_PLAY } from "@/lib/site";
import { useCredits } from "@/contexts/CreditsContext";
import { runtime } from "@/lib/compute";

const when = (iso) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// One credit balance for every Productify service (GPU rentals, Gamezone, Originals): buy, see, track (2026-12-07).
// The credit store took over /credits on 2026-12-26; this page kept everything else and is now Usage.
export default function Usage() {
  const { live: balance, running, refreshCredits } = useCredits();
  const [freeClaimed, setFreeClaimed] = useState(false);
  const [hist, setHist] = useState(null);
  const [sessions, setSessions] = useState(null);   // GPU instances, newest first (main site)

  const load = useCallback(() => {
    refreshCredits();
    api.get("/credits/balance").then((r) => setFreeClaimed(!!r.data.free_credits_claimed)).catch(() => {});
    api.get("/credits/history").then((r) => setHist(r.data)).catch(() => setHist({ entries: [], payments: [] }));
    if (!IS_PLAY) api.get("/instances").then((r) => setSessions(r.data)).catch(() => setSessions([]));
  }, [refreshCredits]);
  useEffect(() => { load(); }, [load]);

  const unpaid = (hist?.payments || []).filter((p) => p.payment_status !== "paid").slice(0, 3);
  return (
    <main className="credits-page">
      <SEO title={IS_PLAY ? "Usage · Gamezone" : "Usage · Productify"} path="/usage"
           description="Your Productify credit balance, what you've used and your credit history. One balance for GPU rentals, Gamezone and Originals." />
      <h1 className="usage-title">Usage</h1>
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
        <div className="usage-head"><h2>Add credits</h2><Link to="/credits">Open the credit store</Link></div>
        <CreditPlans claimed={freeClaimed} onBalance={() => load()} />
      </section>

      {!IS_PLAY && (
        <section className="credits-section" data-testid="usage-sessions">
          <h2>Usage by instance</h2>
          {!sessions ? <p className="credits-note">Loading…</p> : sessions.length === 0 ? (
            <p className="credits-note">No instances yet. Each machine you start will be listed here with its run time and cost.</p>
          ) : (
            <div className="dash-table-wrap">
              <table className="dash-table usage-table">
                <thead><tr><th>Instance</th><th>Started</th><th>Status</th><th className="num">Run time</th><th className="num">Cost</th></tr></thead>
                <tbody>
                  {sessions.slice(0, 25).map((s) => (
                    <tr key={s.id}>
                      <td><Link to={`/instances/${s.id}`}><b>{s.template_name || "Container"}</b></Link><small>{s.gpu || s.rental_title} · {money(s.hourly_price)}/hour</small></td>
                      <td>{s.created_at ? when(s.created_at) : "—"}</td>
                      <td><span className={s.status === "running" ? "dash-pill ok" : "dash-pill muted"}>{s.status}</span></td>
                      <td className="num">{runtime(s.live_runtime_seconds || 0)}</td>
                      <td className="num">{money(s.live_cost || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="credits-section">
        <h2>History</h2>
        {unpaid.length > 0 && (
          <p className="credits-note">Payment started but not finished: {unpaid.map((p) => `${p.plan_id} (${when(p.created_at)})`).join(", ")}. If you paid, your credits arrive within about 15 minutes. If they don't, email <a href="mailto:billing@productifynow.com">billing@productifynow.com</a>.</p>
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
