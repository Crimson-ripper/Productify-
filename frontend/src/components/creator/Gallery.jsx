import { useRef, useState } from "react";
import { Heart, PenLine, Upload, Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import MiniEditor from "@/components/creator/MiniEditor";
import { JugnuMessage } from "@/components/console/Jugnu";
import { EXAMPLES, load, update } from "@/lib/creator";

// Your pictures as a manhwa page (2026-12-27): inked panels of different sizes. Filter, panel size, favourites, upload, mini editor.
const FILTERS = [["all", "All"], ["mine", "Yours"], ["fav", "Favourites"], ["examples", "Examples"]];
const SIZES = [["s", "Small"], ["m", "Medium"], ["l", "Large"]];
// Panel shapes on a 6-column page; every pattern fills its rows, so a page never ends in a hole.
const PAGE = { 1: ["w"], 2: ["b", "b"], 3: ["", "", ""], 4: ["b", "b", "b", "b"], 5: ["a", "t", "", "", ""], 6: ["", "", "", "b", "b", "w"], 7: ["a", "t", "", "", "", "b", "b"], 8: ["a", "t", "", "", "", "b", "b", "w"] };
const shapes = (n) => { const out = []; while (n > 0) { const k = Math.min(8, n); out.push(...PAGE[k]); n -= k; } return out; };

export default function Gallery({ store, setStore, limit, toolbar = false, initial = "all" }) {
  const [filter, setFilter] = useState(initial);
  const [size, setSize] = useState("m");
  const [edit, setEdit] = useState(null);
  const fileRef = useRef(null);
  const favs = new Set(store.favs);
  const mine = store.images.map((i) => ({ ...i, mine: true }));
  const every = [...mine, ...EXAMPLES];
  let items = filter === "mine" ? mine : filter === "examples" ? EXAMPLES : filter === "fav" ? every.filter((i) => favs.has(i.id)) : every;
  if (limit) items = items.slice(0, limit);
  const shape = shapes(items.length);

  const fav = (id) => setStore(update((s) => ({ ...s, favs: s.favs.includes(id) ? s.favs.filter((x) => x !== id) : [id, ...s.favs] })));
  const del = (id) => setStore(update((s) => ({ ...s, images: s.images.filter((x) => x.id !== id), favs: s.favs.filter((x) => x !== id) })));
  const upload = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (!f.type.startsWith("image/")) return toast.error("Pick an image file.");
    setEdit({ id: "upload", src: URL.createObjectURL(f), title: f.name }); e.target.value = "";
  };

  return (
    <>
      {toolbar && (
        <div className="cw-tools">
          <span className="cg-seg" role="group" aria-label="Show">{FILTERS.map(([k, l]) => <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}{k === "mine" ? ` ${mine.length}` : k === "fav" ? ` ${every.filter((i) => favs.has(i.id)).length}` : ""}</button>)}</span>
          <span className="cg-seg" role="group" aria-label="Panel size">{SIZES.map(([k, l]) => <button type="button" key={k} aria-pressed={size === k} onClick={() => setSize(k)}>{l}</button>)}</span>
          <button type="button" className="cg-btn" onClick={() => fileRef.current?.click()}><Upload size={15} aria-hidden="true" /> Upload image</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={upload} />
        </div>)}
      {items.length === 0
        ? <section className="cg-card"><JugnuMessage kind={filter === "fav" ? "sleep" : "draw"} title={filter === "fav" ? "No favourites yet" : "Nothing here yet"}>{filter === "fav" ? "Press the heart on a picture to keep it here." : "Open a picture, change it in the mini editor and save it."}</JugnuMessage></section>
        : <div className={`cw-page z-${size}`}>
            {items.map((it, i) => (
              <figure key={it.id} className={`cw-pn ${shape[i]}`}>
                <button type="button" className="im" onClick={() => setEdit(it)} aria-label={`Edit ${it.title}`}><img src={it.src} alt={it.title} loading="lazy" /></button>
                <span className="ex">{it.example ? "Example" : "Yours"}</span>
                <div className="ac">
                  {it.mine && <button type="button" className="x" onClick={() => del(it.id)} aria-label={`Delete ${it.title}`}><Trash2 size={16} /></button>}
                  {it.mine && <a className="x" href={it.src} download={`${it.title}.jpg`} aria-label={`Download ${it.title}`}><Download size={16} /></a>}
                  <button type="button" className="x" onClick={() => setEdit(it)} aria-label={`Edit ${it.title}`}><PenLine size={16} /></button>
                  <button type="button" onClick={() => fav(it.id)} aria-pressed={favs.has(it.id)} aria-label={favs.has(it.id) ? "Remove from favourites" : "Add to favourites"} className={favs.has(it.id) ? "on" : ""}><Heart size={16} /></button>
                </div>
              </figure>))}
          </div>}
      {edit && <MiniEditor item={edit} onClose={() => setEdit(null)} onSaved={() => setStore(load())} />}
    </>
  );
}
