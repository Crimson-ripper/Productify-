import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Play, Search, Upload } from "lucide-react";
import SEO from "@/components/SEO";
import { JugnuLoading, JugnuMessage, JugnuScene } from "@/components/console/Jugnu";
import { CreatorCard, GameCard, OriginalCover, Shelf, WEB_GAMES, ago, likePct, plural } from "@/components/originals/Bits";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { track } from "@/lib/analytics";
import { APP_NAME, GZ_NAME } from "@/lib/site";

// Gamezone Originals: indie games uploaded by their developers, reviewed by us, played on Gamezone.
// 2027-01-01: a library of its own, apart from the Steam and Epic games: Discover, all games, creators.
const UPLOAD = <Link to="/originals/studio" className="cg-btn go"><Upload size={15} aria-hidden="true" /> Upload your game</Link>;

// Loads a list; `view` shows the loading, error or empty state until there is something to show.
export function useList(path, key) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let on = true;
    setFailed(false);
    api.get(path).then((r) => on && setData(r.data), () => on && setFailed(true));
    return () => { on = false; };
  }, [path, tries]);
  const view = failed
    ? <section className="cg-card"><JugnuMessage kind="error" title="Couldn't load the games" action={<button type="button" className="cg-btn" onClick={() => setTries((n) => n + 1)}>Try again</button>}>This page lost its connection.</JugnuMessage></section>
    : !data ? <JugnuLoading>Jugnu is fetching the games…</JugnuLoading>
      : !data[key].length ? <section className="cg-card"><JugnuMessage kind="draw" title="The first uploaded Originals are in review" action={UPLOAD}>Made a game? It could be one of the first here.</JugnuMessage></section> : null;
  return [data, view, () => setTries((n) => n + 1), failed];
}

const UploadBand = () => (
  <section className="og-up"><JugnuScene kind="draw" fill /><div className="tx"><h2>Made a game? Show it here.</h2>
    <p>Upload it, get it checked, and it joins the library. You also get a creator page for everything you make.</p>{UPLOAD}</div></section>
);

function Featured({ game: g }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const play = () => (user ? navigate(`/play?original=${g.id}`) : navigate("/login", { state: { from: { pathname: `/originals/${g.slug}` } } }));
  return (
    <section className="og-feat" aria-label="Featured game">
      <div className="art"><OriginalCover game={g} eager /></div>
      <div className="tx">{g.web && <span className="og-free web">Free, on PC and phone</span>}{g.promo_active && <span className="og-free">{g.promo_minutes} minutes free</span>}<h2>{g.title}</h2>
        {g.creator && <Link className="by" to={`/originals/creators/${g.creator}`}>by {g.developer_name}</Link>}
        {g.tagline && <p>{g.tagline}</p>}
        <div className="og-row">{g.web ? <a className="cg-btn go big" href={g.src} onClick={() => track("cta_click", { cta_name: "original_play_browser", game: g.slug })}><Play size={15} aria-hidden="true" /> Play in browser</a> : !(g.price > 0) && <button type="button" className="cg-btn go big" onClick={play}><Play size={15} aria-hidden="true" /> Play</button>}<Link className={`cg-btn big ${g.price > 0 ? "go" : "ghost"}`} to={`/originals/${g.slug}`}>See the game</Link></div></div>
    </section>
  );
}

const Rank = ({ title, games, value, unit }) => (
  <section className="cg-card"><div className="cg-ch"><h2>{title}</h2></div><ol className="og-rank">{games.map((g) => (
    <li key={g.id}><div className="art"><OriginalCover game={g} alt="" /></div><div><Link className="t" to={`/originals/${g.slug}`}><b>{g.title}</b></Link><small>{g.developer_name}</small></div><div className="v"><b>{value(g)}</b>{unit}</div></li>))}</ol></section>
);

export default function Originals() {
  const [data, view, , failed] = useList("/originals", "games");
  const [people] = useList("/originals/creators", "creators");
  let body = view;
  if (data || failed) { // our browser games show even when the list of uploaded games can't load
    const games = data?.games || []; // best rated first
    const small = games.length < 6; // the same few games in every row would look like a mistake
    const rated = games.filter((g) => likePct(g) != null).slice(0, 4);
    const played = games.filter((g) => g.play_hours >= 1).sort((a, b) => b.play_hours - a.play_hours).slice(0, 4);
    const free = games.filter((g) => g.promo_active);
    const creators = people?.creators || [];
    const hero = games.find((g) => g.id === data?.featured) || rated.find((g) => g.cover) || WEB_GAMES[0] || games.find((g) => g.cover) || games[0];
    const web = WEB_GAMES.filter((g) => g !== hero); // the large one isn't repeated
    body = (
      <>
        {hero && <Featured game={hero} />}
        {web.length > 0 && <Shelf title="Play in your browser" games={web} />}
        {failed && view}
        {!games.length ? null : small ? <section className="og-sec"><h2>Uploaded by creators</h2><div className="og-grid">{games.map((g) => <GameCard key={g.id} game={g} />)}</div></section> : (
          <>
            <Shelf title="New on Originals" games={[...games].sort((a, b) => (b.approved_at || "").localeCompare(a.approved_at || "")).slice(0, 8)} note={(g) => ago(g.approved_at)} />
            {(rated.length > 1 || played.length > 1) && <div className="og-duo">
              {rated.length > 1 && <Rank title="Top rated" games={rated} value={(g) => `${likePct(g)}%`} unit="liked" />}
              {played.length > 1 && <Rank title="Most played" games={played} value={(g) => Math.round(g.play_hours)} unit="hours" />}</div>}
            {free.length > 0 && <Shelf title="Free minutes from the creator" games={free} />}
          </>
        )}
        {creators.length > 0 && <section className="og-sec"><div className="og-sh"><h2>Meet the creators</h2>{creators.length > 3 && <Link className="cg-btn sm" to="/originals/creators">See all creators</Link>}</div><div className="og-ppl">{creators.slice(0, 3).map((c) => <CreatorCard key={c.id} c={c} />)}</div></section>}
        <UploadBand />
      </>
    );
  }
  return (
    <>
      <SEO title={`${GZ_NAME} Originals — indie games you can play in your browser or on a cloud GPU`} path="/originals"
        description="Indie games to play in your browser on PC or phone, or on a Gamezone cloud GPU from your Windows PC. Rate them, and upload your own." />
      <div className="cg og">
        <div className="cg-head"><h1>Originals</h1><Link to="/originals/studio" className="cg-btn hi"><Upload size={15} aria-hidden="true" /> Upload your game</Link></div>
        <p className="og-lead">Indie games in two kinds. "Play in browser" games start right away on your PC or phone, free. The others are uploaded by the people who made them and open on a cloud GPU near you, streamed to your PC through {APP_NAME}.</p>
        {body}
        <p className="cw-fine">
          Uploaded Originals are checked by us before they appear here. Each one runs on its own
          cloud machine that is deleted after your session. Something wrong with a game? Use "Report" on its page or write to{" "}
          <a href="mailto:legal@productifynow.com">legal@productifynow.com</a>.
        </p>
      </div>
    </>
  );
}

const PRICES = { "Any price": () => true, Free: (g) => !(g.price > 0), Paid: (g) => g.price > 0, "Has free minutes": (g) => g.promo_active, "In your browser": (g) => g.web };
const SORTS = { "Top rated": null, New: (a, b) => (b.approved_at || "").localeCompare(a.approved_at || ""), "Most played": (a, b) => b.play_hours - a.play_hours,
  "Price, low to high": (a, b) => a.price - b.price, "A to Z": (a, b) => a.title.localeCompare(b.title) };
const Select = ({ label, value, onChange, options }) => <span className="cw-sel"><select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select></span>;

export function AllOriginals() {
  const [data, view, , failed] = useList("/originals", "games");
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("All genres");
  const [cost, setCost] = useState("Any price");
  const [sort, setSort] = useState("Top rated");
  const games = [...WEB_GAMES, ...(data?.games || [])];
  const word = q.trim().toLowerCase();
  const found = games.filter((g) => PRICES[cost](g) && (genre === "All genres" || g.genre === genre)
    && (!word || [g.title, g.developer_name, g.genre, g.tagline, ...(g.tags || [])].join(" ").toLowerCase().includes(word)));
  if (SORTS[sort]) found.sort(SORTS[sort]);
  return (
    <>
      <SEO title={`All Originals — ${GZ_NAME}`} path="/originals/all" description="Every indie game on Gamezone Originals. Search by game or creator, filter by genre and price." />
      <div className="cg og">
        <div className="cg-head"><h1>All games</h1></div>
        {!data && !failed ? view : <>
          <div className="cw-tools">
            <label className="og-srch"><Search size={16} aria-hidden="true" /><input className="cw-in" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games or creators" aria-label="Search games or creators" /></label>
            <Select label="Genre" value={genre} onChange={setGenre} options={["All genres", ...[...new Set(games.map((g) => g.genre).filter(Boolean))].sort()]} />
            <Select label="Price" value={cost} onChange={setCost} options={Object.keys(PRICES)} />
            <Select label="Sort by" value={sort} onChange={setSort} options={Object.keys(SORTS)} />
          </div>
          <div className="og-sec"><p role="status">{plural(found.length, "game")}</p>
            {found.length ? <div className="og-grid">{found.map((g) => <GameCard key={g.id} game={g} />)}</div>
              : <section className="cg-card"><JugnuMessage kind="search" title="No games match" action={<button type="button" className="cg-btn" onClick={() => { setQ(""); setGenre("All genres"); setCost("Any price"); }}>Clear filters</button>}>Try another word, or clear the filters.</JugnuMessage></section>}</div>
          {failed && view}
        </>}
      </div>
    </>
  );
}

export function OriginalCreators() {
  const [data, view] = useList("/originals/creators", "creators");
  return (
    <>
      <SEO title={`Originals creators — ${GZ_NAME}`} path="/originals/creators" description="The studios and solo developers behind Gamezone Originals, each with a page for all their games." />
      <div className="cg og">
        <div className="cg-head"><h1>Creators</h1></div>
        <p className="og-lead">The studios and solo developers behind Originals. Open a page to see everything they've made.</p>
        {view || <><div className="og-ppl">{data.creators.map((c) => <CreatorCard key={c.id} c={c} />)}</div><UploadBand /></>}
      </div>
    </>
  );
}
