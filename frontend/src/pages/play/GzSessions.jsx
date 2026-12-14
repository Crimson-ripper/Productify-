import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Play } from "lucide-react";
import SEO from "@/components/SEO";
import { api, money } from "@/lib/api";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { runtime } from "@/lib/compute";

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const STATE = { finding: "setting up", starting: "setting up", running: "running", terminated: "ended", failed: "failed" };

// Gamezone app → My sessions: every session (newest first) with its time and what it cost you.
export default function GzSessions() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get("/gamezone/play/history").then((r) => setRows(r.data.sessions)).catch(() => setRows([])); }, []);
  const total = (rows || []).reduce((a, s) => a + Number(s.player_cost || 0), 0);
  return (
    <div className="gza">
      <SEO title={`My sessions · ${GZ_NAME}`} path="/sessions" description={`Your ${GZ_NAME} sessions, how long they ran and what they cost.`} />
      <header className="gza-head">
        <small>{GZ_NAME}</small>
        <h1>My sessions</h1>
        <p>{rows && rows.length ? `${rows.length} session${rows.length === 1 ? "" : "s"} · ${money(total)} in total` : "Your sessions, how long they ran and what they cost."}</p>
      </header>
      <section className="cxh-panel">
        {!rows ? <p className="cxh-empty">Loading…</p> : !rows.length ? (
          <p className="cxh-empty">No sessions yet. <Link to="/play">Pick a machine and press Play</Link>.</p>
        ) : (
          <div className="dash-table-wrap">
            <table className="dash-table usage-table">
              <thead><tr><th>Machine</th><th>Started</th><th>Status</th><th className="num">Time</th><th className="num">Cost</th><th /></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.original_title || s.gpu}</b><small>{s.original_title ? `${s.gpu} · ` : ""}{s.location} · {money(s.hourly_price)}/hour</small></td>
                    <td>{when(s.created_at)}</td>
                    <td><span className={s.status === "running" ? "dash-pill ok" : s.status === "failed" ? "dash-pill bad" : "dash-pill muted"}>{STATE[s.status] || s.status}</span>{s.end_reason && <small>{s.end_reason}</small>}</td>
                    <td className="num">{runtime(s.runtime_seconds || 0)}</td>
                    <td className="num">{money(s.player_cost || 0)}</td>
                    <td>{s.status === "running" && s.connect_url && <a className="dark-button" href={s.connect_url}><Play size={13} /> Open in {APP_NAME}</a>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="gza-note">Charges also appear in your <Link to="/credits">credit history</Link>. Setup time isn't charged.</p>
    </div>
  );
}
