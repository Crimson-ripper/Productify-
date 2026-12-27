import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Users, MapPin, Box, Trash2, X, ImagePlus, Flag } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import { JugnuMessage } from "@/components/console/Jugnu";
import { ELEMENT_KINDS, load, update, uid, tagOf } from "@/lib/creator";

// Elements (/creator-studio/elements), Higgsfield "My elements" pattern: characters, locations and props
// you describe once and reuse with @name, so the same face or place comes back in every prompt.
const KIND_ICON = { character: Users, location: MapPin, prop: Box, faction: Flag };

function shrink(file) {
  return new Promise((res, rej) => {
    const img = new Image(); img.onload = () => {
      const k = Math.min(1, 360 / Math.max(img.width, img.height)); const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL("image/jpeg", 0.8)); URL.revokeObjectURL(img.src);
    }; img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

export default function CsElements() {
  const [s, setS] = useState(load);
  const [tab, setTab] = useState("all");
  const [form, setForm] = useState(null);
  const fileRef = useRef(null);
  const list = s.elements.filter((e) => tab === "all" || e.kind === tab);

  const saveEl = () => {
    if (!form.name.trim()) return toast.error("Give it a name.");
    const doc = { ...form, name: form.name.trim(), tag: tagOf(form.name), id: form.id || uid(), at: new Date().toISOString() };
    if (s.elements.some((e) => e.tag === doc.tag && e.id !== doc.id)) return toast.error(`@${doc.tag} is already taken.`);
    setS(update((x) => ({ ...x, elements: [doc, ...x.elements.filter((e) => e.id !== doc.id)] })));
    setForm(null); toast.success(`Saved. Type @${doc.tag} in a prompt to use it.`);
  };
  const pickImg = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    try { const img = await shrink(f); setForm((x) => ({ ...x, img })); } catch { toast.error("Couldn't read that image."); }
  };

  const add = () => setForm({ kind: tab === "all" ? "character" : tab, name: "", desc: "", img: "" });

  return (
    <div className="cg">
      <SEO title="Elements · Creator Studio · Productify" path="/creator-studio/elements" description="Characters, locations and props you reuse with @ to keep them consistent across every prompt." />
      <div className="cg-head"><h1>My elements</h1>
        <span className="cg-seg" role="group" aria-label="Kind">{[["all", "All"], ...ELEMENT_KINDS].map(([k, l]) => { const n = k === "all" ? s.elements.length : s.elements.filter((e) => e.kind === k).length; return <button type="button" key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{n ? ` ${n}` : ""}</button>; })}</span>
        <button type="button" className="cg-btn go" onClick={add} data-testid="cs-add-element"><Plus size={16} aria-hidden="true" /> New element</button></div>
      <p className="cw-lead">Describe a character, place or prop once, then use it in any prompt with <b className="cw-tag">@name</b> so it looks the same every time.</p>

      {list.length === 0
        ? <section className="cg-card"><JugnuMessage kind="draw" title={s.elements.length ? "None of this kind yet" : "No elements yet"} action={<button type="button" className="cg-btn go" onClick={add}><Plus size={16} aria-hidden="true" /> New element</button>}>Add your main character first. One picture and one sentence are enough.</JugnuMessage></section>
        : <div className="cw-cards">{list.map((e) => { const I = KIND_ICON[e.kind] || Users; return (
            <article key={e.id} className="cg-card cw-el">
              <button type="button" className="im" onClick={() => setForm(e)} aria-label={`Edit ${e.name}`}>{e.img ? <img src={e.img} alt={e.name} /> : <I size={30} aria-hidden="true" />}</button>
              <div><b>{e.name}</b><code>@{e.tag}</code><p>{e.desc || "No description yet."}</p>
                <div className="cg-acts"><button type="button" className="cg-btn sm" onClick={() => setForm(e)}>Edit</button><button type="button" className="cg-btn sm cw-sq" aria-label={`Delete ${e.name}`} onClick={() => setS(update((x) => ({ ...x, elements: x.elements.filter((y) => y.id !== e.id) })))}><Trash2 size={15} /></button></div></div>
            </article>); })}</div>}

      {form && createPortal(
        <div className="cx-light cs-ed-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) setForm(null); }}>
          <section className="cs-ed csx-elform" role="dialog" aria-modal="true" aria-label="Element">
            <header className="cs-ed-head"><div><small>{form.id ? "Edit element" : "New element"}</small><h2>{form.name || "Untitled"}</h2></div>
              <button type="button" className="lp-x" onClick={() => setForm(null)} aria-label="Close"><X size={20} /></button></header>
            <div className="csx-elform-body">
              <button type="button" className="csx-el-drop" onClick={() => fileRef.current?.click()}>{form.img ? <img src={form.img} alt="" /> : <><ImagePlus size={26} /><span>Add a reference picture</span></>}</button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickImg} />
              <div className="csx-elform-fields">
                <div className="cs-chips">{ELEMENT_KINDS.map(([k, l]) => <button type="button" key={k} className={form.kind === k ? "cs-chip on" : "cs-chip"} aria-pressed={form.kind === k} onClick={() => setForm((x) => ({ ...x, kind: k }))}>{l.replace(/s$/, "")}</button>)}</div>
                <label>Name<input className="cs-input" value={form.name} maxLength={40} onChange={(e) => setForm((x) => ({ ...x, name: e.target.value }))} placeholder="Kael" /></label>
                {form.name.trim() && <small className="csx-tagnote">Use it as <code>@{tagOf(form.name)}</code></small>}
                <label>How it looks<textarea className="cs-input" rows={4} maxLength={400} value={form.desc} onChange={(e) => setForm((x) => ({ ...x, desc: e.target.value }))} placeholder="young man, long black hair, gold glowing eyes, scar over left eyebrow, grey servant coat" /></label>
              </div>
            </div>
            <footer className="cs-ed-foot"><span /><button type="button" className="cs-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button type="button" className="primary-button" onClick={saveEl}>Save element</button></footer>
          </section>
        </div>, document.body)}
    </div>
  );
}
