import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Server, Wallet, Gift, Gamepad2 } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import GpuChip from "@/components/console/GpuChip";
import GpuBars, { byGpu, usageDays } from "@/components/console/GpuBars";
import InstanceTable, { StatusDot, stopInstance } from "@/components/console/InstanceTable";
import { Jugnu, JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { Skeleton } from "@/components/console/Viz";
import { api, getErrorMessage, money } from "@/lib/api";
import { useCredits } from "@/contexts/CreditsContext";
import { gpuClass, shortGpu } from "@/lib/gpu";
import { clock } from "@/lib/compute";
import useInstances from "@/lib/useInstances";

// GPU console home (/compute), 2026-12-26 look. Every number comes from /instances, the live balance and /credits/history;
// nothing is estimated except "lasts about", which is the balance divided by the running machines' hourly price.
const NA = "Not available yet";
const ACTIVE = ["running", "starting", "finding", "paused"];
const ICON = { purchase: Wallet, free: Gift, gift_in: Gift, gift_out: Gift, code: Gift, gamezone: Gamepad2, original: Gamepad2, promo: Gamepad2, rental: Server };
const ago = (iso) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 6e4)); return m < 1 ? "now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; };
const span = (h) => (h < 2 ? `${Math.floor(h * 60)} min` : `${Math.floor(h)} h`);

export default function ComputeHome() {
  const { live: credits, refreshCredits } = useCredits();
  const { list: inst, error, reload, seconds, cost } = useInstances();
  const [hist, setHist] = useState(null);
  const [histErr, setHistErr] = useState(false);
  const [range, setRange] = useState(7);
  const loadHist = useCallback(() => { setHistErr(false); return api.get("/credits/history?limit=500").then((r) => setHist(r.data)).catch(() => setHistErr(true)); }, []);
  useEffect(() => { loadHist(); }, [loadHist]);
  const retry = () => { reload(); loadHist(); refreshCredits(); };
  const stop = async (i) => {
    try { if (await stopInstance(i)) { toast.success("Machine stopped"); reload(); refreshCredits(); loadHist(); } } catch (e) { toast.error(getErrorMessage(e, "Couldn't stop the machine")); }
  };

  const active = (inst || []).filter((i) => ACTIVE.includes(i.status));
  const running = active.filter((i) => i.status === "running");
  const past = (inst || []).filter((i) => !ACTIVE.includes(i.status));
  const rate = running.reduce((a, i) => a + Number(i.hourly_price || 0), 0);
  const last = (inst || []).find((i) => Number(i.hourly_price) > 0);
  const useRate = rate || Number(last?.hourly_price || 0);
  const hours = credits != null && useRate > 0 ? Math.max(0, credits) / useRate : null;
  const week = useMemo(() => usageDays(7, hist?.entries), [hist]);
  const month = useMemo(() => usageDays(30, hist?.entries), [hist]);
  const used = week.reduce((a, d) => a + d.total, 0), top = byGpu(week)[0];
  const days = range === 7 ? week : month;
  const loading = !inst && !error;

  return (
    <div className="cg">
      <SEO title="GPU console — Productify" path="/compute" description="Your running GPU instances, credits and usage on Productify." />
      <div className="cg-head"><h1>Overview</h1><span className="cg-tag">Closed beta</span></div>
      {loading && <JugnuLoading>Jugnu is fetching your machines and credits…</JugnuLoading>}
      {error && <div className="cg-card cg-alert" role="alert"><Jugnu mood="oops" /><div><b>Couldn't load your machines</b><p>This page lost its connection. That doesn't stop or change machines that are already running.</p></div><button type="button" className="cg-btn" onClick={retry}>Try again</button></div>}
      {rate > 0 && hours != null && hours < 1 && <div className="cg-card cg-alert low" role="status"><Jugnu mood="zz" /><div><b>Jugnu's light is getting low</b><p>About {span(hours)} of credit left at this rate. Add credits to keep your machines running.</p></div><Link className="cg-btn dark" to="/credits">Add credits</Link></div>}

      <section className="cg-top" aria-label="Now">
        <div className="cg-fuel">
          <p>Credit balance</p>
          {credits == null ? <Skeleton h={48} w={150} /> : <strong className="cg-n">{money(credits)}</strong>}
          {hours != null && <div className="cg-blk" aria-hidden="true">{[...Array(24)].map((_, i) => <i key={i} className={hours > i * 4 ? "f" : ""} />)}</div>}
          <div className="cg-fuel-row">
            <span>{credits == null || loading ? "Checking…" : !inst ? "We can't see your machines right now." : rate > 0 && hours != null ? <>Lasts about <b>{span(hours)}</b> at this rate.<br />One block is 4 h.</> : hours ? <>About <b>{span(hours)}</b> on your last machine,<br />{shortGpu(last.gpu)}. One block is 4 h.</> : credits > 0 ? "Nothing is running now." : "Add credits to start a machine."}</span>
            <Link className="cg-btn dark" to="/credits">Add credits</Link>
          </div>
        </div>
        <div className="cg-rigs">
          {loading ? <><div className="cg-card cg-ph"><Skeleton h={20} w="50%" /><Skeleton h={120} /></div><div className="cg-card cg-ph"><Skeleton h={20} w="50%" /><Skeleton h={120} /></div></> : <>
            {active.slice(0, 4).map((i) => {
              const boot = i.status === "starting" || i.status === "finding";
              return (
                <article key={i.id} className={`cg-rig ${gpuClass(i.gpu)} ${i.status === "running" ? "is-live" : boot ? "is-boot" : ""}`}>
                  {boot && <span className="cg-ride"><Jugnu size={2} className="bob" /></span>}
                  <GpuChip gpu={i.gpu} vram={i.vram} />
                  <h2><Link to={`/instances/${i.id}`}>{i.template_name || "Container"}</Link></h2>
                  <p>{shortGpu(i.gpu || i.rental_title) || "GPU"}</p><StatusDot status={i.status} />
                  <dl><div><dt>Time</dt><dd>{boot ? "–" : clock(seconds(i))}</dd></div><div><dt>Cost</dt><dd>{boot ? "–" : `$${cost(i).toFixed(4)}`}</dd></div></dl>
                  <div className="cg-acts"><Link className="cg-btn dark" to={`/instances/${i.id}`}>Open</Link><button type="button" className="cg-btn line" onClick={() => stop(i)}>Stop</button></div>
                </article>
              );
            })}
            {inst && active.length !== 2 && <Link className={active.length % 3 === 0 ? "cg-add wide" : "cg-add"} to="/rentals?available=1"><Plus size={18} aria-hidden="true" />{active.length ? "Start another machine" : inst.length ? "Start a machine" : "Start your first machine"}</Link>}
          </>}
        </div>
      </section>

      <section className="cg-card cg-kpis" aria-label="Key figures">
        <div><p>Running now</p><strong className="cg-n">{inst ? running.length : "–"}</strong><small>{!inst ? NA : active.length > 4 ? "The first four are shown above" : running.length ? "Shown above, live" : "No machine is running"}</small></div>
        <div><p>Cost an hour</p><strong className="cg-n">{inst ? money(rate) : "–"}</strong><small>{!inst ? NA : rate ? "All running machines" : "Nothing to pay now"}</small></div>
        <div><p>Used in 7 days</p><strong className="cg-n">{hist ? money(used) : "–"}</strong><small>{!hist ? NA : used > 0 ? `Average ${money(used / 7)} a day` : "Charged when a machine stops"}</small></div>
        <div><p>Most used this week</p>{top ? <strong className="cg-gpu"><i className={`cg-sw ${top.cls}`} />{top.name}</strong> : <strong className="cg-n">–</strong>}<small>{top ? `${money(top.value)} of ${money(used)}` : !hist ? NA : "Nothing used yet"}</small></div>
      </section>

      <div className="cg-two">
        <section className="cg-card" aria-labelledby="cg-use">
          <div className="cg-ch"><h2 id="cg-use">Credits used per day</h2><span className="cg-seg" role="group" aria-label="Range">{[7, 30].map((n) => <button key={n} type="button" aria-pressed={range === n} onClick={() => setRange(n)}>{n} days</button>)}</span></div>
          {histErr ? <JugnuMessage kind="error" title="Usage is unavailable" action={<button type="button" className="cg-btn" onClick={loadHist}>Try again</button>}>The connection dropped. Your credit history is safe.</JugnuMessage>
            : !hist ? <div className="cg-pad"><Skeleton h={230} /></div>
              : days.some((d) => d.total > 0) ? <GpuBars key={range} days={days} awake={running.length > 0} />
                : <div className="cg-none"><Jugnu mood={running.length ? "up" : "zz"} size={4} /><b>No credits used in the last {range} days</b><p>A machine's cost shows up here on the day it stops.</p></div>}
        </section>
        <section className="cg-card" aria-labelledby="cg-act">
          <div className="cg-ch"><h2 id="cg-act">Credit activity</h2><Link className="cg-btn sm" to="/usage">See all</Link></div>
          {!hist ? <div className="cg-pad">{histErr ? <p>Not available right now.</p> : <Skeleton h={200} />}</div> : !hist.entries.length ? <p className="cg-pad">Top-ups and charges are listed here.</p> : (
            <ul className="cg-feed">{hist.entries.slice(0, 5).map((e) => { const Ic = ICON[e.kind] || Wallet; return (
              <li key={e.id}><span className={e.delta > 0 ? "ic plus" : "ic"}><Ic size={16} aria-hidden="true" /></span><div><b>{e.label}</b><small>{ago(e.at)}</small></div><span className="cg-n">{e.delta > 0 ? "+" : "−"}{money(Math.abs(e.delta))}</span></li>); })}</ul>)}
        </section>
      </div>

      {(loading || past.length > 0) && (
        <section className="cg-card" aria-labelledby="cg-rec">
          <div className="cg-ch"><h2 id="cg-rec">Recent instances</h2><Link className="cg-btn sm" to="/instances">See all</Link></div>
          {loading ? <div className="cg-pad"><Skeleton h={120} /></div> : <InstanceTable rows={past.slice(0, 3)} seconds={seconds} cost={cost} />}
        </section>)}
    </div>
  );
}
