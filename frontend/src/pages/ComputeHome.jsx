import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Wallet, ArrowRight, RotateCcw } from "lucide-react";
import SEO from "@/components/SEO";
import TemplateIcon from "@/components/TemplateIcon";
import { api, money } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/contexts/CreditsContext";
import { runtime } from "@/lib/compute";

// GPU console home (/compute): what's running, what it costs, credits and the last 7 days of use.
// Every number comes from /instances and /credits/history; nothing is estimated here.
const day = (d) => d.toLocaleDateString("en-CA");          // local YYYY-MM-DD
const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—");
const pill = (st) => (st === "running" ? "dash-pill ok" : st === "paused" ? "dash-pill wait" : "dash-pill muted");

export default function ComputeHome() {
  const { user } = useAuth();
  const { live: credits } = useCredits();
  const [inst, setInst] = useState(null);
  const [loadedAt, setLoadedAt] = useState(Date.now());
  const [hist, setHist] = useState(null);
  const [, tick] = useState(0);

  useEffect(() => {
    const load = () => api.get("/instances").then((r) => { setInst(r.data); setLoadedAt(Date.now()); }).catch(() => setInst((x) => x || []));
    load();
    api.get("/credits/history").then((r) => setHist(r.data)).catch(() => setHist({ entries: [] }));
    const poll = setInterval(() => { if (document.visibilityState === "visible") load(); }, 30000);
    const sec = setInterval(() => tick((x) => x + 1), 1000);
    return () => { clearInterval(poll); clearInterval(sec); };
  }, []);

  const since = (Date.now() - loadedAt) / 1000;
  const running = (inst || []).filter((i) => i.status === "running");
  const live = (i) => (i.status === "running" ? since : 0);
  const again = (inst || []).find((i) => i.status !== "running" && i.rental_id);

  // Credits spent per day, last 7 days (local dates), from the credit history's charges.
  const week = useMemo(() => {
    const days = [...Array(7)].map((_, k) => { const d = new Date(); d.setDate(d.getDate() - (6 - k)); return { key: day(d), label: d.toLocaleDateString(undefined, { weekday: "short" }), used: 0 }; });
    for (const e of hist?.entries || []) {
      if (e.delta >= 0) continue;
      const slot = days.find((x) => x.key === day(new Date(e.at)));
      if (slot) slot.used += -e.delta;
    }
    return days;
  }, [hist]);
  const weekTotal = week.reduce((a, d) => a + d.used, 0);
  const peak = Math.max(...week.map((d) => d.used), 0.0001);

  return (
    <div className="cxh">
      <SEO title="GPU console — Productify" path="/compute" description="Your running GPU instances, credits and usage on Productify." />
      <header className="cxh-head">
        <div>
          <small>GPU console · closed beta</small>
          <h1>Hi, {user?.name?.split(" ")[0] || "there"}</h1>
          <p>Your machines, credits and usage in one place.</p>
        </div>
        <div className="cxh-actions">
          <Link to="/rentals?available=1" className="primary-button"><Plus size={16} /> New instance</Link>
          <Link to="/credits#credit-packs" className="secondary-button"><Wallet size={15} /> Add credits</Link>
        </div>
      </header>

      <dl className="cxh-stats">
        <div><dt>Running now</dt><dd>{inst ? running.length : "—"}</dd><small>{running.length ? `${money(running.reduce((a, i) => a + Number(i.hourly_price || 0), 0))} / hour together` : "No machine is running"}</small></div>
        <div><dt>Credit balance</dt><dd>{credits == null ? "—" : money(credits)}</dd><small>1 credit = US$1</small></div>
        <div><dt>Used, last 7 days</dt><dd>{hist ? money(weekTotal) : "—"}</dd><small>GPU time and Gamezone</small></div>
      </dl>

      <section className="cxh-panel">
        <h2>Running</h2>
        {!inst ? <p className="cxh-empty">Loading…</p> : !running.length ? (
          <p className="cxh-empty">Nothing is running. <Link to="/rentals?available=1">Start a machine</Link>{again && <> or <Link to={`/rentals/reserve/${again.rental_id}`}>launch {again.gpu || "your last machine"} again</Link></>}.</p>
        ) : (
          <div className="cxh-run">
            {running.map((i) => (
              <Link key={i.id} to={`/instances/${i.id}`} className="cxh-card">
                <span className="cxh-card-top"><TemplateIcon id={i.template_id} size={18} /><b>{i.template_name || "Container"}</b><span className="cxh-live" aria-hidden="true" /></span>
                <span className="cxh-card-gpu">{i.gpu || i.rental_title}</span>
                <span className="cxh-card-row"><span>Running for</span><b>{runtime((i.live_runtime_seconds || 0) + live(i))}</b></span>
                <span className="cxh-card-row"><span>Cost so far</span><b>{money(Number(i.live_cost || 0) + live(i) / 3600 * Number(i.hourly_price || 0))}</b></span>
                <span className="cxh-card-row"><span>Price</span><b>{money(i.hourly_price)} / hour</b></span>
                <span className="cxh-open">Open workspace <ArrowRight size={14} /></span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="cxh-grid">
        <section className="cxh-panel">
          <h2>Credits used, last 7 days</h2>
          {!hist ? <p className="cxh-empty">Loading…</p> : weekTotal === 0 ? <p className="cxh-empty">No credits used in the last 7 days.</p> : (
            <div className="cxh-bars" role="img" aria-label={`Credits used per day, last 7 days: ${week.map((d) => `${d.label} ${money(d.used)}`).join(", ")}`}>
              {week.map((d) => (
                <div key={d.key} className="cxh-bar" title={`${d.label}: ${money(d.used)}`}>
                  <span className="cxh-bar-val">{d.used ? money(d.used) : ""}</span>
                  <span className="cxh-bar-track"><span className="cxh-bar-fill" style={{ height: `${Math.max(2, (d.used / peak) * 100)}%` }} /></span>
                  <small>{d.label}</small>
                </div>
              ))}
            </div>
          )}
          <Link to="/credits" className="cxh-more">Credits & usage <ArrowRight size={14} /></Link>
        </section>

        <section className="cxh-panel">
          <h2>Recent instances</h2>
          {!inst ? <p className="cxh-empty">Loading…</p> : !inst.length ? <p className="cxh-empty">You haven't started an instance yet.</p> : (
            <ul className="cxh-list">
              {inst.slice(0, 6).map((i) => (
                <li key={i.id}>
                  <TemplateIcon id={i.template_id} size={16} />
                  <Link to={`/instances/${i.id}`}><b>{i.template_name || "Container"}</b><small>{i.gpu || i.rental_title} · {shortDate(i.created_at)}</small></Link>
                  <span className={pill(i.status)}>{i.status}</span>
                  <span className="cxh-num">{money(Number(i.live_cost || 0) + live(i) / 3600 * Number(i.hourly_price || 0))}</span>
                </li>
              ))}
            </ul>
          )}
          {again && <Link to={`/rentals/reserve/${again.rental_id}`} className="cxh-more"><RotateCcw size={14} /> Launch {again.gpu || "your last machine"} again</Link>}
          <Link to="/instances" className="cxh-more">All instances <ArrowRight size={14} /></Link>
        </section>
      </div>
    </div>
  );
}
