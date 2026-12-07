import { useCallback, useEffect, useState } from "react";
import { api, money, getErrorMessage } from "@/lib/api";
import { Panel } from "@/components/DashboardShell";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const when = (iso) => (iso ? new Date(iso).toLocaleString() : "—");

// Credit-pack payments through Razorpay, totals, one user's credit history and manual adjustments (2026-12-07).
export default function AdminPayments() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [lookup, setLookup] = useState(null);
  const [adj, setAdj] = useState({ email: "", amount: "", reason: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData((await api.get("/admin/payments", { params: { status, q } })).data);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't load payments"));
    }
  }, [status, q]);
  useEffect(() => { load(); }, [load]);

  const history = async (p) => {
    try {
      setLookup((await api.get(`/admin/credits/${p.user_id}`)).data);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't load that account"));
    }
  };

  const adjust = async (e) => {
    e.preventDefault();
    const amount = Number(adj.amount);
    if (!window.confirm(`${amount > 0 ? "Add" : "Remove"} ${money(Math.abs(amount))} of credit ${amount > 0 ? "to" : "from"} ${adj.email}?`)) return;
    setBusy(true);
    try {
      const r = await api.post("/admin/credits/adjust", { ...adj, amount });
      toast.success(`Done. New balance ${money(r.data.compute_credits)}`);
      setAdj({ email: "", amount: "", reason: "" });
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't change the balance"));
    } finally {
      setBusy(false);
    }
  };

  const t = data?.totals;
  return (
    <>
      <Panel title="Credit sales">
        {data && data.mode !== "live" && (
          <p className="dash-note"><b>{data.mode === "test" ? "Test mode:" : "Payments off:"}</b> {data.mode === "test"
            ? "these are Razorpay test payments; no real money moved. Switch to rzp_live keys on Render when your account is activated."
            : "set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on Render to sell credit packs."}</p>
        )}
        {t && (
          <div className="pay-stats">
            {[["Today", t.today], ["Last 30 days", t["30d"]], ["All time", t.all]].map(([k, v]) => (
              <div key={k}><small>{k}</small><b>{inr(v.inr)}</b><span>{v.count} payment{v.count === 1 ? "" : "s"} · {money(v.credits)} credit</span></div>
            ))}
            <div><small>Unspent credit (all users)</small><b>{money(data.outstanding_credits)}</b><span>what we owe in service</span></div>
          </div>
        )}
      </Panel>

      <Panel title="Payments">
        <div className="pay-filters">
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="all">All</option><option value="paid">Paid</option><option value="pending">Started, not paid</option>
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email, order or payment ID" aria-label="Search payments" />
        </div>
        {!data ? <p className="dash-note">Loading…</p> : data.payments.length === 0 ? <p className="dash-note">No payments yet.</p> : (
          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead><tr><th>When</th><th>Account</th><th>Pack</th><th>Charged</th><th>Status</th><th>Razorpay</th><th /></tr></thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.razorpay_order_id}>
                    <td>{when(p.created_at)}</td>
                    <td>{p.email || p.user_id}</td>
                    <td>{p.plan_id} · {money(p.credits)}</td>
                    <td>{inr(p.amount)}</td>
                    <td><span className={p.payment_status === "paid" ? "pay-badge paid" : "pay-badge"}>{p.payment_status === "paid" ? "Paid" : "Not paid"}</span></td>
                    <td><small>{p.razorpay_payment_id || p.razorpay_order_id}</small></td>
                    <td><button className="link-button" onClick={() => history(p)}>Credit history</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="dash-note">"Not paid" means the buyer opened the payment window but didn't finish. Refunds are made in the Razorpay dashboard; then remove the credit below with the reason.</p>
      </Panel>

      {lookup && (
        <Panel title={`Credit history · ${lookup.user.email}`} actions={<button className="link-button" onClick={() => setLookup(null)}>Close</button>}>
          <p className="dash-note">Balance now: <b>{money(lookup.user.compute_credits)}</b></p>
          {lookup.entries.length === 0 ? <p className="dash-note">No recorded changes (history started on 7 Dec 2026).</p> : (
            <div className="dash-table-wrap">
              <table className="dash-table">
                <thead><tr><th>When</th><th>What</th><th>Change</th><th>Balance after</th></tr></thead>
                <tbody>{lookup.entries.map((e) => (
                  <tr key={e.id}><td>{when(e.at)}</td><td>{e.label}</td><td className={e.delta > 0 ? "pay-plus" : "pay-minus"}>{e.delta > 0 ? "+" : "−"}{money(Math.abs(e.delta))}</td><td>{money(e.balance_after)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {user?.role === "admin" && (
        <Panel title="Adjust a balance">
          <p className="dash-note">For goodwill credit, refunds or corrections. The reason is shown in the user's credit history.</p>
          <form className="dash-form" onSubmit={adjust}>
            <div className="three-col">
              <label>Account email<input required type="email" value={adj.email} onChange={(e) => setAdj({ ...adj, email: e.target.value })} /></label>
              <label>Credit (USD, negative to remove)<input required type="number" step="0.01" min="-1000" max="1000" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} placeholder="5.00" /></label>
              <label>Reason<input required minLength={3} maxLength={120} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} placeholder="Session failed to start" /></label>
            </div>
            <div className="dash-form-actions"><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Apply"}</button></div>
          </form>
        </Panel>
      )}
    </>
  );
}
