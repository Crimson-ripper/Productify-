import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Wallet, ArrowRight, RotateCcw, Cpu, Activity, Zap, Server, BookOpen } from "lucide-react";
import SEO from "@/components/SEO";
import TemplateIcon from "@/components/TemplateIcon";
import GpuArt from "@/components/console/GpuArt";
import { CountUp, Sparkline, AreaChart, Gauge, Skeleton } from "@/components/console/Viz";
import { api, money } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/contexts/CreditsContext";
import { runtime } from "@/lib/compute";

// GPU console home (/compute), lime-and-white redesign (2026-12-15). Every number comes from /instances and
// /credits/history; nothing is estimated. "Credit left" = credit balance / the running machines' hourly price.
const day = (d) => d.toLocaleDateString("en-CA");          // local YYYY-MM-DD
const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—");
const PILL = { running: "run", paused: "wait", terminated: "off", failed: "bad" };
const hello = () => { const h = new Date().getHours(); return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

function days(n, hist) {                                   // credits used per local day, oldest first
  const out = [...Array(n)].map((_, k) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - k)); return { key: day(d), label: n > 7 ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : d.toLocaleDateString(undefined, { weekday: "short" }), value: 0 }; });
  for (const e of hist?.entries || []) {
    if (e.delta >= 0) continue;
    const slot = out.find((x) => x.key === day(new Date(e.at)));
    if (slot) slot.value += -e.delta;
  }
  return out;
}

export default function ComputeHome() {
  const { user } = useAuth();
  const { live: credits } = useCredits();
  const [inst, setInst] = useState(null);
  const [loadedAt, setLoadedAt] = useState(Date.now());
  const [hist, setHist] = useState(null);
  const [range, setRange] = useState(7);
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
  const cost = (i) => Number(i.live_cost || 0) + live(i) / 3600 * Number(i.hourly_price || 0);
  const again = (inst || []).find((i) => i.status !== "running" && i.rental_id);
  const perHour = running.reduce((a, i) => a + Number(i.hourly_price || 0), 0);
  const hoursLeft = perHour > 0 && credits != null ? Math.max(0, credits) / perHour : null;

  const d14 = useMemo(() => days(14, hist), [hist]);
  const d30 = useMemo(() => days(30, hist), [hist]);
  const week = useMemo(() => d14.slice(7), [d14]);
  const weekTotal = week.reduce((a, d) => a + d.value, 0), prevTotal = d14.slice(0, 7).reduce((a, d) => a + d.value, 0);
  const trend = prevTotal > 0 ? Math.round(((weekTotal - prevTotal) / prevTotal) * 100) : null;
  // Balance at the end of each of the last 7 days, from the ledger's balance_after, carried forward.
  const balSpark = useMemo(() => {
    const es = [...(hist?.entries || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
    let last = es.length ? es[0].balance_after - (es[0].delta || 0) : 0;
    return week.map((d) => { for (const e of es) if (day(new Date(e.at)) <= d.key) last = e.balance_after; return Math.max(0, last); });
  }, [hist, week]);
  const chart = range === 7 ? week : d30;

  return (
    <div className="ch">
      <SEO title="GPU console — Productify" path="/compute" description="Your running GPU instances, credits and usage on Productify." />

      <section className="ch-hero ch-rise" style={{ "--i": 0 }}>
        <div>
          <span className="ch-eyebrow"><i aria-hidden="true" /> GPU console · closed beta</span>
          <h1>{hello()}, {user?.name?.split(" ")[0] || "there"}</h1>
          <p>{running.length
            ? `${running.length} machine${running.length === 1 ? " is" : "s are"} running right now. Time and cost update live, by the second.`
            : "Nothing is running. Pick a GPU, start it in a few clicks, and pay only for the seconds it runs."}</p>
          <div className="ch-hero-actions">
            <Link to="/rentals?available=1" className="ch-btn lime"><Plus size={17} /> New instance</Link>
            <Link to="/credits#credit-packs" className="ch-btn white"><Wallet size={16} /> Add credits</Link>
          </div>
        </div>
        <div className="ch-hero-art"><GpuArt live={running.length > 0} /></div>
      </section>

      <div className="ch-kpis">
        <article className="ch-card ch-kpi ch-rise" style={{ "--i": 1 }}>
          <div className="ch-kpi-top"><span className="ch-kpi-label"><span className="ch-kpi-ico"><Cpu size={16} /></span> Running now</span>{running.length > 0 && <span className="ch-pill run">Live</span>}</div>
          <div className="ch-kpi-row">
            <span className="ch-kpi-val">{inst ? <CountUp value={running.length} /> : <Skeleton h={34} w={60} />}</span>
            {hoursLeft != null && <Gauge value={Math.min(hoursLeft, 24)} max={24} label={hoursLeft >= 24 ? "24 h+" : `${hoursLeft.toFixed(1)} h`} sub="credit left" />}
          </div>
          <small>{running.length ? `${money(perHour)} per hour together` : "No machine is running"}</small>
        </article>
        <article className="ch-card ch-kpi teal ch-rise" style={{ "--i": 2 }}>
          <div className="ch-kpi-top"><span className="ch-kpi-label"><span className="ch-kpi-ico"><Wallet size={16} /></span> Credit balance</span></div>
          <div className="ch-kpi-row">
            <span className="ch-kpi-val">{credits == null ? <Skeleton h={34} w={120} /> : <CountUp value={credits} format={money} />}</span>
            {hist && hist.entries?.length > 0 && <Sparkline data={balSpark} label="Balance over the last 7 days" />}
          </div>
          <small>1 credit = US$1 · GPU rentals and Gamezone</small>
        </article>
        <article className="ch-card ch-kpi sky ch-rise" style={{ "--i": 3 }}>
          <div className="ch-kpi-top"><span className="ch-kpi-label"><span className="ch-kpi-ico"><Activity size={16} /></span> Used, last 7 days</span>
            {trend != null && <span className={trend > 0 ? "ch-pill down" : "ch-pill up"}>{trend > 0 ? "+" : ""}{trend}% vs last week</span>}</div>
          <div className="ch-kpi-row">
            <span className="ch-kpi-val">{hist ? <CountUp value={weekTotal} format={money} /> : <Skeleton h={34} w={120} />}</span>
            {hist && weekTotal > 0 && <Sparkline data={week.map((d) => d.value)} label="Credits used per day, last 7 days" />}
          </div>
          <small>From your credit history</small>
        </article>
      </div>

      <div className="ch-grid">
        <section className="ch-card ch-rise" style={{ "--i": 4 }} aria-labelledby="ch-use">
          <div className="ch-card-head">
            <div><h2 id="ch-use">Credits used</h2><p>{range === 7 ? "Per day, last 7 days" : "Per day, last 30 days"} · hover a day for its total</p></div>
            <div className="ch-seg" role="group" aria-label="Range">
              {[7, 30].map((n) => <button key={n} type="button" aria-pressed={range === n} onClick={() => setRange(n)}>{n} days</button>)}
            </div>
          </div>
          {!hist ? <Skeleton h={220} /> : <AreaChart key={range} data={chart} format={money} empty={`No credits used in the last ${range} days.`} />}
        </section>

        <section className="ch-card ch-rise" style={{ "--i": 5 }} aria-labelledby="ch-running">
          <div className="ch-card-head"><div><h2 id="ch-running">Running</h2><p>Live time and cost, by the second</p></div><Link to="/instances" className="ch-link">All instances <ArrowRight size={14} /></Link></div>
          {!inst ? <><Skeleton h={88} /><span style={{ display: "block", height: 10 }} /><Skeleton h={88} /></> : !running.length ? (
            <div className="ch-empty">
              <Zap size={28} className="ch-empty-ico" aria-hidden="true" />
              <b>Nothing running</b>
              <p>{again ? `Your last machine was ${again.gpu || again.rental_title}.` : "Start a GPU and it shows up here with its live cost."}</p>
              <div className="ch-hero-actions" style={{ marginTop: 4 }}>
                <Link to="/rentals?available=1" className="ch-btn lime"><Plus size={16} /> Start a machine</Link>
                {again && <Link to={`/rentals/reserve/${again.rental_id}`} className="ch-btn white"><RotateCcw size={15} /> Launch again</Link>}
              </div>
            </div>
          ) : (
            <div className="ch-run">
              {running.map((i) => (
                <Link key={i.id} to={`/instances/${i.id}`} className="ch-run-card">
                  <div>
                    <div className="ch-run-title"><span className="ch-run-ico"><TemplateIcon id={i.template_id} size={17} /></span>{i.template_name || "Container"}<span className="ch-pill run">Running</span></div>
                    <div className="ch-run-meta">{i.gpu || i.rental_title}</div>
                    <dl className="ch-run-stats">
                      <div><dt>Time</dt><dd>{runtime((i.live_runtime_seconds || 0) + live(i))}</dd></div>
                      <div><dt>Cost so far</dt><dd>{money(cost(i))}</dd></div>
                      <div><dt>Price</dt><dd>{money(i.hourly_price)}/h</dd></div>
                    </dl>
                  </div>
                  <span className="ch-link ch-run-open">Open workspace <ArrowRight size={14} /></span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="ch-grid">
        <section className="ch-card ch-rise" style={{ "--i": 6 }} aria-labelledby="ch-recent">
          <div className="ch-card-head"><div><h2 id="ch-recent">Recent instances</h2><p>Newest first</p></div><Link to="/credits" className="ch-link">Usage by instance <ArrowRight size={14} /></Link></div>
          {!inst ? <Skeleton h={160} /> : !inst.length ? <p className="cv-empty">You haven't started an instance yet.</p> : (
            <ul className="ch-list">
              {inst.slice(0, 6).map((i) => (
                <li key={i.id}>
                  <span className="ch-list-ico"><TemplateIcon id={i.template_id} size={16} /></span>
                  <Link to={`/instances/${i.id}`}><b>{i.template_name || "Container"}</b><small>{i.gpu || i.rental_title} · {shortDate(i.created_at)} · {runtime((i.live_runtime_seconds || 0) + live(i))}</small></Link>
                  <span className={`ch-pill ${PILL[i.status] || "off"}`}>{i.status === "terminated" ? "ended" : i.status}</span>
                  <span className="ch-amt">{money(cost(i))}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ch-rise" style={{ "--i": 7 }} aria-label="Quick actions">
          <div className="ch-quick ch-quick-col">
            <Link to="/rentals?available=1"><span><Server size={18} /></span><b>Browse machines</b><small>Live GPUs, specs and hourly prices</small></Link>
            <Link to="/credits#credit-packs"><span><Wallet size={18} /></span><b>Add credits</b><small>One balance for every Productify service</small></Link>
            <Link to="/faq"><span><BookOpen size={18} /></span><b>Help and FAQ</b><small>How billing, containers and the terminal work</small></Link>
          </div>
        </section>
      </div>
    </div>
  );
}
