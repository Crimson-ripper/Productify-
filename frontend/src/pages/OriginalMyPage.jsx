import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import { JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { COLORS, CreatorTop, PATTERNS } from "@/components/originals/Bits";
import { api, getErrorMessage } from "@/lib/api";
import { GZ_NAME } from "@/lib/site";
import { putFile } from "@/pages/OriginalsStudio";

// A developer edits their creator page here. Every version they send waits for an admin (see OriginalApprovals).
const fileName = (key) => (key ? key.split("/").pop() : null);

export default function OriginalMyPage() {
  const [d, setD] = useState(undefined);
  const [f, setF] = useState(null);
  const [local, setLocal] = useState({});   // pictures chosen now: shown from this computer until the page is saved
  const [busy, setBusy] = useState("");
  const input = useRef(null);
  const kind = useRef("banner");
  const take = useCallback((data) => { setD(data); if (data.page) { const e = data.page.edit; setF({ ...e, links: [e.links?.[0] || "", e.links?.[1] || ""] }); } }, []);
  const load = useCallback(() => { setD(undefined); api.get("/originals/studio/page").then((r) => take(r.data), () => setD(null)); }, [take]);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const choose = (k) => { kind.current = k; input.current.click(); };
  const picked = async (e) => {
    const file = e.target.files[0], k = kind.current;
    e.target.value = "";
    if (!file) return;
    setBusy(k);
    try {
      const up = (await api.post("/originals/studio/page/upload", { size: file.size, content_type: file.type })).data;
      await putFile(up.upload_url, file, up.content_type, () => {});
      setLocal((l) => ({ ...l, [k]: URL.createObjectURL(file) }));
      setF((x) => ({ ...x, [`${k}_key`]: up.key, ...(k === "banner" ? { banner: "picture" } : {}) }));
    } catch (err) {
      toast.error(getErrorMessage(err, err.message || "Couldn't upload the picture"));
    } finally {
      setBusy("");
    }
  };
  const send = async (e) => {
    e.preventDefault();
    setBusy("send");
    try {
      take((await api.put("/originals/studio/page", { ...f, name: f.name.trim(), pin: f.pin || null })).data);
      toast.success("Sent for approval");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't send it"));
    } finally {
      setBusy("");
    }
  };
  const withdraw = async () => {
    try { setD((await api.post("/originals/studio/page/withdraw")).data); } catch (err) { toast.error(getErrorMessage(err, "Couldn't take it back")); }
  };

  let body;
  if (d === undefined) body = <JugnuLoading>Jugnu is fetching your page…</JugnuLoading>;
  else if (d === null) body = <section className="cg-card"><JugnuMessage kind="error" title="Couldn't load your page" action={<button type="button" className="cg-btn" onClick={load}>Try again</button>}>Nothing was lost or changed.</JugnuMessage></section>;
  else if (!d.page) body = <section className="cg-card"><JugnuMessage kind="draw" title="Add a game first" action={<Link className="cg-btn go" to="/originals/studio"><Upload size={15} aria-hidden="true" /> Upload your game</Link>}>Your creator page shows the games you upload, so it starts with your first one.</JugnuMessage></section>;
  else {
    const games = d.public.games, covers = games.filter((g) => g.cover), status = d.page.pending_status;
    const own = f.banner === "picture";
    const look = { ...d.public, ...f, links: f.links.map((l) => l.trim()).filter(Boolean), avatar: fileName(f.avatar_key), avatarUrl: local.avatar,
      banner_image: own ? fileName(f.banner_key) : null, bannerUrl: own ? local.banner : null };
    body = (
      <>
        {status === "waiting" && <div className="og-note"><div><b>Your changes are waiting for approval.</b><br />{d.page.live ? "Players keep seeing your current page until they are approved." : "We check them before players see your page."}</div><button type="button" className="cg-btn sm" onClick={withdraw}>Take it back</button></div>}
        {status === "returned" && <div className="og-note" role="status"><div><b>Sent back with a note:</b> {d.page.review_notes}</div></div>}
        {status === "draft" && <div className="og-note"><div>This version isn't sent. Players see your current page.</div></div>}
        {!d.page.live && <div className="og-note"><div>Your page appears on Originals once your first game is live.</div></div>}
        <div className="og-ed">
          <form id="og-page" className="cg-card" onSubmit={send}>
            <label>Name<input className="cw-in" value={f.name} onChange={set("name")} required minLength={2} maxLength={40} /></label>
            <label>Short bio<textarea className="cw-in" value={f.bio} onChange={set("bio")} maxLength={180} /><span className="og-hint">{f.bio.length} of 180 letters</span></label>
            {["Website", "Another link"].map((l, i) => <label key={l}>{l}<input className="cw-in" value={f.links[i]} inputMode="url" maxLength={200} placeholder="example.com" onChange={(e) => setF((x) => ({ ...x, links: x.links.map((v, j) => (j === i ? e.target.value : v)) }))} /></label>)}
            <label>Banner<select className="cw-in" value={f.banner} onChange={set("banner")}>
              {covers.length > 0 && <optgroup label="From your games">{covers.map((g) => <option key={g.id} value={`game:${g.id}`}>{g.title}</option>)}</optgroup>}
              <optgroup label="Patterns">{PATTERNS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>
              {f.banner_key && <option value="picture">Your own picture</option>}</select></label>
            <div className="cw-tools">
              <button type="button" className="cg-btn sm" disabled={!!busy} onClick={() => choose("banner")}><Upload size={14} aria-hidden="true" /> {busy === "banner" ? "Uploading…" : "Use my own banner"}</button>
              <button type="button" className="cg-btn sm" disabled={!!busy} onClick={() => choose("avatar")}><Upload size={14} aria-hidden="true" /> {busy === "avatar" ? "Uploading…" : "Change picture"}</button>
              {f.avatar_key && <button type="button" className="cg-btn sm" disabled={!!busy} onClick={() => { setLocal((l) => ({ ...l, avatar: null })); setF((x) => ({ ...x, avatar_key: null })); }}>Remove picture</button>}
            </div>
            <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={picked} />
            <span className="og-hint">JPG, PNG or WebP, up to 8 MB. Use only pictures you have the rights to.</span>
            <fieldset><legend>Colour</legend><div className="og-sw">{COLORS.map(([c, l]) => <button key={c} type="button" aria-label={l} aria-pressed={f.color === c} style={{ background: c }} onClick={() => setF((x) => ({ ...x, color: c }))} />)}</div><span className="og-hint">Used behind your picture, your pick and the patterns.</span></fieldset>
            {games.length > 0 && <label>Your pick, shown first<select className="cw-in" value={f.pin || ""} onChange={set("pin")}><option value="">None</option>{games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select></label>}
          </form>
          <div className="og-stack og-stick"><h2>Preview</h2><CreatorTop c={look} as="h3" preview hint /></div>
        </div>
      </>
    );
  }
  return (
    <>
      <SEO title={`My creator page — ${GZ_NAME}`} path="/originals/my-page" description="Edit your creator page on Gamezone Originals." />
      <div className="cg og">
        <div className="cg-head"><h1>My creator page</h1>
          {d?.page && <>{d.page.live && <Link className="cg-btn" to={`/originals/creators/${d.page.slug}`}>See my live page</Link>}
            <button type="submit" form="og-page" className="cg-btn go" disabled={!!busy}>{busy === "send" ? "Sending…" : d.page.pending_status === "waiting" ? "Send the new version" : "Send for approval"}</button></>}</div>
        {body}
      </div>
    </>
  );
}
