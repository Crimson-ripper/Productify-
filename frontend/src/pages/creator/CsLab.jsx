import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Copy, Save, Trash2, Cpu, Zap, ShieldCheck, Image as ImageIcon, Film, Mic, Captions, Check } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import LaunchPanel from "@/components/LaunchPanel";
import Availability, { availabilityOf } from "@/components/Availability";
import { api, money } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { RECIPES, STYLES, RATIOS, recipeById, script, load, update, uid } from "@/lib/creator";

// Creator Studio Lab (/creator-studio/lab): 1) pick an open-source recipe, 2) shape it into your own
// template, 3) rent a machine with credits (same /instances/deploy flow, PyTorch environment) and paste
// the setup script into its browser terminal. Machines shown come from live inventory only.
const KIND_ICON = { Image: ImageIcon, Video: Film, Voice: Mic, Captions };
const vramOf = (r) => parseInt(String(r.vram || "").replace(/[^0-9]/g, ""), 10) || 0;

export default function CsLab() {
  const { state } = useLocation();
  const { user } = useAuth();
  const [store, setStore] = useState(load);
  const [t, setT] = useState(() => ({ id: null, name: "My manhwa panels", recipe: state?.recipe || "flux-schnell", style: state?.style || "manhwa",
    ratio: state?.ratio || "4:5", prompt: state?.prompt || "", negative: "", count: 4, seed: 7, steps: 0, guidance: null }));
  const [rentals, setRentals] = useState(null);
  const [launch, setLaunch] = useState(null);
  const [copied, setCopied] = useState(false);
  const r = recipeById(t.recipe);
  const set = (k) => (e) => setT((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => { api.get("/rentals").then((res) => setRentals(Array.isArray(res.data) ? res.data : [])).catch(() => setRentals([])); }, []);
  const fits = useMemo(() => (rentals || []).filter((m) => availabilityOf(m) === "available")
    .map((m) => ({ ...m, ok: vramOf(m) >= r.vram })).sort((a, b) => (b.ok - a.ok) || (Number(a.price) - Number(b.price))), [rentals, r.vram]);
  const code = script({ ...t, steps: Number(t.steps) || 0, guidance: t.guidance === null || t.guidance === "" ? null : Number(t.guidance) });

  const keep = () => {
    if (!t.name.trim()) return toast.error("Give your template a name.");
    const id = t.id || uid(); const doc = { ...t, id, at: new Date().toISOString() };
    setStore(update((s) => ({ ...s, templates: [doc, ...s.templates.filter((x) => x.id !== id)].slice(0, 50) })));
    setT(doc); toast.success("Template saved.");
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { toast.error("Couldn't copy; select the text instead."); }
  };
  const launched = (id) => update((s) => ({ ...s, machines: [{ id, template: t.name, recipe: r.name, at: new Date().toISOString() }, ...s.machines].slice(0, 50) }));

  return (
    <div className="cs csx cs-lab">
      <SEO title="Lab — build a template and rent a GPU · Creator Studio · Productify" path="/creator-studio/lab"
           description="Pick an open-source image, video, voice or caption model, shape it into your own template and run it on a GPU you rent with credits." />
      <section className="csx-gpuhero" style={{ "--bg": "url(/img/gx-pc-dark.jpg)" }}>
        <div>
          <span className="csx-kicker">Lab · closed beta</span>
          <h1>Rent a GPU. Run your template.</h1>
          <p>Pick an open-source model, make it yours, and run it on a live machine paid from your credits. Every model here allows commercial use of what you make.</p>
          <div className="csx-gpuhero-acts"><a href="#cs-rent" className="csx-generate sm"><Zap size={16} /><span>See machines</span></a><Link to="/instances" className="csx-ghost-dark">My machines</Link></div>
        </div>
        <div className="csx-gpuhero-stats">
          <div><b>{RECIPES.length}</b><small>open-source models</small></div>
          <div><b>{rentals === null ? "…" : (rentals || []).filter((m) => availabilityOf(m) === "available").length}</b><small>machines free now</small></div>
          <div><b>Hourly</b><small>paid from credits, no subscription</small></div>
        </div>
      </section>

      <ol className="cs-steps">
        <li className="cs-step">
          <h2><b>1</b> Pick an open-source model</h2>
          <div className="cs-recipes">
            {RECIPES.map((x) => { const I = KIND_ICON[x.kind]; return (
              <button type="button" key={x.id} className={t.recipe === x.id ? "cs-recipe on" : "cs-recipe"} aria-pressed={t.recipe === x.id} onClick={() => setT((v) => ({ ...v, recipe: x.id, steps: 0, guidance: null }))}>
                <span className="cs-recipe-top"><I size={16} aria-hidden="true" /> {x.kind}<small>{x.vram}+ GB VRAM</small></span>
                <b>{x.name}</b><span>{x.about}</span>
                <small className="cs-lic"><ShieldCheck size={13} aria-hidden="true" /> {x.licence}</small>
              </button>); })}
          </div>
        </li>

        <li className="cs-step">
          <h2><b>2</b> Make it your template</h2>
          <div className="cs-form">
            <label>Template name<input className="cs-input" value={t.name} onChange={set("name")} maxLength={60} /></label>
            {r.kind !== "Captions" && <label className="cs-wide">{r.kind === "Voice" ? "Narration text" : "Prompt"}<textarea className="cs-input" rows={3} value={t.prompt} onChange={set("prompt")} maxLength={2000} placeholder={r.kind === "Voice" ? "He kept count. Six thousand, two hundred and fourteen times." : "a quiet servant holding an old ledger, night courtyard"} /></label>}
            {(r.kind === "Image" || r.kind === "Video") && <>
              <label>Style<select className="cs-input" value={t.style} onChange={set("style")}>{STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              {r.kind === "Image" && <label>Format<select className="cs-input" value={t.ratio} onChange={set("ratio")}>{RATIOS.map(([x, w, h]) => <option key={x} value={x}>{x} · {w}×{h}</option>)}</select></label>}
              {r.kind === "Image" && <label>Pictures per run<input className="cs-input" type="number" min="1" max="16" value={t.count} onChange={set("count")} /></label>}
              <label>Seed<input className="cs-input" type="number" value={t.seed} onChange={set("seed")} /></label>
              <label>Steps<input className="cs-input" type="number" min="1" max="80" placeholder={String(r.steps)} value={t.steps || ""} onChange={set("steps")} /></label>
              <label>Guidance<input className="cs-input" type="number" step="0.5" min="0" max="20" placeholder={String(r.guidance)} value={t.guidance ?? ""} onChange={set("guidance")} /></label>
              {r.id !== "flux-schnell" && <label className="cs-wide">Avoid (negative prompt)<input className="cs-input" value={t.negative} onChange={set("negative")} placeholder="blurry, extra fingers, watermark, text" /></label>}
            </>}
          </div>
          <div className="cs-code">
            <div className="cs-code-head"><span>Setup script · paste into the machine's terminal</span>
              <button type="button" className="cs-ghost" onClick={copy}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button></div>
            <pre tabIndex={0}>{code}</pre>
          </div>
          <div className="cs-row-end"><button type="button" className="cs-ghost" onClick={keep} data-testid="cs-save-template"><Save size={15} /> {t.id ? "Update template" : "Save template"}</button></div>
          {store.templates.length > 0 && (
            <div className="cs-saved"><span>Your templates</span>
              {store.templates.map((x) => (
                <span key={x.id} className={t.id === x.id ? "cs-pill on" : "cs-pill"}>
                  <button type="button" onClick={() => setT(x)}>{x.name} <small>{recipeById(x.recipe).name}</small></button>
                  <button type="button" aria-label={`Delete ${x.name}`} onClick={() => { setStore(update((s) => ({ ...s, templates: s.templates.filter((y) => y.id !== x.id) }))); if (t.id === x.id) setT((v) => ({ ...v, id: null })); }}><Trash2 size={13} /></button>
                </span>))}
            </div>)}
        </li>

        <li className="cs-step" id="cs-rent">
          <h2><b>3</b> Rent a machine with credits</h2>
          <p className="cs-muted">{r.name} needs about {r.vram} GB of GPU memory. Machines below are live and free right now; ones with too little memory are greyed out. The machine starts with PyTorch and a browser terminal: paste the script, and your files land in <code>~/outputs</code>.</p>
          {!user && <p className="cs-note"><Link to="/login">Sign in</Link> to rent a machine.</p>}
          {rentals === null ? <div className="cs-empty">Checking live machines…</div>
            : fits.length === 0 ? <div className="cs-empty"><Cpu size={22} /><p>No machine is free right now. <Link to="/rentals">See all machines</Link> or check back soon.</p></div>
            : <div className="csx-gpus">
                {fits.map((m) => (
                  <article key={m.id} className={m.ok ? "csx-gpu" : "csx-gpu off"}>
                    <div className="csx-gpu-top"><span className="csx-gpu-power">{vramOf(m) >= 40 ? "High power" : vramOf(m) >= 20 ? "Medium power" : "Low power"}</span><Availability r={m} /></div>
                    <b className="csx-gpu-name">{m.gpu.replace(/^NVIDIA (GeForce )?/, "")}</b>
                    <small>NVIDIA · {m.location || "—"}</small>
                    <div className="csx-gpu-foot"><span><b>{money(m.price)}</b> credits/hour</span><span className="csx-vram">{m.vram}</span></div>
                    <button type="button" className="csx-run" disabled={!m.ok || !user} onClick={() => setLaunch(m)} title={m.ok ? "" : `Needs ${r.vram} GB VRAM`}><Zap size={15} /> {m.ok ? "Run" : "Too small"}</button>
                  </article>))}
              </div>}
        </li>
      </ol>

      {launch && <LaunchPanel rental={launch} onClose={() => setLaunch(null)} onLaunched={launched} />}
    </div>
  );
}
