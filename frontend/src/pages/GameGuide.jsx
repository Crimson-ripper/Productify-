import { Link, Navigate, useParams } from "react-router-dom";
import SEO from "@/components/SEO";
import { GZ_NAME, SITE_URL } from "@/lib/site";
import { STATUS, findGuide } from "@/lib/gameGuides";
import { GuideArt, StatusBadge } from "@/pages/GameGuides";
import { track } from "@/lib/analytics";

export default function GameGuide({ slug: slugProp }) {
  const params = useParams();
  const guide = findGuide(slugProp || params.slug);
  if (!guide) return <Navigate to="/games" replace />;
  const blocked = guide.status === "blocked";
  const path = `/games/${guide.slug}`;

  return (
    <>
      <SEO
        title={blocked ? `${guide.title} on ${GZ_NAME}: blocked by anti-cheat` : `Play ${guide.title} on a cloud GPU — ${GZ_NAME}`}
        description={`${guide.about} ${blocked ? guide.blockedWhy : `Buy it on the official store, then play it on a ${GZ_NAME} cloud GPU from your Windows PC.`}`}
        path={path}
        image={guide.image?.src.startsWith("/") ? SITE_URL + guide.image.src : guide.image?.src}
        jsonLd={{
          "@context": "https://schema.org", "@type": "VideoGame", name: guide.title, genre: guide.genre,
          publisher: { "@type": "Organization", name: guide.publisher }, gamePlatform: "PC", url: SITE_URL + path,
        }}
      />

      <div className="gzg"><article className="gzg-page">
        <nav className="gzg-crumb" aria-label="Breadcrumb"><Link to="/games">All games</Link></nav>
        <header className="gzg-page-head">
          <div className="gzg-page-text">
            <StatusBadge status={guide.status} />
            <h1>{guide.title}</h1>
            <div className="gzg-meta">{guide.genre} · {guide.publisher} · {guide.price}</div>
            <p className="gzg-about">{guide.about}</p>
            {guide.rtx && (
              <div className="gzg-rtx" role="note">
                <strong>RTX not supported yet</strong>
                <span>{guide.rtx}</span>
              </div>
            )}
          </div>
          <figure className="gzg-page-art">
            <GuideArt guide={guide} big />
            {guide.image && <figcaption>{guide.image.credit}</figcaption>}
          </figure>
        </header>

        <div className="gzg-cols">
          <section className="gzg-box">
            <h2>Get the game</h2>
            <p>Buy or download it from the official store. You play it with your own account.</p>
            <div className="gzg-stores">
              {guide.stores.map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="gzg-store"
                   onClick={() => track("cta_click", { cta_name: "game_store_link", game: guide.slug, store: s.name })}>
                  {s.name} <span aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          </section>

          {blocked ? (
            <section className="gzg-box gzg-box-blocked">
              <h2>Why it doesn't run on {GZ_NAME}</h2>
              <p>{guide.blockedWhy}</p>
              <p>Play it on your own PC or a console instead. <Link to="/games">See games that run here</Link>.</p>
            </section>
          ) : (
            <section className="gzg-box gzg-box-play">
              <h2>Play it on {GZ_NAME}</h2>
              <p className="gzg-status-note">{STATUS[guide.status].note}{guide.ourTest ? ` ${guide.ourTest}` : ""}</p>
              <ol className="gzg-steps">
                <li>Get the game on your store account.</li>
                <li>Pick a machine near you and start a session.</li>
                <li>Open Arcadia, sign in to your store and press Play.</li>
              </ol>
              {guide.tips?.length > 0 && (
                <ul className="gzg-tips">{guide.tips.map((t) => <li key={t}>{t}</li>)}</ul>
              )}
              <Link to="/play" className="primary-button gzg-play" onClick={() => track("cta_click", { cta_name: "game_guide_play", game: guide.slug })}>
                Pick a machine
              </Link>
            </section>
          )}
        </div>

        <p className="gzg-fineprint">
          {GZ_NAME} isn't affiliated with Valve, Epic Games or {guide.publisher}. You need to own the game on
          your own Steam or Epic account. To ask for a picture to be removed, write to{" "}
          <a href="mailto:legal@productifynow.com">legal@productifynow.com</a>.
        </p>
      </article></div>
    </>
  );
}
