import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { X, Zap, Loader2, HardDrive, CheckCircle2, Cpu, MapPin } from "lucide-react";
import { toast } from "sonner";
import { api, money, getErrorMessage } from "@/lib/api";
import { DEFAULT_TEMPLATES } from "@/lib/templates";
import { DISK_PRICE_PER_GB_HOUR, MIN_CREDITS_TO_LAUNCH, hourlyTotal } from "@/lib/compute";
import { useCredits } from "@/contexts/CreditsContext";
import { storeLink } from "@/lib/creditStore";
import TemplateIcon from "@/components/TemplateIcon";
import Availability, { availabilityOf, UNAVAILABLE_REASON } from "@/components/Availability";

// Console launch panel: start an instance from the Machines list without leaving it (same API as /rentals/reserve/:id).
export default function LaunchPanel({ rental, onClose, onLaunched }) {
  const navigate = useNavigate();
  const { live: credits, refreshCredits } = useCredits();
  const [templates, setTemplates] = useState(DEFAULT_TEMPLATES);
  const [tpl, setTpl] = useState("jupyter-pytorch");
  const [disk, setDisk] = useState(50);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    refreshCredits();
    api.get("/instances/templates").then((r) => Array.isArray(r.data) && r.data.length && setTemplates(r.data)).catch(() => {});
    ref.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, refreshCredits]);

  const perHour = hourlyTotal(rental.price, disk);
  const bal = Number(credits || 0);
  const avail = availabilityOf(rental);
  const canLaunch = avail === "available" && bal >= MIN_CREDITS_TO_LAUNCH;

  const launch = async () => {
    if (!canLaunch) return;
    setBusy(true);
    try {
      const res = await api.post("/instances/deploy", { rental_id: rental.id, template_id: tpl, disk_size_gb: Number(disk) });
      toast.success("Container started.");
      onLaunched?.(res.data.id);
      navigate(`/instances/${res.data.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't start the instance"));
      setBusy(false);
    }
  };

  return (
    <div className="lp-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="lp" role="dialog" aria-modal="true" aria-label={`Start an instance on ${rental.gpu}`} tabIndex={-1} ref={ref} data-testid="launch-panel">
        <header className="lp-head">
          <div><small>New instance · closed beta</small><h2>{rental.title}</h2></div>
          <button type="button" className="lp-x" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </header>
        <div className="lp-body">
          <ul className="lp-facts">
            <li><Cpu size={14} aria-hidden="true" /> {rental.gpu} · {rental.vram}</li>
            {rental.location && <li><MapPin size={14} aria-hidden="true" /> {rental.location}</li>}
            <li><Availability r={rental} /></li>
          </ul>

          <h3>Environment</h3>
          <div className="lp-tpls">
            {templates.map((t) => (
              <button type="button" key={t.id} className={tpl === t.id ? "lp-tpl active" : "lp-tpl"} onClick={() => setTpl(t.id)} aria-pressed={tpl === t.id}>
                <TemplateIcon id={t.id} size={18} />
                <span><b>{t.name}</b><small>{t.description}</small></span>
                {tpl === t.id && <CheckCircle2 size={17} aria-hidden="true" />}
              </button>
            ))}
          </div>

          <h3>Disk</h3>
          <label className="lp-disk" htmlFor="lp-disk"><HardDrive size={15} aria-hidden="true" /> {disk} GB <small>+{money(disk * DISK_PRICE_PER_GB_HOUR)}/hour</small></label>
          <input id="lp-disk" type="range" min="20" max="500" step="10" value={disk} onChange={(e) => setDisk(Number(e.target.value))} />

          <h3>Session</h3>
          <ul className="lp-soon">
            <li><span>Stop automatically when idle</span><small>Soon</small></li>
            <li><span>Spending cap for this session</span><small>Soon</small></li>
          </ul>
          <p className="lp-note">You work in a browser terminal. When you stop the instance, the container and its files are deleted.</p>
        </div>
        <footer className="lp-foot">
          <div className="lp-cost">
            <b>{money(perHour)} <small>/ hour</small></b>
            <span>{credits == null ? "Checking your credits…" : perHour > 0 ? `Your ${money(bal)} covers about ${(bal / perHour).toFixed(1)} hours` : ""}</span>
          </div>
          <button type="button" className="primary-button" onClick={launch} disabled={busy || !canLaunch} data-testid="launch-panel-start">
            {busy ? <><Loader2 size={17} className="spin" /> Starting…</> : <><Zap size={17} /> Start instance</>}
          </button>
          {!canLaunch && credits != null && (
            <p className="lp-why">{avail !== "available" ? UNAVAILABLE_REASON[avail] : <>You need at least {money(MIN_CREDITS_TO_LAUNCH)} in credits. <Link to={storeLink({ need: Math.max(MIN_CREDITS_TO_LAUNCH, perHour) - bal, back: "/rentals", what: `an hour on ${rental.gpu}` })}>Add credits</Link></>}</p>
          )}
          <Link to={`/rentals/reserve/${rental.id}`} className="lp-full">Open the full page</Link>
        </footer>
      </aside>
    </div>
  );
}
