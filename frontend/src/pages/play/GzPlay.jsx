import { useEffect, useMemo, useState } from "react";
import { storeLink } from "@/lib/creditStore";
import { Link } from "react-router-dom";
import { Gift, MapPin, Play, RefreshCw, X } from "lucide-react";
import GpuChip from "@/components/console/GpuChip";
import SessionCard from "@/components/play/SessionCard";
import { Jugnu, JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { Skeleton } from "@/components/console/Viz";
import { gpuClass, shortGpu } from "@/lib/gpu";
import SEO from "@/components/SEO";
import { money } from "@/lib/api";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { useCredits } from "@/contexts/CreditsContext";
import useGamezonePlay, { regionName, fmtTime } from "@/lib/useGamezonePlay";
import { Signal, signalOf } from "@/components/play/GameBits";

// Gamezone app → Play (new look 2026-12-27). Same flow and API as before (lib/useGamezonePlay):
// pick a machine, press Play, the machine is set up (not billed), then Arcadia connects with the session code.
const SORTS = [["value", "Best value"], ["price", "Cheapest"], ["ping", "Lowest delay"]];

export default function GzPlay() {
  const p = useGamezonePlay();
  const { user, enabled, country, countries, machines, searched, loadingList, listError, offerId, setOfferId, session, setSession, busy,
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
  const ready = session?.status === "running", over = session?.status === "terminated";

  const span = (h) => (h >= 1 ? `about ${h >= 10 ? Math.floor(h) : h.toFixed(1)} h` : h > 0 ? `about ${Math.round(h * 60)} min` : "nothing yet");
  const first = loadingList && !machines.length;

  return (
    <div className="cg">
      <SEO title={`Play · ${GZ_NAME}`} path="/play" description={`Pick a gaming machine near you and play your own Steam or Epic games through ${APP_NAME}.`} />
      <div className="cg-head">
        <h1>{live ? (ready ? "Your machine is ready" : "Setting up your machine") : over ? "Session ended" : "Pick your machine"}</h1>
        {enabled && !live && !over && <div className="cw-tools">
          <label className="cw-sel"><span className="jsr">Region</span><MapPin size={15} aria-hidden="true" />
            <select value={country} onChange={(e) => changeCountry(e.target.value)}>{countries.map((c) => <option key={c} value={c}>{regionName(c)}</option>)}</select></label>
          {gpus.length > 1 && <label className="cw-sel"><span className="jsr">GPU</span>
            <select value={gpu} onChange={(e) => setGpu(e.target.value)}><option value="">All GPUs</option>{gpus.map((g) => <option key={g}>{g}</option>)}</select></label>}
          <span className="cg-seg" role="group" aria-label="Sort machines">{SORTS.map(([k, l]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}</span>
          <button type="button" className="cg-btn cw-sq" onClick={() => loadMachines(country)} disabled={loadingList} aria-label="Refresh machines"><RefreshCw size={16} className={loadingList ? "spin" : ""} /></button>
        </div>}
      </div>

      {enabled === null && <JugnuLoading>Jugnu is looking for machines near you…</JugnuLoading>}
      {enabled === false && <section className="cg-card"><JugnuMessage kind="sleep" title="Gamezone isn't open yet">We'll let you know when you can play.</JugnuMessage></section>}

      {enabled && live && <div aria-live="polite" className="cw-stack">
        <SessionCard s={session} onEnd={end} onCopy={copyCode} busy={busy} />
        {ready && session.idle_seconds_left != null && <div className="cg-card cg-alert low" role="status"><Jugnu mood="oops" /><div><b>You aren't connected yet</b><p>This session ends in about {Math.max(1, Math.ceil(session.idle_seconds_left / 60))} min unless you connect with {APP_NAME}, so it doesn't use up your credit.</p></div></div>}
        <section className="cg-card"><ol className="cw-steps">
          <li className={session.status === "finding" ? "now" : "ok"}><div><b>{session.status === "finding" ? "Finding your machine" : "Machine found"}</b><p>{[shortGpu(session.gpu), session.location].filter(Boolean).join(" in ") || "This takes a moment."}</p></div></li>
          <li className={ready ? "ok" : session.status === "starting" ? "now" : ""}><div><b>Set up</b><p>Usually 5 to 10 minutes. Not charged while it sets up.</p></div></li>
          <li className={ready ? "now" : ""}><div><b>Play</b><p>{session.original_title ? `Open ${APP_NAME}, and ${session.original_title} starts by itself.` : `Open ${APP_NAME}, choose Steam or Epic, and sign in to your own account.`} No {APP_NAME} yet? <Link className="cw-a" to="/arcadia">Get it here</Link>, then enter the code.</p></div></li>
        </ol></section>
        {ready && <section className="cg-card cg-kpis three" aria-label="Session details">
          <div><p>Price</p><strong className="cg-n">{money(session.hourly_price || 0)}</strong><small>an hour{local(session.hourly_price) ? `, about ${local(session.hourly_price)}` : ""}</small></div>
          <div><p>{session.promo_only ? "Free time left" : "Credit left"}</p><strong className="cg-n">{session.minutes_left != null ? fmtTime(session.minutes_left * 60) : "–"}</strong><small>at this price</small></div>
          <div><p>When you end it</p><strong className="cg-gpu">Everything is deleted</strong><small>Your progress stays in cloud saves</small></div>
        </section>}
      </div>}

      {enabled && over && <section className="cg-card" aria-live="polite"><JugnuMessage kind="sleep" title={session.cost > 0 ? `You played for ${fmtTime(session.runtime_seconds || 0)}` : "You weren't charged"}
        action={<button type="button" className="cg-btn go" onClick={() => setSession(null)}>Play again</button>}>{session.cost > 0 ? `That cost ${money(session.cost)}. ` : ""}{session.end_reason ? `Reason: ${session.end_reason}. ` : ""}The machine and everything on it has been deleted.</JugnuMessage></section>}

      {enabled && !live && !over && (
        <div className="gz-pick">
          <section className="cw-stack" aria-label="Machines near you">
            {first && <JugnuLoading>Jugnu is looking for machines near you…</JugnuLoading>}
            {original && <div className="cg-card cg-alert"><div><b>Playing {original.title}</b><p>A Gamezone Original{original.promo_active && !original.viewer?.promo_claimed && original.viewer?.is_developer === false ? <>. <Gift size={14} aria-hidden="true" /> First {original.promo_minutes} minutes free</> : ""}</p></div><button type="button" className="cg-btn" onClick={clearOriginal}><X size={15} aria-hidden="true" /> Play my own games instead</button></div>}
            {away && machines.length > 0 && <p>No machines in {regionName(country)} right now, so these are the nearest ones. Further away means more delay.</p>}
            {listError && !machines.length ? <div className="cg-card"><JugnuMessage kind="error" title="Couldn't load the machines" action={<button type="button" className="cg-btn" onClick={() => loadMachines(country)}>Try again</button>}>This page lost its connection. Nothing was charged.</JugnuMessage></div>
              : !loadingList && !machines.length ? <div className="cg-card"><JugnuMessage kind="sleep" title="No gaming machines are free here" action={<button type="button" className="cg-btn" onClick={() => loadMachines(country)}>Look again</button>}>{original?.runs_on ? `No machine near this region meets what ${original.title} needs (${original.runs_on}) right now.` : "Jugnu is asleep for now."} Try another region or check back soon.</JugnuMessage></div>
                : <div className="gz-pcs" role="group" aria-label="Choose a machine">
                    {first && [0, 1, 2, 3, 4, 5].map((k) => <div key={k} className="cg-card cg-ph"><Skeleton h={20} w="60%" /><Skeleton h={110} /></div>)}
                    {groups.map((m) => { const on = m.ids.includes(offerId), sig = signalOf(m.ping_ms); return (
                      <button type="button" key={m.ids[0]} className={`gz-pc ${gpuClass(m.gpu)} ${on ? "is-live" : ""}`} aria-pressed={on} onClick={() => setOfferId(m.ids[0])}>
                        <GpuChip gpu={m.gpu} vram={m.vram_gb} />
                        <b>{shortGpu(m.gpu)}</b><span>{m.vram_gb} GB</span>
                        <span>{m.location}{m.count > 1 ? `, ${m.count} free` : ""}</span>
                        <span className="gz-sig"><Signal ms={m.ping_ms} /> {m.ping_ms != null ? `~${m.ping_ms} ms, ${sig.label}` : "delay unknown"}</span>
                        <span>{m.cpu_cores} cores, {m.ram_gb} GB RAM</span>
                        <span className="pr"><i className="cg-n">{price(m.price)}</i> an hour</span>
                        {local(m.price) && <small>{money(m.price)} in credits</small>}
                        {on ? <em>Selected</em> : m.recommended && <em className="hi">Best value</em>}
                      </button>); })}
                  </div>}
          </section>

          <div className="gz-rail">
            <section className="cg-card cg-pad cw-stack" aria-label="Your machine">
              {picked ? <>
                <div className={`lp-prev ${gpuClass(picked.gpu)}`}><GpuChip gpu={picked.gpu} vram={picked.vram_gb} /><div><b>{shortGpu(picked.gpu)}</b>{picked.location}{picked.ping_ms != null ? `, ~${picked.ping_ms} ms` : ""}</div></div>
                {hours != null && <p className="cw-row">Your credit covers <b>{span(hours)}</b></p>}
              </> : <p>Pick a machine to see its price.</p>}
              {user && credits != null && credits < 0.5
                ? <Link className="cg-btn go big" to={storeLink({ need: Math.max(0.5, picked?.price || 0) - credits, back: "/play", what: "an hour of play" })}>Add credits first</Link>
                : <button type="button" className="cg-btn go big" onClick={start} disabled={busy || !offerId}><Play size={17} aria-hidden="true" /> {!user ? "Sign in to play" : busy ? "Starting…" : picked ? `Play for ${price(picked.price)} an hour` : "Play"}</button>}
              <p>You need {APP_NAME} on your PC. <Link className="cw-a" to="/arcadia">Get it here</Link>.{picked && local(picked.price) ? " Prices in your currency are approximate; credits are charged in US dollars." : ""}</p>
            </section>
            <section className="cg-card gz-next"><ol className="cw-steps">
              <li><div><b>We set up your machine</b><p>5 to 10 minutes, not charged</p></div></li>
              <li><div><b>Open {APP_NAME}</b><p>It connects with your session code</p></div></li>
              <li><div><b>{original ? `${original.title} starts by itself` : "Sign in and play"}</b><p>{original ? "It's already on the machine" : "Your own Steam or Epic games"}</p></div></li>
            </ol></section>
            <section className="cg-card cw-qa"><details><summary>Good to know</summary>
              <p>You're billed per minute from your credits, only while the machine is ready. We warn you by popup and email when your credit runs low, and the session ends when it runs out.</p>
              <p>{original ? "When the session ends, the machine is deleted with everything on it, including the game's saves, unless the game saves online." : "When the session ends, the machine is deleted with everything on it, including your sign-in. Progress is kept through Steam's and Epic's cloud saves."}</p>
            </details></section>
          </div>
        </div>
      )}

      {ready && session.low_credit && !session.grace_until && !lowDismissed && (
        <div className="gz-modal" role="alertdialog" aria-modal="true" aria-labelledby="gz-low-title">
          <div className="gz-modal-box cw-stack">
            <div className="cw-low"><Jugnu mood="zz" /><h3 id="gz-low-title">Jugnu's light is getting low</h3></div>
            <p>{session.minutes_left < 1 ? "Less than a minute" : `About ${session.minutes_left} minute${session.minutes_left === 1 ? "" : "s"}`} of play left. Your session ends when your credit runs out. We've also emailed you.</p>
            <div className="cg-acts"><Link className="cg-btn go" to="/credits" target="_blank" rel="noopener">Add credits</Link><button type="button" className="cg-btn" onClick={() => setLowDismissed(true)}>Keep playing</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
