import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MapPin, Cpu, Play, Square, Copy, AlertTriangle, RefreshCw, Gift, X } from "lucide-react";
import { api, money, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { track } from "@/lib/analytics";
import { useLocalPrice } from "@/lib/localPrice";
import { IS_PLAY } from "@/lib/site";

// Gamezone play (flow A): pick a region and a machine near you, pick Steam or Epic, press Play.
// We rent that machine, set it up (5-10 minutes), then PG Connect joins it with the session code.
// Ending the session deletes the machine and everything on it.

const REGION_NAMES = typeof Intl !== "undefined" && Intl.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const regionName = (c) => { try { return (REGION_NAMES && REGION_NAMES.of(c)) || c; } catch { return c; } };
const fmtTime = (s) => `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;

export default function GamezonePlay({ downloadUrl }) {
  const { user } = useAuth();
  // Play site: prices also in the visitor's currency (approximate; credits are charged in USD).
  const { local: localRaw } = useLocalPrice();
  const local = (usd) => (IS_PLAY ? localRaw(usd) : null);
  const price = (usd) => local(usd) || money(usd);
  const navigate = useNavigate();
  const [enabled, setEnabled] = useState(null);
  const [country, setCountry] = useState("");
  const [countries, setCountries] = useState([]);
  const [machines, setMachines] = useState([]);
  const [searched, setSearched] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [offerId, setOfferId] = useState(null);
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lowDismissed, setLowDismissed] = useState(false);
  const poll = useRef(null);
  // ?original=<id>: play a Gamezone Original (pages/OriginalGame.jsx) instead of Steam/Epic.
  const [params, setParams] = useSearchParams();
  const originalId = params.get("original") || "";
  const [original, setOriginal] = useState(null);

  useEffect(() => {
    if (!originalId) { setOriginal(null); return; }
    api.get(`/originals/${originalId}`).then((r) => setOriginal({ ...r.data.game, viewer: r.data.viewer }), () => setOriginal(null));
  }, [originalId, user]);
  const clearOriginal = () => { params.delete("original"); setParams(params, { replace: true }); };
  // Coming from an Original's Play button: bring the machine picker into view once it has loaded.
  useEffect(() => {
    if (originalId && enabled) document.getElementById("gz-play-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [originalId, enabled]);

  const loadMachines = useCallback(async (c) => {
    setLoadingList(true);
    try {
      const res = await api.get("/gamezone/play/machines", { params: { ...(c ? { country: c } : {}), ...(originalId ? { original: originalId } : {}) } });
      setEnabled(res.data.enabled);
      if (!res.data.enabled) return;
      setCountry(res.data.country);
      setCountries(res.data.countries || []);
      setMachines(res.data.machines || []);
      setSearched(res.data.searched || []);
      setOfferId((cur) => (res.data.machines || []).some((m) => m.offer_id === cur) ? cur : (res.data.machines?.[0]?.offer_id ?? null));
    } catch (err) {
      setEnabled((e) => e ?? true);
      toast.error(getErrorMessage(err, "Couldn't load machines"));
    } finally {
      setLoadingList(false);
    }
  }, [originalId]);

  const loadSession = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get("/gamezone/play/current");
      setSession(res.data.session);
    } catch { /* keep the last state; the next poll retries */ }
  }, [user]);

  useEffect(() => { loadMachines(""); }, [loadMachines]);
  useEffect(() => { loadSession(); }, [loadSession]);

  const live = session && ["finding", "starting", "running"].includes(session.status);
  useEffect(() => {
    clearInterval(poll.current);
    if (live) poll.current = setInterval(loadSession, session.status === "running" ? 30000 : 8000);
    return () => clearInterval(poll.current);
  }, [live, session?.status, loadSession]);

  if (enabled === false || enabled === null) return null;

  const start = async () => {
    if (!user) { navigate("/login", { state: { from: { pathname: IS_PLAY ? "/play" : "/gamezone" } } }); return; }
    if (!offerId) return;
    setBusy(true);
    try {
      const res = await api.post("/gamezone/play", { offer_id: offerId, country, ...(original ? { original_id: original.id } : {}) });
      setSession(res.data);
      setLowDismissed(false);
      track("cta_click", { cta_name: original ? "original_play" : "gamezone_play" });
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't start the session"));
      if (err?.response?.status === 409) loadMachines(country);
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    if (!window.confirm("End the session? The machine and everything on it (including your Steam/Epic sign-in) is deleted.")) return;
    setBusy(true);
    try {
      const res = await api.post(`/gamezone/play/${session.id}/end`);
      setSession(res.data.session);
      toast.success("Session ended");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't end the session"));
    } finally {
      setBusy(false);
    }
  };

  const copyCode = () => {
    navigator.clipboard?.writeText(session.join_code).then(() => toast.success("Code copied"), () => {});
  };

  const picked = machines.find((m) => m.offer_id === offerId);

  return (
    <section className="gz-play-wrap" aria-labelledby="gz-play-title">
      <div className="gz-play">
        <div className="gz-play-head">
          <h2 id="gz-play-title">Play on a cloud gaming PC</h2>
          <p>Rent a gaming machine near you by the hour and play your own Steam or Epic games on it through Arcadia.</p>
        </div>

        {live || (session && session.status === "terminated") ? (
          <div className="gz-session" aria-live="polite">
            {session.status !== "running" && session.status !== "terminated" && (
              <>
                <div className="gz-session-state"><span className="gz-dot pulse" /> Setting up your machine…</div>
                <p className="gz-muted">
                  {session.gpu} in {session.location}. This usually takes 5–10 minutes; you aren't charged until it's ready.
                  {session.setup_detail ? <> Now: <i>{session.setup_detail}</i></> : null}
                </p>
                <button className="secondary-button" onClick={end} disabled={busy}><Square size={14} /> Cancel</button>
              </>
            )}
            {session.status === "running" && (
              <>
                <div className="gz-session-state"><span className="gz-dot on" /> Ready · {session.original_title ? `${session.original_title} · ` : ""}{session.gpu} in {session.location}</div>
                <div className="gz-code">
                  <span>Session code</span>
                  <b>{session.join_code}</b>
                  <button className="gz-icon-btn" onClick={copyCode} aria-label="Copy session code"><Copy size={15} /></button>
                </div>
                <div className="gz-session-actions">
                  <a className="primary-button" href={session.connect_url}
                     onClick={() => track("cta_click", { cta_name: "gamezone_launch" })}>
                    <Play size={15} /> Open in Arcadia
                  </a>
                  <button className="secondary-button" onClick={end} disabled={busy}><Square size={14} /> End session</button>
                </div>
                {session.idle_seconds_left != null && (
                  <p className="gz-idle" role="status">
                    <AlertTriangle size={14} /> Not connected. This session ends in about {Math.max(1, Math.ceil(session.idle_seconds_left / 60))} min unless you connect with Arcadia, so it doesn't use up your credit.
                  </p>
                )}
                <p className="gz-muted">
                  {session.original_title
                    ? `${session.original_title} starts by itself when Arcadia connects.`
                    : "Choose Steam or Epic in Arcadia after it connects."} No Arcadia yet? <a href={downloadUrl} download>Download it</a>, then enter the code.
                </p>
                <dl className="gz-meter">
                  <div><dt>Time</dt><dd>{fmtTime(session.runtime_seconds || 0)}</dd></div>
                  <div><dt>Cost so far</dt><dd>{money(session.cost || 0)}</dd></div>
                  <div><dt>Price</dt><dd>{money(session.hourly_price || 0)}/h{local(session.hourly_price) ? ` (≈ ${local(session.hourly_price)})` : ""}</dd></div>
                  {session.minutes_left != null && <div><dt>{session.promo_only ? "Free time left" : "Credit left"}</dt><dd>about {fmtTime(session.minutes_left * 60)}</dd></div>}
                </dl>
              </>
            )}
            {session.status === "terminated" && (
              <>
                <div className="gz-session-state"><span className="gz-dot" /> Session ended{session.end_reason ? ` (${session.end_reason})` : ""}</div>
                <p className="gz-muted">
                  {session.cost > 0 ? `Charged ${money(session.cost)} for ${fmtTime(session.runtime_seconds || 0)}.` : "You weren't charged."} The machine and everything on it has been deleted.
                </p>
                <button className="primary-button" onClick={() => setSession(null)}>Start a new session</button>
              </>
            )}
          </div>
        ) : (
          <div className="gz-picker">
            {original && (
              <div className="gz-original-banner">
                <div>
                  <span className="gz-original-label">Gamezone Original</span>
                  <b>{original.title}</b>
                  {original.promo_active && !original.viewer?.promo_claimed && original.viewer?.is_developer === false && (
                    <span className="gz-original-free"><Gift size={14} /> First {original.promo_minutes} minutes free</span>
                  )}
                </div>
                <button className="gz-icon-btn" onClick={clearOriginal} aria-label="Play your own Steam or Epic games instead"><X size={15} /></button>
              </div>
            )}
            <div className="gz-picker-row">
              <label className="gz-field">
                <span><MapPin size={14} /> Region</span>
                <select value={country} onChange={(e) => { setCountry(e.target.value); loadMachines(e.target.value); }}>
                  {countries.map((c) => <option key={c} value={c}>{regionName(c)}</option>)}
                </select>
              </label>
              <button className="gz-icon-btn" onClick={() => loadMachines(country)} disabled={loadingList} aria-label="Refresh machines">
                <RefreshCw size={15} className={loadingList ? "spin" : ""} />
              </button>
            </div>
            {searched.length > 0 && searched[0] !== country && (
              <p className="gz-muted">No machines in {regionName(country)} right now; showing the nearest countries.</p>
            )}

            <div className="gz-machines" role="radiogroup" aria-label="Machines near you">
              {loadingList && machines.length === 0 && <p className="gz-muted">Looking for machines near you…</p>}
              {!loadingList && machines.length === 0 && (
                <p className="gz-muted">
                  {original?.runs_on ? `No machine near this region meets what ${original.title} needs (${original.runs_on}) right now. Try another region or check back soon.`
                    : "No gaming machines are free near this region right now. Try another region or check back soon."}
                </p>
              )}
              {machines.map((m) => (
                <label key={m.offer_id} className={`gz-machine${m.offer_id === offerId ? " on" : ""}`}>
                  <input type="radio" name="gz-machine" checked={m.offer_id === offerId} onChange={() => setOfferId(m.offer_id)} />
                  <span className="gz-machine-gpu"><Cpu size={14} /> {m.gpu} <small>{m.vram_gb} GB</small>{m.recommended && <em className="gz-best">Best value</em>}</span>
                  <span className="gz-machine-meta">{m.location}{m.ping_ms != null ? ` · ~${m.ping_ms} ms delay` : ""} · {m.cpu_cores} cores · {m.ram_gb} GB RAM</span>
                  <span className="gz-machine-price">{price(m.price)}<small>/h</small>{local(m.price) && <small className="gz-usd">{money(m.price)}/h</small>}</span>
                </label>
              ))}
            </div>


            <ul className="gz-terms">
              {original
                ? <li>{original.title} is downloaded onto the machine before billing starts, and starts by itself in Arcadia.</li>
                : <li>In Arcadia you choose Steam or Epic Games, and can switch between them while you play. You sign in to your own account and play games you own.</li>}
              {original
                ? <li>When the session ends, the machine is deleted with everything on it, including the game's saves, unless the game saves your progress online.</li>
                : <li>When the session ends, the machine is deleted with everything on it, including your sign-in. Progress is kept through Steam's and Epic's cloud saves.</li>}
              <li>Billed per minute from your credits while the machine is ready. We warn you by popup and email when your credit is running low; the session ends when it runs out.</li>
              {local(1) && <li>Prices in your currency are approximate. Credits are charged in US dollars.</li>}
            </ul>

            <button className="primary-button gz-play-btn" onClick={start} disabled={busy || !offerId}>
              <Play size={15} /> {user ? `Play${picked ? ` · ${price(picked.price)}/h` : ""}` : "Sign in to play"}
            </button>
          </div>
        )}
      </div>

      {session?.status === "running" && session.low_credit && !session.grace_until && !lowDismissed && (
        <div className="gz-modal" role="alertdialog" aria-modal="true" aria-labelledby="gz-low-title">
          <div className="gz-modal-box">
            <h3 id="gz-low-title"><AlertTriangle size={18} /> Your credit is running low</h3>
            <p>{session.minutes_left < 1 ? "Less than a minute" : `About ${session.minutes_left} minute${session.minutes_left === 1 ? "" : "s"}`} of play left. Your session ends when your credit runs out. We've also emailed you.</p>
            <div className="gz-session-actions">
              <Link className="primary-button" to="/credits" target="_blank" rel="noopener">Add credits</Link>
              <button className="secondary-button" onClick={() => setLowDismissed(true)}>Keep playing</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
