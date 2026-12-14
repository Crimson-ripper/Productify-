import { Home, Play, Download, History, Gamepad2, Sparkles, Wallet, Settings, LifeBuoy } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import { APP_NAME } from "@/lib/site";

// Gamezone app (play site, 2026-12-14): "Start playing" opens this frame; the landing page at "/" stays for visitors.
const ITEMS = [
  { to: "/app", label: "Home", icon: Home },
  { to: "/play", label: "Play", icon: Play },
  { to: "/arcadia", label: `Get ${APP_NAME}`, icon: Download },
  { to: "/sessions", label: "My sessions", icon: History, auth: true },
  { to: "/games", label: "Games", icon: Gamepad2 },
  { to: "/originals", label: "Originals", icon: Sparkles },
  { to: "/credits", label: "Credits & usage", icon: Wallet, auth: true },
  { to: "/profile", label: "Settings", icon: Settings, auth: true },
  { to: "/help", label: "Help", icon: LifeBuoy },
];
// Paths inside the frame (App.js hides the footer on these). Originals' studio/review pages stay outside.
export const GZ_APP_PATHS = ["/app", "/play", "/arcadia", "/sessions", "/games", "/originals", "/credits", "/profile", "/help"];
const OUTSIDE = ["/originals/studio", "/originals/review"];
export const isGamezoneAppPath = (p) => inPaths(GZ_APP_PATHS, p) && !inPaths(OUTSIDE, p);

export default function GamezoneApp() {
  return <AppFrame items={ITEMS} cta={{ to: "/play", label: "Play now", icon: Play }} label="Gamezone"
                   testid="gamezone-app" signInNote="to play and see your sessions" help="/help" />;
}
