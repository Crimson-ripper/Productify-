import GpuChip from "@/components/console/GpuChip";
import { money } from "@/lib/api";
import { clock } from "@/lib/compute";
import { shortGpu } from "@/lib/gpu";
import { APP_NAME } from "@/lib/site";

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–");
const STATE = { finding: ["Setting up", "warn"], starting: ["Setting up", "warn"], running: ["Running", "ok"], terminated: ["Ended", ""], failed: ["Failed", "bad"] };

export default function SessionTable({ rows }) {
  return (
    <table className="cg-t gz-t">
      <thead><tr><th>Machine</th><th>Status</th><th>Started</th><th className="r">Time</th><th className="r">Cost</th></tr></thead>
      <tbody>{rows.map((s) => { const [t, c] = STATE[s.status] || [s.status, ""]; return (
        <tr key={s.id} className={s.status === "running" ? "is-live" : ""}>
          <td><span className="cg-name"><GpuChip gpu={s.gpu} vram={s.vram || s.vram_gb} /><span><b>{s.original_title || shortGpu(s.gpu) || "Machine"}</b><small>{[s.original_title && shortGpu(s.gpu), s.location, s.hourly_price != null && `${money(s.hourly_price)} an hour`].filter(Boolean).join(", ")}</small></span></span></td>
          <td><span className={`cg-st ${c}`}>{t}</span>{s.status === "running" && s.connect_url ? <small><a href={s.connect_url}>Open in {APP_NAME}</a></small> : s.end_reason && <small>{s.end_reason}</small>}</td>
          <td>{when(s.created_at)}</td>
          <td className="r cg-n">{clock(s.runtime_seconds || 0)}</td>
          <td className="r cg-n">{money(s.player_cost || 0)}</td>
        </tr>); })}</tbody>
    </table>);
}
