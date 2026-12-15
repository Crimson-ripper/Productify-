import { useRef, useState } from "react";
import { Heart, PenLine, Upload, SlidersHorizontal, LayoutGrid, Download, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import MiniEditor from "@/components/creator/MiniEditor";
import { EXAMPLES, load, update } from "@/lib/creator";

// Masonry gallery (Higgsfield "My generations" pattern): Filter, View size, favourites, upload, mini editor.
const FILTERS = [["all", "All"], ["mine", "Yours"], ["fav", "Favourites"], ["examples", "Examples"]];
const SIZES = [["s", "Small"], ["m", "Medium"], ["l", "Large"]];

export default function Gallery({ store, setStore, limit, toolbar = false, initial = "all" }) {
  const [filter, setFilter] = useState(initial);
  const [size, setSize] = useState("m");
  const [edit, setEdit] = useState(null);
  const fileRef = useRef(null);
  const favs = new Set(store.favs);
  const mine = store.images.map((i) => ({ ...i, mine: true }));
  let items = filter === "mine" ? mine : filter === "examples" ? EXAMPLES : [...mine, ...EXAMPLES];
  if (filter === "fav") items = [...mine, ...EXAMPLES].filter((i) => favs.has(i.id));
  if (limit) items = items.slice(0, limit);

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
        <div className="csx-bar">
          <div className="cs-chips"><SlidersHorizontal size={15} aria-hidden="true" />
            {FILTERS.map(([k, l]) => <button type="button" key={k} className={filter === k ? "cs-chip on" : "cs-chip"} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}{k === "mine" ? ` (${mine.length})` : k === "fav" ? ` (${store.favs.length})` : ""}</button>)}
          </div>
          <div className="cs-chips"><LayoutGrid size={15} aria-hidden="true" />
            {SIZES.map(([k, l]) => <button type="button" key={k} className={size === k ? "cs-chip on" : "cs-chip"} aria-pressed={size === k} onClick={() => setSize(k)}>{l}</button>)}
            <button type="button" className="cs-chip cs-chip-ink" onClick={() => fileRef.current?.click()}><Upload size={14} /> Upload image</button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={upload} />
          </div>
        </div>)}
      {items.length === 0
        ? <div className="cs-empty"><Wand2 size={22} /><p>{filter === "fav" ? "No favourites yet. Tap the heart on any picture." : "Nothing here yet. Open a picture, tweak it in the mini editor and save it."}</p></div>
        : <div className={`csx-masonry z-${size}`}>
            {items.map((it, i) => (
              <figure key={it.id} className="csx-tile" style={{ "--i": i }}>
                <button type="button" className="csx-tile-img" onClick={() => setEdit(it)} aria-label={`Edit ${it.title}`}><img src={it.src} alt={it.title} loading="lazy" /></button>
                <span className={it.example ? "csx-badge" : "csx-badge mine"}>{it.example ? "Example" : "Yours"}</span>
                <div className="csx-tile-acts">
                  <button type="button" onClick={() => fav(it.id)} aria-pressed={favs.has(it.id)} aria-label={favs.has(it.id) ? "Remove from favourites" : "Add to favourites"} className={favs.has(it.id) ? "on" : ""}><Heart size={15} /></button>
                  <button type="button" onClick={() => setEdit(it)} aria-label="Edit"><PenLine size={15} /></button>
                  {it.mine && <a href={it.src} download={`${it.title}.jpg`} aria-label="Download"><Download size={15} /></a>}
                  {it.mine && <button type="button" onClick={() => del(it.id)} aria-label="Delete"><Trash2 size={15} /></button>}
                </div>
              </figure>))}
          </div>}
      {edit && <MiniEditor item={edit} onClose={() => setEdit(null)} onSaved={() => setStore(load())} />}
    </>
  );
}
