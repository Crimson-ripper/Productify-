import { useState } from "react";
import { Link } from "react-router-dom";
import { Home, Cpu, Server, LayoutTemplate, HardDrive, Wallet, ReceiptText, Settings } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import ConsoleHeader from "@/components/console/ConsoleHeader";
import { useCredits } from "@/contexts/CreditsContext";
import "@/console.css";
import "@/gpu-console.css";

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

export default function ComputeApp() {
  const { running } = useCredits();
  const [min, setMin] = useState(() => { try { return localStorage.getItem("pfy_side") === "min"; } catch { return false; } });
  const toggle = () => { setMin(!min); try { localStorage.setItem("pfy_side", min ? "full" : "min"); } catch { /* private mode: just not remembered */ } };
  const items = ITEMS.map((it) => (it.to === "/instances" ? { ...it, count: running } : it));
  return <AppFrame items={items} look={min ? "cx-gpu min" : "cx-gpu"}
                   brand={<Link to="/" className="cx-brand" title="Productify website"><span className="cx-mark">P</span><span>productify</span></Link>}
                   header={<ConsoleHeader items={items} onToggle={toggle} collapsed={min} />} cta={{ to: "/rentals?available=1", label: "New instance" }} label="GPU console"
                   testid="compute-console" signInNote="to launch and track machines" help="/faq" theme="light" />;
}
