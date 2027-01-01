import { Fragment } from "react";
import { Play, TriangleAlert } from "lucide-react";
import SEO from "@/components/SEO";
import { GZ_NAME, SITE_URL } from "@/lib/site";
import { track } from "@/lib/analytics";
import "@/originals.css";

// Page of an Original that runs in the browser (lib/browserGames.js), laid out like an uploaded game's page.
// Play opens the game's own page in this tab.
export default function BrowserOriginal({ game: g }) {
  const facts = [["Genre", g.genre], ["Made by", g.developer_name], ...g.controls,
    ["Players", g.rooms ? "Solo, or make a room and share the code with friends." : "Solo for now. Online rooms with friends are coming soon."]];
  return (
    <>
      <SEO
        title={`${g.title} — play it in your browser on ${GZ_NAME} Originals`}
        description={`${g.tagline} Free to play in your browser on PC or phone.`}
        path={`/originals/${g.slug}`}
        image={SITE_URL + g.cover}
      />
      <div className="cg og">
        <div className="og-gp">
          <div className="og-stack">
            <div className="shot"><img src={g.cover} alt={`${g.title} cover`} /></div>
            <section className="cg-card cg-pad"><h2>About</h2><p className="og-about">{g.description}</p>
              <div className="og-tags">{g.tags.map((t) => <span key={t} className="cg-tag">{t}</span>)}</div></section>
          </div>
          <div className="og-stack">
            <section className="cg-card cg-pad og-buy">
              <h1>{g.title}</h1>
              <p>{g.tagline}</p>
              <div className="og-price">Free</div>
              <a className="cg-btn go big" href={g.src} onClick={() => track("cta_click", { cta_name: "original_play_browser", game: g.slug })}><Play size={15} aria-hidden="true" /> Play in browser</a>
              <p>No download, no sign-in and no credits. It runs on your own PC or phone, not on a cloud machine.</p>
            </section>
            {g.warning && <p className="og-note"><TriangleAlert size={18} aria-hidden="true" /><span style={{ flex: "1 1 200px" }}>{g.warning}</span></p>}
            <section className="cg-card cg-pad"><dl className="og-facts">{facts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl></section>
          </div>
        </div>
        <section className="og-sec"><h2>Screenshots</h2><div className="og-shots">{g.screenshots.map(([src, alt]) => <a key={src} href={src} target="_blank" rel="noreferrer"><img src={src} alt={alt} loading="lazy" /></a>)}</div></section>
      </div>
    </>
  );
}
