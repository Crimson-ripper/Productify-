import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ThumbsUp, ThumbsDown, Play } from "lucide-react";
import SEO from "@/components/SEO";
import { api, money, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { GZ_NAME } from "@/lib/site";
import { toast } from "sonner";
import { track } from "@/lib/analytics";
import { browserGame } from "@/lib/browserGames";
import BrowserOriginal from "@/pages/BrowserOriginal";
import { JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { Avatar, GameCard, OriginalCover, ago, likePct, originalMedia, plural, priceOf } from "@/components/originals/Bits";

const PLATFORM = { windows: "Windows (through Proton)", linux: "Linux" };

// Browser games come from lib/browserGames.js; everything else is an uploaded Original from the API.
export default function OriginalGame() {
  const { slug } = useParams();
  const inBrowser = browserGame(slug);
  return inBrowser ? <BrowserOriginal game={inBrowser} /> : <UploadedOriginal slug={slug} />;
}

function UploadedOriginal({ slug }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState([]);

  useEffect(() => {
    api.get(`/originals/${slug}`).then((r) => setData(r.data), () => setData(null));
  }, [slug, user]);

  useEffect(() => {   // more games, for the two rows at the bottom; the page works without them
    api.get("/originals").then((r) => setAll(r.data.games), () => {});
  }, []);

  if (!data) {
    return <div className="cg og">{data === undefined ? <JugnuLoading>Jugnu is fetching this game…</JugnuLoading> : (
      <section className="cg-card"><JugnuMessage as="h1" kind="lost" title="Game not found" action={<Link className="cg-btn" to="/originals">Back to Originals</Link>}>It may have been taken down or is still in review.</JugnuMessage></section>)}</div>;
  }

  const { game: g, viewer } = data;
  const pct = likePct(g);
  const paid = g.price > 0;
  const freeMinutes = g.promo_active && !viewer.promo_claimed && !viewer.is_developer;
  const needLogin = () => navigate("/login", { state: { from: { pathname: `/originals/${g.slug}` } } });

  const vote = async (value) => {
    if (!user) return needLogin();
    try {
      const next = viewer.vote === value ? 0 : value;
      const r = await api.post(`/originals/${g.id}/vote`, { value: next });
      setData({ game: { ...g, likes: r.data.likes, dislikes: r.data.dislikes }, viewer: { ...viewer, vote: r.data.vote } });
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save your rating"));
    }
  };

  const buy = async () => {
    if (!user) return needLogin();
    if (!window.confirm(`Buy ${g.title} for ${money(g.price)} of credits?`)) return;
    setBusy(true);
    try {
      await api.post(`/originals/${g.id}/buy`);
      setData({ game: g, viewer: { ...viewer, owned: true } });
      toast.success(`${g.title} is yours. Press Play to start it.`);
      track("cta_click", { cta_name: "original_buy", game: g.slug });
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't buy the game"));
    } finally {
      setBusy(false);
    }
  };

  const report = async () => {
    if (!user) return needLogin();
    const reason = window.prompt(`What's wrong with ${g.title}? (e.g. it's someone else's game, harmful content, it doesn't start)`);
    if (!reason || reason.trim().length < 3) return;
    try {
      await api.post(`/originals/${g.id}/report`, { reason });
      toast.success("Thanks. We'll look at it.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't send the report"));
    }
  };

  const canPlay = !paid || viewer.owned || freeMinutes;
  const play = () => {
    if (!user) return needLogin();
    track("cta_click", { cta_name: "original_open_play", game: g.slug });
    navigate(`/play?original=${g.id}`);
  };

  const feature = async () => {
    try {
      await api.put("/admin/originals/featured", { original_id: viewer.featured ? null : g.id });
      setData({ game: g, viewer: { ...viewer, featured: !viewer.featured } });
      toast.success(viewer.featured ? "No longer featured" : `${g.title} is now at the top of Discover`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't change the featured game"));
    }
  };

  const others = all.filter((x) => x.id !== g.id);
  const same = g.creator ? others.filter((x) => x.creator === g.creator) : [];
  const like = others.filter((x) => !same.includes(x)).sort((a, b) => (b.genre === g.genre) - (a.genre === g.genre)).slice(0, 4);
  const canVote = !user || viewer.can_vote;
  const facts = [["Genre", g.genre || "Indie"], ["Played", `${plural(g.plays, "time")}, ${g.play_hours} hours`], ["Added", ago(g.approved_at)], ["Build", g.platforms.map((p) => PLATFORM[p]).join(", ")], ["Runs on", g.runs_on]];

  return (
    <>
      <SEO
        title={`${g.title} — play it on ${GZ_NAME} Originals`}
        description={`${g.tagline || g.description.slice(0, 140)} Play ${g.title} on a cloud GPU through ${GZ_NAME}.`}
        path={`/originals/${g.slug}`}
      />
      <div className="cg og">
        {g.status !== "approved" && <p className="og-note">Preview: this game isn't public yet ({g.status.replace("_", " ")}).</p>}
        <div className="og-gp">
          <div className="og-stack">
            <div className="shot"><OriginalCover game={g} eager /></div>
            {g.creator && <CreatorStrip slug={g.creator} name={g.developer_name} count={same.length + 1} />}
            <section className="cg-card cg-pad"><h2>About</h2><p className="og-about">{g.description}</p>
              {g.tags?.length > 0 && <div className="og-tags">{g.tags.map((t) => <span key={t} className="cg-tag">{t}</span>)}</div>}</section>
          </div>
          <div className="og-stack">
            <section className="cg-card cg-pad og-buy">
              <h1>{g.title}</h1>
              {g.tagline && <p>{g.tagline}</p>}
              <div className="og-price">{priceOf(g)}</div>
              {freeMinutes && <span className="og-free">First {g.promo_minutes} minutes free, paid by the creator</span>}
              <div className="cw-tools">
                {canPlay && <button type="button" className="cg-btn go big" onClick={play}><Play size={15} aria-hidden="true" /> {freeMinutes && paid && !viewer.owned ? "Try it free" : "Play"}</button>}
                {paid && !viewer.owned && !viewer.is_developer && <button type="button" className={`cg-btn big ${canPlay ? "" : "go"}`} onClick={buy} disabled={busy}>Buy for {money(g.price)}</button>}
              </div>
              <p>{paid ? "Buy it once with credits. " : ""}Play time is billed per minute from your credits at the machine's price{freeMinutes ? ", after the free minutes" : ""}. The machine is deleted after your session, so saves are kept only if the game saves online.</p>
            </section>
            <section className="cg-card cg-pad og-vote" aria-label="Rating">
              <button type="button" className="cg-btn" onClick={() => vote(1)} disabled={!canVote} aria-pressed={viewer.vote === 1} aria-label={`Like, ${g.likes}`}><ThumbsUp size={15} aria-hidden="true" /> {g.likes}</button>
              <button type="button" className="cg-btn no" onClick={() => vote(-1)} disabled={!canVote} aria-pressed={viewer.vote === -1} aria-label={`Dislike, ${g.dislikes}`}><ThumbsDown size={15} aria-hidden="true" /> {g.dislikes}</button>
              <span>{pct != null ? `${pct}% liked it` : "No ratings yet"}{!canVote && !viewer.is_developer ? ". Play it to rate it." : ""}</span>
            </section>
            <section className="cg-card cg-pad"><dl className="og-facts">{facts.filter(([, v]) => v).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl></section>
            {viewer.featured !== undefined && g.status === "approved" && <button type="button" className="cg-btn" onClick={feature} aria-pressed={viewer.featured}>{viewer.featured ? "Stop featuring on Discover" : "Feature on Discover"}</button>}
          </div>
        </div>
        {g.screenshots?.length > 0 && <section className="og-sec"><h2>Screenshots</h2><div className="og-shots">{g.screenshots.map((s, i) => <a key={s} href={originalMedia(g, s)} target="_blank" rel="noreferrer"><img src={originalMedia(g, s)} alt={`${g.title} screenshot ${i + 1}`} loading="lazy" /></a>)}</div></section>}
        {same.length > 0 && <section className="og-sec"><h2>More from {g.developer_name}</h2><div className="og-grid">{same.slice(0, 4).map((x) => <GameCard key={x.id} game={x} />)}</div></section>}
        {like.length > 0 && <section className="og-sec"><h2>You might also like</h2><div className="og-grid">{like.map((x) => <GameCard key={x.id} game={x} />)}</div></section>}
        <p className="cw-fine">{g.title} was made and uploaded by {g.developer_name}; {GZ_NAME} checked it before publishing it. <button type="button" className="og-link" onClick={report}>Report this game</button></p>
      </div>
    </>
  );
}

function CreatorStrip({ slug, name, count }) {
  const [c, setC] = useState(null);
  useEffect(() => { let on = true; api.get(`/originals/creators/${slug}`).then((r) => on && setC(r.data.creator), () => {}); return () => { on = false; }; }, [slug]);
  return <section className="cg-card og-who">{c ? <Avatar c={c} /> : <span className="og-ava" />}<div><b>{name}</b><p>{plural(c?.games.length ?? count, "game")} on Originals</p></div><Link className="cg-btn" to={`/originals/creators/${slug}`}>Open creator page</Link></section>;
}
