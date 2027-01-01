import { Link } from "react-router-dom";
import { Play, TriangleAlert } from "lucide-react";
import SEO from "@/components/SEO";
import { GZ_NAME, SITE_URL } from "@/lib/site";
import { track } from "@/lib/analytics";

// Page of an Original that runs in the browser (lib/browserGames.js). Play opens the game's own page in this tab.
export default function BrowserOriginal({ game: g }) {
  return (
    <>
      <SEO
        title={`${g.title} — play it in your browser on ${GZ_NAME} Originals`}
        description={`${g.tagline} Free to play in your browser on PC or phone.`}
        path={`/originals/${g.slug}`}
        image={SITE_URL + g.cover}
      />
      <div className="gzg"><article className="gzg-page">
        <nav className="gzg-crumb" aria-label="Breadcrumb"><Link to="/originals">All Originals</Link></nav>
        <header className="gzg-page-head">
          <div className="gzg-page-text">
            <span className="gzg-badge gzg-tested">Gamezone Original</span>
            <h1>{g.title}</h1>
            <div className="gzg-meta">{g.genre} · by {g.developer_name}</div>
            <p className="gzg-about">{g.tagline}</p>
          </div>
          <figure className="gzg-page-art"><img src={g.cover} alt={`${g.title} cover`} /></figure>
        </header>

        <div className="gzg-cols">
          <section className="gzg-box gzg-box-play">
            <h2>Play it</h2>
            <div className="gzo-price">Free<small> · runs in your browser</small></div>
            <div className="gzo-actions">
              <a className="primary-button gzg-play" href={g.src} onClick={() => track("cta_click", { cta_name: "original_play_browser", game: g.slug })}><Play size={15} aria-hidden="true" /> Play in browser</a>
            </div>
            <p className="gzg-status-note">No download, no sign-in and no credits. It runs on your own PC or phone, not on a cloud machine.</p>
            <ul className="gzg-tips">
              {g.controls.map(([k, t]) => <li key={k}><b>{k}:</b> {t}</li>)}
              <li><b>Players:</b> {g.rooms ? "Solo, or make a room and share the code with friends." : "Solo for now. Online rooms with friends are coming soon."}</li>
            </ul>
            {g.warning && <p className="gzg-status-note"><TriangleAlert size={14} aria-hidden="true" style={{ display: "inline", verticalAlign: "-2px" }} /> {g.warning}</p>}
          </section>

          <section className="gzg-box">
            <h2>About</h2>
            <p className="gzo-desc">{g.description}</p>
            <div className="gzo-tags">{g.tags.map((t) => <span key={t}>{t}</span>)}</div>
          </section>
        </div>

        <section className="gzo-shots" aria-label="Screenshots">
          {g.screenshots.map(([src, alt]) => <img key={src} src={src} alt={alt} loading="lazy" />)}
        </section>
      </article></div>
    </>
  );
}
