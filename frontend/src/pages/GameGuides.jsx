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

const TINTS = ["#ff7d5c", "#58c4ff", "#ffc648", "#ff8ec6", "#a893ff", "#c8f04c", "#3ddcb6"];
export function GameTile({ g, i = 0 }) {
  return (
    <Link to={`/games/${g.slug}`} className={`gz-game ${g.status === "blocked" ? "no" : ""}`} style={{ "--g": TINTS[i % TINTS.length] }}>
      <div className="cv">{g.image ? <GuideArt guide={g} /> : <span>{g.title}</span>}</div>
      <div><b>{g.title}</b><small>{g.genre}, {g.price.toLowerCase()}</small>{g.rtx && <small className="rtx">RTX not supported yet</small>}</div>
    </Link>);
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
      <div className="cg">
      <div className="cg-head"><h1>Games</h1><Link className="cg-btn go" to="/play">Pick a machine</Link></div>
      <p className="cw-lead">You bring your own games: get them on the official store, sign in to your Steam or Epic account in a session, and play. This list shows what we tested, what should work and what is blocked.</p>
      {GROUPS.map((status) => (
        <section key={status} className="cw-sec" aria-labelledby={`gzg-${status}-h`}>
          <div><h2 id={`gzg-${status}-h`}>{STATUS[status].label}</h2><p>{STATUS[status].note}</p></div>
          <div className="gz-shelf">{GAME_GUIDES.filter((g) => g.status === status).map((g, i) => <GameTile key={g.slug} g={g} i={i} />)}</div>
        </section>))}
      <section className="cw-fine">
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
