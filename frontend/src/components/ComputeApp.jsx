import { NavLink, Link, Outlet, useLocation } from "react-router-dom";
import { Home, Cpu, Server, LayoutTemplate, HardDrive, Wallet, Settings, Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/contexts/CreditsContext";
import { money } from "@/lib/api";

// GPU console frame (2026-12-14): one Kaggle-style app around the compute pages, on their existing URLs.
// Templates and Storage are shown as "Soon" until they exist (CLAUDE.md honesty rules: nothing that doesn't work).
const ITEMS = [
  { to: "/compute", label: "Home", icon: Home, auth: true },
  { to: "/rentals", label: "Machines", icon: Cpu },
  { to: "/instances", label: "My instances", icon: Server, auth: true },
  { label: "Templates", icon: LayoutTemplate, soon: true },
  { label: "Storage", icon: HardDrive, soon: true },
  { to: "/credits", label: "Credits & usage", icon: Wallet, auth: true },
  { to: "/profile", label: "Settings", icon: Settings, auth: true },
];
// Paths that render inside the console (App.js also hides the marketing footer on these).
export const CONSOLE_PATHS = ["/compute", "/rentals", "/instances", "/credits", "/profile"];
export const isConsolePath = (p) => CONSOLE_PATHS.some((c) => p === c || p.startsWith(c + "/"));

export default function ComputeApp() {
  const { user } = useAuth();
  const { live: credits } = useCredits();
  const { pathname } = useLocation();
  const items = ITEMS.filter((it) => !it.auth || user);
  return (
    <div className="cx" data-testid="compute-console">
      <aside className="cx-side" aria-label="GPU console">
        <Link to="/rentals?available=1" className="cx-new" data-testid="cx-new-instance"><Plus size={17} aria-hidden="true" /> New instance</Link>
        <nav className="cx-nav">
          {items.map(({ to, label, icon: Icon, soon }) => soon
            ? <span key={label} className="cx-item is-soon" aria-disabled="true" title="Not available yet"><Icon size={18} aria-hidden="true" /><span>{label}</span><small>Soon</small></span>
            : <NavLink key={to} to={to} className={({ isActive }) => (isActive || (to === "/instances" && pathname.startsWith("/instances/")) ? "cx-item active" : "cx-item")}>
                <Icon size={18} aria-hidden="true" /><span>{label}</span>
              </NavLink>)}
        </nav>
        <div className="cx-foot">
          {user && credits != null && (
            <Link to="/credits" className="cx-balance" title="Your credit balance">
              <small>Credits</small><b>{money(credits)}</b><span>Add credits</span>
            </Link>
          )}
          {!user && <Link to="/login" className="cx-balance"><small>Sign in</small><span>to launch and track machines</span></Link>}
          <p className="cx-legal"><Link to="/faq">Help</Link> · <Link to="/legal/terms">Terms</Link> · <Link to="/legal/privacy">Privacy</Link> · <Link to="/legal/contact">Contact</Link></p>
        </div>
      </aside>
      <div className="cx-main"><Outlet /></div>
    </div>
  );
}
