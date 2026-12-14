import { Home, Cpu, Server, LayoutTemplate, HardDrive, Wallet, Settings } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";

// GPU console (main site, 2026-12-14): the app frame around the compute pages, on their existing URLs.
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
export const isConsolePath = (p) => inPaths(CONSOLE_PATHS, p);

export default function ComputeApp() {
  return <AppFrame items={ITEMS} cta={{ to: "/rentals?available=1", label: "New instance" }} label="GPU console"
                   testid="compute-console" signInNote="to launch and track machines" help="/faq" />;
}
