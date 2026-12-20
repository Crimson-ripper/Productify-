import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Sparkles, FlaskConical, Image as ImageIcon, Film, AtSign, Plus, Minus, Camera, Palette, Sun, Brush, Users, BookmarkPlus, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import Gallery from "@/components/creator/Gallery";
import { POSTERS, STYLES, RATIOS, CAMERAS, PALETTES, LIGHTS, RECIPES, composePrompt, load, update, uid } from "@/lib/creator";

// Creator Studio home (/creator-studio), on the Higgsfield Cinema Studio pattern (2026-12-16): fanned posters,
// a floating composer (references, style, camera, palette, lighting; model, format, count) and recent work.
// "Generate" here is not built yet (Soon); "Run in Lab" takes the composed prompt to a machine you rent.
const CHIPS = [["style", "Style", Brush, STYLES.map((s) => [s.id, s.name])], ["camera", "Camera", Camera, CAMERAS], ["palette", "Colour palette", Palette, PALETTES], ["light", "Lighting", Sun, LIGHTS]];

export default function CsStudio() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [store, setStore] = useState(load);
  const [c, setC] = useState({ text: state?.text || "", style: "manhwa", camera: "auto", palette: "auto", light: "auto", kind: "Image", model: "flux-schnell", ratio: "4:5", count: 4 });
  const [open, setOpen] = useState(null);
  const [at, setAt] = useState(null);
  const [poster, setPoster] = useState(1);
  const ta = useRef(null);
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const models = RECIPES.filter((r) => r.kind === c.kind);
  const els = store.elements;

  useEffect(() => { const t = setInterval(() => setPoster((p) => (p + 1) % POSTERS.length), 4200); return () => clearInterval(t); }, []);
  useEffect(() => { const close = (e) => { if (!e.target.closest?.(".csx-pop-wrap")) setOpen(null); }; document.addEventListener("mousedown", close); return () => document.removeEventListener("mousedown", close); }, []);

  const onText = (e) => {
    const v = e.target.value; set("text", v);
    const m = v.slice(0, e.target.selectionStart).match(/@([a-z0-9_]*)$/i);
    setAt(m && els.length ? m[1].toLowerCase() : null);
  };
  const insertEl = (el) => {
    const pos = ta.current.selectionStart; const before = c.text.slice(0, pos).replace(/@[a-z0-9_]*$/i, `@${el.tag} `);
    set("text", before + c.text.slice(pos)); setAt(null); ta.current.focus();
  };
  const final = useMemo(() => composePrompt(c, els), [c, els]);
  const used = els.filter((e) => new RegExp(`@${e.tag}(?![a-z0-9_])`, "i").test(c.text));
  const toLab = () => {
    if (!c.text.trim()) return toast.error("Describe your scene first.");
    navigate("/creator-studio/lab", { state: { prompt: final, style: "none", ratio: c.ratio, recipe: c.model } });
  };
  const keep = () => {
    if (!c.text.trim()) return toast.error("Describe your scene first.");
    setStore(update((s) => ({ ...s, ideas: [{ id: uid(), kind: "prompt", text: final, style: c.style, ratio: c.ratio, at: new Date().toISOString() }, ...s.ideas].slice(0, 100) })));
    toast.success("Prompt saved to My generations → Prompts.");
  };

  return (
    <div className="cs csx">
      <SEO title="Creator Studio — bring your story to life with open AI models · Productify" path="/creator-studio"
           description="Creator Studio: describe a scene, keep characters consistent with elements, run open-source image, video and voice models on a GPU you rent with credits, and tweak every result." />

      <section className="csx-hero">
        <div className="csx-posters" aria-hidden="true">
          {POSTERS.map((p, i) => { const off = (i - poster + POSTERS.length) % POSTERS.length; return (
            <figure key={p.title} className={`csx-poster p${off}`}><img src={p.src} alt="" /><figcaption><b>{p.title}</b><small>{p.sub}</small></figcaption></figure>); })}
        </div>
        <span className="csx-kicker">Creator Studio · early access</span>
        <h1>Bring your stories to life</h1>
        <p>Describe a scene, tag your characters with <b>@</b>, and run open-source models on a GPU you rent with credits.</p>

        <div className="csx-composer" data-testid="cs-prompt-box">
          <div className="csx-chiprow">
            <Link to="/creator-studio/elements" className="csx-big"><Users size={17} /><span><small>Elements</small>{used.length}/{els.length}</span></Link>
            {CHIPS.map(([k, label, Icon, list]) => (
              <div key={k} className="csx-pop-wrap">
                <button type="button" className={c[k] !== "auto" && !(k === "style" && c[k] === "none") ? "csx-big on" : "csx-big"} onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k}>
                  <Icon size={17} /><span><small>{label}</small>{list.find((x) => x[0] === c[k])?.[1]}</span></button>
                {open === k && <div className="csx-pop" role="listbox" aria-label={label}>{list.map(([id, name]) => (
                  <button type="button" role="option" aria-selected={c[k] === id} key={id} className={c[k] === id ? "on" : ""} onClick={() => { set(k, id); setOpen(null); }}>{name}</button>))}</div>}
              </div>))}
          </div>
          <div className="csx-input">
            <div className="csx-kinds" role="tablist" aria-label="Output type">
              {[["Image", ImageIcon], ["Video", Film]].map(([k, I]) => (
                <button type="button" role="tab" key={k} aria-selected={c.kind === k} className={c.kind === k ? "on" : ""} onClick={() => setC((x) => ({ ...x, kind: k, model: RECIPES.find((r) => r.kind === k).id }))}><I size={17} />{k}</button>))}
            </div>
            <div className="csx-textwrap">
              <textarea ref={ta} value={c.text} onChange={onText} rows={2} maxLength={2000} aria-label="Describe your scene"
                        placeholder="Describe your scene — use @ to add characters & locations" />
              {at !== null && <div className="csx-at" role="listbox" aria-label="Elements">
                {els.filter((e) => e.tag.includes(at)).slice(0, 6).map((e) => <button type="button" key={e.id} onClick={() => insertEl(e)}>{e.img ? <img src={e.img} alt="" /> : <AtSign size={14} />}<b>@{e.tag}</b><small>{e.kind}</small></button>)}
              </div>}
              <div className="csx-settings">
                <button type="button" className="csx-mini" onClick={() => { set("text", c.text + (c.text.endsWith(" ") || !c.text ? "@" : " @")); setAt(""); ta.current.focus(); }} aria-label="Add an element" disabled={!els.length} title={els.length ? "Add an element" : "Create elements first"}><AtSign size={15} /></button>
                <label className="csx-mini csx-sel"><select value={c.model} onChange={(e) => set("model", e.target.value)} aria-label="Model">{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
                {c.kind === "Image" && <label className="csx-mini csx-sel"><select value={c.ratio} onChange={(e) => set("ratio", e.target.value)} aria-label="Format">{RATIOS.map(([r]) => <option key={r}>{r}</option>)}</select></label>}
                {c.kind === "Image" && <span className="csx-mini csx-count"><button type="button" onClick={() => set("count", Math.max(1, c.count - 1))} aria-label="Fewer"><Minus size={13} /></button>{c.count}/8<button type="button" onClick={() => set("count", Math.min(8, c.count + 1))} aria-label="More"><Plus size={13} /></button></span>}
                <button type="button" className="csx-mini" onClick={keep}><BookmarkPlus size={15} /> Save</button>
              </div>
            </div>
            <div className="csx-go">
              <button type="button" className="csx-generate" onClick={toLab} data-testid="cs-run-lab"><FlaskConical size={18} /><span>Run in Lab</span><small>on a GPU you rent</small></button>
              <span className="csx-soon"><Sparkles size={12} /> One-click generate · Soon</span>
            </div>
          </div>
          {c.text.trim() && <p className="csx-final"><b>Full prompt:</b> {final}</p>}
        </div>
      </section>

      <section aria-label="Recent work">
        <header className="cs-sec-head">
          <div><h2>Recent work</h2><p>Click a picture to open the mini editor. Examples are from our own manhwa, <i>The Unpaid Debt</i>.</p></div>
          <Link to="/creator-studio/generations" className="cs-ghost">All generations <ArrowRight size={15} /></Link>
        </header>
        <Gallery store={store} setStore={setStore} limit={8} />
      </section>
    </div>
  );
}
