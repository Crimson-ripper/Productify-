import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Network, Plus, Minus, Trash2, Sparkles, BookOpen, AtSign, CheckCircle2, CircleDot, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import { load, update, uid, blankLore, tagOf } from "@/lib/creator";
import LoreCanvas, { KINDS, kindOf, mentionMatcher, allLinks, Mentions } from "@/components/creator/LoreCanvas";
import { SAMPLE } from "@/lib/loreSample";

// Lore map (/creator-studio/story/lore, under Story since 2026-12-20): see what connects to what. Graph of "My elements" with typed
// links on top, plot threads across chapters underneath, and a loose-threads panel (open threads + checks).
// Since 2026-12-20 the graph is a node editor (components/creator/LoreCanvas.jsx): each element's story text
// (`about`) connects it to every element it names.
// Concept and prototype: .work/lore-map/. Reading the story text to suggest elements and links is a later step.
const THREAD_COLORS = ["#ff7a6b", "#ffb86b", "#e6a3ff", "#7fd4ff", "#c8f04c", "#9be3b0", "#f5d76e"];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"];

const loreOf = (s) => ({ ...blankLore(), ...(s.lore || {}) });
const gridPos = (i) => ({ x: (i % 4) * 320, y: Math.floor(i / 4) * 230 });

export default function CsLore() {
  const navigate = useNavigate();
  const [s, setS] = useState(load);
  const [sel, setSel] = useState(null); // { type: "el" | "thread", id }
  const [linking, setLinking] = useState(null); // { a, b, label, edit? } naming a new or existing connection
  const [newThread, setNewThread] = useState(null);
  const lore = loreOf(s);
  const els = s.elements;
  const byId = useMemo(() => Object.fromEntries(els.map((e) => [e.id, e])), [els]);
  const matcher = useMemo(() => mentionMatcher(els), [els]);
  const links = allLinks(els, lore, matcher);
  const posOf = (id) => lore.pos[id] || gridPos(els.findIndex((e) => e.id === id));
  const setLore = (fn) => setS(update((x) => ({ ...x, lore: fn(loreOf(x)) })));

  // ---- sample story ----
  const loadSample = () => {
    const taken = new Set(els.map((e) => e.tag));
    const clash = SAMPLE.elements.filter(([tag]) => taken.has(tag));
    if (clash.length) return toast.error(`You already have @${clash[0][0]}. Rename or remove it first.`);
    const ids = {}; const at = new Date().toISOString();
    const newEls = SAMPLE.elements.map(([tag, name, kind, desc, , , about]) => { ids[tag] = uid(); return { id: ids[tag], tag, name, kind, desc, about, img: "", at, story: "ballad" }; });
    // sample link names go on the story-text connection when there is one, otherwise they become a hand-made link
    const m = mentionMatcher(newEls); const mentions = (a, b) => [...(newEls.find((e) => e.id === a).about || "").matchAll(m.re)].some((x) => m.find(x[1])?.id === b);
    const autoLabels = {}; const manual = [];
    for (const [ta, tb, label] of SAMPLE.links) { const a = ids[ta], b = ids[tb];
      if (mentions(a, b)) autoLabels[`${a}>${b}`] = label; else if (mentions(b, a)) autoLabels[`${b}>${a}`] = label; else manual.push({ id: uid(), a, b, label }); }
    setS(update((x) => { const l = loreOf(x); return { ...x, elements: [...newEls, ...x.elements], lore: { ...l, chapters: Math.max(l.chapters, 8),
      pos: { ...l.pos, ...Object.fromEntries(SAMPLE.elements.map(([tag, , , , px, py]) => [ids[tag], { x: Math.round(px * 2.5), y: Math.round(py * 2.7) }])) },
      links: [...l.links, ...manual], autoLabels: { ...(l.autoLabels || {}), ...autoLabels },
      threads: [...l.threads, ...SAMPLE.threads.map(([name, color, chapters, ents, status, note]) => ({ id: uid(), name, color, chapters, ents: ents.map((t) => ids[t]), status, note }))] } }; }));
    toast.success("Loaded The Ballad of Daniel. Its characters are in My elements too.");
  };

  // ---- canvas ----
  const pairLinked = (a, b) => links.some((k) => (k.a === a && k.b === b) || (k.a === b && k.b === a));
  const onConnect = (a, b) => (pairLinked(a, b) ? toast.error("Those two are already connected.") : setLinking({ a, b, label: "" }));
  const saveLink = () => {
    const { a, label, edit } = linking; const name = label.trim();
    if (edit?.auto) setLore((l) => ({ ...l, autoLabels: { ...(l.autoLabels || {}), [edit.key]: name || "mentions" } }));
    else if (edit) setLore((l) => ({ ...l, links: l.links.map((k) => (k.id === edit.id ? { ...k, label: name || "linked" } : k)) }));
    else { setLore((l) => ({ ...l, links: [...l.links, { id: uid(), a, b: linking.b, label: name || "linked" }] })); toast.success("Connected."); }
    setLinking(null); setSel({ type: "el", id: a });
  };
  const patchEl = (id, patch) => setS(update((x) => ({ ...x, elements: x.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) })));
  const renameEl = (e, name) => {
    const n = name.trim(); if (!n || n === e.name) return;
    const tag = tagOf(n); if (els.some((x) => x.tag === tag && x.id !== e.id)) return toast.error(`@${tag} is already taken.`);
    patchEl(e.id, { name: n, tag });
  };
  const deleteEl = (e) => {
    if (!window.confirm(`Delete ${e.name}? It is removed from My elements too.`)) return;
    setS(update((x) => { const l = loreOf(x); const { [e.id]: _gone, ...pos } = l.pos;
      return { ...x, elements: x.elements.filter((y) => y.id !== e.id), lore: { ...l, pos, links: l.links.filter((k) => k.a !== e.id && k.b !== e.id),
        threads: l.threads.map((t) => ({ ...t, ents: t.ents.filter((id) => id !== e.id) })) } }; }));
    setSel(null);
  };
  const addEl = (kind, at) => {
    const taken = new Set(els.map((e) => e.tag)); const base = `New ${kindOf(kind).label.toLowerCase()}`;
    let n = 1; while (taken.has(tagOf(n > 1 ? `${base} ${n}` : base))) n += 1;
    const name = n > 1 ? `${base} ${n}` : base;
    const e = { id: uid(), tag: tagOf(name), name, kind, desc: "", about: "", img: "", at: new Date().toISOString() };
    setS(update((x) => ({ ...x, elements: [...x.elements, e], lore: { ...loreOf(x), pos: { ...loreOf(x).pos, [e.id]: at } } })));
    setSel({ type: "el", id: e.id });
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
  const hiEls = selEl ? new Set([selEl.id, ...links.flatMap((k) => (k.a === selEl.id ? [k.b] : k.b === selEl.id ? [k.a] : []))]) : selThread ? new Set(selThread.ents) : null;
  const linkOn = (k) => (selEl ? k.a === selEl.id || k.b === selEl.id : selThread ? selThread.ents.includes(k.a) && selThread.ents.includes(k.b) : false);
  const threadOn = (t) => (selEl ? t.ents.includes(selEl.id) : selThread ? t.id === selThread.id : true);

  // ---- loose threads + checks ----
  const open = lore.threads.filter((t) => t.status === "open").sort((p, q) => (p.chapters[0] || 99) - (q.chapters[0] || 99));
  const paid = lore.threads.filter((t) => t.status !== "open");
  const linked = new Set(links.flatMap((k) => [k.a, k.b]));
  const checks = [
    ...els.filter((e) => !linked.has(e.id)).map((e) => ({ id: e.id, t: `@${e.tag} is not linked to anything`, m: "Name another element in its story, or drag from its dot to connect it." })),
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
          <button type="button" className="cs-chip" onClick={() => setNewThread({ name: "" })} data-testid="lore-add-thread"><Plus size={15} /> Plot thread</button>
          <Link to="/creator-studio/elements" className="cs-chip"><AtSign size={15} /> Elements</Link>
          {!els.some((e) => e.story === "ballad") && <button type="button" className="cs-chip" onClick={loadSample}><BookOpen size={15} /> Sample story</button>}
        </div>
      </Pagebar>

      <div className="lore-grid">
        <section className="lore-graph" aria-label="Story node map">
          <LoreCanvas els={els} links={links} posOf={posOf} matcher={matcher} selId={selEl?.id} hi={hiEls} linkOn={linkOn}
            onSelect={(id) => setSel(id ? { type: "el", id } : null)} onMoveEnd={(id, p) => setLore((l) => ({ ...l, pos: { ...l.pos, [id]: p } }))}
            onConnect={onConnect} onLink={(k) => setLinking({ a: k.a, b: k.b, label: k.label === "mentions" ? "" : k.label, edit: k })} onAdd={addEl} />
        </section>

        <aside className="lore-side">
          {linking && (
            <div className="lore-card lore-detail">
              <small>{linking.edit ? (linking.edit.auto ? "Connection from the story text" : "Connection") : "New connection"}</small><h3>{`${byId[linking.a]?.name} → ${byId[linking.b]?.name}`}</h3>
              <label>How are they connected?<input className="cs-input" autoFocus maxLength={30} value={linking.label} placeholder="siblings, rivals, owns, serves…" onChange={(ev) => setLinking({ ...linking, label: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && saveLink()} /></label>
              <div className="lore-row"><button type="button" className="cs-ghost" onClick={() => setLinking(null)}>Cancel</button><button type="button" className="csx-add" onClick={saveLink}>Save</button></div>
            </div>)}
          {newThread && (
            <div className="lore-card lore-detail">
              <small>New plot thread</small>
              <label>A question, mystery or promise<input className="cs-input" autoFocus maxLength={60} value={newThread.name} placeholder="Who gave the order?" onChange={(ev) => setNewThread({ name: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && saveThread()} /></label>
              <div className="lore-row"><button type="button" className="cs-ghost" onClick={() => setNewThread(null)}>Cancel</button><button type="button" className="csx-add" onClick={saveThread}>Add thread</button></div>
            </div>)}
          {selEl && !linking && <ElementDetail key={selEl.id} e={selEl} lore={lore} links={links} byId={byId} matcher={matcher} onPatch={(p) => patchEl(selEl.id, p)} onRename={(n) => renameEl(selEl, n)} onDelete={() => deleteEl(selEl)}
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

function ElementDetail({ e, lore, links: all, byId, matcher, onPatch, onRename, onDelete, onGenerate, onUnlink, onThread }) {
  const links = all.filter((k) => k.a === e.id || k.b === e.id);
  const threads = lore.threads.filter((t) => t.ents.includes(e.id));
  const K = kindOf(e.kind);
  return (
    <div className="lore-card lore-detail">
      <div className="lore-kinds">{Object.entries(KINDS).map(([k, x]) => <button type="button" key={k} className={e.kind === k ? "on" : ""} style={{ "--c": x.color }} aria-pressed={e.kind === k} onClick={() => onPatch({ kind: k })}>{x.label}</button>)}</div>
      <div className="lore-name"><input className="cs-input" defaultValue={e.name} maxLength={40} aria-label="Name" style={{ color: K.color }}
          onBlur={(ev) => onRename(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()} /><code>{`@${e.tag}`}</code>
        <button type="button" className="cs-icon" aria-label={`Delete ${e.name}`} onClick={onDelete}><Trash2 size={15} /></button></div>
      <label className="lore-about">Story
        <textarea className="cs-input" rows={4} maxLength={600} value={e.about || ""} onChange={(ev) => onPatch({ about: ev.target.value })}
          placeholder="Who is this, what happened? Name other elements (or type @tag) to connect them." /></label>
      {e.about && <p className="lore-preview"><Mentions text={e.about} matcher={matcher} /></p>}
      <p><b>Looks:</b> {e.desc || "No look description yet (used in image prompts). Add one in My elements."}</p>
      <b className="lore-count">{`${links.length} connections · ${threads.length} plot threads`}</b>
      <ul className="lore-list">
        {links.map((k) => { const o = byId[k.a === e.id ? k.b : k.a]; return o && <li key={k.id}><span>{k.label}</span> {o.name}
          {k.auto ? <small className="lore-auto">from story</small> : <button type="button" className="cs-icon" aria-label={`Remove link to ${o.name}`} onClick={() => onUnlink(k.id)}><X size={13} /></button>}</li>; })}
      </ul>
      {threads.length > 0 && <div className="lore-chips">{threads.map((t) => <button type="button" key={t.id} onClick={() => onThread(t.id)}><i style={{ background: t.color }} />{t.name}</button>)}</div>}
      <div className="lore-row">
        <Link to="/creator-studio/elements" className="cs-ghost">Edit in My elements</Link>
        <button type="button" className="csx-add lore-gen" onClick={onGenerate}><Sparkles size={15} /> {`Use @${e.tag}`}</button>
      </div>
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
