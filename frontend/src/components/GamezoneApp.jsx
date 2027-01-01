import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Home, Play, Download, History, Gamepad2, Sparkles, LayoutGrid, Users, Brush, ShieldCheck, Wallet, ReceiptText, Settings, LifeBuoy, Upload, Server } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import "@/apps.css";
import { APP_NAME, GZ_NAME, MAIN_URL } from "@/lib/site";

// Gamezone app (play site, 2026-12-14): "Start playing" opens this frame; the landing page at "/" stays for visitors.
const ITEMS = [
  { to: "/app", label: "Home", icon: Home, group: "Play" },
  { to: "/play", label: "Play", icon: Play, group: "Play" },
  { to: "/arcadia", label: `Get ${APP_NAME}`, icon: Download, group: "Play" },
  { to: "/sessions", label: "My sessions", icon: History, auth: true, group: "Play" },
  { to: "/games", label: "Games", icon: Gamepad2, group: "Steam and Epic" },
  { to: "/originals", label: "Discover", icon: Sparkles, exact: true, group: "Originals" },
  { to: "/originals/all", label: "All games", icon: LayoutGrid, group: "Originals" },
  { to: "/originals/creators", label: "Creators", icon: Users, group: "Originals" },
  { to: "/originals/studio", label: "Upload your game", icon: Upload, group: "Originals" },
  { to: "/originals/my-page", label: "My creator page", icon: Brush, group: "Originals", only: "creator" },
  { to: "/originals/approvals", label: "Page approvals", icon: ShieldCheck, group: "Originals", only: "admin", countLabel: "waiting" },
  { to: "/credits", label: "Credit store", icon: Wallet, auth: true, group: "Account" },
  { to: "/usage", label: "Usage", icon: ReceiptText, auth: true, group: "Account" },
  { to: "/profile", label: "Settings", icon: Settings, auth: true, group: "Account" },
  { to: "/help", label: "Help", icon: LifeBuoy, group: "Account" },
];
// Paths inside the frame (App.js hides the website navbar and footer on these). Originals' studio/review pages stay outside.
export const GZ_APP_PATHS = ["/app", "/play", "/arcadia", "/sessions", "/games", "/originals", "/credits", "/usage", "/profile", "/help"];
const OUTSIDE = ["/originals/studio", "/originals/review"];
export const isGamezoneAppPath = (p) => inPaths(GZ_APP_PATHS, p) && !inPaths(OUTSIDE, p);

const MENU = { home: `${GZ_NAME} website`, links: [
  { href: MAIN_URL, label: "Productify", icon: Server },
  { to: "/originals/studio", label: "Upload a game", icon: Upload },
  { to: "/profile", label: "Settings", icon: Settings },
] };

export default function GamezoneApp() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [creator, setCreator] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const admin = ["admin", "sub-admin"].includes(user?.role);
  useEffect(() => {   // "My creator page" shows once someone has uploaded a game
    setCreator(false);
    if (user?.id) api.get("/originals/studio/page").then((r) => setCreator(!!r.data.page), () => {});
  }, [user?.id]);
  useEffect(() => { if (admin) api.get("/admin/original-pages").then((r) => setWaiting(r.data.pages.length), () => {}); }, [admin, pathname]);
  const items = ITEMS.filter((i) => !i.only || (i.only === "admin" ? admin : creator)).map((i) => (i.only === "admin" ? { ...i, count: waiting } : i));
  return <AppFrame items={items} look="cx-gz" mark={GZ_NAME[0]} name={GZ_NAME.toLowerCase()} label={GZ_NAME} testid="gamezone-app" menu={MENU} help="/help"
                   cta={{ to: "/play", label: "Play now", icon: Play }} />;
}
