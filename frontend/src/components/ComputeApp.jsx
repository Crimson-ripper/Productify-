import { Home, Cpu, Server, LayoutTemplate, HardDrive, Wallet, ReceiptText, Settings } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import "@/console.css";

// GPU console (main site, 2026-12-14): the app frame around the compute pages, on their existing URLs.
const ITEMS = [
  { to: "/compute", label: "Home", icon: Home, auth: true, group: "Compute" },
  { to: "/rentals", label: "Machines", icon: Cpu, group: "Compute" },
  { to: "/instances", label: "My instances", icon: Server, auth: true, group: "Compute" },
  { label: "Templates", icon: LayoutTemplate, soon: true, group: "Workspace" },
  { label: "Storage", icon: HardDrive, soon: true, group: "Workspace" },
  { to: "/credits", label: "Credit store", icon: Wallet, auth: true, group: "Account" },
  { to: "/usage", label: "Usage", icon: ReceiptText, auth: true, group: "Account" },
  { to: "/profile", label: "Settings", icon: Settings, auth: true, group: "Account" },
];
// Paths that render inside the console (App.js also hides the marketing footer on these).
export const CONSOLE_PATHS = ["/compute", "/rentals", "/instances", "/credits", "/usage", "/profile"];
export const isConsolePath = (p) => inPaths(CONSOLE_PATHS, p);

export default function ComputeApp() {
  return <AppFrame items={ITEMS} cta={{ to: "/rentals?available=1", label: "New instance" }} label="GPU console"
                   testid="compute-console" signInNote="to launch and track machines" help="/faq" theme="light" />;
}
