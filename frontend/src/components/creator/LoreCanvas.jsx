import { useEffect, useRef, useState } from "react";
import { Users, Box, MapPin, Flag, Plus, Minus, Maximize2 } from "lucide-react";

// Lore canvas (2026-12-20): a node editor for the Lore map. Every element is a card node (character, item,
// location, faction) with its story text. Naming another element in that text (its name or @tag) connects
// the two through a small connection node in the middle of the wire; dragging from a port makes a link by hand.
// Pan by dragging the background, zoom with the wheel, drag cards to arrange them.
export const KINDS = {
  character: { label: "Character", color: "#c8f04c", icon: Users },
  prop: { label: "Item", color: "#e6a3ff", icon: Box },
  location: { label: "Location", color: "#ffb86b", icon: MapPin },
  faction: { label: "Faction", color: "#7fd4ff", icon: Flag },
};
export const kindOf = (k) => KINDS[k] || KINDS.character;
const NW = 236, HY = 22; // card width, wire anchor height (middle of the card header)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Matches every element's @tag and name (longest first) as a whole word.
export function mentionMatcher(els) {
  const map = new Map(); const parts = [];
  for (const e of els) {
    map.set("@" + e.tag.toLowerCase(), e); parts.push("@" + esc(e.tag));
    const n = e.name?.trim(); if (n && n.length > 2) { map.set(n.toLowerCase(), e); parts.push(esc(n)); }
  }
  parts.sort((a, b) => b.length - a.length);
  const re = parts.length ? new RegExp(`(?<![\\w@])(${parts.join("|")})(?!\\w)`, "gi") : null;
  return { re, find: (m) => map.get(m.toLowerCase()) };
}
// Story-text connections, plus hand-made links. A hand-made link between the same pair wins.
export function allLinks(els, lore, matcher) {
  const manual = lore.links.map((k) => ({ ...k, auto: false }));
  const has = new Set(manual.flatMap((k) => [`${k.a}|${k.b}`, `${k.b}|${k.a}`]));
  const auto = [];
  if (matcher.re) for (const e of els) {
    for (const m of (e.about || "").matchAll(matcher.re)) {
      const t = matcher.find(m[1]); if (!t || t.id === e.id || has.has(`${e.id}|${t.id}`)) continue;
      has.add(`${e.id}|${t.id}`); has.add(`${t.id}|${e.id}`);
      const key = `${e.id}>${t.id}`; auto.push({ id: `auto-${key}`, key, a: e.id, b: t.id, label: lore.autoLabels?.[key] || lore.autoLabels?.[`${t.id}>${e.id}`] || "mentions", auto: true });
    }
  }
  return [...manual, ...auto];
}
export function Mentions({ text, matcher }) {
  if (!text) return null;
  if (!matcher.re) return text;
  return text.split(matcher.re).map((p, i) => { const e = i % 2 ? matcher.find(p) : null;
    return e ? <mark key={i} style={{ "--c": kindOf(e.kind).color }}>{p}</mark> : p; });
}

function wire(a, b) {
  const right = b.x + NW / 2 >= a.x + NW / 2;
  const s = { x: right ? a.x + NW : a.x, y: a.y + HY }, e = { x: right ? b.x : b.x + NW, y: b.y + HY };
  const d = Math.max(50, Math.abs(e.x - s.x) / 2) * (right ? 1 : -1);
  const c1 = { x: s.x + d, y: s.y }, c2 = { x: e.x - d, y: e.y };
  return { d: `M${s.x},${s.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${e.x},${e.y}`, mid: { x: (s.x + 3 * c1.x + 3 * c2.x + e.x) / 8, y: (s.y + 3 * c1.y + 3 * c2.y + e.y) / 8 } };
}

export default function LoreCanvas({ els, links, posOf, matcher, selId, hi, linkOn, onSelect, onMoveEnd, onConnect, onLink, onAdd }) {
  const root = useRef(null);
  const [view, setView] = useState({ x: 40, y: 30, k: 0.72 });
  const [act, setAct] = useState(null); // pan | node | wire in progress
  const fitted = useRef(false);
  const pos = (id) => (act?.type === "node" && act.id === id ? act : posOf(id));
  const world = (ev) => { const r = root.current.getBoundingClientRect(); return { x: (ev.clientX - r.left - view.x) / view.k, y: (ev.clientY - r.top - view.y) / view.k }; };

  const fit = (min = 0.3) => {
    if (!els.length || !root.current) return;
    const ps = els.map((e) => posOf(e.id)); const r = root.current.getBoundingClientRect();
    const x0 = Math.min(...ps.map((p) => p.x)), y0 = Math.min(...ps.map((p) => p.y)), x1 = Math.max(...ps.map((p) => p.x)) + NW, y1 = Math.max(...ps.map((p) => p.y)) + 150;
    const k = Math.min(1.1, Math.max(min, Math.min((r.width - 60) / (x1 - x0), (r.height - 70) / (y1 - y0))));
    setView({ k, x: (r.width - (x1 - x0) * k) / 2 - x0 * k, y: 50 + (r.height - 60 - (y1 - y0) * k) / 2 - y0 * k });
  };
  useEffect(() => { if (!fitted.current && els.length) { fitted.current = true; fit(0.5); } }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = root.current; if (!el) return undefined;
    const wheel = (ev) => { ev.preventDefault(); const r = el.getBoundingClientRect(); const mx = ev.clientX - r.left, my = ev.clientY - r.top;
      setView((v) => { const k = Math.min(1.8, Math.max(0.3, v.k * Math.exp(-ev.deltaY * 0.0015))); return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }; }); };
    el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel);
  }, []);
  const capture = (ev) => { try { root.current.setPointerCapture(ev.pointerId); } catch { /* pointer already gone */ } };
  const zoomBy = (f) => { const r = root.current.getBoundingClientRect(); const mx = r.width / 2, my = r.height / 2;
    setView((v) => { const k = Math.min(1.8, Math.max(0.3, v.k * f)); return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }; }); };

  const down = (ev) => { if (ev.button) return; capture(ev); setAct({ type: "pan", sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false }); };
  const nodeDown = (ev, id) => { if (ev.button) return; ev.stopPropagation(); capture(ev); const w = world(ev); const p = posOf(id); setAct({ type: "node", id, x: p.x, y: p.y, dx: w.x - p.x, dy: w.y - p.y, moved: false }); };
  const portDown = (ev, id) => { ev.stopPropagation(); capture(ev); const w = world(ev); setAct({ type: "wire", a: id, x: w.x, y: w.y }); };
  const move = (ev) => {
    if (!act) return;
    if (act.type === "pan") { const dx = ev.clientX - act.sx, dy = ev.clientY - act.sy; setView((v) => ({ ...v, x: act.vx + dx, y: act.vy + dy })); if (Math.abs(dx) + Math.abs(dy) > 3) setAct((a) => ({ ...a, moved: true })); }
    else if (act.type === "node") { const w = world(ev); setAct((a) => ({ ...a, x: Math.round(w.x - a.dx), y: Math.round(w.y - a.dy), moved: a.moved || Math.abs(w.x - a.dx - a.x) + Math.abs(w.y - a.dy - a.y) > 2 })); }
    else { const w = world(ev); setAct((a) => ({ ...a, x: w.x, y: w.y })); }
  };
  const up = (ev) => {
    if (!act) return;
    if (act.type === "pan" && !act.moved) onSelect(null);
    if (act.type === "node") { if (act.moved) onMoveEnd(act.id, { x: act.x, y: act.y }); else onSelect(act.id); }
    if (act.type === "wire") { const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-node]")?.dataset.node; if (t && t !== act.a) onConnect(act.a, t); }
    setAct(null);
  };
  const add = (kind) => { const r = root.current.getBoundingClientRect(); onAdd(kind, { x: Math.round((r.width / 2 - view.x) / view.k - NW / 2), y: Math.round((r.height / 2 - view.y) / view.k - 60) }); };

  const g1 = 26 * view.k, g2 = 130 * view.k;
  return (
    <div ref={root} className={`lc${act?.type === "pan" ? " panning" : ""}${hi ? " focus" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setAct(null)} data-testid="lore-canvas">
      <div className="lc-grid" style={{ backgroundSize: `${g1}px ${g1}px`, backgroundPosition: `${view.x}px ${view.y}px` }} />
      <div className="lc-grid far" style={{ backgroundSize: `${g2}px ${g2}px`, backgroundPosition: `${view.x * 0.5}px ${view.y * 0.5}px` }} />
      <div className="lc-world" style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.k})` }}>
        <svg className="lc-wires" width="1" height="1">
          {links.map((k) => { const A = els.find((e) => e.id === k.a), B = els.find((e) => e.id === k.b); if (!A || !B) return null;
            const w = wire(pos(k.a), pos(k.b)); const on = linkOn(k);
            return <path key={k.id} d={w.d} className={`lc-wire${k.auto ? " auto" : ""}${on ? " on" : hi ? " dim" : ""}`} style={{ "--c": kindOf(A.kind).color }} />; })}
          {act?.type === "wire" && (() => { const p = pos(act.a); const w = wire(p, { x: act.x - (act.x > p.x ? 0 : NW), y: act.y - HY }); return <path d={w.d} className="lc-wire on temp" />; })()}
        </svg>
        {links.map((k) => { if (!els.some((e) => e.id === k.a) || !els.some((e) => e.id === k.b)) return null;
          const { mid } = wire(pos(k.a), pos(k.b)); const on = linkOn(k);
          return <button type="button" key={k.id} className={`lc-link${k.auto ? " auto" : ""}${on ? " on" : hi ? " dim" : ""}`} style={{ left: mid.x, top: mid.y }}
                         onPointerDown={(ev) => ev.stopPropagation()} onClick={() => onLink(k)} title={k.auto ? "Connected because the story text mentions it. Click to name the connection." : "Click to rename"}>
            {k.auto && <i aria-hidden="true" />}{k.label}</button>; })}
        {els.map((e) => { const p = pos(e.id); const K = kindOf(e.kind); const Icon = K.icon; const on = hi?.has(e.id);
          return (
            <div key={e.id} data-node={e.id} className={`lc-node${selId === e.id ? " sel" : ""}${hi && !on ? " dim" : ""}${act?.type === "node" && act.id === e.id ? " lift" : ""}`}
                 style={{ left: p.x, top: p.y, "--c": K.color }} onPointerDown={(ev) => nodeDown(ev, e.id)} data-testid={`lore-node-${e.tag}`}>
              <span className="lc-port l" onPointerDown={(ev) => portDown(ev, e.id)} title="Drag to another node to connect" />
              <span className="lc-port r" onPointerDown={(ev) => portDown(ev, e.id)} title="Drag to another node to connect" />
              <header>{e.img ? <img src={e.img} alt="" /> : <span className="lc-ico"><Icon size={14} /></span>}<b>{e.name}</b><small>{K.label}</small></header>
              <p>{e.about ? <Mentions text={e.about} matcher={matcher} /> : <em>{e.desc || "No story yet. Select it and write who or what it connects to."}</em>}</p>
              <footer>{`@${e.tag}`}</footer>
            </div>); })}
      </div>
      <div className="lc-bar" onPointerDown={(ev) => ev.stopPropagation()}>
        {Object.entries(KINDS).map(([k, K]) => <button type="button" key={k} onClick={() => add(k)} style={{ "--c": K.color }} data-testid={`lore-add-${k}`}><Plus size={13} /><i />{K.label}</button>)}
      </div>
      <div className="lc-zoom" onPointerDown={(ev) => ev.stopPropagation()}>
        <button type="button" onClick={() => zoomBy(1.2)} aria-label="Zoom in"><Plus size={15} /></button>
        <button type="button" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out"><Minus size={15} /></button>
        <button type="button" onClick={() => fit()} aria-label="Fit everything"><Maximize2 size={14} /></button>
      </div>
      <p className="lc-help">Drag to pan · scroll to zoom · drag a dot to connect · name an element in a story to link it</p>
    </div>);
}
