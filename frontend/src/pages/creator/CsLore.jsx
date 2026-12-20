import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Network, Link2, Plus, Minus, Trash2, Sparkles, BookOpen, AtSign, CheckCircle2, CircleDot, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import { load, update, uid, blankLore } from "@/lib/creator";
import { SAMPLE } from "@/lib/loreSample";

// Lore map (/creator-studio/story/lore, under Story since 2026-12-20): see what connects to what. Graph of "My elements" with typed
// links on top, plot threads across chapters underneath, and a loose-threads panel (open threads + checks).
// Concept and prototype: .work/lore-map/. Reading the story text to suggest elements and links is a later step.
const KIND_COLOR = { character: "#c8f04c", location: "#ffb86b", prop: "#e6a3ff", faction: "#7fd4ff" };
const KIND_LABEL = { character: "Character", location: "Place", prop: "Object", faction: "Faction" };
const THREAD_COLORS = ["#ff7a6b", "#ffb86b", "#e6a3ff", "#7fd4ff", "#c8f04c", "#9be3b0", "#f5d76e"];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"];
const VW = 1000, VH = 470;

const loreOf = (s) => ({ ...blankLore(), ...(s.lore || {}) });
const defaultPos = (i, n) => { const a = (i / Math.max(n, 1)) * Math.PI * 2 - Math.PI / 2; return { x: 450 + Math.cos(a) * 360, y: 210 + Math.sin(a) * 170 }; };

export default function CsLore() {
  const navigate = useNavigate();
  const [s, setS] = useState(load);
  const [sel, setSel] = useState(null); // { type: "el" | "thread", id }
  const [linking, setLinking] = useState(null); // { a, b?, label }
  const [newThread, setNewThread] = useState(null);
  const [drag, setDrag] = useState(null);
  const svg = useRef(null);
  const nodeTap = useRef(false); // a node press ends in a click on the svg; don't treat it as a background click
  const lore = loreOf(s);
  const els = s.elements;
  const byId = useMemo(() => Object.fromEntries(els.map((e) => [e.id, e])), [els]);
  const pos = (e, i) => (drag?.id === e.id ? drag : lore.pos[e.id]) || defaultPos(i, els.length);
  const setLore = (fn) => setS(update((x) => ({ ...x, lore: fn(loreOf(x)) })));

  // ---- sample story ----
  const loadSample = () => {
    const taken = new Set(els.map((e) => e.tag));
    const clash = SAMPLE.elements.filter(([tag]) => taken.has(tag));
    if (clash.length) return toast.error(`You already have @${clash[0][0]}. Rename or remove it first.`);
    const ids = {}; const at = new Date().toISOString();
    const newEls = SAMPLE.elements.map(([tag, name, kind, desc]) => { ids[tag] = uid(); return { id: ids[tag], tag, name, kind, desc, img: "", at, story: "ballad" }; });
    setS(update((x) => { const l = loreOf(x); return { ...x, elements: [...newEls, ...x.elements], lore: { ...l, chapters: Math.max(l.chapters, 8),
      pos: { ...l.pos, ...Object.fromEntries(SAMPLE.elements.map(([tag, , , , px, py]) => [ids[tag], { x: px, y: py }])) },
      links: [...l.links, ...SAMPLE.links.map(([a, b, label]) => ({ id: uid(), a: ids[a], b: ids[b], label }))],
      threads: [...l.threads, ...SAMPLE.threads.map(([name, color, chapters, ents, status, note]) => ({ id: uid(), name, color, chapters, ents: ents.map((t) => ids[t]), status, note }))] } }; }));
    toast.success("Loaded The Ballad of Daniel. Its characters are in My elements too.");
  };

  // ---- graph interaction ----
  const toSvg = (ev) => { const p = svg.current.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.current.getScreenCTM().inverse()); };
  const onNodeDown = (ev, e, i) => {
    ev.stopPropagation(); nodeTap.current = true;
    if (linking) {
      if (linking.a && linking.a !== e.id) setLinking({ ...linking, b: e.id });
      else setLinking({ a: e.id, label: "" });
      return;
    }
    const p = toSvg(ev); const o = pos(e, i);
    setDrag({ id: e.id, x: o.x, y: o.y, dx: p.x - o.x, dy: p.y - o.y, moved: false });
    try { svg.current.setPointerCapture(ev.pointerId); } catch { /* synthetic or already released pointer */ }
  };
  const onMove = (ev) => { if (!drag) return; const p = toSvg(ev); setDrag((d) => ({ ...d, x: Math.round(p.x - d.dx), y: Math.round(p.y - d.dy), moved: true })); };
  const onUp = () => {
    if (!drag) return;
    if (drag.moved) setLore((l) => ({ ...l, pos: { ...l.pos, [drag.id]: { x: drag.x, y: drag.y } } }));
    else setSel((x) => (x?.type === "el" && x.id === drag.id ? null : { type: "el", id: drag.id }));
    setDrag(null);
  };
  const saveLink = () => {
    const { a, b, label } = linking;
    if (lore.links.some((k) => (k.a === a && k.b === b) || (k.a === b && k.b === a))) { toast.error("Those two are already linked."); return setLinking(null); }
    setLore((l) => ({ ...l, links: [...l.links, { id: uid(), a, b, label: label.trim() || "linked" }] }));
    setLinking(null); setSel({ type: "el", id: a }); toast.success("Linked.");
  };

  // ---- threads ----
  const saveThread = () => {
    if (!newThread.name.trim()) return toast.error("Name the thread, for example a question the story asks.");
    const t = { id: uid(), name: newThread.name.trim(), color: THREAD_COLORS[lore.threads.length % THREAD_COLORS.length], chapters: [], ents: sel?.type === "el" ? [sel.id] : [], status: "open", note: "" };
    setLore((l) => ({ ...l, threads: [...l.threads, t] })); setNewThread(null); setSel({ type: "thread", id: t.id });
  };
  const patchThread = (id, fn) => setLore((l) => ({ ...l, threads: l.threads.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)) }));
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v].sort((p, q) => p - q));

  // ---- highlight sets ----
  const selThread = sel?.type === "thread" ? lore.threads.find((t) => t.id === sel.id) : null;
  const selEl = sel?.type === "el" ? byId[sel.id] : null;
  const hiEls = selEl ? new Set([selEl.id, ...lore.links.flatMap((k) => (k.a === selEl.id ? [k.b] : k.b === selEl.id ? [k.a] : []))]) : selThread ? new Set(selThread.ents) : null;
  const linkOn = (k) => (selEl ? k.a === selEl.id || k.b === selEl.id : selThread ? selThread.ents.includes(k.a) && selThread.ents.includes(k.b) : false);
  const threadOn = (t) => (selEl ? t.ents.includes(selEl.id) : selThread ? t.id === selThread.id : true);

  // ---- loose threads + checks ----
  const open = lore.threads.filter((t) => t.status === "open").sort((p, q) => (p.chapters[0] || 99) - (q.chapters[0] || 99));
  const paid = lore.threads.filter((t) => t.status !== "open");
  const linked = new Set(lore.links.flatMap((k) => [k.a, k.b]));
  const checks = [
    ...els.filter((e) => !linked.has(e.id)).map((e) => ({ id: e.id, t: `@${e.tag} is not linked to anything`, m: "Link it, or ask whether it belongs in this story." })),
    ...els.filter((e) => !e.desc?.trim()).map((e) => ({ id: e.id, t: `@${e.tag} has no description`, m: "Prompts using it won't keep the look consistent." })),
    ...open.filter((t) => t.chapters.length === 1 && t.chapters[0] < lore.chapters - 1).map((t) => ({ thread: t.id, t: `"${t.name}" is set up once and never touched again`, m: `Only in chapter ${ROMAN[t.chapters[0] - 1]}.` })),
    ...lore.threads.filter((t) => !t.chapters.length).map((t) => ({ thread: t.id, t: `"${t.name}" has no chapters yet`, m: "Tick the chapters it appears in on the timeline." })),
  ];

  // ---- timeline geometry ----
  const LX = 210, CW = Math.max(46, Math.min(96, 700 / lore.chapters)), RH = 30, TW = LX + CW * lore.chapters + 20, TH = 30 + RH * Math.max(lore.threads.length, 1);
  const cx = (c) => LX + CW * (c - 1) + CW / 2;

  if (!els.length) return (
    <div className="cs csx">
      <SEO title="Lore map · Creator Studio · Productify" path="/creator-studio/story/lore" description="See which characters, places and plot threads in your story connect to what." />
      <Pagebar />
      <div className="lore-empty">
        <Network size={40} aria-hidden="true" />
        <h2>Keep the whole story in view</h2>
        <p>The lore map shows how your characters, places, factions and objects connect, which plot threads run through which chapters, and which setups still need a payoff. It uses the elements you save in My elements.</p>
        <div className="lore-empty-actions">
          <button type="button" className="csx-add" onClick={loadSample} data-testid="lore-sample"><BookOpen size={17} /> Try it with a sample story</button>
          <Link to="/creator-studio/elements" className="cs-ghost"><AtSign size={15} /> Add your own elements</Link>
        </div>
      </div>
    </div>);

  return (
    <div className="cs csx lore">
      <SEO title="Lore map · Creator Studio · Productify" path="/creator-studio/story/lore" description="See which characters, places and plot threads in your story connect to what." />
      <Pagebar>
        <div className="lore-tools">
          <button type="button" className={linking ? "cs-chip on" : "cs-chip"} aria-pressed={!!linking} onClick={() => setLinking(linking ? null : { label: "" })} data-testid="lore-link"><Link2 size={15} /> {linking ? "Cancel link" : "Link two elements"}</button>
          <button type="button" className="cs-chip" onClick={() => setNewThread({ name: "" })} data-testid="lore-add-thread"><Plus size={15} /> Plot thread</button>
          <Link to="/creator-studio/elements" className="cs-chip"><AtSign size={15} /> Elements</Link>
          {!els.some((e) => e.story === "ballad") && <button type="button" className="cs-chip" onClick={loadSample}><BookOpen size={15} /> Sample story</button>}
        </div>
      </Pagebar>

      <div className="lore-grid">
        <section className="lore-graph" aria-label="Relationship graph">
          <div className="lore-legend">{Object.entries(KIND_LABEL).map(([k, l]) => <span key={k}><i style={{ background: KIND_COLOR[k] }} />{l}</span>)}</div>
          {linking && <div className="lore-hint">{linking.a ? `Now click the element to link with ${byId[linking.a]?.name}` : "Click the first element"}</div>}
          <svg ref={svg} viewBox={`-50 -30 ${VW} ${VH}`} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} onClick={() => { if (nodeTap.current) { nodeTap.current = false; return; } if (!linking) setSel(null); }}>
            {lore.links.map((k) => { const A = byId[k.a], B = byId[k.b]; if (!A || !B) return null;
              const pa = pos(A, els.indexOf(A)), pb = pos(B, els.indexOf(B)); const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2 - 14; const on = linkOn(k);
              return <g key={k.id}><path className={`lore-edge${on ? " hi" : hiEls ? " dim" : ""}`} d={`M${pa.x},${pa.y} Q${mx},${my} ${pb.x},${pb.y}`} />
                {on && <text className="lore-elab" x={mx} y={my - 1}>{k.label}</text>}</g>; })}
            {els.map((e, i) => { const p = pos(e, i); const big = e.kind === "faction"; const on = hiEls?.has(e.id);
              return <g key={e.id} className={`lore-node${hiEls && !on ? " dim" : ""}${(selEl?.id === e.id || (selThread && on) || linking?.a === e.id) ? " sel" : ""}`}
                        transform={`translate(${p.x},${p.y})`} onPointerDown={(ev) => onNodeDown(ev, e, i)} onClick={(ev) => ev.stopPropagation()} data-testid={`lore-node-${e.tag}`}>
                <circle className="ring" r={big ? 24 : 20} />
                {e.img ? <><clipPath id={`c-${e.id}`}><circle r={big ? 17 : 14} /></clipPath><image href={e.img} x={big ? -17 : -14} y={big ? -17 : -14} width={big ? 34 : 28} height={big ? 34 : 28} clipPath={`url(#c-${e.id})`} preserveAspectRatio="xMidYMid slice" />
                  <circle r={big ? 17 : 14} fill="none" stroke={KIND_COLOR[e.kind] || KIND_COLOR.character} strokeWidth="2.5" /></>
                  : <circle r={big ? 17 : 13} fill={KIND_COLOR[e.kind] || KIND_COLOR.character} />}
                <text y={big ? 36 : 31}>{e.name}</text><text className="k" y={big ? 48 : 43}>{`@${e.tag}`}</text>
              </g>; })}
          </svg>
        </section>

        <aside className="lore-side">
          {linking?.b && (
            <div className="lore-card lore-detail">
              <small>New link</small><h3>{byId[linking.a]?.name} → {byId[linking.b]?.name}</h3>
              <label>How are they connected?<input className="cs-input" autoFocus maxLength={30} value={linking.label} placeholder="siblings, rivals, owns, serves…" onChange={(ev) => setLinking({ ...linking, label: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && saveLink()} /></label>
              <div className="lore-row"><button type="button" className="cs-ghost" onClick={() => setLinking(null)}>Cancel</button><button type="button" className="csx-add" onClick={saveLink}>Save link</button></div>
            </div>)}
          {newThread && (
            <div className="lore-card lore-detail">
              <small>New plot thread</small>
              <label>A question, mystery or promise<input className="cs-input" autoFocus maxLength={60} value={newThread.name} placeholder="Who gave the order?" onChange={(ev) => setNewThread({ name: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && saveThread()} /></label>
              <div className="lore-row"><button type="button" className="cs-ghost" onClick={() => setNewThread(null)}>Cancel</button><button type="button" className="csx-add" onClick={saveThread}>Add thread</button></div>
            </div>)}
          {selEl && !linking?.b && <ElementDetail e={selEl} lore={lore} byId={byId}
            onGenerate={() => navigate("/creator-studio", { state: { text: `@${selEl.tag} ` } })}
            onUnlink={(id) => setLore((l) => ({ ...l, links: l.links.filter((k) => k.id !== id) }))}
            onThread={(id) => setSel({ type: "thread", id })} />}
          {selThread && <ThreadDetail t={selThread} els={els} chapters={lore.chapters} patch={(fn) => patchThread(selThread.id, fn)} toggle={toggle}
            onDelete={() => { setLore((l) => ({ ...l, threads: l.threads.filter((t) => t.id !== selThread.id) })); setSel(null); }} />}

          <h3 className="lore-h">Loose threads</h3>
          <p className="lore-sub">Setups without a payoff, and things worth checking.</p>
          {open.length === 0 && checks.length === 0 && <p className="lore-sub">Nothing open. Every thread is paid off.</p>}
          {open.map((t) => (
            <button type="button" key={t.id} className={`lore-card lore-item${selThread?.id === t.id ? " on" : ""}`} onClick={() => setSel({ type: "thread", id: t.id })}>
              <span className="t"><i style={{ background: t.color }} />{t.name}<em className="open">{t.chapters.length ? `OPEN · ${lore.chapters - t.chapters[0] + 1} ch` : "OPEN"}</em></span>
              {t.note && <span className="m">{t.note}</span>}
            </button>))}
          {checks.map((c, i) => (
            <button type="button" key={i} className="lore-card lore-item" onClick={() => setSel(c.thread ? { type: "thread", id: c.thread } : { type: "el", id: c.id })}>
              <span className="t"><TriangleAlert size={14} />{c.t}<em className="warn">CHECK</em></span><span className="m">{c.m}</span>
            </button>))}
          {paid.length > 0 && <details className="lore-paid"><summary>{paid.length} paid off</summary>
            {paid.map((t) => <button type="button" key={t.id} className="lore-card lore-item" onClick={() => setSel({ type: "thread", id: t.id })}>
              <span className="t"><i style={{ background: t.color }} />{t.name}<em className="done">PAID OFF</em></span></button>)}</details>}
        </aside>

        <section className="lore-timeline" aria-label="Plot threads by chapter">
          <div className="lore-tl-head"><b>Plot threads</b> · chapters →
            <span className="lore-ch-ctl">Chapters {lore.chapters}
              <button type="button" className="cs-icon" aria-label="Remove a chapter" disabled={lore.chapters <= 1} onClick={() => setLore((l) => ({ ...l, chapters: l.chapters - 1, threads: l.threads.map((t) => ({ ...t, chapters: t.chapters.filter((c) => c < l.chapters) })) }))}><Minus size={14} /></button>
              <button type="button" className="cs-icon" aria-label="Add a chapter" disabled={lore.chapters >= 20} onClick={() => setLore((l) => ({ ...l, chapters: l.chapters + 1 }))}><Plus size={14} /></button></span></div>
          {lore.threads.length === 0 ? <p className="lore-sub">No plot threads yet. Add one for each question your story asks, then tick the chapters where it comes up.</p> : (
            <svg viewBox={`0 0 ${TW} ${TH}`} style={{ minWidth: Math.min(TW, 640) }}>
              {Array.from({ length: lore.chapters }, (_, i) => <g key={i}><line x1={cx(i + 1)} x2={cx(i + 1)} y1={18} y2={TH} className="lore-col" /><text className="lore-ch" x={cx(i + 1)} y={12}>{`Ch. ${ROMAN[i]}`}</text></g>)}
              {lore.threads.map((t, r) => { const y = 32 + r * RH; const on = threadOn(t); const cs = t.chapters; const last = cs[cs.length - 1];
                return <g key={t.id} className={on ? "" : "lore-dim"}>
                  <text className="lore-lane" x={0} y={y + 4} onClick={() => setSel({ type: "thread", id: t.id })}>{t.name.length > 30 ? t.name.slice(0, 29) + "…" : t.name}</text>
                  {cs.length > 0 && <path key={`${t.id}-${selThread?.id === t.id}`} className={`lore-track${selThread?.id === t.id ? " trace" : ""}`} stroke={t.color} d={`M${cx(cs[0])} ${y} H${t.status === "open" ? LX + CW * lore.chapters : cx(last)}`} pathLength={1} />}
                  {Array.from({ length: lore.chapters }, (_, i) => { const c = i + 1; const has = cs.includes(c); const isOpenEnd = t.status === "open" && c === last;
                    return <circle key={c} cx={cx(c)} cy={y} r={has ? (selThread?.id === t.id ? 8 : 6) : 5} className={has ? "lore-stn" : "lore-slot"}
                      fill={has ? (isOpenEnd ? "#0c110a" : t.color) : "transparent"} stroke={has ? (isOpenEnd ? t.color : "#0c110a") : "transparent"} strokeWidth={isOpenEnd ? 3 : 2.5}
                      onClick={() => { patchThread(t.id, (x) => ({ chapters: toggle(x.chapters, c) })); setSel({ type: "thread", id: t.id }); }}>
                      <title>{`${has ? "Remove" : "Add"} chapter ${ROMAN[i]}`}</title></circle>; })}
                </g>; })}
            </svg>)}
        </section>
      </div>
    </div>
  );
}

function Pagebar({ children }) {
  return (
    <header className="csx-pagebar">
      <div><span className="ch-eyebrow"><i aria-hidden="true" /> <Link to="/creator-studio/story">Story</Link> · Lore map</span>
        <h1><Network size={26} aria-hidden="true" /> What connects to what</h1></div>
      {children}
    </header>);
}

function ElementDetail({ e, lore, byId, onGenerate, onUnlink, onThread }) {
  const links = lore.links.filter((k) => k.a === e.id || k.b === e.id);
  const threads = lore.threads.filter((t) => t.ents.includes(e.id));
  return (
    <div className="lore-card lore-detail">
      <small style={{ color: KIND_COLOR[e.kind] }}>{KIND_LABEL[e.kind] || "Element"}</small>
      <h3>{e.name} <code>@{e.tag}</code></h3>
      <p>{e.desc || "No description yet."}</p>
      <b className="lore-count">{links.length} links · {threads.length} plot threads</b>
      <ul className="lore-list">
        {links.map((k) => { const o = byId[k.a === e.id ? k.b : k.a]; return o && <li key={k.id}><span>{k.label}</span> {o.name}
          <button type="button" className="cs-icon" aria-label={`Remove link to ${o.name}`} onClick={() => onUnlink(k.id)}><X size={13} /></button></li>; })}
      </ul>
      {threads.length > 0 && <div className="lore-chips">{threads.map((t) => <button type="button" key={t.id} onClick={() => onThread(t.id)}><i style={{ background: t.color }} />{t.name}</button>)}</div>}
      <button type="button" className="csx-add lore-gen" onClick={onGenerate}><Sparkles size={15} /> {`Use @${e.tag} in Studio`}</button>
    </div>);
}

function ThreadDetail({ t, els, chapters, patch, toggle, onDelete }) {
  return (
    <div className="lore-card lore-detail">
      <small style={{ color: t.color }}>Plot thread · {t.status === "open" ? "open" : "paid off"}</small>
      <h3>{t.name}</h3>
      <p>{t.chapters.length ? `Chapters ${t.chapters.map((c) => ROMAN[c - 1]).join(" → ")}${t.status === "open" ? " → ?" : ""}` : `No chapters yet (story has ${chapters}). Click the dots on the timeline.`}</p>
      <textarea className="cs-input" rows={2} maxLength={300} placeholder="Notes: setup, clues, planned payoff" value={t.note || ""} onChange={(ev) => patch(() => ({ note: ev.target.value }))} />
      <small className="lore-lbl">Who and what it involves</small>
      <div className="lore-chips">{els.map((e) => <button type="button" key={e.id} className={t.ents.includes(e.id) ? "on" : ""} aria-pressed={t.ents.includes(e.id)} onClick={() => patch((x) => ({ ents: toggle(x.ents, e.id) }))}>@{e.tag}</button>)}</div>
      <div className="lore-row">
        <button type="button" className="cs-icon" aria-label="Delete thread" onClick={onDelete}><Trash2 size={15} /></button>
        <button type="button" className="csx-add" onClick={() => patch((x) => ({ status: x.status === "open" ? "paid" : "open" }))}>
          {t.status === "open" ? <><CheckCircle2 size={15} /> Mark paid off</> : <><CircleDot size={15} /> Reopen</>}</button>
      </div>
    </div>);
}
