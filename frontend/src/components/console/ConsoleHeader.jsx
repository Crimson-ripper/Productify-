import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Globe, LogOut, PanelLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/contexts/CreditsContext";
import { money } from "@/lib/api";

// The consoles' own header (2026-12-26). The website navbar is hidden here, so the account menu also leads back to the site.
// menu: { home: name of the website, links: [{ to | href, label, adminLabel, icon }] }
export default function ConsoleHeader({ items, cta, menu, mark, onToggle, collapsed }) {
  const { user, logout } = useAuth();
  const { live: credits, running } = useCredits();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    const onDown = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey); document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);
  const page = items.filter((i) => i.to && (pathname === i.to || pathname.startsWith(`${i.to}/`))).sort((a, b) => b.to.length - a.to.length)[0];
  const sub = page && pathname.slice(page.to.length + 1);
  const admin = user && (user.role === "admin" || user.role === "sub-admin");
  const name = user?.name || "Account";
  return (
    <div className="cx-head" data-testid="console-header">
      <button type="button" className="cx-ic" onClick={onToggle} aria-label={collapsed ? "Expand side panel" : "Collapse side panel"} aria-expanded={!collapsed}><PanelLeft size={18} aria-hidden="true" /></button>
      <Link to="/" className="cx-mark cx-mark-sm" aria-label={menu.home}>{mark}</Link>
      <span className="cx-where">{page && (sub ? <><Link to={page.to}>{page.label}</Link> / <span>{sub}</span></> : page.label)}</span>
      {user && credits != null && <Link to="/credits" className="cx-bal" data-testid="nav-credits" aria-label={`Credits ${money(credits)}${running ? ", a machine is running" : ""}. Add credits`}><span>Credits</span><b>{money(credits)}</b></Link>}
      <Link to={cta.to} className="cx-go" aria-label={cta.label} data-testid="console-cta"><cta.icon size={16} aria-hidden="true" /><span>{cta.label}</span></Link>
      {user ? (
        <div className="cx-acc" ref={box}>
          <button type="button" className="cx-av" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${name}`} data-testid="account-button">
            {user.avatar_url ? <img src={user.avatar_url} alt="" /> : name[0]}
          </button>
          {open && (
            <div className="cx-menu" role="menu" data-testid="account-menu">
              <div><b>{name}</b><small>{user.email}</small></div>
              <Link role="menuitem" to="/"><Globe size={16} aria-hidden="true" /> {menu.home}</Link>
              {menu.links.map(({ to, href, label, adminLabel, icon: Ic }) => { const body = <><Ic size={16} aria-hidden="true" /> {(admin && adminLabel) || label}</>;
                return href ? <a key={label} role="menuitem" href={href}>{body}</a> : <Link key={label} role="menuitem" to={to}>{body}</Link>; })}
              <button role="menuitem" type="button" onClick={() => { logout(); navigate("/"); }} data-testid="menu-signout-button"><LogOut size={16} aria-hidden="true" /> Sign out</button>
            </div>
          )}
        </div>
      ) : <Link to="/login" className="cx-bal" data-testid="account-button">Sign in</Link>}
    </div>
  );
}
