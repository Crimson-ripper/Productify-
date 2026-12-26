import { useEffect, useMemo, useState } from "react";
import { storeLink } from "@/lib/creditStore";
import { Link } from "react-router-dom";
import { MapPin, Play, Square, Copy, AlertTriangle, RefreshCw, Gift, X, Gamepad2, Zap, Clock, Cpu, MemoryStick, ShieldCheck, ChevronDown, Download } from "lucide-react";
import SEO from "@/components/SEO";
import { money } from "@/lib/api";
import { track } from "@/lib/analytics";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { ARCADIA_DOWNLOAD_URL } from "@/lib/gamezone";
import { useCredits } from "@/contexts/CreditsContext";
import useGamezonePlay, { regionName, fmtTime } from "@/lib/useGamezonePlay";
import { GlyphField, Signal, signalOf } from "@/components/play/GameBits";

// Gamezone app → Play (2026-12-15): lime-and-white with gaming touches. Same flow and API as before (lib/useGamezonePlay):
// pick a machine, press Play, the machine is set up (not billed), then Arcadia connects with the session code.
const SORTS = [["value", "Best value"], ["price", "Cheapest"], ["ping", "Lowest delay"]];
const series = (gpu) => { const m = String(gpu).match(/(RTX|GTX|RX)\s?(\d)\d{2,3}/i); return m ? `${m[1].toUpperCase()} ${m[2]}0 series` : null; };
const STEPS = [["finding", "Finding your machine"], ["starting", "Setting it up"], ["running", "Ready to play"]];

export default function GzPlay() {
  const p = useGamezonePlay();
  const { user, enabled, country, countries, machines, searched, loadingList, offerId, setOfferId, session, setSession, busy,
          lowDismissed, setLowDismissed, original, clearOriginal, loadMachines, changeCountry, start, end, copyCode, live, local, price } = p;
  const { live: credits } = useCredits();
  const [sort, setSort] = useState("value");
  const [gpu, setGpu] = useState("");

  // Identical offers (same GPU, place, price and delay) are shown once, with how many are free.
  const groups = useMemo(() => {
    const g = new Map();
    for (const m of machines) {
      const k = [m.gpu, m.vram_gb, m.location, m.price, m.ping_ms].join("|");
      if (!g.has(k)) g.set(k, { ...m, ids: [], count: 0, order: g.size });
      const e = g.get(k); e.ids.push(m.offer_id); e.count += 1;
    }
    let list = [...g.values()].filter((m) => !gpu || m.gpu === gpu);
    if (sort === "price") list.sort((a, b) => a.price - b.price);
    else if (sort === "ping") list.sort((a, b) => (a.ping_ms ?? 9e9) - (b.ping_ms ?? 9e9));
    else list.sort((a, b) => a.order - b.order);
    return list;
  }, [machines, sort, gpu]);
  const gpus = useMemo(() => [...new Set(machines.map((m) => m.gpu))].sort(), [machines]);
  const picked = groups.find((g) => g.ids.includes(offerId)) || machines.find((m) => m.offer_id === offerId);
  useEffect(() => { if (gpu && !gpus.includes(gpu)) setGpu(""); }, [gpus, gpu]);
  useEffect(() => {                                     // keep a visible machine selected when the filter changes
    if (groups.length && !groups.some((g) => g.ids.includes(offerId))) setOfferId(groups[0].ids[0]);
  }, [groups, offerId, setOfferId]);

  const hours = picked && credits != null && picked.price > 0 ? Math.max(0, credits) / picked.price : null;
  const away = searched.length > 0 && searched[0] !== country;
  const step = session ? Math.max(0, STEPS.findIndex(([s]) => s === session.status)) : 0;

  return (
    <div className="gza gp">
      <SEO title={`Play · ${GZ_NAME}`} path="/play" description={`Pick a gaming machine near you and play your own Steam or Epic games through ${APP_NAME}.`} />

      <header className="gp-hero ch-rise" style={{ "--i": 0 }}>
        <GlyphField />
        <div className="gp-hero-txt">
          <span className="gp-eyebrow"><Gamepad2 size={14} /> Cloud gaming · Beta</span>
          <h1>{live ? "Your rig is on" : "Pick your rig"}</h1>
          <p>{live ? "Connect with Arcadia and choose Steam or Epic. Time and cost run only while the machine is ready."
                   : "A gaming PC near you, by the hour. Your own Steam and Epic games, streamed to your PC through Arcadia."}</p>
        </div>
        <div className="gp-hero-stats" aria-label="Right now">
          <div><b>{machines.length || "—"}</b><small>machines free</small></div>
          <div><b>{groups.length ? Math.min(...machines.map((m) => m.ping_ms ?? 999)) : "—"}<i> ms</i></b><small>lowest delay</small></div>
          <div><b>{credits == null ? "—" : money(credits)}</b><small>your credit</small></div>
        </div>
      </header>

      {enabled === false && <section className="ch-card gp-off"><b>Gamezone isn't open yet.</b><p>We'll let you know when you can play.</p></section>}

      {enabled && (live || session?.status === "terminated") && (
        <section className="ch-card gp-session ch-rise" style={{ "--i": 1 }} aria-live="polite">
          {session.status !== "terminated" && (
            <ol className="gp-steps" aria-label="Session progress">
              {STEPS.map(([s, label], i) => <li key={s} className={i < step ? "done" : i === step ? "now" : ""}><span>{i + 1}</span>{label}</li>)}
            </ol>
          )}
          {session.status !== "running" && session.status !== "terminated" && (
            <div className="gp-setup">
              <div className="gp-bar" role="progressbar" aria-label="Setting up" aria-valuemin={0} aria-valuemax={3} aria-valuenow={step + 1}><i style={{ width: `${(step + 1) * 30}%` }} /></div>
              <p><b>{session.gpu}</b> in {session.location}. This usually takes 5–10 minutes, and you aren't charged until it's ready.{session.setup_detail ? <> Now: <i>{session.setup_detail}</i></> : null}</p>
              <button className="ch-btn white" onClick={end} disabled={busy}><Square size={14} /> Cancel</button>
            </div>
          )}
          {session.status === "running" && (
            <div className="gp-ready">
              <div className="gp-code">
                <small>Session code</small>
                <b>{session.join_code}</b>
                <button className="gp-icon" onClick={copyCode} aria-label="Copy session code"><Copy size={16} /></button>
              </div>
              <div className="gp-ready-main">
                <div className="gp-ready-title"><span className="ch-pill run">Ready</span> {session.original_title ? `${session.original_title} · ` : ""}{session.gpu} · {session.location}</div>
                <div className="gp-actions">
                  <a className="gp-play" href={session.connect_url} onClick={() => track("cta_click", { cta_name: "gamezone_launch" })}><Play size={18} /> Open in {APP_NAME}</a>
                  <button className="ch-btn white" onClick={end} disabled={busy}><Square size={14} /> End session</button>
                </div>
                {session.idle_seconds_left != null && (
                  <p className="gp-warn" role="status"><AlertTriangle size={15} /> Not connected. This session ends in about {Math.max(1, Math.ceil(session.idle_seconds_left / 60))} min unless you connect with {APP_NAME}, so it doesn't use up your credit.</p>
                )}
                <p className="gp-muted">{session.original_title ? `${session.original_title} starts by itself when ${APP_NAME} connects.` : `Choose Steam or Epic in ${APP_NAME} after it connects.`} No {APP_NAME} yet? <a href={ARCADIA_DOWNLOAD_URL} download>Download it</a>, then enter the code.</p>
              </div>
              <dl className="gp-meter">
                <div><dt><Clock size={13} /> Time</dt><dd>{fmtTime(session.runtime_seconds || 0)}</dd></div>
                <div><dt><Zap size={13} /> Cost so far</dt><dd>{money(session.cost || 0)}</dd></div>
                <div><dt>Price</dt><dd>{money(session.hourly_price || 0)}/h{local(session.hourly_price) ? <small> ≈ {local(session.hourly_price)}</small> : null}</dd></div>
                {session.minutes_left != null && <div><dt>{session.promo_only ? "Free time left" : "Credit left"}</dt><dd>about {fmtTime(session.minutes_left * 60)}</dd></div>}
              </dl>
            </div>
          )}
          {session.status === "terminated" && (
            <div className="gp-over">
              <b>Session ended{session.end_reason ? ` (${session.end_reason})` : ""}</b>
              <p>{session.cost > 0 ? `Charged ${money(session.cost)} for ${fmtTime(session.runtime_seconds || 0)}.` : "You weren't charged."} The machine and everything on it has been deleted.</p>
              <button className="gp-play" onClick={() => setSession(null)}><Gamepad2 size={18} /> Play again</button>
            </div>
          )}
        </section>
      )}

      {enabled && !live && session?.status !== "terminated" && (
        <div className="gp-grid">
          <section className="gp-pick ch-rise" style={{ "--i": 1 }} aria-labelledby="gp-pick-title">
            <h2 id="gp-pick-title" className="sr-only">Machines near you</h2>
            {original && (
              <div className="gp-original">
                <div><span>Gamezone Original</span><b>{original.title}</b>
                  {original.promo_active && !original.viewer?.promo_claimed && original.viewer?.is_developer === false && <em><Gift size={14} /> First {original.promo_minutes} minutes free</em>}</div>
                <button className="gp-icon" onClick={clearOriginal} aria-label="Play your own Steam or Epic games instead"><X size={15} /></button>
              </div>
            )}
            <div className="gp-tools">
              <label className="gp-region"><MapPin size={15} aria-hidden="true" /><span className="sr-only">Region</span>
                <select value={country} onChange={(e) => changeCountry(e.target.value)}>{countries.map((c) => <option key={c} value={c}>{regionName(c)}</option>)}</select>
                <ChevronDown size={15} aria-hidden="true" />
              </label>
              <button className="gp-icon" onClick={() => loadMachines(country)} disabled={loadingList} aria-label="Refresh machines"><RefreshCw size={16} className={loadingList ? "spin" : ""} /></button>
              <div className="ch-seg" role="group" aria-label="Sort machines">
                {SORTS.map(([k, l]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}
              </div>
            </div>
            {gpus.length > 1 && (
              <div className="gp-chips" role="group" aria-label="Filter by GPU">
                <button type="button" aria-pressed={!gpu} onClick={() => setGpu("")}>All GPUs</button>
                {gpus.map((g) => <button key={g} type="button" aria-pressed={gpu === g} onClick={() => setGpu(g)}>{g}</button>)}
              </div>
            )}
            {away && <p className="gp-note"><MapPin size={14} /> No machines in {regionName(country)} right now, so these are the nearest ones. Further away means more delay.</p>}

            <div className="gp-machines" role="radiogroup" aria-label="Machines near you">
              {loadingList && machines.length === 0 && [0, 1, 2, 3].map((k) => <span key={k} className="cv-skel" style={{ height: 132 }} />)}
              {!loadingList && machines.length === 0 && (
                <p className="cv-empty">{original?.runs_on ? `No machine near this region meets what ${original.title} needs (${original.runs_on}) right now. Try another region or check back soon.` : "No gaming machines are free near this region right now. Try another region or check back soon."}</p>
              )}
              {groups.map((m, i) => {
                const on = m.ids.includes(offerId); const sig = signalOf(m.ping_ms);
                return (
                  <label key={m.ids[0]} className={on ? "gp-rig on" : "gp-rig"} style={{ "--i": i }}>
                    <input type="radio" name="gp-rig" checked={on} onChange={() => setOfferId(m.ids[0])} />
                    {m.recommended && <span className="gp-sticker">Best value</span>}
                    <span className="gp-rig-top">
                      <span className="gp-rig-gpu">{m.gpu}</span>
                      <span className="gp-chip">{m.vram_gb} GB</span>
                      {series(m.gpu) && <span className="gp-chip v">{series(m.gpu)}</span>}
                    </span>
                    <span className="gp-rig-mid">
                      <Signal ms={m.ping_ms} />
                      <span className={`gp-ping ${sig.tone}`}>{m.ping_ms != null ? `~${m.ping_ms} ms · ${sig.label}` : "delay unknown"}</span>
                    </span>
                    <span className="gp-rig-meta"><MapPin size={13} /> {m.location}<span>·</span><Cpu size={13} /> {m.cpu_cores} cores<span>·</span><MemoryStick size={13} /> {m.ram_gb} GB RAM</span>
                    <span className="gp-rig-price"><b>{price(m.price)}</b><small>/h</small>{local(m.price) && <em>{money(m.price)}/h</em>}</span>
                    {m.count > 1 && <span className="gp-count">{m.count} free</span>}
                    {on && <span className="gp-selected" aria-hidden="true">Selected</span>}
                  </label>
                );
              })}
            </div>
          </section>

          <aside className="gp-side ch-rise" style={{ "--i": 2 }} aria-label="Your session">
            <div className="ch-card gp-summary">
              <small className="gp-label">Your rig</small>
              {picked ? (<>
                <b className="gp-sum-gpu">{picked.gpu}</b>
                <span className="gp-sum-loc"><MapPin size={13} /> {picked.location}</span>
                <div className="gp-sum-sig"><Signal ms={picked.ping_ms} /><span>{picked.ping_ms != null ? `~${picked.ping_ms} ms delay` : "Delay unknown"}</span></div>
                <div className="gp-sum-price"><b>{price(picked.price)}</b><small>/hour</small>{local(picked.price) && <em>{money(picked.price)}/h · charged in USD</em>}</div>
                {hours != null && <div className="gp-cover"><span style={{ width: `${Math.min(100, (hours / 10) * 100)}%` }} /><small>{hours >= 1 ? `Your credit covers about ${hours.toFixed(1)} h` : hours > 0 ? `Your credit covers about ${Math.round(hours * 60)} min` : "Add credits to play"}</small></div>}
              </>) : <p className="cv-empty">Pick a machine.</p>}
              <button className="gp-play" onClick={start} disabled={busy || !offerId}>
                <Play size={18} /> {user ? `Press Play${picked ? ` · ${price(picked.price)}/h` : ""}` : "Sign in to play"}
              </button>
              {user && credits != null && credits < 0.5 && <Link className="gp-topup" to={storeLink({ need: Math.max(0.5, picked?.price || 0) - credits, back: "/play", what: "an hour of play" })}>Add credits first</Link>}
            </div>

            <div className="ch-card gp-next">
              <small className="gp-label">What happens next</small>
              <ol>
                <li><span>1</span><div><b>We set up your machine</b><small>About 5–10 minutes. Not charged while it sets up.</small></div></li>
                <li><span>2</span><div><b>Open in {APP_NAME}</b><small>It connects with your session code. <Link to="/arcadia">No {APP_NAME} yet?</Link></small></div></li>
                <li><span>3</span><div><b>Sign in and play</b><small>{original ? `${original.title} starts by itself.` : "Choose Steam or Epic and play the games you own."}</small></div></li>
              </ol>
            </div>

            <details className="ch-card gp-good">
              <summary><ShieldCheck size={16} /> Good to know <ChevronDown size={15} className="gp-chev" /></summary>
              <ul>
                {original
                  ? <li>{original.title} is downloaded onto the machine before billing starts, and starts by itself in {APP_NAME}.</li>
                  : <li>In {APP_NAME} you choose Steam or Epic Games, and can switch between them while you play. You sign in to your own account and play games you own.</li>}
                {original
                  ? <li>When the session ends, the machine is deleted with everything on it, including the game's saves, unless the game saves your progress online.</li>
                  : <li>When the session ends, the machine is deleted with everything on it, including your sign-in. Progress is kept through Steam's and Epic's cloud saves.</li>}
                <li>Billed per minute from your credits while the machine is ready. We warn you by popup and email when your credit is running low; the session ends when it runs out.</li>
                {local(1) && <li>Prices in your currency are approximate. Credits are charged in US dollars.</li>}
              </ul>
            </details>
            <a className="gp-dl" href={ARCADIA_DOWNLOAD_URL} download><Download size={15} /> Download {APP_NAME} for Windows</a>
          </aside>
        </div>
      )}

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
    </div>
  );
}
