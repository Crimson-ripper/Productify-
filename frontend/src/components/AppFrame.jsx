import { useEffect, useRef, useState } from "react";
import { NavLink, Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import ConsoleHeader from "@/components/console/ConsoleHeader";
import "@/console.css";
import "@/gpu-console.css";

// One frame for the three consoles (2026-12-27): GPU console, Creator Studio and the Gamezone app. A forest side panel with
// the logo (it collapses to icons, remembered in this browser), the console's own header, and the page. The website navbar and
// footer are hidden around it (App.js). Items marked `soon` are greyed out until they exist; `auth` items need a sign-in;
// `group` starts a labelled section; `sub` indents an item under the one above; `exact` items don't light up on deeper paths.
export const inPaths = (paths, p) => paths.some((c) => p === c || p.startsWith(c + "/"));

export default function AppFrame({ items, cta, menu, label, testid, look = "", mark = "P", name, help = "/faq" }) {
  const { user } = useAuth();
  const [min, setMin] = useState(() => { try { return localStorage.getItem("pfy_side") === "min"; } catch { return false; } });
  const toggle = () => { setMin(!min); try { localStorage.setItem("pfy_side", min ? "full" : "min"); } catch { /* private mode: just not remembered */ } };
  const { pathname } = useLocation();
  const side = useRef(null);
  useEffect(() => {                                        // phones: bring the current page into view in the menu strip
    const a = side.current, on = a?.querySelector(".cx-item.active");
    if (on && a.scrollWidth > a.clientWidth) a.scrollLeft += on.getBoundingClientRect().left - a.getBoundingClientRect().left - (a.clientWidth - on.offsetWidth) / 2;
  }, [pathname]);
  const shown = items.filter((it) => !it.auth || user);
  return (
    <div className={`cx cx-light cx-gpu ${look} ${min ? "min" : ""}`} data-testid={testid}>
      <aside ref={side} className="cx-side" aria-label={label}>
        <Link to="/" className="cx-brand" title={`${menu.home} (home page)`}><span className="cx-mark">{mark}</span><span>{name}</span></Link>
        <nav className="cx-nav">
          {shown.map(({ to, label: l, icon: Icon, soon, group, exact, sub, count, countLabel = "running" }, i) => [
            group && group !== shown[i - 1]?.group && <span key={`g-${group}`} className="cx-group">{group}</span>,
            soon
              ? <span key={l} className="cx-item is-soon" aria-disabled="true" title={`${l}: not available yet`}><Icon size={18} aria-hidden="true" /><span>{l}</span><small>Soon</small></span>
              : <NavLink key={to} to={to} end={!!exact} title={l} className={({ isActive }) => `cx-item${isActive ? " active" : ""}${sub ? " cx-sub" : ""}`}>
                  <Icon size={18} aria-hidden="true" /><span>{l}</span>{count > 0 && <span className="cx-count" aria-label={`${count} ${countLabel}`}>{count}</span>}
                </NavLink>])}
        </nav>
        <div className="cx-foot">
          <p className="cx-legal"><Link to={help}>Help</Link> · <Link to="/legal/terms">Terms</Link> · <Link to="/legal/privacy">Privacy</Link> · <Link to="/legal/contact">Contact</Link></p>
        </div>
      </aside>
      <ConsoleHeader items={items} cta={cta} menu={menu} mark={mark} onToggle={toggle} collapsed={min} />
      <div className="cx-main"><Outlet /></div>
    </div>
  );
}
