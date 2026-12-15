import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Play, Download, Wallet, ArrowRight, Copy } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import { api, money } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/contexts/CreditsContext";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { ARCADIA_DOWNLOAD_URL } from "@/lib/gamezone";
import { runtime } from "@/lib/compute";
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
const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

export default function GzHome() {
  const { user } = useAuth();
  const { live: credits } = useCredits();
  const [steps, setSteps] = useState(readSteps);
  const [current, setCurrent] = useState(null);
  const [hist, setHist] = useState(null);

  useEffect(() => {
    const on = () => setSteps(readSteps());
    window.addEventListener("gz-checklist", on);
    return () => window.removeEventListener("gz-checklist", on);
  }, []);
  const load = useCallback(() => {
    if (!user) return;
    api.get("/gamezone/play/current").then((r) => setCurrent(r.data.session)).catch(() => setCurrent(null));
    api.get("/gamezone/play/history").then((r) => setHist(r.data.sessions)).catch(() => setHist([]));
  }, [user]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20000);
    return () => clearInterval(t);
  }, [load]);

  const played = (hist || []).length > 0;
  const funded = credits != null && credits >= MIN_CREDITS_TO_START;
  const todo = [
    { id: "downloaded", done: !!steps.downloaded || played, title: `Download ${APP_NAME}`, text: "Our free streaming app for Windows 10/11 (64-bit).",
      action: <a className="primary-button" href={ARCADIA_DOWNLOAD_URL} download onClick={() => { track("cta_click", { cta_name: "pg_connect_download" }); markStep("downloaded"); }}><Download size={15} /> Download for Windows</a> },
    { id: "installed", done: !!steps.installed || played, title: `Install ${APP_NAME}`, text: "Windows warns you because the installer isn't signed yet. Here's exactly what to click.",
      action: <><Link className="secondary-button" to="/arcadia#install">See the install steps</Link><button type="button" className="gza-mark" onClick={() => markStep("installed")}>Mark as done</button></> },
    { id: "credits", done: funded, title: "Add credits", text: `You pay per minute while a machine is ready for you. You need at least ${money(MIN_CREDITS_TO_START)} to start.`,
      action: <Link className="secondary-button" to={user ? "/credits#credit-packs" : "/login"}><Wallet size={15} /> {user ? "Add credits" : "Sign in"}</Link> },
    { id: "play", done: played, title: "Pick a machine and press Play", text: "Choose a machine near you. It's ready in about 5–10 minutes; you aren't charged while it sets up.",
      action: <Link className="primary-button" to="/play"><Play size={15} /> Play</Link> },
  ];
  const next = todo.find((s) => !s.done);
  const live = current && LIVE.includes(current.status) ? current : null;

  return (
    <div className="gza">
      <SEO title={`${GZ_NAME} · Home`} path="/app" description={`Start playing on ${GZ_NAME}: get ${APP_NAME}, add credits and pick a gaming machine near you.`} />
      <header className="gza-head cxh-head">
        <div>
          <small>{GZ_NAME} · Beta</small>
          <h1>{user ? `Hi, ${user.name?.split(" ")[0] || "there"}` : "Start playing"}</h1>
          <p>{user ? "Everything you need to play, in one place." : `Play your own Steam or Epic games on a cloud gaming PC, streamed to your Windows PC through ${APP_NAME}.`}</p>
        </div>
        <div className="cxh-actions">
          <Link to="/play" className="primary-button"><Play size={16} /> Play now</Link>
          {!user && <Link to="/login" className="secondary-button">Sign in</Link>}
        </div>
      </header>

      {live && (
        <section className="gza-live" aria-live="polite">
          <div>
            <small>{live.status === "running" ? "Your machine is ready" : "Setting up your machine…"}</small>
            <b>{live.gpu} · {live.location}</b>
            {live.status === "running" && <span>Running {runtime(live.runtime_seconds || 0)} · {money(live.cost || 0)} so far{live.minutes_left != null ? ` · credit for about ${runtime(live.minutes_left * 60)}` : ""}</span>}
          </div>
          {live.status === "running" && live.join_code && (
            <div className="gza-live-code">
              <span>Session code</span><b>{live.join_code}</b>
              <button type="button" className="gz-icon-btn" aria-label="Copy session code" onClick={() => navigator.clipboard?.writeText(live.join_code).then(() => toast.success("Code copied"), () => {})}><Copy size={15} /></button>
            </div>
          )}
          <div className="gza-live-actions">
            {live.connect_url && <a className="primary-button" href={live.connect_url}><Play size={15} /> Open in {APP_NAME}</a>}
            <Link className="secondary-button" to="/play">Manage session</Link>
          </div>
        </section>
      )}

      {/* Getting started is for new players: hidden for good once they have played a session (or every step is done).
          Signed in: decided after the session history has loaded, so it doesn't flash. */}
      {next && !played && (!user || hist) && (
      <section className="cxh-panel" aria-labelledby="gza-steps-title">
        <h2 id="gza-steps-title">Getting started {next ? <small className="gza-count">{todo.filter((s) => s.done).length} of {todo.length} done</small> : <small className="gza-count ok">All set</small>}</h2>
        <ol className="gza-steps">
          {todo.map((s, i) => (
            <li key={s.id} className={s.done ? "done" : s === next ? "next" : ""}>
              <span className="gza-n" aria-hidden="true">{s.done ? <Check size={15} /> : i + 1}</span>
              <div>
                <b>{s.title}{s.done && <span className="sr-only"> (done)</span>}</b>
                <p>{s.text}</p>
                {s === next && <div className="gza-step-actions">{s.action}</div>}
              </div>
            </li>
          ))}
        </ol>
      </section>
      )}

      {user && (
        <div className="cxh-grid">
          <section className="cxh-panel">
            <h2>Credits</h2>
            <p className="gza-big">{credits == null ? "—" : money(credits)}</p>
            <p className="cxh-empty">One balance for Gamezone and Productify GPU rentals. 1 credit = US$1.</p>
            <Link to="/credits#credit-packs" className="cxh-more">Add credits <ArrowRight size={14} /></Link>
          </section>
          <section className="cxh-panel">
            <h2>Recent sessions</h2>
            {!hist ? <p className="cxh-empty">Loading…</p> : !hist.length ? <p className="cxh-empty">No sessions yet.</p> : (
              <ul className="cxh-list">
                {hist.slice(0, 4).map((s) => (
                  <li key={s.id}>
                    <Play size={14} aria-hidden="true" />
                    <span className="gza-li"><b>{s.original_title || s.gpu}</b><small>{s.location} · {when(s.created_at)}</small></span>
                    <span className={s.status === "running" ? "dash-pill ok" : "dash-pill muted"}>{s.status === "terminated" ? "ended" : s.status}</span>
                    <span className="cxh-num">{money(s.player_cost || 0)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/sessions" className="cxh-more">All sessions <ArrowRight size={14} /></Link>
          </section>
        </div>
      )}
    </div>
  );
}
