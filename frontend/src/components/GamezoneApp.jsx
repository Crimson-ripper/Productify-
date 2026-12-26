import { Home, Play, Download, History, Gamepad2, Sparkles, Wallet, ReceiptText, Settings, LifeBuoy } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import "@/console.css";
import { APP_NAME } from "@/lib/site";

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
// Paths inside the frame (App.js hides the footer on these). Originals' studio/review pages stay outside.
export const GZ_APP_PATHS = ["/app", "/play", "/arcadia", "/sessions", "/games", "/originals", "/credits", "/usage", "/profile", "/help"];
const OUTSIDE = ["/originals/studio", "/originals/review"];
export const isGamezoneAppPath = (p) => inPaths(GZ_APP_PATHS, p) && !inPaths(OUTSIDE, p);

export default function GamezoneApp() {
  return <AppFrame items={ITEMS} cta={{ to: "/play", label: "Play now", icon: Play }} label="Gamezone"
                   testid="gamezone-app" signInNote="to play and see your sessions" help="/help" theme="light" />;
}
