import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Upload, Trash2, Send, Gift, Coins, ShieldCheck } from "lucide-react";
import SEO from "@/components/SEO";
import { api, money, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { GZ_NAME } from "@/lib/site";
import { toast } from "sonner";
import { originalMedia } from "@/pages/Originals";

// Developers upload and manage their Gamezone Originals here; admins also review the queue.
const STATUS = {
  draft: "Draft: not submitted",
  pending_review: "In review",
  approved: "Live",
  rejected: "Changes needed",
  removed: "Removed by Productify",
};
const gb = (n) => `${(n / 1024 ** 3).toFixed(2)} GB`;

function putFile(url, file, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((100 * e.loaded) / e.total));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed: check your connection and try again"));
    xhr.send(file);
  });
}

function DetailsForm({ game, onSaved, submitLabel }) {
  const [f, setF] = useState({
    title: game?.title || "", tagline: game?.tagline || "", genre: game?.genre || "",
    tags: (game?.tags || []).join(", "), description: game?.description || "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean) };
      const r = game ? await api.put(`/originals/${game.id}`, body) : await api.post("/originals", body);
      onSaved(r.data.game);
      toast.success(game ? "Saved" : "Game created. Now upload its build and cover.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="gzo-form" onSubmit={save}>
      <label>Title<input value={f.title} onChange={set("title")} required minLength={2} maxLength={60} /></label>
      <label>One-line pitch<input value={f.tagline} onChange={set("tagline")} maxLength={120} placeholder="A cosy puzzle game about growing stars" /></label>
      <div className="gzo-form-row">
        <label>Genre<input value={f.genre} onChange={set("genre")} maxLength={40} placeholder="Puzzle" /></label>
        <label>Tags (comma separated)<input value={f.tags} onChange={set("tags")} placeholder="cosy, singleplayer" /></label>
      </div>
      <label>Description<textarea value={f.description} onChange={set("description")} rows={6} maxLength={4000}
                                  placeholder="What is the game, how do you play it, which controls does it use?" /></label>
      <button className="primary-button" disabled={busy}>{submitLabel}</button>
    </form>
  );
}

function FileUpload({ game, kind, label, accept, needsExe, onDone }) {
  const [file, setFile] = useState(null);
  const [exe, setExe] = useState(game.builds?.[kind]?.exe || "");
  const [pct, setPct] = useState(null);
  const go = async () => {
    if (!file) return;
    if (needsExe && !exe.trim()) { toast.error("Enter the path of the file that starts the game."); return; }
    try {
      setPct(0);
      const contentType = needsExe ? "application/zip" : file.type;
      const up = await api.post(`/originals/${game.id}/upload`, { kind, filename: file.name, size: file.size, content_type: contentType });
      await putFile(up.data.upload_url, file, up.data.content_type, setPct);
      const r = await api.post(`/originals/${game.id}/files`, { kind, key: up.data.key, exe });
      onDone(r.data.game);
      setFile(null);
      toast.success(`${label} uploaded`);
    } catch (err) {
      toast.error(getErrorMessage(err, `Couldn't upload the ${label.toLowerCase()}`));
    } finally {
      setPct(null);
    }
  };
  return (
    <div className="gzo-upload">
      <input type="file" accept={accept} onChange={(e) => setFile(e.target.files?.[0] || null)} aria-label={label} />
      {needsExe && (
        <input value={exe} onChange={(e) => setExe(e.target.value)} placeholder={kind === "windows" ? "MyGame/MyGame.exe" : "MyGame/MyGame.x86_64"}
               aria-label="File that starts the game, inside the zip" />
      )}
      <button type="button" className="secondary-button" onClick={go} disabled={!file || pct !== null}>
        <Upload size={14} /> {pct !== null ? `${pct}%` : "Upload"}
      </button>
    </div>
  );
}

function ScanResult({ scan }) {
  if (!scan) return <span className="gzo-muted">Checks run when you submit.</span>;
  return (
    <div className={`gzo-scan ${scan.ok ? "ok" : "bad"}`}>
      <b>{scan.ok ? "Checks passed" : "Checks found problems"}</b>
      {scan.unpacked_bytes != null && <span>{scan.files} files, {gb(scan.unpacked_bytes)} unpacked</span>}
      {scan.antivirus && <span>Antivirus: {scan.antivirus}</span>}
      {(scan.warnings || []).map((w) => <span key={w} className="warn">{w}</span>)}
      {scan.sha256 && <code>SHA-256 {scan.sha256}</code>}
    </div>
  );
}

function GameEditor({ game, rules, onChange }) {
  const [deposit, setDeposit] = useState("");
  const [price, setPrice] = useState(game.set_price || "");
  const call = async (path, body, ok) => {
    try {
      const r = await api.post(`/originals/${game.id}${path}`, body);
      onChange(r.data.game);
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(getErrorMessage(err, "That didn't work"));
    }
  };
  const removeFile = async (kind, key = "") => {
    try {
      const r = await api.delete(`/originals/${game.id}/files`, { params: { kind, key } });
      onChange(r.data.game);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't remove it"));
    }
  };
  const live = game.status === "approved";
  const hoursPct = Math.min(100, Math.round((100 * game.play_seconds) / (rules.monetize_hours * 3600)));

  return (
    <div className="gzo-editor">
      {game.review_notes && <p className="gzo-notes"><b>Note from our review:</b> {game.review_notes}</p>}
      {live && <p className="gzo-muted">Any change you make here takes the game off the list until you submit it again and we approve it.</p>}

      <h4>Details</h4>
      <DetailsForm game={game} onSaved={onChange} submitLabel="Save details" />

      <h4>Builds</h4>
      <p className="gzo-muted">A .zip per platform, up to {rules.max_build_gb} GB, and the path inside it of the file that starts the game. Linux builds are used first when both exist.</p>
      {["windows", "linux"].map((p) => (
        <div key={p} className="gzo-build">
          <div className="gzo-build-head">
            <b>{p === "windows" ? "Windows" : "Linux"}</b>
            {game.builds?.[p] && (
              <>
                <span>{game.builds[p].exe} · {gb(game.builds[p].size)}</span>
                <button type="button" className="gzo-x" onClick={() => removeFile(p)} aria-label={`Remove the ${p} build`}><Trash2 size={14} /></button>
              </>
            )}
          </div>
          {game.builds?.[p] && <ScanResult scan={game.builds[p].scan} />}
          <FileUpload game={game} kind={p} label={`${p === "windows" ? "Windows" : "Linux"} build`} accept=".zip" needsExe onDone={onChange} />
        </div>
      ))}

      <h4>Cover and screenshots</h4>
      <div className="gzo-media">
        {game.cover && <img src={originalMedia(game, game.cover)} alt="Cover" />}
        {game.screenshots.map((s) => (
          <div key={s} className="gzo-shot">
            <img src={originalMedia(game, s)} alt="Screenshot" />
            <button type="button" className="gzo-x" onClick={() => removeFile("screenshot", `originals/${game.id}/media/${s}`)} aria-label="Remove screenshot"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      <p className="gzo-muted">Cover: 16:9 works best (e.g. 1280×720). JPG, PNG or WebP, up to 8 MB. Up to {rules.max_screenshots} screenshots.</p>
      <FileUpload game={game} kind="cover" label="Cover" accept="image/jpeg,image/png,image/webp" onDone={onChange} />
      <FileUpload game={game} kind="screenshot" label="Screenshot" accept="image/jpeg,image/png,image/webp" onDone={onChange} />

      {game.status === "draft" && (
        <div className="gzo-submit">
          <label className="gzo-check"><input type="checkbox" id={`own-${game.id}`} /> I made this game or have the right to publish it, and it contains no malware.</label>
          <button className="primary-button" onClick={() => {
            if (!document.getElementById(`own-${game.id}`).checked) { toast.error("Tick the box to confirm you have the rights."); return; }
            call("/submit", undefined, "Submitted. We'll review it and let you know.");
          }}><Send size={14} /> Submit for review</button>
        </div>
      )}

      <h4><Gift size={16} /> Free minutes for new players</h4>
      <p className="gzo-muted">Each visitor gets these minutes once. Their play time is paid from your promo balance until it runs out.</p>
      <div className="gzo-row">
        <select value={game.promo_minutes || 0} onChange={(e) => call("/promo", { minutes: Number(e.target.value) }, "Saved")} aria-label="Free minutes per visitor">
          <option value={0}>Off</option>
          {rules.promo_minutes.map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select>
        <span>Promo balance: <b>{money(game.promo_balance)}</b></span>
      </div>
      <div className="gzo-row">
        <input type="number" min="1" step="1" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="Amount" aria-label="Credits to move" />
        <button className="secondary-button" disabled={!deposit} onClick={() => call("/promo/deposit", { amount: Number(deposit) }, "Added to the promo balance")}>Add from my credits</button>
        <button className="secondary-button" disabled={!deposit} onClick={() => call("/promo/withdraw", { amount: Number(deposit) }, "Moved back to your credits")}>Take back</button>
      </div>

      <h4><Coins size={16} /> Earning</h4>
      {!game.can_monetize ? (
        <>
          <p className="gzo-muted">A game can earn once players have played it {rules.monetize_hours} hours in total (your own play doesn't count). {game.hours_to_monetize} hours to go.</p>
          <div className="gzo-bar" role="progressbar" aria-valuenow={hoursPct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${hoursPct}%` }} /></div>
        </>
      ) : (
        <>
          <p className="gzo-muted">
            Earning {game.monetized ? "is on" : "is available"}. You get {rules.sale_dev_share_pct}% of each sale and a share of the play time players pay for. Set a price of 0 to keep it free.
          </p>
          <div className="gzo-row">
            <input type="number" min="0" step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Price in credits" placeholder="Price" />
            <button className="primary-button" onClick={() => call("/monetize", { price: Number(price || 0) }, game.monetized ? "Price updated" : "Earning turned on")}>
              {game.monetized ? "Update price" : "Turn on earning"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Earnings() {
  const [e, setE] = useState(null);
  useEffect(() => { api.get("/originals/studio/earnings").then((r) => setE(r.data), () => {}); }, []);
  if (!e || e.entries.length === 0) return null;
  const LABEL = { sale: "Sale (your share)", play_share: "Play-time share", promo_deposit: "Added to promo", promo_withdraw: "Taken back from promo", promo_play: "Free minutes used" };
  return (
    <section className="gzg-box gzo-earnings">
      <h2>Earnings</h2>
      <p><b>{money(e.earned)}</b> earned. {e.note}</p>
      <table>
        <tbody>
          {e.entries.slice(0, 30).map((r) => (
            <tr key={r.id}><td>{r.at.slice(0, 10)}</td><td>{LABEL[r.type] || r.type}</td><td className="num">{money(r.amount)}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ReviewQueue() {
  const [status, setStatus] = useState("pending_review");
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get("/admin/originals", { params: { status } }).then((r) => setData(r.data), () => setData({ games: [] })), [status]);
  useEffect(() => { load(); }, [load]);
  const review = async (g, action) => {
    const notes = action === "approve" ? "" : window.prompt("Note for the developer (why, what to change):") || "";
    try {
      await api.post(`/admin/originals/${g.id}/review`, { action, notes });
      toast.success(`${g.title}: ${{ approve: "approved", reject: "sent back for changes", remove: "removed" }[action]}`);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Review failed"));
    }
  };
  const share = async () => {
    const v = window.prompt("Developers' share of play time players pay for (%):", data?.settings?.play_share_pct ?? 5);
    if (v == null) return;
    try {
      await api.put("/admin/originals/settings", { play_share_pct: Number(v) });
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save"));
    }
  };
  return (
    <section className="gzg-box gzo-review">
      <h2><ShieldCheck size={18} /> Review queue (admin)</h2>
      <div className="gzo-row">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          {["pending_review", "approved", "rejected", "removed", "draft", "all"].map((s) => <option key={s} value={s}>{STATUS[s] || "All"}</option>)}
        </select>
        <button className="secondary-button" onClick={share}>Play-time share: {data?.settings?.play_share_pct ?? "…"}%</button>
      </div>
      {data?.games?.length === 0 && <p className="gzo-muted">Nothing here.</p>}
      {data?.games?.map((g) => (
        <div key={g.id} className="gzo-review-item">
          <div className="gzo-build-head">
            <b><Link to={`/originals/${g.slug}`}>{g.title}</Link></b>
            <span>by {g.developer_name} · {STATUS[g.status]}{g.reports ? ` · ${g.reports} report${g.reports === 1 ? "" : "s"}` : ""}</span>
          </div>
          {Object.entries(g.builds || {}).map(([p, b]) => (
            <div key={p}><b>{p}</b> · {b.exe} · {gb(b.size)} <ScanResult scan={b.scan} /></div>
          ))}
          <div className="gzo-row">
            {g.status !== "approved" && <button className="primary-button" onClick={() => review(g, "approve")}>Approve</button>}
            {g.status === "pending_review" && <button className="secondary-button" onClick={() => review(g, "reject")}>Ask for changes</button>}
            {g.status !== "removed" && <button className="secondary-button" onClick={() => review(g, "remove")}>Remove</button>}
            <button className="secondary-button" onClick={() => api.post(`/admin/originals/${g.id}/scan`).then(() => toast.success("Checking again; reload in a minute."))}>Run checks again</button>
          </div>
        </div>
      ))}
    </section>
  );
}

export default function OriginalsStudio() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(() => api.get("/originals/studio/mine").then((r) => setData(r.data), () => setData({ games: [], rules: null })), []);
  useEffect(() => { load(); }, [load]);
  const replace = (g) => setData((d) => ({ ...d, games: d.games.some((x) => x.id === g.id) ? d.games.map((x) => (x.id === g.id ? g : x)) : [g, ...d.games] }));
  const isAdmin = ["admin", "sub-admin"].includes(user?.role);

  return (
    <>
      <SEO title={`Originals studio — ${GZ_NAME}`} description="Upload and manage your games on Gamezone Originals." path="/originals/studio" />
      <div className="gzg"><div className="gzg-page">
        <nav className="gzg-crumb"><Link to="/originals">All Originals</Link></nav>
        <section className="gzg-hero gzo-studio-hero">
          <h1>Your games</h1>
          <p>Upload a Windows or Linux build, add a cover and screenshots, and submit it. We check every game before it goes live.</p>
        </section>

        {isAdmin && <ReviewQueue />}

        {!data && <p className="gzo-muted">Loading…</p>}
        {data?.rules && (
          <>
            {creating ? (
              <section className="gzg-box">
                <h2>New game</h2>
                <DetailsForm onSaved={(g) => { replace(g); setCreating(false); setOpen(g.id); }} submitLabel="Create game" />
              </section>
            ) : (
              <button className="primary-button gzo-new" onClick={() => setCreating(true)}><Upload size={15} /> Add a game</button>
            )}

            {data.games.map((g) => (
              <section key={g.id} className="gzg-box gzo-game">
                <button className="gzo-game-head" onClick={() => setOpen(open === g.id ? null : g.id)} aria-expanded={open === g.id}>
                  <b>{g.title}</b>
                  <span className={`gzo-status s-${g.status}`}>{STATUS[g.status]}</span>
                  <span className="gzo-muted">{g.play_hours} h played · {g.likes} likes</span>
                </button>
                {open === g.id && (
                  <>
                    <p><Link to={`/originals/${g.slug}`}>Open its page</Link></p>
                    <GameEditor game={g} rules={data.rules} onChange={replace} />
                  </>
                )}
              </section>
            ))}
            <Earnings />
          </>
        )}
      </div></div>
    </>
  );
}
