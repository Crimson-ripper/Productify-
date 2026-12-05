import { useCallback, useEffect, useState } from "react";
import { api, getErrorMessage } from "@/lib/api";
import { Panel } from "@/components/DashboardShell";
import { toast } from "sonner";

// Gamezone test machines (2026-11-27): give a VM we already run (e.g. an E2E Networks test VM made
// from the Gamezone image) a PG Connect session code, so a tester joins with the code alone.
// Not billed; ending a code disconnects the tester but leaves the VM running.
// 2026-12-05: or pick a Gamezone Original; the machine downloads it first and PG Connect opens the game directly.
export default function AdminGzTestMachines() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ host: "", gpu: "", location: "", launcher: "steam", original_id: "", ssh_port: 22, wg_port: 51820 });
  const [originals, setOriginals] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows((await api.get("/admin/gamezone/test-sessions")).data);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't load test codes"));
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get("/admin/originals", { params: { status: "all" } })
      .then((r) => setOriginals((r.data.games || []).filter((g) => g.status !== "removed")), () => {});
  }, []);
  // While a game is being set up on a machine, refresh the list until it is ready.
  useEffect(() => {
    if (!rows.some((r) => r.status === "starting")) return undefined;
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [rows, load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post("/admin/gamezone/test-sessions", { ...form, host: form.host.trim(),
                                                                       ssh_port: Number(form.ssh_port) || 22, wg_port: Number(form.wg_port) || 51820 });
      toast.success(res.data.status === "starting"
        ? `Session code ${res.data.join_code} made. The game is being set up on the machine; the code works once it shows "Ready".`
        : `Session code ${res.data.join_code} is ready`);
      setForm((f) => ({ ...f, host: "" }));
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't create the code"));
    } finally {
      setBusy(false);
    }
  };

  const end = async (row) => {
    if (!window.confirm(`End code ${row.join_code}? Whoever is playing is disconnected. The machine keeps running.`)) return;
    try {
      await api.post(`/admin/gamezone/test-sessions/${row.id}/end`);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't end it"));
    }
  };

  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code copied");
    } catch {
      toast.error("Couldn't copy; select the code instead");
    }
  };

  return (
    <Panel title="Gamezone test machines">
      <p className="dash-note">Give a test VM a PG Connect session code. The tester installs PG Connect, enters the code and plays: no WireGuard or other setup. The VM must use the Gamezone image and accept the backend's Gamezone SSH key. Not billed; ending a code doesn't stop the VM.</p>
      <form className="dash-form" onSubmit={create}>
        <div className="three-col">
          <label>Public IP address<input required value={form.host} onChange={set("host")} placeholder="216.48.177.6" maxLength={15} inputMode="decimal" /></label>
          <label>GPU<input value={form.gpu} onChange={set("gpu")} placeholder="Tesla T4" maxLength={40} /></label>
          <label>Location<input value={form.location} onChange={set("location")} placeholder="Delhi, IN" maxLength={60} /></label>
          <label>SSH port<input type="number" value={form.ssh_port} onChange={set("ssh_port")} /></label>
          <label>WireGuard port (UDP)<input type="number" value={form.wg_port} onChange={set("wg_port")} /></label>
          <label>Game
            <select value={form.original_id ? `o:${form.original_id}` : form.launcher}
                    onChange={(e) => {
                      const v = e.target.value;
                      setForm((f) => (v.startsWith("o:") ? { ...f, original_id: v.slice(2) } : { ...f, launcher: v, original_id: "" }));
                    }}>
              <option value="steam">Steam</option>
              <option value="epic">Epic Games</option>
              {originals.length > 0 && (
                <optgroup label="Gamezone Originals (opens the game directly)">
                  {originals.map((g) => <option key={g.id} value={`o:${g.id}`}>{g.title} ({g.status.replace("_", " ")})</option>)}
                </optgroup>
              )}
            </select>
          </label>
          <div className="dash-form-actions" style={{ alignSelf: "end" }}><button className="primary-button" disabled={busy}>{busy ? "Checking the machine…" : "Create session code"}</button></div>
        </div>
      </form>
      {rows.length === 0 ? <p className="dash-note">No active test codes.</p> : (
        <div className="dash-table-wrap">
          <table className="dash-table">
            <thead><tr><th>Code</th><th>Machine</th><th>Game</th><th>Created</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><strong style={{ fontFamily: "monospace", letterSpacing: 1 }}>{r.join_code}</strong>{" "}<button className="link-button" onClick={() => copy(r.join_code)}>Copy</button></td>
                  <td>{[r.gpu, r.location, r.vm_host].filter(Boolean).join(" · ")}</td>
                  <td>
                    {r.original_title || (r.launcher === "epic" ? "Epic Games" : "Steam")}
                    {r.status === "starting" && <div className="dash-note">Setting up: {r.setup_detail || "downloading the game"}</div>}
                    {r.status === "running" && r.original_title && <div className="dash-note">Ready</div>}
                  </td>
                  <td>{r.created_at ? new Date(r.created_at).toLocaleString() : "—"}</td>
                  <td><button className="link-button" onClick={() => end(r)}>End code</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
