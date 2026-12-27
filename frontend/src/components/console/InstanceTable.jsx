import { Link } from "react-router-dom";
import GpuChip from "@/components/console/GpuChip";
import { api, money } from "@/lib/api";
import { clock } from "@/lib/compute";
import { shortGpu } from "@/lib/gpu";

const LABEL = { running: ["Running", "ok"], starting: ["Starting", "warn"], finding: ["Finding a machine", "warn"], paused: ["Paused", "hold"], terminated: ["Ended", ""], failed: ["Failed", "bad"] };
export function StatusDot({ status }) {
  const [t, c] = LABEL[status] || [status, ""];
  return <span className={`cg-st ${c}`}>{t}</span>;
}
// Ends a machine after the user confirms. Returns false when they cancel.
export async function stopInstance(i) {
  if (!window.confirm(`Stop ${i.template_name || "this machine"}? Billing stops, and the container and its files are deleted.`)) return false;
  await api.post(`/instances/${i.id}/action`, { action: "terminate" });
  return true;
}

export default function InstanceTable({ rows, seconds, cost, onStop, onAction }) {
  return (
    <table className="cg-t">
      <thead><tr><th>Instance</th><th>Status</th><th>GPU</th><th className="r">Time</th><th className="r">Cost</th><th><span className="jsr">Actions</span></th></tr></thead>
      <tbody>
        {rows.map((i) => {
          const boot = i.status === "starting" || i.status === "finding", ended = i.status === "terminated" || i.status === "failed";
          return (
            <tr key={i.id} className={i.status === "running" ? "is-live" : boot ? "is-boot" : ""}>
              <td><span className="cg-name"><GpuChip gpu={i.gpu} vram={i.vram} /><Link to={`/instances/${i.id}`}><b>{i.template_name || "Container"}</b><small>{i.id}</small></Link></span></td>
              <td><StatusDot status={i.status} /></td>
              <td><b>{shortGpu(i.gpu) || "–"}</b><small>{i.hourly_price == null ? "Price shown when ready" : `${money(i.hourly_price)} an hour`}</small></td>
              <td className="r cg-n">{boot ? "–" : clock(seconds(i))}</td>
              <td className="r cg-n">{boot ? "–" : i.status === "running" ? `$${cost(i).toFixed(4)}` : money(cost(i))}</td>
              <td className="r act">
                {ended && i.rental_id && i.kind !== "partner" && i.kind !== "game" && <Link className="cg-btn sm" to={`/rentals/reserve/${i.rental_id}`}>Launch again</Link>}
                <Link className="cg-btn sm" to={`/instances/${i.id}`}>Open</Link>
                {onAction && i.status === "paused" && <button type="button" className="cg-btn sm" onClick={() => onAction(i, "resume")}>Resume</button>}
                {onStop && !ended && <button type="button" className="cg-btn sm stop" onClick={() => onStop(i)}>Stop</button>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
