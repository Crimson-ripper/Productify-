import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Upload, Trash2, Send, Gift, Coins, Link2, Github, RefreshCw } from "lucide-react";
import SEO from "@/components/SEO";
import { API, api, money, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { GZ_NAME } from "@/lib/site";
import { toast } from "sonner";
import { originalMedia } from "@/components/originals/Bits";

// Developers upload and manage their Gamezone Originals here; admins also review the queue.
const STATUS = {
  draft: "Draft: not submitted",
  pending_review: "In review",
  approved: "Live",
  rejected: "Changes needed",
  removed: "Removed by Productify",
};
export const gb = (n) => `${(n / 1024 ** 3).toFixed(2)} GB`;
const settingsShare = (rules) => `${rules.play_share_pct ?? 0.1}%`;

export function putFile(url, file, contentType, onProgress) {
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

const PLATFORM_NAME = { windows: "Windows", linux: "Linux" };
const EXE_HINT = { windows: "MyGame/MyGame.exe", linux: "MyGame/MyGame.x86_64" };
// 2026-12-16: builds can be .zip, .7z or .rar; the start file is optional at upload and picked from a list later.
const BUILD_ACCEPT = ".zip,.7z,.rar";
const BIG_GAME_NOTE = "Bigger than 50 GB? Contact the Productify team at support@productifynow.com and we'll help you get it on Gamezone.";

// One part of a big upload; resolves with the part's ETag (R2 returns it, CORS exposes it).
function putPart(url, blob, onBytes) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onBytes(e.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.getResponseHeader("ETag")) : reject(new Error(`part failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("connection lost"));
    xhr.send(blob);
  });
}

const resumeKey = (gameId, kind, file) => `gzo-upload:${gameId}:${kind}:${file.name}:${file.size}:${file.lastModified}`;
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: no resume */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

// Builds over 512 MB (up to 50 GB) upload in parts, 4 at a time, each retried; an interrupted upload of the
// same file resumes from the parts already sent.
async function uploadInParts(gameId, kind, file, start, onPct) {
  const rk = resumeKey(gameId, kind, file);
  let up = store.get(rk);
  let done = [];
  if (up) {
    try {
      done = (await api.get(`/originals/${gameId}/upload/parts`, { params: { key: up.key, upload_id: up.upload_id } })).data.parts;
    } catch { up = null; }
  }
  if (!up) {
    up = { key: start.key, upload_id: start.upload_id, part_size: start.part_size, parts: start.parts };
    store.set(rk, up);
  }
  const etags = Object.fromEntries(done.map((p) => [p.n, p.etag]));
  const sent = Object.fromEntries(done.map((p) => [p.n, p.size]));
  const report = () => onPct(Math.min(99, Math.round((100 * Object.values(sent).reduce((a, b) => a + b, 0)) / file.size)));
  report();
  const todo = Array.from({ length: up.parts }, (_, i) => i + 1).filter((n) => !etags[n]);
  for (let i = 0; i < todo.length; i += 40) {
    const batch = todo.slice(i, i + 40);
    const urls = (await api.post(`/originals/${gameId}/upload/parts`, { key: up.key, upload_id: up.upload_id, numbers: batch })).data.urls;
    let next = 0;
    const worker = async () => {
      while (next < batch.length) {
        const n = batch[next++];
        const blob = file.slice((n - 1) * up.part_size, Math.min(file.size, n * up.part_size));
        for (let attempt = 1; ; attempt++) {
          try {
            etags[n] = await putPart(urls[n], blob, (b) => { sent[n] = b; report(); });
            sent[n] = blob.size;
            report();
            break;
          } catch (err) {
            if (attempt >= 5) throw new Error(`Upload paused: ${err.message}. Choose the same file again to resume.`);
            await new Promise((r) => setTimeout(r, 2000 * attempt));
          }
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }
  const parts = Object.entries(etags).map(([n, etag]) => ({ n: Number(n), etag }));
  await api.post(`/originals/${gameId}/upload/complete`, { key: up.key, upload_id: up.upload_id, parts });
  store.del(rk);
  onPct(100);
  return up.key;
}

async function uploadFile(gameId, kind, file, exe, onPct) {
  const contentType = kind === "windows" || kind === "linux" ? "application/zip" : file.type;
  const rk = resumeKey(gameId, kind, file);
  const saved = store.get(rk);
  let key;
  if (saved) {
    key = await uploadInParts(gameId, kind, file, saved, onPct);
  } else {
    const up = await api.post(`/originals/${gameId}/upload`, { kind, filename: file.name, size: file.size, content_type: contentType });
    if (up.data.multipart) {
      key = await uploadInParts(gameId, kind, file, up.data, onPct);
    } else {
      await putFile(up.data.upload_url, file, up.data.content_type, onPct);
      key = up.data.key;
    }
  }
  return (await api.post(`/originals/${gameId}/files`, { kind, key, exe })).data.game;
}

const linkBuild = async (gameId, platform, url, exe) =>
  (await api.post(`/originals/${gameId}/builds/${platform}/link`, { url, exe })).data.game;

const saveGithub = async (gameId, platform, repo, match, exe) => {
  const body = { repo, windows_match: "", windows_exe: "", linux_match: "", linux_exe: "", [`${platform}_match`]: match, [`${platform}_exe`]: exe };
  await api.put(`/originals/${gameId}/github`, body);
  return api.post(`/originals/${gameId}/github/fetch`);
};

function ImportState({ imp }) {
  if (!imp) return null;
  const from = imp.source === "github" ? `GitHub ${imp.repo || ""} ${imp.tag || ""}`.trim() : `link${imp.from ? ` (${imp.from})` : ""}`;
  if (imp.state === "running") {
    const pct = imp.total_bytes ? Math.min(100, Math.round((imp.done_bytes || 0) / imp.total_bytes * 100)) : null;
    return (
      <div className="gzo-import run">
        <p><RefreshCw size={13} className="spin" /> Copying from {from}{imp.attempt > 1 ? ` (try ${imp.attempt} of 3)` : ""}…{" "}
          {imp.done_bytes ? `${gb(imp.done_bytes)}${imp.total_bytes ? ` of ${gb(imp.total_bytes)}` : ""}` : "starting"}. Nothing is stored on your computer; you can close this page.</p>
        {pct !== null && <div className="gzo-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>}
      </div>
    );
  }
  if (imp.state === "failed") return <p className="gzo-import bad">Download from {from} failed: {imp.error}</p>;
  return <p className="gzo-import ok">Fetched from {from}.</p>;
}

// Upload a file or paste a link for one platform's build.
function BuildSource({ game, platform, onChange }) {
  const [mode, setMode] = useState("file");
  const [url, setUrl] = useState("");
  const [exe, setExe] = useState(game.builds?.[platform]?.exe || "");
  const [busy, setBusy] = useState(false);
  const fetchLink = async () => {
    if (!url.trim()) { toast.error("Paste the link to your game file."); return; }
    setBusy(true);
    try {
      onChange(await linkBuild(game.id, platform, url, exe));
      toast.success("We're copying the build from your link. You can keep working; it shows here when it's done.");
      setUrl("");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't use that link"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="gzo-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "file"} className={mode === "file" ? "on" : ""} onClick={() => setMode("file")}><Upload size={13} /> Upload a file</button>
        <button type="button" role="tab" aria-selected={mode === "link"} className={mode === "link" ? "on" : ""} onClick={() => setMode("link")}><Link2 size={13} /> Paste a link</button>
      </div>
      {mode === "file" ? (
        <FileUpload game={game} kind={platform} label={`${PLATFORM_NAME[platform]} build`} accept={BUILD_ACCEPT} needsExe onDone={onChange} />
      ) : (
        <div className="gzo-upload">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Share link from Google Drive, Dropbox, OneDrive, MediaFire or Pixeldrain, or any direct link (.zip, .7z or .rar)" aria-label="Link to the game file" />
          <input value={exe} onChange={(e) => setExe(e.target.value)} placeholder="Start file (optional: pick it after the copy)" aria-label="File that starts the game (optional)" />
          <button type="button" className="secondary-button" onClick={fetchLink} disabled={busy}><Link2 size={14} /> Fetch</button>
        </div>
      )}
    </>
  );
}

// Builds from a public GitHub repository's latest release, plus a webhook for automatic updates.
function GithubPanel({ game, onChange }) {
  const gh = game.github || {};
  const [f, setF] = useState({ repo: gh.repo || "", windows_match: gh.windows_match || "", windows_exe: gh.windows_exe || "",
                               linux_match: gh.linux_match || "", linux_exe: gh.linux_exe || "" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (thenFetch) => {
    setBusy(true);
    try {
      let r = await api.put(`/originals/${game.id}/github`, f);
      onChange(r.data.game);
      if (thenFetch) {
        r = await api.post(`/originals/${game.id}/github/fetch`, null, { params: { force: thenFetch === "force" } });
        onChange(r.data.game);
        toast.success(r.data.started.length ? `Fetching ${r.data.release}: ${r.data.started.join(", ")}` : `Nothing new. ${r.data.skipped.join("; ")}`);
      } else {
        toast.success("GitHub settings saved");
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "GitHub didn't work"));
    } finally {
      setBusy(false);
    }
  };
  const hook = `${API}/originals/${game.id}/github/hook`;
  return (
    <div className="gzo-build gzo-github">
      <div className="gzo-build-head"><b><Github size={15} /> GitHub releases</b><span className="gzo-muted">public repositories</span></div>
      <p className="gzo-muted">We take the .zip files attached to your repository's latest release. Put a word that's in each file's name (e.g. "windows", "linux") so we pick the right one.</p>
      <label className="gzo-field">Repository<input value={f.repo} onChange={set("repo")} placeholder="owner/name or https://github.com/owner/name" /></label>
      {["windows", "linux"].map((p) => (
        <div key={p} className="gzo-form-row">
          <label className="gzo-field">{PLATFORM_NAME[p]}: .zip name contains<input value={f[`${p}_match`]} onChange={set(`${p}_match`)} placeholder={p} /></label>
          <label className="gzo-field">{PLATFORM_NAME[p]}: start file<input value={f[`${p}_exe`]} onChange={set(`${p}_exe`)} placeholder={`${EXE_HINT[p]} (leave empty to skip)`} /></label>
        </div>
      ))}
      <div className="gzo-row">
        <button type="button" className="primary-button" onClick={() => save(true)} disabled={busy}><RefreshCw size={14} /> Save and get latest release</button>
        <button type="button" className="secondary-button" onClick={() => save(false)} disabled={busy}>Save only</button>
        {gh.repo && <button type="button" className="secondary-button" onClick={() => save("force")} disabled={busy}>Fetch again</button>}
      </div>
      {gh.repo && (
        <details className="gzo-hook">
          <summary>Update automatically on every new release</summary>
          <ol>
            <li>In GitHub, open {gh.repo} → Settings → Webhooks → Add webhook.</li>
            <li>Payload URL: <code>{hook}</code></li>
            <li>Content type: application/json. Secret: <code>{gh.secret}</code></li>
            <li>Choose "Let me select individual events", tick only <b>Releases</b>, and save.</li>
          </ol>
          <p className="gzo-muted">Each new release is downloaded as an update. Players keep the current version until we approve the update.</p>
        </details>
      )}
    </div>
  );
}

// After a build arrives: the programs inside it, most likely first; one tap sets the start file.
function StartFilePicker({ game, platform, onChange }) {
  const b = game.builds[platform];
  const [busy, setBusy] = useState(false);
  const programs = b.programs || [];
  const pick = async (exe) => {
    setBusy(true);
    try {
      onChange((await api.put(`/originals/${game.id}/builds/${platform}/exe`, { exe })).data.game);
      toast.success(`Start file set: ${exe}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't set the start file"));
    } finally {
      setBusy(false);
    }
  };
  if (b.list_error) return <p className="gzo-import bad">{b.list_error}</p>;
  if (!programs.length) return b.exe ? null : <p className="gzo-import run"><RefreshCw size={13} className="spin" /> Reading the files inside the build…</p>;
  return (
    <label className={b.exe ? "gzo-pick" : "gzo-pick need"}>
      {b.exe ? "File that starts the game" : "Pick the file that starts the game"}
      <select value={b.exe || ""} onChange={(e) => e.target.value && pick(e.target.value)} disabled={busy}>
        {!b.exe && <option value="">Choose…</option>}
        {b.exe && !programs.includes(b.exe) && <option value={b.exe}>{b.exe}</option>}
        {programs.map((x, i) => <option key={x} value={x}>{x}{i === 0 ? "  (most likely)" : ""}</option>)}
      </select>
    </label>
  );
}

function FileUpload({ game, kind, label, accept, needsExe, onDone }) {
  const [file, setFile] = useState(null);
  const [exe, setExe] = useState(game.builds?.[kind]?.exe || "");
  const [pct, setPct] = useState(null);
  const go = async () => {
    if (!file) return;
    try {
      setPct(0);
      onDone(await uploadFile(game.id, kind, file, exe, setPct));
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
        <input value={exe} onChange={(e) => setExe(e.target.value)} placeholder="Start file (optional: pick it after the upload)"
               aria-label="File that starts the game (optional)" />
      )}
      <button type="button" className="secondary-button" onClick={go} disabled={!file || pct !== null}>
        <Upload size={14} /> {pct !== null ? `${pct}%` : "Upload"}
      </button>
    </div>
  );
}

export const DEFAULT_REQ = { gpu_tier: "rtx3060", vram_gb: 8, ram_gb: 16, cpu_cores: 4, disk_gb: 20 };

// Minimum system fields: GPU class, VRAM, RAM, CPU cores, disk (used by the developer and the reviewer).
export function ReqFields({ value, onChange, tiers, maxDisk }) {
  const v = { ...DEFAULT_REQ, ...(value || {}) };
  const set = (k) => (e) => onChange({ ...v, [k]: k === "gpu_tier" ? e.target.value : Number(e.target.value) });
  return (
    <div className="gzo-req">
      <label>GPU
        <select value={v.gpu_tier} onChange={set("gpu_tier")}>
          {(tiers || []).map((t) => <option key={t.id} value={t.id}>{t.label} or better</option>)}
        </select>
      </label>
      <label>VRAM (GB)<input type="number" min="0" max="48" value={v.vram_gb} onChange={set("vram_gb")} /></label>
      <label>RAM (GB)<input type="number" min="4" max="256" value={v.ram_gb} onChange={set("ram_gb")} /></label>
      <label>CPU cores<input type="number" min="2" max="64" value={v.cpu_cores} onChange={set("cpu_cores")} /></label>
      <label>Disk (GB)<input type="number" min="1" max={maxDisk || 150} value={v.disk_gb} onChange={set("disk_gb")} /></label>
    </div>
  );
}

export function ScanResult({ scan }) {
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
  const [req, setReq] = useState(game.requirements || DEFAULT_REQ);
  const [deps, setDeps] = useState(game.dependencies || {});
  const saveDeps = async () => {
    try {
      const r = await api.put(`/originals/${game.id}/dependencies`, { windows: deps.windows || [], linux: deps.linux || [] });
      onChange(r.data.game);
      toast.success("Dependencies saved");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save them"));
    }
  };
  const saveReq = async () => {
    try {
      const r = await api.put(`/originals/${game.id}/requirements`, req);
      onChange(r.data.game);
      toast.success("Minimum system saved");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save it"));
    }
  };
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
      {live && !game.has_update && <p className="gzo-muted">Changes to a live game wait as an update: players keep the current version until we approve it.</p>}
      {live && game.has_update && (
        <p className={`gzo-update u-${game.update_status}`}>
          {game.update_status === "pending_review" ? "Your update is in review. Players have the current version until we approve it."
            : game.update_status === "rejected" ? "Your update needs changes (see the note above). Players still have the current version."
            : "You have changes that aren't live yet. Submit them for review below."}
        </p>
      )}

      <h4>Details</h4>
      <DetailsForm game={game} onSaved={onChange} submitLabel="Save details" />

      <h4>Builds</h4>
      <p className="gzo-muted">A .zip, .7z or .rar of the game folder per platform, up to {rules.max_build_gb} GB. Upload it, or paste a share link and we copy it
        straight from there, so it doesn't need space on your computer. Then pick the file that starts the game. Linux builds are used first when both exist.</p>
      <p className="gzo-note">{BIG_GAME_NOTE}</p>
      {["windows", "linux"].map((p) => (
        <div key={p} className="gzo-build">
          <div className="gzo-build-head">
            <b>{p === "windows" ? "Windows" : "Linux"}</b>
            {game.builds?.[p] && (
              <>
                <span>{game.builds[p].exe || "start file not picked"} · {gb(game.builds[p].size)}</span>
                <button type="button" className="gzo-x" onClick={() => removeFile(p)} aria-label={`Remove the ${p} build`}><Trash2 size={14} /></button>
              </>
            )}
          </div>
          {game.builds?.[p] && <StartFilePicker game={game} platform={p} onChange={onChange} />}
          {game.builds?.[p] && <ScanResult scan={game.builds[p].scan} />}
          <ImportState imp={game.imports?.[p]} />
          <BuildSource game={game} platform={p} onChange={onChange} />
        </div>
      ))}
      <GithubPanel game={game} onChange={onChange} />

      <h4>Dependencies</h4>
      <p className="gzo-muted">Anything the game needs that isn't inside the zip. The machine installs what you tick before the player is billed. Files the game ships with (DLLs, data) just go in the zip.</p>
      {["windows", "linux"].map((p) => (
        <div key={p} className="gzo-deps">
          <b>{PLATFORM_NAME[p]}</b>
          {Object.entries((p === "windows" ? rules.win_deps : rules.linux_deps) || {}).map(([id, label]) => (
            <label key={id} className="gzo-check">
              <input type="checkbox" checked={(deps[p] || []).includes(id)}
                     onChange={(e) => setDeps({ ...deps, [p]: e.target.checked ? [...(deps[p] || []), id] : (deps[p] || []).filter((d) => d !== id) })} />
              {label}
            </label>
          ))}
        </div>
      ))}
      <button type="button" className="secondary-button" onClick={saveDeps}>Save dependencies</button>

      <h4>Minimum system</h4>
      <p className="gzo-muted">What the game needs to run well. We test it on a machine like this before approving it, and players only see machines that meet what we approve.</p>
      <ReqFields value={req} onChange={setReq} tiers={rules.gpu_tiers} maxDisk={rules.max_disk_gb} />
      <div className="gzo-row">
        <button type="button" className="secondary-button" onClick={saveReq}>Save minimum system</button>
        {game.runs_on && <span className="gzo-muted">Approved: {game.runs_on}</span>}
      </div>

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

      {(game.status === "draft" || (live && game.has_update && game.update_status !== "pending_review")) && (
        <div className="gzo-submit">
          <label className="gzo-check"><input type="checkbox" id={`own-${game.id}`} /> I made this game or have the right to publish it, and it contains no malware.</label>
          <button className="primary-button" onClick={() => {
            if (!document.getElementById(`own-${game.id}`).checked) { toast.error("Tick the box to confirm you have the rights."); return; }
            call("/submit", undefined, "Submitted. We'll review it and let you know.");
          }}><Send size={14} /> {live ? "Submit update for review" : "Submit for review"}</button>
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

      <h4><Coins size={16} /> Price</h4>
      <p className="gzo-muted">Free, or a price in credits that players pay once to own the game. You get {rules.sale_dev_share_pct}% of each sale, from the first one.</p>
      <div className="gzo-row">
        <input type="number" min="0" step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Price in credits" placeholder="0 = free" />
        <button className="primary-button" onClick={() => call("/price", { price: Number(price || 0) }, Number(price || 0) > 0 ? "Price saved" : "The game is free")}>Save price</button>
        <span className="gzo-muted">Now: {game.price > 0 ? money(game.price) : "Free"}</span>
      </div>

      <h4><Coins size={16} /> Play-time share</h4>
      {game.monetized ? (
        <p className="gzo-muted">On. You get {settingsShare(rules)} of what players pay while they play your game.</p>
      ) : !game.can_monetize ? (
        <>
          <p className="gzo-muted">
            On top of sales, you can earn {settingsShare(rules)} of what players pay while they play your game. It unlocks once players have
            played it {rules.monetize_hours} hours in total (your own play doesn't count). {game.hours_to_monetize} hours to go.
          </p>
          <div className="gzo-bar" role="progressbar" aria-valuenow={hoursPct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${hoursPct}%` }} /></div>
        </>
      ) : (
        <div className="gzo-row">
          <span className="gzo-muted">Unlocked: players have played it {rules.monetize_hours}+ hours.</span>
          <button className="primary-button" onClick={() => call("/monetize", undefined, "Play-time share turned on")}>Turn on play-time share</button>
        </div>
      )}
    </div>
  );
}

// "Add a game": details plus the game file (upload, link or GitHub) in one form.
function NewGame({ onCreated, onCancel, rules }) {
  const [f, setF] = useState({ title: "", tagline: "", genre: "", tags: "", description: "" });
  const [platform, setPlatform] = useState("windows");
  const [mode, setMode] = useState("file");
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState("");
  const [repo, setRepo] = useState("");
  const [match, setMatch] = useState("");
  const [exe, setExe] = useState("");
  const [step, setStep] = useState(null);
  const [req, setReq] = useState(DEFAULT_REQ);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const create = async (e) => {
    e.preventDefault();
    const hasSource = mode === "file" ? !!file : mode === "link" ? !!url.trim() : !!repo.trim();
    if (hasSource && mode === "github" && !exe.trim()) { toast.error("Enter the path of the file that starts the game."); return; }
    let game;
    try {
      setStep("Creating the game…");
      game = (await api.post("/originals", { ...f, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean) })).data.game;
      game = (await api.put(`/originals/${game.id}/requirements`, req)).data.game;
      if (hasSource) {
        if (mode === "file") {
          game = await uploadFile(game.id, platform, file, exe, (pct) => setStep(`Uploading the game file… ${pct}%`));
        } else if (mode === "link") {
          setStep("Starting the download…");
          game = await linkBuild(game.id, platform, url, exe);
        } else {
          setStep("Checking the latest GitHub release…");
          const r = await saveGithub(game.id, platform, repo, match, exe);
          game = r.data.game;
          if (!r.data.started.length) toast.error(`No build fetched: ${r.data.skipped.join("; ") || "no matching .zip"}`);
        }
      }
      toast.success(hasSource ? "Game created. Now add a cover, then submit it for review." : "Game created. Add its game file below.");
      onCreated(game);
    } catch (err) {
      toast.error(getErrorMessage(err, game ? "The game was created, but its file didn't arrive" : "Couldn't create the game"));
      if (game) onCreated(game);
    } finally {
      setStep(null);
    }
  };
  return (
    <section className="gzg-box">
      <h2>Add a game</h2>
      <form className="gzo-form" onSubmit={create}>
        <label>Title<input value={f.title} onChange={set("title")} required minLength={2} maxLength={60} /></label>
        <label>One-line pitch<input value={f.tagline} onChange={set("tagline")} maxLength={120} placeholder="A cosy puzzle game about growing stars" /></label>
        <div className="gzo-form-row">
          <label>Genre<input value={f.genre} onChange={set("genre")} maxLength={40} placeholder="Puzzle" /></label>
          <label>Tags (comma separated)<input value={f.tags} onChange={set("tags")} placeholder="cosy, singleplayer" /></label>
        </div>
        <label>Description<textarea value={f.description} onChange={set("description")} rows={5} maxLength={4000}
                                    placeholder="What is the game, how do you play it, which controls does it use?" /></label>

        <fieldset className="gzo-filebox">
          <legend>Game file</legend>
          <div className="gzo-form-row">
            <label>Platform
              <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                <option value="windows">Windows</option>
                <option value="linux">Linux</option>
              </select>
            </label>
            <label>File that starts the game {mode === "github" ? "" : "(optional)"}<input value={exe} onChange={(e) => setExe(e.target.value)}
              placeholder={mode === "github" ? EXE_HINT[platform] : "Leave empty and pick it after the upload"} /></label>
          </div>
          <div className="gzo-tabs" role="tablist">
            {[["file", Upload, "Upload a file"], ["link", Link2, "Paste a link"], ["github", Github, "GitHub release"]].map(([k, Icon, label]) => (
              <button key={k} type="button" role="tab" aria-selected={mode === k} className={mode === k ? "on" : ""} onClick={() => setMode(k)}><Icon size={13} /> {label}</button>
            ))}
          </div>
          {mode === "file" && <input type="file" accept={BUILD_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] || null)} aria-label="Game file (.zip, .7z or .rar)" />}
          {mode === "link" && <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Share link from Google Drive, Dropbox, OneDrive, MediaFire or Pixeldrain, or any direct link (.zip, .7z or .rar)" aria-label="Link to the game file" />}
          {mode === "github" && (
            <div className="gzo-form-row">
              <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name (public repository)" aria-label="GitHub repository" />
              <input value={match} onChange={(e) => setMatch(e.target.value)} placeholder={`.zip name contains, e.g. ${platform}`} aria-label="Release file name contains" />
            </div>
          )}
          <p className="gzo-muted">A .zip, .7z or .rar of the whole game folder, up to 50 GB. Big uploads go in parts and resume if your connection drops.
            No space on your computer? Upload it to Google Drive, Dropbox, OneDrive, MediaFire or Pixeldrain and paste the share link: we copy it from there.</p>
          <p className="gzo-note">{BIG_GAME_NOTE}</p>
        </fieldset>

        <fieldset className="gzo-filebox">
          <legend>Minimum system</legend>
          <ReqFields value={req} onChange={setReq} tiers={rules?.gpu_tiers} maxDisk={rules?.max_disk_gb} />
          <p className="gzo-muted">We test the game on a machine like this before approving it.</p>
        </fieldset>

        <div className="gzo-row">
          <button className="primary-button" disabled={!!step}>{step || "Create game"}</button>
          <button type="button" className="secondary-button" onClick={onCancel} disabled={!!step}>Cancel</button>
        </div>
      </form>
    </section>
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

// How publishing works + developer FAQ, in the play site home's style (2026-12-06).
function StudioGuide({ rules }) {
  const r = rules || {};
  const dev = r.sale_dev_share_pct ?? 90;
  const hours = r.monetize_hours ?? 100;
  const share = settingsShare(r);
  const promo = (r.promo_minutes || [15, 20, 30]).join(", ");
  const maxGb = r.max_build_gb ?? 50;
  const steps = [
    ["Create your game", "Add a title, description, cover and screenshots."],
    ["Upload a build", `A .zip, .7z or .rar of the game folder for Windows or Linux (or both), up to ${maxGb} GB. Or paste a share link (Google Drive, Dropbox, OneDrive, MediaFire, Pixeldrain) and we copy it for you, or connect a public GitHub release.`],
    ["Dependencies", "Tick what the game needs (Visual C++, DirectX, .NET, Linux libraries). We install it on the machine before play starts."],
    ["Minimum system", "Pick the GPU class, VRAM, RAM, cores and disk the game needs. Players only see machines that meet it."],
    ["Submit for review", "We test it on a real Gamezone machine: it starts, controls work, nothing is missing, it runs on the minimum system, and the content is allowed."],
    ["Live", "Once approved it appears on Originals. Updates you send later are tested too; players keep the current version until the update is approved."],
    ["Earn", `Paid games: you get ${dev}% of each sale from day one. After ${hours} hours of play by others, turn on a ${share} share of what players pay while playing. Promo minutes (${promo}) bring in new players.`],
  ];
  const faq = [
    ["How big can my game be?", `Up to ${maxGb} GB per platform. Big files upload in parts and resume if your connection drops. Bigger than that? Contact the Productify team at support@productifynow.com.`],
    ["My game doesn't fit on my computer. What now?", "Upload it to Google Drive, Dropbox, OneDrive, MediaFire or Pixeldrain and paste the share link here. Our server copies it straight into Gamezone's storage, so nothing is downloaded to your computer. MEGA and Gofile don't work, because they only let a browser download."],
    ["Windows or Linux?", "Either or both. Windows games run through Proton on our Linux machines, like on a Steam Deck. If a Windows game needs something extra, tick it under Dependencies."],
    ["Can I publish from GitHub?", "Yes. Connect a public GitHub release and we fetch the newest .zip. A webhook can fetch each new release for you; it still goes through review before players get it."],
    ["How long does review take?", "We test every game by hand on a real machine, so it can take a few days during the pilot. If something's missing, we may add a dependency or adjust the minimum system and tell you."],
    ["How do I get paid?", `Sales and play-time share are recorded in your earnings below. Payouts are on hold while we finish our payment and legal review; nothing you earn is lost meanwhile.`],
    ["What are promo minutes?", `You add credits to a game's promo balance and choose ${promo} free minutes per new player. Each player gets them once per game; you can take unused credits back.`],
    ["What can't I upload?", "Malware, illegal content, or games and assets you don't have the rights to. Every upload is checked before it goes live, and reported games are reviewed again."],
  ];
  return (
    <>
      <section className="gzg-box gzo-guide" aria-labelledby="gzo-how-title">
        <h2 id="gzo-how-title">How publishing works</h2>
        <ol className="gzo-steps">
          {steps.map(([t, d], i) => <li key={t}><span className="gzo-step-n">{i + 1}</span><b>{t}</b><p>{d}</p></li>)}
        </ol>
      </section>
      <section className="gzg-box gzo-guide" aria-labelledby="gzo-faq-title">
        <h2 id="gzo-faq-title">Developer FAQ</h2>
        <div className="lp-faq">
          {faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>
    </>
  );
}

export default function OriginalsStudio() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(() => api.get("/originals/studio/mine").then((r) => setData(r.data), () => setData({ games: [], rules: null })), []);
  useEffect(() => { load(); }, [load]);
  const downloading = data?.games?.some((g) => Object.values(g.imports || {}).some((i) => i?.state === "running"));
  useEffect(() => {
    if (!downloading) return undefined;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [downloading, load]);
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

        {isAdmin && (
          <p className="gzo-update">You're an admin: review uploaded games, test them and publish them on <Link to="/originals/review">Review Originals</Link>.</p>
        )}

        {!data && <p className="gzo-muted">Loading…</p>}
        {data && !data.games?.length && <StudioGuide rules={data.rules} />}  {/* first visit: the guide comes first */}
        {data?.rules && (
          <>
            {creating ? (
              <NewGame rules={data.rules} onCreated={(g) => { replace(g); setCreating(false); setOpen(g.id); }} onCancel={() => setCreating(false)} />
            ) : (
              <button className="primary-button gzo-new" onClick={() => setCreating(true)}><Upload size={15} /> Add a game</button>
            )}

            {data.games.length > 0 && <p><Link to="/originals/my-page">Edit my creator page</Link></p>}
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
        {data?.games?.length > 0 && <StudioGuide rules={data.rules} />}
      </div></div>
    </>
  );
}
