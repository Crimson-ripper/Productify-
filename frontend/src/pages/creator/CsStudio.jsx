import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FlaskConical, AtSign, Plus, Minus } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import Gallery from "@/components/creator/Gallery";
import { POSTERS, STYLES, RATIOS, CAMERAS, PALETTES, LIGHTS, RECIPES, composePrompt, load, update, uid } from "@/lib/creator";

// Creator Studio home (/creator-studio), new look 2026-12-27: the prompt box first (elements, style, camera, colours, lighting;
// model, format, count), our posters beside it and recent work as a manhwa page.
// "Generate" here is not built yet (Soon); "Run in Lab" takes the composed prompt to a machine you rent.
const CHIPS = [["style", "Style", STYLES.map((s) => [s.id, s.name])], ["camera", "Camera", CAMERAS], ["palette", "Colours", PALETTES], ["light", "Lighting", LIGHTS]];

export default function CsStudio() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [store, setStore] = useState(load);
  const [c, setC] = useState({ text: state?.text || "", style: "manhwa", camera: "auto", palette: "auto", light: "auto", kind: "Image", model: "flux-schnell", ratio: "4:5", count: 4 });
  const [at, setAt] = useState(null);
  const [poster, setPoster] = useState(1);
  const ta = useRef(null);
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const models = RECIPES.filter((r) => r.kind === c.kind);
  const els = store.elements;

  useEffect(() => { if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined; const t = setInterval(() => setPoster((p) => (p + 1) % POSTERS.length), 4200); return () => clearInterval(t); }, []);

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
    toast.success("Prompt saved in My generations");
  };

  return (
    <div className="cg">
      <SEO title="Creator Studio — bring your story to life with open AI models · Productify" path="/creator-studio"
           description="Creator Studio: describe a scene, keep characters consistent with elements, run open-source image, video and voice models on a GPU you rent with credits, and tweak every result." />

      <section className="cw-make">
        <div className="cg-card cw-comp" data-testid="cs-prompt-box">
          <div className="cg-head"><h1>What happens in the next panel?</h1><span className="cg-tag hi">Early access</span></div>
          <div className="cw-ta">
            <textarea ref={ta} value={c.text} onChange={onText} rows={3} maxLength={2000} aria-label="Describe your scene" placeholder="Describe your scene. Type @ to add a character or a place." />
            {at !== null && <div className="cw-at" role="listbox" aria-label="Elements">
              {els.filter((e) => e.tag.includes(at)).slice(0, 6).map((e) => <button type="button" role="option" aria-selected="false" key={e.id} onClick={() => insertEl(e)}>{e.img ? <img src={e.img} alt="" /> : <AtSign size={16} aria-hidden="true" />}<b>@{e.tag}</b><small>{e.kind}</small></button>)}
            </div>}
          </div>
          <div className="cw-els">{els.length ? <>{els.slice(0, 6).map((e) => <button type="button" key={e.id} className={used.includes(e) ? "on" : ""} onClick={() => { set("text", `${c.text.trimEnd()} @${e.tag} `.trimStart()); ta.current.focus(); }}>@{e.tag}</button>)}<Link to="/creator-studio/elements">{els.length > 6 ? `All ${els.length} elements` : "Edit elements"}</Link></>
            : <Link to="/creator-studio/elements">Add your characters and places to use them with @</Link>}</div>
          <div className="cw-opts">{CHIPS.map(([k, label, list]) => (
            <label key={k} className={c[k] !== "auto" && c[k] !== "none" ? "on" : ""}>{label}<select value={c[k]} onChange={(e) => set(k, e.target.value)}>{list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>))}</div>
          <div className="cw-run">
            <span className="cg-seg" role="group" aria-label="Output type">{["Image", "Video"].map((k) => <button type="button" key={k} aria-pressed={c.kind === k} onClick={() => setC((x) => ({ ...x, kind: k, model: RECIPES.find((r) => r.kind === k).id }))}>{k}</button>)}</span>
            <label className="cw-sel"><span className="jsr">Model</span><select value={c.model} onChange={(e) => set("model", e.target.value)}>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            {c.kind === "Image" && <label className="cw-sel"><span className="jsr">Format</span><select value={c.ratio} onChange={(e) => set("ratio", e.target.value)}>{RATIOS.map(([x]) => <option key={x}>{x}</option>)}</select></label>}
            {c.kind === "Image" && <span className="cw-cnt"><button type="button" onClick={() => set("count", Math.max(1, c.count - 1))} aria-label="Fewer pictures"><Minus size={14} /></button><span><b className="cg-n">{c.count}</b> {c.count > 1 ? "pictures" : "picture"}</span><button type="button" onClick={() => set("count", Math.min(8, c.count + 1))} aria-label="More pictures"><Plus size={14} /></button></span>}
            <span className="go"><button type="button" className="cg-btn" onClick={keep}>Save prompt</button><button type="button" className="cg-btn go big" onClick={toLab} data-testid="cs-run-lab"><FlaskConical size={17} aria-hidden="true" /> Run in Lab</button></span>
          </div>
          <p>It runs on a GPU you rent with credits. One-click generate is coming soon.</p>
          {c.text.trim() && <details className="cw-full"><summary>See the full prompt</summary><p>{final}</p></details>}
        </div>
        <div className="cw-fan" aria-hidden="true">{POSTERS.map((p, i) => <figure key={p.title} className={`p${(i - poster + POSTERS.length) % POSTERS.length}`}><img src={p.src} alt="" /><figcaption><b>{p.title}</b>{p.sub}</figcaption></figure>)}</div>
      </section>

      <section className="cw-sec" aria-labelledby="cs-recent">
        <div className="cg-head"><div><h2 id="cs-recent">Recent work</h2><p>Click a panel to edit it. Examples are from our own manhwa, The Unpaid Debt.</p></div><Link to="/creator-studio/generations" className="cg-btn sm">See all</Link></div>
        <Gallery store={store} setStore={setStore} limit={8} />
      </section>
    </div>
  );
}
