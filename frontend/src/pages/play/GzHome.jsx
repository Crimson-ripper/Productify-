import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Play } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import SessionCard from "@/components/play/SessionCard";
import SessionTable from "@/components/play/SessionTable";
import { Jugnu, JugnuLoading, JugnuScene } from "@/components/console/Jugnu";
import { Skeleton } from "@/components/console/Viz";
import { GameTile } from "@/pages/GameGuides";
import { api, money } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/contexts/CreditsContext";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { ARCADIA_DOWNLOAD_URL } from "@/lib/gamezone";
import { GAME_GUIDES } from "@/lib/gameGuides";
import { shortGpu } from "@/lib/gpu";
import { track } from "@/lib/analytics";

// Getting-started steps the site can't see (download, install) are remembered in this browser only.
const KEY = "gz-checklist";
const MIN_CREDITS_TO_START = 0.5;                          // backend: server.MIN_CREDITS_TO_START
const readSteps = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
export function markStep(step, done = true) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readSteps(), [step]: done })); } catch { /* private window: not remembered */ }
  window.dispatchEvent(new Event("gz-checklist"));
}
const LIVE = ["finding", "starting", "running"];
const HOURS_PER_BLOCK = 2;
const span = (h) => (h < 2 ? `${Math.floor(h * 60)} min` : `${Math.floor(h)} h`);

export default function GzHome() {
  const { user } = useAuth();
  const { live: credits } = useCredits();
  const [steps, setSteps] = useState(readSteps);
  const [current, setCurrent] = useState(null);
  const [hist, setHist] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const on = () => setSteps(readSteps());
    window.addEventListener("gz-checklist", on);
    return () => window.removeEventListener("gz-checklist", on);
  }, []);
  const load = useCallback(() => {
    if (!user) return undefined;
    return Promise.all([
      api.get("/gamezone/play/current").then((r) => setCurrent(r.data.session)),
      api.get("/gamezone/play/history").then((r) => setHist(r.data.sessions)),
    ]).then(() => setFailed(false), () => setFailed(true));
  }, [user]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20000);
    return () => clearInterval(t);
  }, [load]);

  const played = (hist || []).length > 0;
  const funded = credits != null && credits >= MIN_CREDITS_TO_START;
  const live = current && LIVE.includes(current.status) ? current : null;
  const last = (hist || []).find((s) => Number(s.hourly_price) > 0);
  const hours = last && credits != null ? Math.max(0, credits) / Number(last.hourly_price) : null;
  const todo = [
    { id: "account", done: !!user, title: "Create your account", action: <Link className="cg-btn hi" to="/login">Sign in or sign up</Link> },
    { id: "downloaded", done: !!steps.downloaded || played, title: `Download ${APP_NAME}`, text: "Our free streaming app for Windows 10 and 11 (64-bit).",
      action: <a className="cg-btn hi" href={ARCADIA_DOWNLOAD_URL} download onClick={() => { track("cta_click", { cta_name: "pg_connect_download" }); markStep("downloaded"); }}>Download for Windows</a> },
    { id: "installed", done: !!steps.installed || played, title: `Install ${APP_NAME}`, text: "Windows warns you because the installer isn't signed yet. We show you exactly what to click.",
      action: <><Link className="cg-btn hi" to="/arcadia#install">See the steps</Link><button type="button" className="cg-btn" onClick={() => markStep("installed")}>Mark as done</button></> },
    { id: "credits", done: funded, title: "Add credits", text: `You pay per minute, only while a machine is ready for you. You need at least ${money(MIN_CREDITS_TO_START)} to start.`,
      action: <Link className="cg-btn hi" to="/credits">Add credits</Link> },
    { id: "play", done: played, title: "Pick a machine and press Play", text: "Setup takes about 5 to 10 minutes and isn't charged.", action: <Link className="cg-btn hi" to="/play">Pick a machine</Link> },
  ];
  const next = todo.find((s) => !s.done);
  const loading = user && !hist && !failed;

  return (
    <div className="cg">
      <SEO title={`${GZ_NAME} · Home`} path="/app" description={`Start playing on ${GZ_NAME}: get ${APP_NAME}, add credits and pick a gaming machine near you.`} />
      <div className="cg-head"><h1>{user ? `Hi, ${user.name?.split(" ")[0] || "there"}` : "Start playing"}</h1><span className="cg-tag hi">Beta</span></div>
      {loading && <JugnuLoading>Jugnu is fetching your sessions…</JugnuLoading>}
      {failed && <div className="cg-card cg-alert" role="alert"><Jugnu mood="oops" /><div><b>Couldn't load your sessions</b><p>This page lost its connection. That doesn't stop a session that is already running.</p></div><button type="button" className="cg-btn" onClick={load}>Try again</button></div>}
      {live?.low_credit && <div className="cg-card cg-alert low" role="status"><Jugnu mood="zz" /><div><b>Jugnu's light is getting low</b><p>Your credit is running out. Add credits so your session isn't cut short.</p></div><Link className="cg-btn dark" to="/credits">Add credits</Link></div>}

      <section className={user ? "gz-top" : "gz-top one"} aria-label="Now">
        {user && <div className="cg-fuel">
          <p>Credit balance</p>
          {credits == null ? <Skeleton h={48} w={150} /> : <strong className="cg-n">{money(credits)}</strong>}
          {hours != null && <div className="cg-blk" aria-hidden="true">{[...Array(24)].map((_, i) => <i key={i} className={hours > i * HOURS_PER_BLOCK ? "f" : ""} />)}</div>}
          <div className="cg-fuel-row"><span>{credits == null ? "Checking…" : hours ? <>About <b>{span(hours)}</b> of play on your last machine.<br />One block is {HOURS_PER_BLOCK} h.</> : credits > 0 ? "Works for Gamezone and Productify GPU rentals." : "Add credits to start playing."}</span>
            <Link className="cg-btn dark" to="/credits">Add credits</Link></div>
        </div>}
        {live ? <SessionCard s={live} more={<Link className="cg-btn ghost" to="/play">Manage session</Link>}
                             onCopy={() => navigator.clipboard?.writeText(live.join_code).then(() => toast.success("Code copied"), () => toast.error("Couldn't copy the code"))} />
          : <div className="gz-now"><JugnuScene kind="play" fill /><div>
              <h2>{played ? "Ready when you are" : "A gaming PC near you, by the hour"}</h2>
              <p>{played ? (last ? `Last time: ${shortGpu(last.gpu)}${last.location ? ` in ${last.location}` : ""}.` : "Pick a machine and carry on.") : `Play your own Steam or Epic games, streamed to your Windows PC through ${APP_NAME}.`}</p>
              <div className="cg-acts"><Link className="cg-btn go" to="/play"><Play size={16} aria-hidden="true" /> Pick a machine</Link><Link className="cg-btn ghost" to="/games">See games</Link></div></div></div>}
      </section>

      {/* Getting started is for new players: gone for good once they have played, and decided after the history has loaded so it doesn't flash. */}
      {next && !played && (!user || hist) && (
        <section className="cg-card" aria-labelledby="gz-steps">
          <div className="cg-ch"><h2 id="gz-steps">Getting started</h2><span>{todo.filter((s) => s.done).length} of {todo.length} done</span></div>
          <ol className="cw-steps">{todo.map((s) => <li key={s.id} className={s.done ? "ok" : s === next ? "now" : ""}><div><b>{s.title}{s.done && <span className="jsr"> (done)</span>}</b>{!s.done && s.text && <p>{s.text}</p>}</div>{s === next && <div className="cg-acts">{s.action}</div>}</li>)}</ol>
        </section>)}

      {played && <section className="cg-card" aria-labelledby="gz-rec">
        <div className="cg-ch"><h2 id="gz-rec">Recent sessions</h2><Link className="cg-btn sm" to="/sessions">See all</Link></div>
        <SessionTable rows={hist.slice(0, 4)} />
      </section>}

      <section className="cw-sec" aria-labelledby="gz-games">
        <div className="cg-head"><h2 id="gz-games">Games that run here</h2><Link className="cg-btn sm" to="/games">All games</Link></div>
        <div className="gz-shelf">{GAME_GUIDES.filter((g) => g.status !== "blocked").slice(0, 5).map((g, i) => <GameTile key={g.slug} g={g} i={i} />)}</div>
      </section>
    </div>
  );
}
