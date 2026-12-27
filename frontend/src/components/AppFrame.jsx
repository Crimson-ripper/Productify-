import { NavLink, Link, Outlet, useLocation } from "react-router-dom";
import { Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/contexts/CreditsContext";
import { money } from "@/lib/api";

// Kaggle-style app frame (2026-12-14): a left sidebar around a site's app pages; a tab strip on phones.
// Used by the GPU console (main site) and the Gamezone app (play site). Items marked `soon` are shown
// greyed out until they exist (CLAUDE.md honesty rules); `auth` items only for signed-in users.
// theme="light": the GPU console's lime-and-white look (2026-12-15); `group` on an item starts a labelled section;
// `brand` and `header` (GPU console) replace the big button and the balance card with a logo and the console's own header;
// `sub` indents an item under the one above it (Creator Studio: Story → Lore map, 2026-12-20).
export const inPaths = (paths, p) => paths.some((c) => p === c || p.startsWith(c + "/"));

export default function AppFrame({ items, cta, label, testid, signInNote, help = "/faq", theme, look = "", brand, header }) {
  const { user } = useAuth();
  const { live: credits } = useCredits();
  const { pathname } = useLocation();
  const shown = items.filter((it) => !it.auth || user);
  return (
    <div className={theme ? `cx cx-${theme} ${look}`.trim() : "cx"} data-testid={testid}>
      <aside className="cx-side" aria-label={label}>
        {brand || <Link to={cta.to} className="cx-new" data-testid={`${testid}-cta`}>{cta.icon ? <cta.icon size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />} {cta.label}</Link>}
        <nav className="cx-nav">
          {shown.map(({ to, label: l, icon: Icon, soon, group, exact, sub, count, also = [] }, i) => [
            group && group !== shown[i - 1]?.group && <span key={`g-${group}`} className="cx-group">{group}</span>,
            soon
            ? <span key={l} className="cx-item is-soon" aria-disabled="true" title={`${l}: not available yet`}><Icon size={18} aria-hidden="true" /><span>{l}</span><small>Soon</small></span>
            : <NavLink key={to} to={to} end title={header ? l : undefined} className={({ isActive }) => (isActive || (!exact && inPaths([to, ...also].filter((x) => x !== "/"), pathname)) ? "cx-item active" : "cx-item") + (sub ? " cx-sub" : "")}>
                <Icon size={18} aria-hidden="true" /><span>{l}</span>{count > 0 && <span className="cx-count" aria-label={`${count} running`}>{count}</span>}
              </NavLink>])}
        </nav>
        <div className="cx-foot">
          {!header && user && credits != null && (
            <Link to="/credits" className="cx-balance" title="Your credit balance">
              <small>Credits</small><b>{money(credits)}</b><span>Add credits</span>
            </Link>
          )}
          {!header && !user && <Link to="/login" className="cx-balance"><small>Sign in</small><span>{signInNote}</span></Link>}
          <p className="cx-legal"><Link to={help}>Help</Link> · <Link to="/legal/terms">Terms</Link> · <Link to="/legal/privacy">Privacy</Link> · <Link to="/legal/contact">Contact</Link></p>
        </div>
      </aside>
      {header}
      <div className="cx-main"><Outlet /></div>
    </div>
  );
}
