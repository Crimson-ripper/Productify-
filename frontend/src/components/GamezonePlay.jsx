import { useEffect } from "react";
import { Link } from "react-router-dom";
import { MapPin, Cpu, Play, Square, Copy, AlertTriangle, RefreshCw, Gift, X } from "lucide-react";
import { money } from "@/lib/api";
import { track } from "@/lib/analytics";
import useGamezonePlay, { regionName, fmtTime } from "@/lib/useGamezonePlay";

// Gamezone play panel for the landing pages (play.productifynow.com/ and the main site's /gamezone).
// The logic (machines, session polling, start/end) lives in lib/useGamezonePlay.js, shared with the app's Play page.

export default function GamezonePlay({ downloadUrl }) {
  const { user, enabled, country, countries, machines, searched, loadingList, offerId, setOfferId, session, setSession, busy,
          lowDismissed, setLowDismissed, original, originalId, clearOriginal, loadMachines, changeCountry, start, end, copyCode,
          live, picked, local, price } = useGamezonePlay();
  // Coming from an Original's Play button: bring the machine picker into view once it has loaded.
  useEffect(() => {
    if (originalId && enabled) document.getElementById("gz-play-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [originalId, enabled]);

  if (enabled === false || enabled === null) return null;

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
                <select value={country} onChange={(e) => changeCountry(e.target.value)}>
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
