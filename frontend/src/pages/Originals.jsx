import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ThumbsUp, Gift, Upload } from "lucide-react";
import SEO from "@/components/SEO";
import { API, api, money } from "@/lib/api";
import { GZ_NAME } from "@/lib/site";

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

  useEffect(() => {
    setGames(null);
    api.get("/originals", { params: { sort } }).then((r) => setGames(r.data.games), () => setGames([]));
  }, [sort]);

  return (
    <>
      <SEO
        title={`${GZ_NAME} Originals — indie games you can play on a cloud GPU`}
        description="Indie games uploaded by their developers. Play them on a Gamezone cloud GPU from your Windows PC, rate them, and upload your own."
        path="/originals"
      />
      <div className="gzg">
        <section className="gzg-hero gzo-hero">
          <h1>Originals</h1>
          <p>
            Indie games uploaded by the people who made them. Press Play and the game opens on a cloud GPU near you,
            streamed to your PC through PG Connect. Some come with free minutes from their developer.
          </p>
          <Link to="/originals/studio" className="primary-button gzo-cta"><Upload size={15} /> Upload your game</Link>
        </section>

        <nav className="gzo-sort" aria-label="Sort games">
          {SORTS.map(([key, label]) => (
            <button key={key} className={sort === key ? "on" : ""} aria-pressed={sort === key} onClick={() => setSort(key)}>{label}</button>
          ))}
        </nav>

        {games === null && <p className="gzo-muted">Loading games…</p>}
        {games && games.length === 0 && (
          <div className="gzo-empty">
            <h2>No Originals yet</h2>
            <p>The first games are in review. Made a game? Upload it and it could be one of the first here.</p>
          </div>
        )}
        {games && games.length > 0 && (
          <div className="gzg-grid">
            {games.map((g) => {
              const pct = likePct(g);
              return (
                <Link key={g.id} to={`/originals/${g.slug}`} className="gzg-card">
                  <div className="gzg-art"><OriginalCover game={g} /></div>
                  <div className="gzg-card-body">
                    <h3>{g.title}</h3>
                    <div className="gzg-meta">{g.genre || "Indie"} · by {g.developer_name}</div>
                    <div className="gzo-card-foot">
                      {pct != null ? <span><ThumbsUp size={13} /> {pct}%</span> : <span className="gzo-muted">No ratings yet</span>}
                      <span>{g.price > 0 ? money(g.price) : "Free"}</span>
                    </div>
                    {g.promo_active && <div className="gzo-free"><Gift size={13} /> {g.promo_minutes} min free</div>}
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        <p className="gzg-fineprint">
          Originals are uploaded by their developers and checked by us before they appear here. Each one runs on its own
          cloud machine that is deleted after your session. Something wrong with a game? Use "Report" on its page or write to{" "}
          <a href="mailto:legal@productifynow.com">legal@productifynow.com</a>.
        </p>
      </div>
    </>
  );
}
