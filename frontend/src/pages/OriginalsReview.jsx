import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Play, ShieldCheck, Server, CheckCircle2, RefreshCw } from "lucide-react";
import SEO from "@/components/SEO";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { GZ_NAME } from "@/lib/site";
import { toast } from "sonner";
import { originalMedia } from "@/components/originals/Bits";
import { DEFAULT_REQ, ReqFields, ScanResult, gb } from "@/pages/OriginalsStudio";

// Admin review of Gamezone Originals (2026-12-05): see the uploaded files, test the game on a machine,
// fix dependencies or the minimum system, tick the checklist, then publish (or ask for changes / remove).
const TABS = [
  ["pending_review", "In review"], ["approved", "Live"], ["rejected", "Changes needed"], ["draft", "Drafts"], ["removed", "Removed"],
];
const PLATFORM = { windows: "Windows", linux: "Linux" };

function TestPanel({ game, sessions, onChanged }) {
  const [form, setForm] = useState({ host: "", gpu: "", location: "", ssh_port: 22, wg_port: 51820 });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const makeCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post("/admin/gamezone/test-sessions", { ...form, host: form.host.trim(), ssh_port: Number(form.ssh_port) || 22,
                                                                     wg_port: Number(form.wg_port) || 51820, launcher: "steam", original_id: game.id });
      toast.success(`Code ${r.data.join_code} made. The game is being set up on the machine; it works once it shows "running".`);
      onChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't make a test code"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="gzg-box">
      <h2><Play size={18} /> Test it</h2>
      <div className="gzr-two">
        <div>
          <h4>On a rented machine</h4>
          <p className="gzo-muted">Opens the machine picker with this game (the version in review). Billed to your own credits; never counts toward the developer's hours or earnings.</p>
          <Link className="primary-button" to={`/?original=${game.id}`}>Pick a machine and play it</Link>
        </div>
        <form onSubmit={makeCode}>
          <h4><Server size={15} /> On our machine (test code)</h4>
          <p className="gzo-muted">An E2E or other machine we run with the Gamezone image. The game opens directly in Arcadia.</p>
          <div className="gzo-form-row">
            <input required value={form.host} onChange={set("host")} placeholder="Public IP, e.g. 164.52.192.64" maxLength={15} aria-label="Machine IP" />
            <input value={form.gpu} onChange={set("gpu")} placeholder="GPU, e.g. NVIDIA L4" maxLength={40} aria-label="GPU" />
          </div>
          <div className="gzo-form-row">
            <label className="gzo-field">SSH port<input type="number" value={form.ssh_port} onChange={set("ssh_port")} /></label>
            <label className="gzo-field">WireGuard port (UDP)<input type="number" value={form.wg_port} onChange={set("wg_port")} /></label>
          </div>
          <p className="gzo-muted">E2E machines use 22 and 51820. Vast machines show their own ports.</p>
          <button className="secondary-button" disabled={busy}>{busy ? "Checking the machine…" : "Make a test code"}</button>
        </form>
      </div>
      {sessions.length > 0 && (
        <table className="gzr-table">
          <thead><tr><th>Test</th><th>Machine</th><th>Status</th><th>Started</th></tr></thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id}>
                <td>{s.test_machine ? <b className="gzr-code">{s.join_code}</b> : "Rented machine"}</td>
                <td>{[s.gpu, s.location].filter(Boolean).join(" · ")}</td>
                <td>{s.status}{s.setup_detail ? ` — ${s.setup_detail}` : ""}{s.end_reason ? ` (${s.end_reason})` : ""}</td>
                <td>{s.created_at ? new Date(s.created_at).toLocaleString() : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function GameReview({ id, onDone }) {
  const [d, setD] = useState(null);
  const [deps, setDeps] = useState({});
  const [req, setReq] = useState(null);
  const [checks, setChecks] = useState({});
  const [notes, setNotes] = useState("");
  const load = useCallback(() => api.get(`/admin/originals/${id}`).then((r) => {
    setD(r.data);
    setDeps(r.data.game.dependencies || {});
    setReq(r.data.game.machine_req || r.data.game.requirements || DEFAULT_REQ);
  }, (err) => toast.error(getErrorMessage(err, "Couldn't load the game"))), [id]);
  useEffect(() => { setChecks({}); setNotes(""); load(); }, [load]);
  useEffect(() => {  // refresh while a test machine is being set up
    if (!d?.sessions?.some((s) => ["starting", "finding"].includes(s.status))) return undefined;
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [d, load]);
  if (!d) return <p className="gzo-muted">Loading…</p>;
  const g = d.game;

  const download = async (p) => {
    try {
      const r = await api.get(`/admin/originals/${g.id}/builds/${p}/download`);
      window.open(r.data.url, "_blank", "noopener");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't get the file"));
    }
  };
  const save = async (path, body, ok) => {
    try {
      await api.put(`/admin/originals/${g.id}/${path}`, body);
      toast.success(ok);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save"));
    }
  };
  const decide = async (action) => {
    if (action !== "approve" && !notes.trim()) { toast.error("Write a note for the developer first."); return; }
    try {
      if (action === "approve" && req) await api.put(`/admin/originals/${g.id}/machine-req`, req);
      await api.post(`/admin/originals/${g.id}/review`, { action, notes, checklist: checks, ...(action === "approve" && req ? { machine_req: req } : {}) });
      toast.success({ approve: g.is_update ? "Update published" : "Published on Originals", reject: "Sent back with your note", remove: "Removed" }[action]);
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, "That didn't work"));
    }
  };
  const allChecked = Object.keys(d.checks).every((k) => checks[k]);

  return (
    <div className="gzr-detail">
      <section className="gzg-box">
        <div className="gzr-head">
          {g.cover && <img src={originalMedia(g, g.cover)} alt="Cover" />}
          <div>
            <h2>{g.title}</h2>
            <div className="gzo-muted">by {g.developer_name} · {g.is_update ? "Update of a live game" : g.status.replace("_", " ")} · {g.genre || "no genre"}{g.reports ? ` · ${g.reports} reports` : ""}</div>
            {g.tagline && <p>{g.tagline}</p>}
            <Link to={`/originals/${g.slug}`}>Open its page</Link>
          </div>
        </div>
        <p className="gzo-desc">{g.description}</p>
        {g.screenshots?.length > 0 && <div className="gzo-media">{g.screenshots.map((s) => <img key={s} src={originalMedia(g, s)} alt="Screenshot" />)}</div>}
      </section>

      <section className="gzg-box">
        <h2>Uploaded files</h2>
        {Object.keys(g.builds || {}).length === 0 && <p className="gzo-muted">No build yet.</p>}
        {Object.entries(g.builds || {}).map(([p, b]) => (
          <div key={p} className="gzo-build">
            <div className="gzo-build-head">
              <b>{PLATFORM[p]}</b><span>starts {b.exe} · {gb(b.size)}</span>
              <button type="button" className="secondary-button" onClick={() => download(p)}><Download size={14} /> Download .zip</button>
            </div>
            <ScanResult scan={b.scan} />
            {b.scan?.programs?.length > 0 && <details><summary>Programs in the zip ({b.scan.programs.length})</summary><code className="gzr-list">{b.scan.programs.join("\n")}</code></details>}
          </div>
        ))}
        <button type="button" className="secondary-button" onClick={() => api.post(`/admin/originals/${g.id}/scan`).then(() => { toast.success("Checking again; refresh in a minute."); })}>
          <RefreshCw size={14} /> Run the checks again
        </button>
      </section>

      <TestPanel game={g} sessions={d.sessions} onChanged={load} />

      <section className="gzg-box">
        <h2>Fix before publishing</h2>
        <h4>Dependencies</h4>
        <p className="gzo-muted">If the test showed something missing (a DLL error, a black screen, "VCRUNTIME140 not found"), tick it here and test again. The game stays in review.</p>
        {["windows", "linux"].filter((p) => g.builds?.[p]).map((p) => (
          <div key={p} className="gzo-deps">
            <b>{PLATFORM[p]}</b>
            {Object.entries(p === "windows" ? d.rules.win_deps : d.rules.linux_deps).map(([dep, label]) => (
              <label key={dep} className="gzo-check">
                <input type="checkbox" checked={(deps[p] || []).includes(dep)}
                       onChange={(e) => setDeps({ ...deps, [p]: e.target.checked ? [...(deps[p] || []), dep] : (deps[p] || []).filter((x) => x !== dep) })} />
                {label}
              </label>
            ))}
          </div>
        ))}
        <button type="button" className="secondary-button" onClick={() => save("dependencies", { windows: deps.windows || [], linux: deps.linux || [] }, "Dependencies saved")}>Save dependencies</button>
        <h4>Minimum system to approve</h4>
        <p className="gzo-muted">Developer asked for: {g.requirements ? `${(d.rules.gpu_tiers.find((t) => t.id === g.requirements.gpu_tier) || {}).label}, ${g.requirements.vram_gb} GB VRAM, ${g.requirements.ram_gb} GB RAM, ${g.requirements.cpu_cores} cores, ${g.requirements.disk_gb} GB disk` : "nothing"}. Players only see machines that meet what you approve.</p>
        {req && <ReqFields value={req} onChange={setReq} tiers={d.rules.gpu_tiers} maxDisk={d.rules.max_disk_gb} />}
      </section>

      <section className="gzg-box gzg-box-play">
        <h2><ShieldCheck size={18} /> Verify and publish</h2>
        <p className="gzo-muted">Tick each one after testing it yourself.</p>
        {Object.entries(d.checks).map(([k, label]) => (
          <label key={k} className="gzo-check gzr-check"><input type="checkbox" checked={!!checks[k]} onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })} /> {label}</label>
        ))}
        <label className="gzo-field">Note for the developer (needed to ask for changes or remove)
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What you tested, what to fix" />
        </label>
        <div className="gzo-row">
          {(g.status !== "approved" || g.is_update) && (
            <button className="primary-button" disabled={!allChecked} onClick={() => decide("approve")}><CheckCircle2 size={15} /> {g.is_update ? "Publish the update" : "Publish on Originals"}</button>
          )}
          {(g.status === "pending_review" || g.is_update) && <button className="secondary-button" onClick={() => decide("reject")}>Ask for changes</button>}
          {g.status !== "removed" && <button className="secondary-button" onClick={() => decide("remove")}>Remove</button>}
        </div>
        {d.game.review_history?.length > 0 && (
          <details><summary>Review history</summary>
            <ul>{d.game.review_history.map((h) => <li key={h.at}>{new Date(h.at).toLocaleString()}: {h.action} by {h.by}{h.notes ? ` — ${h.notes}` : ""}</li>)}</ul>
          </details>
        )}
      </section>
    </div>
  );
}

export default function OriginalsReview() {
  const { user } = useAuth();
  const [tab, setTab] = useState("pending_review");
  const [games, setGames] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(() => api.get("/admin/originals", { params: { status: tab } }).then((r) => setGames(r.data.games), () => setGames([])), [tab]);
  useEffect(() => { setGames(null); load(); }, [load]);
  if (user && !["admin", "sub-admin"].includes(user.role)) {
    return <div className="gzg"><div className="gzg-page"><h1 className="gzo-title">Admins only</h1><p><Link to="/originals">Back to Originals</Link></p></div></div>;
  }
  return (
    <>
      <SEO title={`Review Originals — ${GZ_NAME}`} description="Review uploaded Gamezone Originals." path="/originals/review" />
      <div className="gzg"><div className="gzg-page">
        <nav className="gzg-crumb"><Link to="/originals/studio">Originals studio</Link></nav>
        <section className="gzg-hero gzo-studio-hero"><h1>Review Originals</h1>
          <p>See what developers uploaded, test it on a machine, fix what's missing, then publish it on the Originals page.</p></section>
        <nav className="gzo-sort" aria-label="Status">
          {TABS.map(([k, label]) => <button key={k} className={tab === k ? "on" : ""} aria-pressed={tab === k} onClick={() => { setTab(k); setOpen(null); }}>{label}</button>)}
        </nav>
        <div className="gzr-layout">
          <aside className="gzr-list-col">
            {games === null && <p className="gzo-muted">Loading…</p>}
            {games?.length === 0 && <p className="gzo-muted">Nothing here.</p>}
            {games?.map((g) => (
              <button key={g.id} className={`gzr-item${open === g.id ? " on" : ""}`} onClick={() => setOpen(g.id)}>
                <b>{g.title}</b>
                <span>{g.developer_name}{g.is_update ? " · update" : ""}{Object.values(g.builds || {}).some((b) => b.scan && !b.scan.ok) ? " · check warnings" : ""}</span>
              </button>
            ))}
          </aside>
          <div>{open ? <GameReview key={open} id={open} onDone={() => { setOpen(null); load(); }} /> : <p className="gzo-muted">Pick a game on the left.</p>}</div>
        </div>
      </div></div>
    </>
  );
}
