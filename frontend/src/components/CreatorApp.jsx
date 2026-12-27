import { Wand2, FlaskConical, Images, Wallet, ReceiptText, Cpu, Mic, Clapperboard, AtSign, Heart, Network, BookOpen, LayoutDashboard, Settings } from "lucide-react";
import AppFrame, { inPaths } from "@/components/AppFrame";
import "@/creator.css";
import "@/creator-studio.css";
import "@/apps.css";

// Creator Studio (main site, 2026-12-15): the same app frame as the GPU console, lime-and-white with manhwa touches.
const ITEMS = [
  { to: "/creator-studio", label: "Home", icon: Wand2, group: "Studio", exact: true },
  { to: "/creator-studio/generations", label: "My generations", icon: Images, group: "Studio" },
  { to: "/creator-studio/elements", label: "My elements", icon: AtSign, group: "Studio" },
  { to: "/creator-studio/story", label: "Story", icon: BookOpen, group: "Studio", exact: true },
  { to: "/creator-studio/story/lore", label: "Lore map", icon: Network, group: "Studio", sub: true },
  { to: "/creator-studio/favourites", label: "My favourites", icon: Heart, group: "Studio" },
  { to: "/creator-studio/lab", label: "Lab", icon: FlaskConical, group: "Studio" },
  { label: "Video editor", icon: Clapperboard, soon: true, group: "Coming" },
  { label: "Voice & music", icon: Mic, soon: true, group: "Coming" },
  { to: "/instances", label: "My machines", icon: Cpu, auth: true, group: "Account" },
  { to: "/credits", label: "Credit store", icon: Wallet, auth: true, group: "Account" },
  { to: "/usage", label: "Usage", icon: ReceiptText, auth: true, group: "Account" },
];
export const CREATOR_PATHS = ["/creator-studio"];
export const isCreatorPath = (p) => inPaths(CREATOR_PATHS, p);

const MENU = { home: "Productify website", links: [
  { to: "/compute", label: "GPU console", icon: Cpu },
  { to: "/dashboard", label: "Dashboard", adminLabel: "Admin console", icon: LayoutDashboard },
  { to: "/profile", label: "Settings", icon: Settings },
] };

export default function CreatorApp() {
  return <AppFrame items={ITEMS} look="cx-cs" name="creator studio" label="Creator Studio" testid="creator-studio" menu={MENU}
                   cta={{ to: "/creator-studio", label: "Create", icon: Wand2 }} />;
}
