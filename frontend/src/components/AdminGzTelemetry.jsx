import { Fragment, useCallback, useEffect, useState } from "react";
import { api, getErrorMessage } from "@/lib/api";
import { toast } from "sonner";

// Stream telemetry Arcadia sends while a player streams (2026-12-07): one sample per 20 s per session.
const fmt = (v, unit = "", digits = 0) => (v === undefined || v === null ? "–" : `${Number(v).toFixed(digits)}${unit}`);
const mins = (s) => (s === undefined ? "–" : `${Math.floor(s / 60)}m ${s % 60}s`);
const cell = { padding: "8px 12px", borderBottom: "1px solid var(--line)" };

export default function AdminGzTelemetry() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(null);
  const [samples, setSamples] = useState([]);

  const load = useCallback(async () => {
    try {
      setRows((await api.get("/admin/gamezone/telemetry")).data);
    } catch (e) {
      toast.error(getErrorMessage(e, "Couldn't load Arcadia telemetry"));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggle = async (id) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id);
    setSamples([]);
    try {
      setSamples((await api.get(`/admin/gamezone/telemetry/${id}`)).data);
    } catch (e) {
      toast.error(getErrorMessage(e, "Couldn't load samples"));
    }
  };

  return (
    <div style={{ background: "#fff", border: "1px solid var(--line)", marginBottom: 24 }} data-testid="admin-gz-telemetry">
      <div style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <b>Arcadia stream telemetry ({rows.length})</b>
        <button type="button" className="secondary-button" onClick={load}>Refresh</button>
      </div>
      {rows.length === 0 ? (
        <p style={{ padding: "0 16px 16px", color: "var(--muted)", margin: 0 }}>No Gamezone session has sent telemetry yet (Arcadia 0.2.4+).</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem", textAlign: "left" }}>
            <thead>
              <tr style={{ color: "var(--muted)", fontSize: "0.76rem", textTransform: "uppercase" }}>
                {["Code", "Player", "Machine", "Status", "Runtime", "Idle", "FPS", "Bitrate", "Latency", "Loss", "Decoder", "Resolution", "App / OS", "Samples"].map((h) => <th key={h} style={cell}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr onClick={() => toggle(r.id)} style={{ cursor: "pointer" }}>
                    <td style={cell}><code>{r.join_code}</code>{r.test_machine && " (test)"}</td>
                    <td style={cell}>{r.renter_name || r.user_id}</td>
                    <td style={cell}>{r.gpu} {r.location && `· ${r.location}`}</td>
                    <td style={cell}>{r.status}</td>
                    <td style={cell}>{mins(r.last.runtime_s)}</td>
                    <td style={cell}>{mins(r.last.idle_s)}</td>
                    <td style={cell}>{fmt(r.last.fps, "", 1)}</td>
                    <td style={cell}>{fmt(r.last.bitrate_kbps / 1000, " Mbps", 1)}</td>
                    <td style={cell}>{fmt(r.last.rtt_ms, " ms")}</td>
                    <td style={cell}>{fmt(r.last.net_drop_pct, "%", 2)}</td>
                    <td style={cell}>{r.last.decoder || "–"} {r.last.codec}</td>
                    <td style={cell}>{r.last.resolution || "–"}</td>
                    <td style={cell}>{r.last.app_version} · {r.last.os}</td>
                    <td style={cell}>{r.samples}</td>
                  </tr>
                  {open === r.id && (
                    <tr>
                      <td colSpan={14} style={{ ...cell, background: "#f8f9fa" }}>
                        {samples.length === 0 ? "Loading…" : (
                          <div style={{ maxHeight: 260, overflowY: "auto", fontFamily: "monospace", fontSize: "0.78rem" }}>
                            {samples.map((s) => (
                              <div key={s.at}>{s.at} · run {mins(s.runtime_s)} · idle {mins(s.idle_s)} · {fmt(s.fps, " fps", 1)} · {fmt(s.bitrate_kbps / 1000, " Mbps", 1)} · {fmt(s.rtt_ms, " ms")} · loss {fmt(s.net_drop_pct, "%", 2)} · decode {fmt(s.decode_ms, " ms", 1)}</div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
