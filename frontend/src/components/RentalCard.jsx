import { Link } from "react-router-dom";
import { ArrowRight, Cpu, MapPin } from "lucide-react";
import { money } from "@/lib/api";
import GpuVisual from "@/components/GpuVisual";
import { gpuClass } from "@/lib/gpu";
import Availability, { availabilityOf } from "@/components/Availability";

// onLaunch (console Machines list, signed in): Reserve opens the launch panel instead of the reserve page.
export default function RentalCard({ r, onLaunch }) {
  return (
    <article className={`rental-card ${gpuClass(r.gpu)}`} data-testid={`rental-card-${r.id}`}>
      <Link to={`/rental/${r.id}`} className="rental-card-visual" aria-label={r.title}><GpuVisual rental={r} /></Link>
      <div className="rental-info">
        <div className="node-status-row">
          <Availability r={r} />
          {r.partner
            ? <span className="node-status node-verified" title="Run by our partner Vast.ai; rented and billed through Productify">· Partner machine (Vast.ai)</span>
            : r.is_verified && <span className="node-status node-verified">· Hardware checked</span>}
        </div>
        <h3><Link to={`/rental/${r.id}`}>{r.title}</Link></h3>
        <div className="spec-row">
          <span><Cpu size={14} />{r.gpu}</span>
          <span>{r.vram}</span>
          {r.location && <span><MapPin size={13} />{r.location}</span>}
        </div>
        <div className="rental-bottom">
          <strong>{money(r.price)} <small>/ hour</small></strong>
          {availabilityOf(r) === "available" && onLaunch ? (
            <button type="button" className="dark-button" onClick={() => onLaunch(r)} data-testid={`rent-node-${r.id}-button`}>
              Launch <ArrowRight size={14} />
            </button>
          ) : availabilityOf(r) === "available" ? (
            <Link to={`/rentals/reserve/${r.id}`} className="dark-button" data-testid={`rent-node-${r.id}-button`}>
              Reserve <ArrowRight size={14} />
            </Link>
          ) : (
            <Link to={`/rental/${r.id}`} className="dark-button" data-testid={`rent-node-${r.id}-button`}>View</Link>
          )}
        </div>
      </div>
    </article>
  );
}
