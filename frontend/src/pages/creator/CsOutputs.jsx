import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Images, Lightbulb, LayoutTemplate, Server, Trash2, ArrowRight } from "lucide-react";
import SEO from "@/components/SEO";
import Gallery from "@/components/creator/Gallery";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { load, update, recipeById, STYLES } from "@/lib/creator";

// Creator Studio My generations (/creator-studio/generations, and /favourites): everything in order, newest first, by type.
// Edits, ideas and templates are kept in this browser; Lab machines come from /instances.
const when = (iso) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const TABS = [["images", "Images", Images], ["ideas", "Prompts & ideas", Lightbulb], ["templates", "Templates", LayoutTemplate], ["machines", "Lab machines", Server]];
const PILL = { running: "run", paused: "wait", terminated: "off", failed: "bad" };

export default function CsOutputs({ initial = "all" }) {
  const { user } = useAuth();
  const [s, setS] = useState(load);
  const [tab, setTab] = useState("images");
  const [inst, setInst] = useState({});
  const del = (k, id) => setS(update((x) => ({ ...x, [k]: x[k].filter((y) => y.id !== id) })));

  useEffect(() => {
    if (!user || !s.machines.length) return;
    api.get("/instances").then((r) => setInst(Object.fromEntries((r.data || []).map((i) => [i.id, i])))).catch(() => {});
  }, [user, s.machines.length]);

  const count = { images: s.images.length, ideas: s.ideas.length, templates: s.templates.length, machines: s.machines.length };

  return (
    <div className="cs csx">
      <SEO title="My generations · Creator Studio · Productify" path="/creator-studio/generations" description="Your Creator Studio images, prompts, templates and Lab machines, in order." />
      <header className="cs-page-head">
        <span className="ch-eyebrow"><i aria-hidden="true" /> {initial === "fav" ? "Favourites" : "My generations"}</span>
        <h1><Images size={26} aria-hidden="true" /> {initial === "fav" ? "Your favourites" : "Everything you made, in order"}</h1>
        <p>Newest first. Edits, ideas and templates are kept in this browser; files you make on a Lab machine stay in its <code>~/outputs</code> folder until you stop it, so download them first.</p>
      </header>

      <div className="cs-otabs" role="tablist">
        {TABS.map(([k, l, I]) => <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><I size={16} /> {l}<b>{count[k]}</b></button>)}
      </div>

      {tab === "images" && <Gallery store={s} setStore={setS} toolbar initial={initial} />}

      {tab === "ideas" && (s.ideas.length === 0
        ? <Empty text="No saved ideas or prompts yet. Write one in the Studio and press Save." />
        : <ul className="cs-list">{s.ideas.map((x) => (
            <li key={x.id}><span className={`cs-kind ${x.kind}`}>{x.kind}</span>
              <p>{x.text}<small>{STYLES.find((y) => y.id === x.style)?.name} · {x.ratio} · {when(x.at)}</small></p>
              <Link className="cs-ghost" to="/creator-studio/lab" state={{ prompt: x.text, style: x.style, ratio: x.ratio }}>Run in Lab <ArrowRight size={14} /></Link>
              <button type="button" className="cs-icon" aria-label="Delete" onClick={() => del("ideas", x.id)}><Trash2 size={15} /></button></li>))}</ul>)}

      {tab === "templates" && (s.templates.length === 0
        ? <Empty text="No templates yet. Build one in the Lab." link="/creator-studio/lab" />
        : <ul className="cs-list">{s.templates.map((x) => (
            <li key={x.id}><span className="cs-kind tpl">{recipeById(x.recipe).kind}</span>
              <p><b>{x.name}</b> · {recipeById(x.recipe).name}<small>{x.prompt ? `“${x.prompt.slice(0, 90)}”` : "No prompt"} · {when(x.at)}</small></p>
              <Link className="cs-ghost" to="/creator-studio/lab" state={{ prompt: x.prompt, style: x.style, ratio: x.ratio }}>Open in Lab <ArrowRight size={14} /></Link>
              <button type="button" className="cs-icon" aria-label="Delete" onClick={() => del("templates", x.id)}><Trash2 size={15} /></button></li>))}</ul>)}

      {tab === "machines" && (s.machines.length === 0
        ? <Empty text="No Lab machines yet. Rent one from the Lab to run a template." link="/creator-studio/lab" />
        : <ul className="cs-list">{s.machines.map((m) => { const i = inst[m.id]; return (
            <li key={m.id}><span className={`ch-pill ${PILL[i?.status] || "off"}`}>{i?.status || "—"}</span>
              <p><b>{m.template}</b> · {m.recipe}<small>{i?.gpu || ""} {when(m.at)}</small></p>
              <Link className="cs-ghost" to={`/instances/${m.id}`}>Open terminal <ArrowRight size={14} /></Link>
              <button type="button" className="cs-icon" aria-label="Remove from list" onClick={() => del("machines", m.id)}><Trash2 size={15} /></button></li>); })}</ul>)}

    </div>
  );
}

function Empty({ text, link }) {
  return <div className="cs-empty"><Images size={22} /><p>{text}</p>{link && <Link to={link} className="cs-ghost">Go to the Lab <ArrowRight size={14} /></Link>}</div>;
}
