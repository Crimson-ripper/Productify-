import { Link } from "react-router-dom";
import { BookOpen, Network, ArrowRight } from "lucide-react";
import SEO from "@/components/SEO";
import { load } from "@/lib/creator";

// Story (/creator-studio/story, 2026-12-20): home for story-building tools. Lore map is the first one.
export default function CsStory() {
  const s = load();
  const threads = s.lore?.threads || [];
  const open = threads.filter((t) => t.status === "open").length;
  return (
    <div className="cs csx">
      <SEO title="Story · Creator Studio · Productify" path="/creator-studio/story" description="Tools to build your story and keep track of how characters, places and plot threads connect." />
      <header className="csx-pagebar">
        <div><span className="ch-eyebrow"><i aria-hidden="true" /> Story</span>
          <h1><BookOpen size={26} aria-hidden="true" /> Build your story</h1></div>
      </header>
      <div className="story-cards">
        <Link to="/creator-studio/story/lore" className="story-card" data-testid="story-lore">
          <Network size={26} aria-hidden="true" />
          <b>Lore map</b>
          <span>See which characters, places and factions connect, follow plot threads across chapters, and find setups that still need a payoff.</span>
          <small>{s.elements.length} elements · {threads.length} threads · {open} open</small>
          <em>Open <ArrowRight size={15} aria-hidden="true" /></em>
        </Link>
      </div>
    </div>
  );
}
