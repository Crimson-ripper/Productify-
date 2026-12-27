import { Link } from "react-router-dom";
import SEO from "@/components/SEO";
import { JugnuMessage } from "@/components/console/Jugnu";
import { load } from "@/lib/creator";

// Story (/creator-studio/story, 2026-12-20): home for story-building tools. Lore map is the first one.
export default function CsStory() {
  const s = load();
  const threads = s.lore?.threads || [];
  const open = threads.filter((t) => t.status === "open");
  return (
    <div className="cg">
      <SEO title="Story · Creator Studio · Productify" path="/creator-studio/story" description="Tools to build your story and keep track of how characters, places and plot threads connect." />
      <div className="cg-head"><h1>Story</h1></div>
      <section className="cg-card"><JugnuMessage kind="draw" title="Keep the whole story in view" action={<Link to="/creator-studio/story/lore" className="cg-btn go" data-testid="story-lore">Open the lore map</Link>}>
        See which characters, places and factions connect, follow plot threads across chapters, and find setups that still need a payoff.{s.elements.length ? ` You have ${s.elements.length} element${s.elements.length === 1 ? "" : "s"} and ${threads.length} plot thread${threads.length === 1 ? "" : "s"}.` : ""}
      </JugnuMessage></section>
      {open.length > 0 && <section className="cg-card" aria-labelledby="st-open"><div className="cg-ch"><h2 id="st-open">Open questions</h2><span>{open.length} still need an answer</span></div>
        <ul className="cw-list">{open.map((t) => <li key={t.id}><i className="cw-dot" style={{ background: t.color }} /><div><b>{t.name}</b><small>{t.chapters.length ? `Comes up in chapter${t.chapters.length > 1 ? "s" : ""} ${t.chapters.join(", ")}` : "Not in a chapter yet"}</small></div></li>)}</ul></section>}
    </div>
  );
}
