import { Link, NavLink, useNavigate, useLocation } from "react-router-dom";
import { Search, ShoppingBag, UserRound, Menu, X, LogOut, LayoutDashboard, ShieldCheck, Package, Zap, ChevronDown, Wallet, Cpu } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { money } from "@/lib/api";
import { useCredits } from "@/contexts/CreditsContext";
import { useCart } from "@/contexts/CartContext";
import { useEffect, useRef, useState } from "react";
import { MARKETPLACE_ENABLED, THEME_A } from "@/lib/features";
import { GZ_NAME, IS_PLAY, MAIN_URL, PLAY_URL } from "@/lib/site";
import { isConsolePath } from "@/components/ComputeApp";
import { isCreatorPath } from "@/components/CreatorApp";
import { isGamezoneAppPath } from "@/components/GamezoneApp";

// Compute journey first, then the marketplace.
const NAV = IS_PLAY ? [
  { to: "/", label: "Play", testid: "nav-play-link" },
  { to: "/games", label: "Games", testid: "nav-games-link" },
  { to: "/originals", label: "Originals", testid: "nav-originals-link" },
] : [
  { to: "/rent-compute", label: "Rent compute", testid: "nav-rent-compute-link" },
  { to: "/earn-with-hardware", label: "Earn with hardware", testid: "nav-earn-link" },
  // Redesign A: the two journeys plus how pricing works and the FAQ.
  ...(THEME_A ? [{ to: "/pricing", label: "Pricing", testid: "nav-pricing-link" }, { to: "/faq", label: "FAQ", testid: "nav-faq-link" }] : []),
];
// On the play site this column links back to Productify. On the main site Gamezone sits in the
// Services dropdown (2026-12-04) and goes to play.productifynow.com once REACT_APP_PLAY_URL is set.
const MARKET = IS_PLAY ? [
  { href: MAIN_URL, label: "Productify", testid: "nav-productify-link" },
] : [
  ...(MARKETPLACE_ENABLED ? [
    { to: "/shop", label: "Shop", testid: "nav-shop-link" },
    { to: "/sell", label: "Sell", testid: "nav-sell-link" },
  ] : []),
];
// "Services" dropdown (main site only): GPU rentals (moved here from the top bar, 2026-12-14), Gamezone and Creator Studio.
const SERVICES = IS_PLAY ? [] : [
  { to: "/rentals", label: "GPU rentals", note: "Rent a GPU by the hour", testid: "nav-rentals-link" },
  { ...(PLAY_URL ? { href: PLAY_URL } : { to: "/gamezone" }), label: "Gamezone", note: "Play your own games on a cloud GPU", testid: "nav-gamezone-link" },
  { to: "/creator-studio", label: "Creator Studio", note: "Manhwa, images and video · early access", testid: "nav-creator-studio-link" },
];

export default function Navbar() {
  const { user, logout } = useAuth();
  const { cart } = useCart();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const servicesRef = useRef(null);
  const hoverOpenedAt = useRef(0); // a click right after hover-open must not close the menu again
  const servicesActive = SERVICES.some((sv) => sv.to && pathname.startsWith(sv.to));
  const [q, setQ] = useState("");
  const searchRef = useRef(null);
  const accountRef = useRef(null);
  const isAdmin = user && (user.role === "admin" || user.role === "sub-admin");
  const firstName = user?.name ? user.name.split(" ")[0] : "Account";
  // Live credit balance (shared, refreshed in CreditsContext): navbar chip and account menu.
  const { live: credits, running, refreshCredits } = useCredits();
  useEffect(() => { if (accountOpen || menuOpen) refreshCredits(); }, [accountOpen, menuOpen, refreshCredits]);
  const lowCredit = credits != null && credits < 1;
  const close = () => setMenuOpen(false);

  // Close menus on navigation, Escape, or a click outside.
  useEffect(() => { setMenuOpen(false); setAccountOpen(false); setSearchOpen(false); }, [pathname]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") { setAccountOpen(false); setSearchOpen(false); setMenuOpen(false); } };
    const onDown = (e) => { if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, []);
  useEffect(() => { if (searchOpen) searchRef.current?.focus(); }, [searchOpen]);

  const onSearch = (e) => {
    e.preventDefault();
    if (q.trim()) { navigate(`/shop?q=${encodeURIComponent(q.trim())}`); setSearchOpen(false); }
  };

  return (
    <>
      {/* GPU console pages get the light (lime-and-white) top bar, 2026-12-15 */}
      <header className={(IS_PLAY ? isGamezoneAppPath(pathname) : THEME_A || isConsolePath(pathname) || isCreatorPath(pathname)) ? "topbar nb nb-light" : "topbar nb"}>
        <Link to="/" className="brand" data-testid="brand-link" aria-label={IS_PLAY ? `${GZ_NAME} home` : "Productify home"}>
          <span className="brand-mark">{IS_PLAY ? GZ_NAME[0] : "P"}</span>
          <span>{IS_PLAY ? GZ_NAME.toLowerCase() : "productify"}<span className="brand-dot">.</span></span>
        </Link>

        <nav className="main-nav nb-links" data-testid="main-navigation" aria-label="Main">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.to === "/"} data-testid={n.testid}>{n.label}</NavLink>)}
          <span className="nb-sep" aria-hidden="true" />
          {MARKET.map((n) => n.href
            ? <a key={n.href} href={n.href} data-testid={n.testid} className="nb-market">{n.label}</a>
            : <NavLink key={n.to} to={n.to} data-testid={n.testid} className="nb-market">{n.label}</NavLink>)}
          {SERVICES.length > 0 && <div className="nb-services" ref={servicesRef}
            onMouseEnter={() => { hoverOpenedAt.current = Date.now(); setServicesOpen(true); }} onMouseLeave={() => setServicesOpen(false)}
            onBlur={(e) => { if (!servicesRef.current?.contains(e.relatedTarget)) setServicesOpen(false); }}>
            <button type="button" className={servicesActive ? "nb-services-btn active" : "nb-services-btn"}
              aria-haspopup="true" aria-expanded={servicesOpen} data-testid="nav-services-button"
              onClick={() => setServicesOpen((s) => (s && Date.now() - hoverOpenedAt.current < 600 ? true : !s))}
              onKeyDown={(e) => { if (e.key === "Escape") setServicesOpen(false); }}>
              Services <ChevronDown size={15} className={servicesOpen ? "nb-chev is-open" : "nb-chev"} />
            </button>
            {servicesOpen && (
              <div className="nb-services-menu" role="menu" data-testid="nav-services-menu">
                {SERVICES.map((sv) => sv.href
                  ? <a key={sv.label} href={sv.href} role="menuitem" data-testid={sv.testid}><b>{sv.label}</b><small>{sv.note}</small></a>
                  : <Link key={sv.label} to={sv.to} role="menuitem" data-testid={sv.testid} onClick={() => setServicesOpen(false)}>
                      <b>{sv.label}</b><small>{sv.note}</small>
                    </Link>)}
              </div>
            )}
          </div>}
        </nav>

        <div className="header-actions nb-actions">
          {!IS_PLAY && (MARKETPLACE_ENABLED || !THEME_A) && <form className={searchOpen ? "nb-search is-open" : "nb-search"} onSubmit={onSearch} role="search" data-testid="header-search-form">
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onBlur={() => !q && setSearchOpen(false)}
              placeholder="Search the shop"
              aria-label="Search the shop"
              data-testid="header-search-input"
              tabIndex={searchOpen ? 0 : -1}
            />
            <button type={searchOpen ? "submit" : "button"} className="nb-icon" aria-label={searchOpen ? "Search" : "Open search"}
              onClick={(e) => { if (!searchOpen) { e.preventDefault(); setSearchOpen(true); } }}>
              <Search size={19} />
            </button>
          </form>}

          {MARKETPLACE_ENABLED && (
            <Link to="/cart" className="nb-icon nb-bag bag-button" data-testid="cart-button" aria-label={`Bag, ${cart.length} item${cart.length === 1 ? "" : "s"}`}>
              <ShoppingBag size={19} />
              {cart.length > 0 && <b>{cart.length}</b>}
            </Link>
          )}

          {user && credits != null && (
            <Link to="/credits" className={lowCredit ? "nb-credits is-low" : "nb-credits"} data-testid="nav-credits"
                  aria-label={`Credits: ${money(credits)}${running ? ", a machine is running" : ""}. Open credits`}
                  title={running ? "Balance after what your running machine has used so far" : "Your credit balance"}>
              <Wallet size={15} aria-hidden="true" />
              <span>{money(credits)}</span>
              {running > 0 && <i className="nb-credits-live" aria-hidden="true" />}
            </Link>
          )}

          <div className="account-wrap nb-account" ref={accountRef}>
            {user ? (
              <button className="nb-user icon-text" onClick={() => setAccountOpen((s) => !s)} aria-expanded={accountOpen} aria-haspopup="menu" aria-label={`Account menu for ${firstName}`} data-testid="account-button">
                {user.avatar_url
                  ? <img src={user.avatar_url} alt="" className="nb-avatar" />
                  : <span className="nb-avatar nb-initial" aria-hidden="true">{firstName[0]}</span>}
                <span>{firstName}</span>
                <ChevronDown size={15} className={accountOpen ? "nb-chev is-open" : "nb-chev"} />
              </button>
            ) : (
              <button className="nb-signin icon-text" onClick={() => navigate("/login")} aria-label="Sign in" data-testid="account-button">
                <UserRound size={17} /> <span>Sign in</span>
              </button>
            )}
            {user && accountOpen && (
              <div className="account-menu" data-testid="account-menu" role="menu">
                <div className="nb-menu-head"><b>{user.name || "Your account"}</b><small>{user.email}</small></div>
                {IS_PLAY && <Link to="/app" role="menuitem" data-testid="menu-play-dashboard-link"><LayoutDashboard size={15} /> Dashboard</Link>}
                <Link to="/profile" role="menuitem" data-testid="menu-profile-link"><UserRound size={15} /> Profile</Link>
                <Link to="/credits" role="menuitem" data-testid="menu-credits-link"><Wallet size={15} /> Credits{credits != null && <b className="nb-menu-credit">{money(credits)}</b>}</Link>
                {MARKETPLACE_ENABLED && <Link to="/orders" role="menuitem" data-testid="menu-orders-link"><ShoppingBag size={15} /> Orders</Link>}
                {!IS_PLAY && <Link to="/compute" role="menuitem" data-testid="menu-console-link"><Cpu size={15} /> GPU console</Link>}
                {IS_PLAY
                  ? <Link to="/sessions" role="menuitem" data-testid="menu-sessions-link"><Zap size={15} /> My sessions</Link>
                  : <Link to="/instances" role="menuitem" data-testid="menu-instances-link"><Zap size={15} /> My instances</Link>}
                {!IS_PLAY && (isAdmin ? (
                  <Link to="/dashboard" role="menuitem" className="menu-admin" data-testid="menu-admin-link"><ShieldCheck size={15} /> Admin console</Link>
                ) : (
                  <Link to="/dashboard" role="menuitem" data-testid="menu-dashboard-link"><LayoutDashboard size={15} /> Dashboard</Link>
                ))}
                {!IS_PLAY && <Link to="/seller-studio" role="menuitem" data-testid="menu-seller-link"><Package size={15} /> Seller studio</Link>}
                <button role="menuitem" className="nb-signout" onClick={() => { logout(); navigate("/"); }} data-testid="menu-signout-button"><LogOut size={15} /> Sign out</button>
              </div>
            )}
          </div>

          <button className="mobile-menu nb-icon" onClick={() => setMenuOpen((s) => !s)} aria-label="Menu" aria-expanded={menuOpen} data-testid="mobile-menu-button">
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </header>
      {menuOpen && (
        <div className="mobile-drawer" data-testid="mobile-drawer">
          {!IS_PLAY && <form className="drawer-search" onSubmit={(e) => { onSearch(e); close(); }}>
            <Search size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the shop" aria-label="Search the shop" />
          </form>}
          {NAV.map((n) => <Link key={n.to} to={n.to} onClick={close}>{n.label}</Link>)}
          <hr />
          {MARKET.length > 0 && <>
            {MARKET.map((n) => n.href
              ? <a key={n.href} href={n.href} onClick={close}>{n.label}</a>
              : <Link key={n.to} to={n.to} onClick={close}>{n.label}</Link>)}
            <hr />
          </>}
          {SERVICES.length > 0 && <>
            <span className="nb-drawer-label">Services</span>
            {SERVICES.map((sv) => sv.href
              ? <a key={sv.label} href={sv.href} onClick={close}>{sv.label}</a>
              : <Link key={sv.label} to={sv.to} onClick={close}>{sv.label}</Link>)}
            <hr />
          </>}
          {user ? (
            <>
              {IS_PLAY && <Link to="/app" onClick={close}>Dashboard</Link>}
              <Link to="/profile" onClick={close}>Profile</Link>
              <Link to="/credits" onClick={close}>Credits{credits != null ? ` · ${money(credits)}` : ""}</Link>
              {MARKETPLACE_ENABLED && <Link to="/orders" onClick={close}>Orders</Link>}
              {!IS_PLAY && <Link to="/compute" onClick={close}>GPU console</Link>}
              {IS_PLAY ? <Link to="/sessions" onClick={close}>My sessions</Link> : <Link to="/instances" onClick={close}>My instances</Link>}
              {!IS_PLAY && <Link to="/dashboard" onClick={close} className={isAdmin ? "menu-admin" : undefined}>{isAdmin ? "Admin console" : "Dashboard"}</Link>}
              {!IS_PLAY && <Link to="/seller-studio" onClick={close}>Seller studio</Link>}
              <button onClick={() => { logout(); close(); navigate("/"); }}>Sign out</button>
            </>
          ) : (
            <Link to="/login" onClick={close} className="nb-drawer-signin">Sign in</Link>
          )}
        </div>
      )}
    </>
  );
}
