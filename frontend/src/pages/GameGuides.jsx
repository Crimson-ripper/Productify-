import { Link } from "react-router-dom";
import SEO from "@/components/SEO";
import { GZ_NAME } from "@/lib/site";
import { GAME_GUIDES, STATUS } from "@/lib/gameGuides";

export function GuideArt({ guide, big }) {
  if (guide.image) {
    return <img src={guide.image.src} width={guide.image.w} height={guide.image.h} alt={guide.image.alt} loading={big ? "eager" : "lazy"} referrerPolicy="no-referrer" />;
  }
  // No picture we may use: the title set large, in the page's colours.
  return <div className="gzg-art-type" aria-hidden="true"><span>{guide.title}</span></div>;
}

export function StatusBadge({ status }) {
  return <span className={`gzg-badge gzg-${status}`}>{STATUS[status].label}</span>;
}

const GROUPS = ["tested", "should", "blocked"];

export default function GameGuides() {
  return (
    <>
      <SEO
        title={`Games you can play on ${GZ_NAME} — tested, should work, blocked`}
        description="Which PC games run on a Gamezone cloud GPU: games we tested, games that should work and games whose anti-cheat blocks cloud machines. Buy them on the official store and play them on Gamezone."
        path="/games"
      />
      <div className="gzg">
      <section className="gzg-hero">
        <h1>Which games run here</h1>
        <p>
          You bring your own games: buy them on the official store, sign in to your Steam or Epic account
          in a Gamezone session and play. This list shows what we tested, what should work and what is blocked.
        </p>
      </section>

      {GROUPS.map((status) => {
        const games = GAME_GUIDES.filter((g) => g.status === status);
        return (
          <section key={status} className="gzg-group" aria-labelledby={`gzg-${status}-h`}>
            <div className="gzg-group-head">
              <h2 id={`gzg-${status}-h`}>{STATUS[status].label}</h2>
              <p>{STATUS[status].note}</p>
            </div>
            <div className="gzg-grid">
              {games.map((g) => (
                <Link key={g.slug} to={`/games/${g.slug}`} className={`gzg-card gzg-card-${status}`}>
                  <div className="gzg-art"><GuideArt guide={g} /></div>
                  <div className="gzg-card-body">
                    <h3>{g.title}</h3>
                    <div className="gzg-meta">{g.genre} · {g.price}</div>
                    {g.rtx && <div className="gzg-rtx-tag">RTX not supported yet</div>}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        );
      })}

      <section className="gzg-fineprint">
        <p>
          {GZ_NAME} isn't affiliated with Valve, Epic Games or any game's publisher. You need to own each
          game on your own Steam or Epic account; we don't sell or supply games. Store artwork belongs to
          its publisher and is shown to point you to the official store. To ask for a picture to be removed,
          write to <a href="mailto:legal@productifynow.com">legal@productifynow.com</a>.
        </p>
      </section>
      </div>
    </>
  );
}
