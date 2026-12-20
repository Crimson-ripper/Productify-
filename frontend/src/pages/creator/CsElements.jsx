import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AtSign, Plus, Users, MapPin, Box, Trash2, X, ImagePlus, Repeat, Flag } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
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

  return (
    <div className="cs csx">
      <SEO title="Elements · Creator Studio · Productify" path="/creator-studio/elements" description="Characters, locations and props you reuse with @ to keep them consistent across every prompt." />
      <header className="csx-pagebar">
        <div><span className="ch-eyebrow"><i aria-hidden="true" /> My elements</span>
          <h1><AtSign size={26} aria-hidden="true" /> Characters, places and props</h1></div>
        <button type="button" className="csx-add" onClick={() => setForm({ kind: tab === "all" ? "character" : tab, name: "", desc: "", img: "" })} data-testid="cs-add-element"><Plus size={17} /> Add new</button>
      </header>
      <div className="cs-otabs" role="tablist">
        {[["all", "All"], ...ELEMENT_KINDS].map(([k, l]) => <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}<b>{k === "all" ? s.elements.length : s.elements.filter((e) => e.kind === k).length}</b></button>)}
      </div>

      {list.length === 0 ? (
        <div className="csx-explain">
          {[[Plus, "Create element", "Add a character, location or prop with a picture and a short description of how it looks."],
            [AtSign, "Add to the prompt", "Type @ in the Studio prompt and pick it. Its description goes into the prompt for you."],
            [Repeat, "Stay consistent", "The same words every time keep faces, outfits and places looking the same from panel to panel."]].map(([I, t, d], i) => (
            <div key={t} className="csx-explain-card" style={{ "--i": i }}><I size={20} /><b>{t}</b><span>{d}</span></div>))}
        </div>
      ) : (
        <div className="csx-els">
          {list.map((e) => { const I = KIND_ICON[e.kind]; return (
            <article key={e.id} className="csx-el">
              <button type="button" className="csx-el-img" onClick={() => setForm(e)} aria-label={`Edit ${e.name}`}>{e.img ? <img src={e.img} alt={e.name} /> : <I size={30} />}</button>
              <div><b>{e.name}</b><code>@{e.tag}</code><p>{e.desc || "No description yet."}</p></div>
              <button type="button" className="cs-icon" aria-label={`Delete ${e.name}`} onClick={() => setS(update((x) => ({ ...x, elements: x.elements.filter((y) => y.id !== e.id) })))}><Trash2 size={15} /></button>
            </article>); })}
        </div>)}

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
