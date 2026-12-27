import { Home, Cpu, Server, LayoutTemplate, HardDrive, Wallet, ReceiptText, Settings, Plus, LayoutDashboard, Package, Palette } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import { useCredits } from "@/contexts/CreditsContext";

// GPU console (main site, 2026-12-14): the app frame around the compute pages, on their existing URLs.
const ITEMS = [
  { to: "/compute", label: "Overview", icon: Home, auth: true, group: "Compute" },
  { to: "/rentals", label: "Machines", icon: Cpu, group: "Compute" },
  { to: "/instances", label: "My instances", icon: Server, auth: true, group: "Compute" },
  { label: "Templates", icon: LayoutTemplate, soon: true, group: "Workspace" },
  { label: "Storage", icon: HardDrive, soon: true, group: "Workspace" },
  { to: "/credits", label: "Credit store", icon: Wallet, auth: true, group: "Account" },
  { to: "/usage", label: "Usage", icon: ReceiptText, auth: true, group: "Account" },
  { to: "/profile", label: "Settings", icon: Settings, auth: true, group: "Account" },
];
// Paths that render inside the console (App.js also hides the website navbar and footer on these).
export const CONSOLE_PATHS = ["/compute", "/rentals", "/instances", "/credits", "/usage", "/profile"];
export const isConsolePath = (p) => inPaths(CONSOLE_PATHS, p);

const MENU = { home: "Productify website", links: [
  { to: "/dashboard", label: "Dashboard", adminLabel: "Admin console", icon: LayoutDashboard },
  { to: "/seller-studio", label: "Seller studio", icon: Package },
  { to: "/creator-studio", label: "Creator Studio", icon: Palette },
  { to: "/profile", label: "Settings", icon: Settings },
] };

export default function ComputeApp() {
  const { running } = useCredits();
  const items = ITEMS.map((it) => (it.to === "/instances" ? { ...it, count: running } : it));
  return <AppFrame items={items} name="productify" label="GPU console" testid="compute-console" menu={MENU}
                   cta={{ to: "/rentals?available=1", label: "New instance", icon: Plus }} />;
}
