import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";
import SEO from "@/components/SEO";
import Gallery from "@/components/creator/Gallery";
import { JugnuMessage } from "@/components/console/Jugnu";
import { StatusDot } from "@/components/console/InstanceTable";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { load, update, recipeById, STYLES } from "@/lib/creator";

// Creator Studio My generations (/creator-studio/generations, and /favourites): everything in order, newest first, by type.
// Edits, ideas and templates are kept in this browser; Lab machines come from /instances.
const when = (iso) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const TABS = [["images", "Pictures"], ["ideas", "Prompts"], ["templates", "Templates"], ["machines", "Lab machines"]];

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
    <div className="cg">
      <SEO title="My generations · Creator Studio · Productify" path="/creator-studio/generations" description="Your Creator Studio images, prompts, templates and Lab machines, in order." />
      <div className="cg-head"><h1>{initial === "fav" ? "My favourites" : "My generations"}</h1>
        {initial !== "fav" && <span className="cg-seg" role="group" aria-label="Type">{TABS.map(([k, l]) => <button type="button" key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{count[k] ? ` ${count[k]}` : ""}</button>)}</span>}</div>
      <p className="cw-lead">Kept in this browser, newest first. Files you make on a Lab machine stay in its <code>~/outputs</code> folder until you stop it, so download them first.</p>

      {tab === "images" && <Gallery key={initial} store={s} setStore={setS} toolbar={initial !== "fav"} initial={initial} />}
      {tab === "ideas" && <List rows={s.ideas} kind="draw" title="No saved prompts yet" text="Write one in the studio and press Save prompt." to="/creator-studio" go="Write a prompt"
        row={(x) => <><div><b>{x.text}</b><small>{[STYLES.find((y) => y.id === x.style)?.name, x.ratio, when(x.at)].filter(Boolean).join(", ")}</small></div><Link className="cg-btn sm" to="/creator-studio/lab" state={{ prompt: x.text, style: "none", ratio: x.ratio }}>Run in Lab</Link></>} del={(id) => del("ideas", id)} />}
      {tab === "templates" && <List rows={s.templates} kind="sleep" title="No templates yet" text="Save a template in the Lab to reuse it later." to="/creator-studio/lab" go="Open the Lab"
        row={(x) => <><div><b>{x.name}</b><small>{recipeById(x.recipe).name}, {when(x.at)}{x.prompt ? `. ${x.prompt.slice(0, 90)}` : ""}</small></div><Link className="cg-btn sm" to="/creator-studio/lab" state={{ prompt: x.prompt, style: x.style, ratio: x.ratio, recipe: x.recipe }}>Open in Lab</Link></>} del={(id) => del("templates", id)} />}
      {tab === "machines" && <List rows={s.machines} kind="sleep" title="No Lab machines yet" text="Machines you rent in the Lab are listed here." to="/creator-studio/lab" go="Open the Lab"
        row={(m) => { const i = inst[m.id]; return <><div><b>{m.template}</b><small>{[m.recipe, i?.gpu, when(m.at)].filter(Boolean).join(", ")}</small></div>{i && <StatusDot status={i.status} />}<Link className="cg-btn sm" to={`/instances/${m.id}`}>Open</Link></>; }} del={(id) => del("machines", id)} />}
    </div>
  );
}

function List({ rows, row, del, kind, title, text, to, go }) {
  return <section className="cg-card">{!rows.length ? <JugnuMessage kind={kind} title={title} action={<Link className="cg-btn go" to={to}>{go}</Link>}>{text}</JugnuMessage>
    : <ul className="cw-list">{rows.map((x) => <li key={x.id}>{row(x)}<button type="button" className="cg-btn sm cw-sq" aria-label="Remove from this list" onClick={() => del(x.id)}><Trash2 size={15} /></button></li>)}</ul>}</section>;
}
