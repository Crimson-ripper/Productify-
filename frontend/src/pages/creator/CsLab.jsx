import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Check, Copy, Trash2 } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import LaunchPanel from "@/components/LaunchPanel";
import { availabilityOf } from "@/components/Availability";
import GpuChip from "@/components/console/GpuChip";
import { JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { shortGpu } from "@/lib/gpu";
import { api, money } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { RECIPES, STYLES, RATIOS, recipeById, script, load, update, uid } from "@/lib/creator";

// Creator Studio Lab (/creator-studio/lab): 1) pick an open-source recipe, 2) shape it into your own
// template, 3) rent a machine with credits (same /instances/deploy flow, PyTorch environment) and paste
// the setup script into its browser terminal. Machines shown come from live inventory only.
const vramOf = (r) => parseInt(String(r.vram || "").replace(/[^0-9]/g, ""), 10) || 0;

export default function CsLab() {
  const { state } = useLocation();
  const { user } = useAuth();
  const [store, setStore] = useState(load);
  const [t, setT] = useState(() => ({ id: null, name: "My manhwa panels", recipe: state?.recipe || "flux-schnell", style: state?.style || "manhwa",
    ratio: state?.ratio || "4:5", prompt: state?.prompt || "", negative: "", count: 4, seed: 7, steps: 0, guidance: null }));
  const [rentals, setRentals] = useState(null);
  const [failed, setFailed] = useState(false);
  const [launch, setLaunch] = useState(null);
  const [copied, setCopied] = useState(false);
  const r = recipeById(t.recipe);
  const set = (k) => (e) => setT((x) => ({ ...x, [k]: e.target.value }));

  const loadRentals = useCallback(() => { setFailed(false); api.get("/rentals").then((res) => setRentals(Array.isArray(res.data) ? res.data : [])).catch(() => setFailed(true)); }, []);
  useEffect(() => { loadRentals(); }, [loadRentals]);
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
    <div className="cg">
      <SEO title="Lab — build a template and rent a GPU · Creator Studio · Productify" path="/creator-studio/lab"
           description="Pick an open-source image, video, voice or caption model, shape it into your own template and run it on a GPU you rent with credits." />
      <div className="cg-head"><h1>Lab</h1><span className="cg-tag hi">Closed beta</span><Link to="/instances" className="cg-btn">My machines</Link></div>
      <p className="cw-lead">Pick an open-source model, make it yours, and run it on a live machine paid from your credits. Every model here allows commercial use of what you make.</p>

      <section className="cg-card" aria-labelledby="lab-1">
        <div className="cg-ch"><h2 id="lab-1"><i className="cw-num">1</i> Pick an open-source model</h2></div>
        <div className="cw-mods">{RECIPES.map((x) => (
          <button type="button" key={x.id} aria-pressed={t.recipe === x.id} onClick={() => setT((v) => ({ ...v, recipe: x.id, steps: 0, guidance: null }))}>
            <i className={x.kind}>{x.kind}</i><b>{x.name}</b><span>{x.about}</span><span>{x.vram} GB or more, {x.licence}</span></button>))}</div>
      </section>

      <section className="cg-card" aria-labelledby="lab-2">
        <div className="cg-ch"><h2 id="lab-2"><i className="cw-num">2</i> Shape your template</h2><button type="button" className="cg-btn sm" onClick={keep} data-testid="cs-save-template">{t.id ? "Update template" : "Save template"}</button></div>
        <div className="cg-pad cw-stack">
          <div className="cw-form">
            <label>Template name<input className="cw-in" value={t.name} onChange={set("name")} maxLength={60} /></label>
            {r.kind !== "Captions" && <label className="w">{r.kind === "Voice" ? "Narration text" : "Prompt"}<textarea className="cw-in" rows={3} value={t.prompt} onChange={set("prompt")} maxLength={2000} placeholder={r.kind === "Voice" ? "He kept count. Six thousand, two hundred and fourteen times." : "a quiet servant holding an old ledger, night courtyard"} /></label>}
            {(r.kind === "Image" || r.kind === "Video") && <>
              <label>Style<select className="cw-in" value={t.style} onChange={set("style")}>{STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              {r.kind === "Image" && <label>Format<select className="cw-in" value={t.ratio} onChange={set("ratio")}>{RATIOS.map(([x, w, h]) => <option key={x} value={x}>{x} · {w}×{h}</option>)}</select></label>}
              {r.kind === "Image" && <label>Pictures per run<input className="cw-in" type="number" min="1" max="16" value={t.count} onChange={set("count")} /></label>}
              <label>Seed<input className="cw-in" type="number" value={t.seed} onChange={set("seed")} /></label>
              <label>Steps<input className="cw-in" type="number" min="1" max="80" placeholder={String(r.steps)} value={t.steps || ""} onChange={set("steps")} /></label>
              <label>Guidance<input className="cw-in" type="number" step="0.5" min="0" max="20" placeholder={String(r.guidance)} value={t.guidance ?? ""} onChange={set("guidance")} /></label>
              {r.id !== "flux-schnell" && <label className="w">Avoid (negative prompt)<input className="cw-in" value={t.negative} onChange={set("negative")} placeholder="blurry, extra fingers, watermark, text" /></label>}
            </>}
          </div>
          {store.templates.length > 0 && <div className="cw-saved"><span>Your templates</span>{store.templates.map((x) => (
            <span key={x.id} className={t.id === x.id ? "on" : ""}><button type="button" onClick={() => setT(x)}>{x.name}</button>
              <button type="button" aria-label={`Delete ${x.name}`} onClick={() => { setStore(update((s) => ({ ...s, templates: s.templates.filter((y) => y.id !== x.id) }))); if (t.id === x.id) setT((v) => ({ ...v, id: null })); }}><Trash2 size={14} /></button></span>))}</div>}
          <div className="cw-code"><div><b>Setup script</b><span>Paste it into the machine's terminal</span><button type="button" className="cg-btn sm" onClick={copy}>{copied ? <><Check size={14} aria-hidden="true" /> Copied</> : <><Copy size={14} aria-hidden="true" /> Copy</>}</button></div><pre tabIndex={0}>{code}</pre></div>
        </div>
      </section>

      <section className="cg-card" id="cs-rent" aria-labelledby="lab-3">
        <div className="cg-ch"><h2 id="lab-3"><i className="cw-num">3</i> Rent a machine</h2><span>{r.name} needs about {r.vram} GB</span></div>
        {failed ? <JugnuMessage kind="error" title="Couldn't load the machines" action={<button type="button" className="cg-btn" onClick={loadRentals}>Try again</button>}>This page lost its connection. Your template is safe.</JugnuMessage>
          : rentals === null ? <div className="cg-pad"><JugnuLoading>Jugnu is looking for machines…</JugnuLoading></div>
            : fits.length === 0 ? <JugnuMessage kind="sleep" title="No machine is free right now" action={<Link className="cg-btn" to="/rentals">See all machines</Link>}>Check back soon. Your template stays here.</JugnuMessage>
              : <table className="cg-t cw-gpus"><thead><tr><th>GPU</th><th className="r">Memory</th><th>Place</th><th className="r">Price an hour</th><th><span className="jsr">Run</span></th></tr></thead><tbody>{fits.map((m) => (
                  <tr key={m.id} className={m.ok ? "" : "dim"}><td><span className="cg-name"><GpuChip gpu={m.gpu} vram={m.vram} /><b>{shortGpu(m.gpu)}</b></span></td><td className="r cg-n">{m.vram}</td><td>{m.location || "–"}</td><td className="r cg-n">{money(m.price)}</td>
                    <td className="r act">{user ? <button type="button" className={m.ok ? "cg-btn sm go" : "cg-btn sm"} disabled={!m.ok} onClick={() => setLaunch(m)}>{m.ok ? "Run" : "Too small"}</button> : <Link className="cg-btn sm" to="/login">Sign in to run</Link>}</td></tr>))}</tbody></table>}
        <p className="cg-pad">The machine starts with PyTorch and a browser terminal. Paste the script, and your files land in <code>~/outputs</code>.</p>
      </section>

      {launch && <LaunchPanel rental={launch} onClose={() => setLaunch(null)} onLaunched={launched} />}
    </div>
  );
}
