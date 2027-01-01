import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ThumbsUp, Gift, Upload, Globe } from "lucide-react";
import SEO from "@/components/SEO";
import { JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { API, api, money } from "@/lib/api";
import { GZ_NAME } from "@/lib/site";
import { BROWSER_GAMES } from "@/lib/browserGames";

// Gamezone Originals: indie games uploaded by their developers, reviewed by us, played on Gamezone.
export const originalMedia = (game, name) => (name ? `${API}/originals/${game.id}/media/${name}` : null);

export function likePct(g) {
  const votes = (g.likes || 0) + (g.dislikes || 0);
  return votes ? Math.round((100 * g.likes) / votes) : null;
}

export function OriginalCover({ game, eager }) {
  const src = originalMedia(game, game.cover);
  if (src) return <img src={src} alt={`${game.title} cover`} loading={eager ? "eager" : "lazy"} />;
  return <div className="gzg-art-type" aria-hidden="true"><span>{game.title}</span></div>;
}

const SORTS = [["top", "Top rated"], ["new", "New"], ["played", "Most played"]];

export default function Originals() {
  const [sort, setSort] = useState("top");
  const [games, setGames] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    setGames(null); setFailed(false);
    api.get("/originals", { params: { sort } }).then((r) => setGames(r.data.games), () => setFailed(true));
  }, [sort, tries]);

  return (
    <>
      <SEO
        title={`${GZ_NAME} Originals — indie games you can play in your browser or on a cloud GPU`}
        description="Indie games to play in your browser on PC or phone, or on a Gamezone cloud GPU from your Windows PC. Rate them, and upload your own."
        path="/originals"
      />
      <div className="cg">
        <div className="cg-head"><h1>Originals</h1>
          {games?.length > 0 && <span className="cg-seg" role="group" aria-label="Sort games">{SORTS.map(([key, label]) => <button key={key} type="button" aria-pressed={sort === key} onClick={() => setSort(key)}>{label}</button>)}</span>}
          <Link to="/originals/studio" className="cg-btn hi"><Upload size={15} aria-hidden="true" /> Upload your game</Link></div>
        <p className="cw-lead">Indie games in two kinds. "Play in browser" games start right away on your PC or phone, free. The others are uploaded by the people who made them and open on a cloud GPU near you, streamed to your PC through Arcadia.</p>
        <div className="gz-shelf gz-shelf-web">{BROWSER_GAMES.map((g) => (
          <Link key={g.slug} to={`/originals/${g.slug}`} className="gz-game" style={{ "--g": "#a893ff" }}>
            <div className="cv"><img src={g.cover} alt={`${g.title} cover`} /></div>
            <div><b>{g.title}</b><small>{g.genre}, by {g.developer_name}</small>
              <small className="ft"><span>PC and phone</span><span>Free</span></small>
              <span className="cg-tag hi"><Globe size={13} aria-hidden="true" /> Play in browser</span></div>
          </Link>))}</div>
        {games === null && !failed && <JugnuLoading>Jugnu is fetching the games…</JugnuLoading>}
        {failed && <section className="cg-card"><JugnuMessage kind="error" title="Couldn't load the games" action={<button type="button" className="cg-btn" onClick={() => setTries((n) => n + 1)}>Try again</button>}>This page lost its connection.</JugnuMessage></section>}
        {games?.length === 0 && <section className="cg-card"><JugnuMessage kind="draw" title="The first uploaded Originals are in review" action={<Link to="/originals/studio" className="cg-btn go">Upload your game</Link>}>Made a game? It could be one of the first here.</JugnuMessage></section>}
        {games?.length > 0 && <div className="gz-shelf">{games.map((g) => { const pct = likePct(g); return (
          <Link key={g.id} to={`/originals/${g.slug}`} className="gz-game" style={{ "--g": "#a893ff" }}>
            <div className="cv">{g.cover ? <OriginalCover game={g} /> : <span>{g.title}</span>}</div>
            <div><b>{g.title}</b><small>{g.genre || "Indie"}, by {g.developer_name}</small>
              <small className="ft"><span><ThumbsUp size={13} aria-hidden="true" /> {pct != null ? `${pct}%` : "No ratings yet"}</span><span>{g.price > 0 ? money(g.price) : "Free"}</span></small>
              {g.promo_active && <span className="cg-tag hi"><Gift size={13} aria-hidden="true" /> {g.promo_minutes} min free</span>}</div>
          </Link>); })}</div>}
        <p className="cw-fine">
          Uploaded Originals are checked by us before they appear here. Each one runs on its own
          cloud machine that is deleted after your session. Something wrong with a game? Use "Report" on its page or write to{" "}
          <a href="mailto:legal@productifynow.com">legal@productifynow.com</a>.
        </p>
      </div>
    </>
  );
}
