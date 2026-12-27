import { Home, Play, Download, History, Gamepad2, Sparkles, Wallet, ReceiptText, Settings, LifeBuoy, Upload, Server } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import "@/apps.css";
import { APP_NAME, GZ_NAME, MAIN_URL } from "@/lib/site";

// Gamezone app (play site, 2026-12-14): "Start playing" opens this frame; the landing page at "/" stays for visitors.
const ITEMS = [
  { to: "/app", label: "Home", icon: Home, group: "Play" },
  { to: "/play", label: "Play", icon: Play, group: "Play" },
  { to: "/arcadia", label: `Get ${APP_NAME}`, icon: Download, group: "Play" },
  { to: "/sessions", label: "My sessions", icon: History, auth: true, group: "Play" },
  { to: "/games", label: "Games", icon: Gamepad2, group: "Library" },
  { to: "/originals", label: "Originals", icon: Sparkles, group: "Library" },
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
  return <AppFrame items={ITEMS} look="cx-gz" mark={GZ_NAME[0]} name={GZ_NAME.toLowerCase()} label={GZ_NAME} testid="gamezone-app" menu={MENU} help="/help"
                   cta={{ to: "/play", label: "Play now", icon: Play }} />;
}
