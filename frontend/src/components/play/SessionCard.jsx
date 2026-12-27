import { useEffect, useRef, useState } from "react";
import { Copy, Play } from "lucide-react";
import { JugnuScene } from "@/components/console/Jugnu";
import { clock } from "@/lib/compute";
import { gpuClass, shortGpu } from "@/lib/gpu";
import { track } from "@/lib/analytics";
import { APP_NAME } from "@/lib/site";
import { fmtTime } from "@/lib/useGamezonePlay";

// The player's current session, on Home and Play. Time and cost count up between the server's updates.
export default function SessionCard({ s, onEnd, onCopy, busy, more }) {
  const at = useRef(Date.now());
  const [, tick] = useState(0);
  useEffect(() => { at.current = Date.now(); }, [s]);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const name = shortGpu(s.gpu) || "gaming machine";
  if (s.status !== "running") return (
    <div className={`gz-now ${gpuClass(s.gpu)}`} role="status">
      <JugnuScene kind="boot" fill />
      <div><h2>Jugnu is setting up your {name}</h2><p>Usually 5 to 10 minutes{s.location ? `, in ${s.location}` : ""}. You aren't charged until it's ready.{s.setup_detail ? ` Now: ${s.setup_detail}` : ""}</p>
        <div className="cg-acts">{onEnd && <button type="button" className="cg-btn ghost" onClick={onEnd} disabled={busy}>Cancel</button>}{more}</div></div>
    </div>);
  const extra = (Date.now() - at.current) / 1000;
  return (
    <div className="gz-now">
      <JugnuScene kind="play" fill />
      <div>
        <p>{s.original_title ? `${s.original_title}, ` : ""}{name}{s.location ? ` in ${s.location}` : ""}. Session code:</p>
        {s.join_code && <span className="gz-code">{s.join_code}{onCopy && <button type="button" onClick={onCopy} aria-label="Copy session code"><Copy size={16} /></button>}</span>}
        <p><b className="cg-n">{clock((s.runtime_seconds || 0) + extra)}</b> played, <b className="cg-n">${(Number(s.cost || 0) + (s.promo_only ? 0 : extra / 3600 * Number(s.hourly_price || 0))).toFixed(4)}</b> so far{s.minutes_left != null ? `, about ${fmtTime(s.minutes_left * 60)} left` : ""}</p>
        <div className="cg-acts">{s.connect_url && <a className="cg-btn go" href={s.connect_url} onClick={() => track("cta_click", { cta_name: "gamezone_launch" })}><Play size={16} aria-hidden="true" /> Open in {APP_NAME}</a>}
          {onEnd && <button type="button" className="cg-btn ghost" onClick={onEnd} disabled={busy}>End session</button>}{more}</div>
      </div>
    </div>);
}
