import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ThumbsUp, ThumbsDown, Play, Gift, Flag } from "lucide-react";
import SEO from "@/components/SEO";
import { api, money, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { GZ_NAME } from "@/lib/site";
import { toast } from "sonner";
import { track } from "@/lib/analytics";
import { browserGame } from "@/lib/browserGames";
import BrowserOriginal from "@/pages/BrowserOriginal";
import { OriginalCover, likePct, originalMedia } from "@/pages/Originals";

const PLATFORM = { windows: "Windows build (runs through Proton)", linux: "Linux build" };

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

  useEffect(() => {
    api.get(`/originals/${slug}`).then((r) => setData(r.data), () => setData(null));
  }, [slug, user]);

  if (data === undefined) return <div className="gzg"><p className="gzo-muted gzg-page">Loading…</p></div>;
  if (data === null) {
    return (
      <div className="gzg"><article className="gzg-page">
        <nav className="gzg-crumb"><Link to="/originals">All Originals</Link></nav>
        <h1 className="gzo-title">Game not found</h1>
        <p>It may have been taken down or is still in review.</p>
      </article></div>
    );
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

  return (
    <>
      <SEO
        title={`${g.title} — play it on ${GZ_NAME} Originals`}
        description={`${g.tagline || g.description.slice(0, 140)} Play ${g.title} on a cloud GPU through ${GZ_NAME}.`}
        path={`/originals/${g.slug}`}
      />
      <div className="gzg"><article className="gzg-page">
        <nav className="gzg-crumb" aria-label="Breadcrumb"><Link to="/originals">All Originals</Link></nav>
        {g.status !== "approved" && <p className="gzo-preview">Preview: this game isn't public yet ({g.status.replace("_", " ")}).</p>}

        <header className="gzg-page-head">
          <div className="gzg-page-text">
            <span className="gzg-badge gzg-tested">Gamezone Original</span>
            <h1>{g.title}</h1>
            <div className="gzg-meta">{g.genre || "Indie"} · by {g.developer_name} · {g.plays} play{g.plays === 1 ? "" : "s"}</div>
            {g.tagline && <p className="gzg-about">{g.tagline}</p>}
            <div className="gzo-rate" aria-label="Rating">
              <button className={viewer.vote === 1 ? "on" : ""} onClick={() => vote(1)} disabled={user && !viewer.can_vote}
                      aria-pressed={viewer.vote === 1} title={user && !viewer.can_vote ? "Play it first, then rate it" : "Like"}>
                <ThumbsUp size={16} /> {g.likes}
              </button>
              <button className={viewer.vote === -1 ? "on bad" : ""} onClick={() => vote(-1)} disabled={user && !viewer.can_vote}
                      aria-pressed={viewer.vote === -1} title={user && !viewer.can_vote ? "Play it first, then rate it" : "Dislike"}>
                <ThumbsDown size={16} /> {g.dislikes}
              </button>
              <span className="gzo-muted">{pct != null ? `${pct}% liked` : "No ratings yet"}{user && !viewer.can_vote && !viewer.is_developer ? " · play it to rate it" : ""}</span>
            </div>
          </div>
          <figure className="gzg-page-art"><OriginalCover game={g} eager /></figure>
        </header>

        <div className="gzg-cols">
          <section className="gzg-box gzg-box-play">
            <h2>Play it</h2>
            <div className="gzo-price">{paid ? money(g.price) : "Free"}<small>{paid ? " to own, plus play time" : " · you pay only for play time"}</small></div>
            {freeMinutes && <p className="gzo-free big"><Gift size={16} /> Your first {g.promo_minutes} minutes are free, paid for by the developer.</p>}
            {paid && !viewer.owned && !freeMinutes && <p>Buy it with credits once and play it whenever you like.</p>}
            <div className="gzo-actions">
              {canPlay && <button className="primary-button gzg-play" onClick={play}><Play size={15} /> {freeMinutes && paid && !viewer.owned ? "Try it free" : "Play on Gamezone"}</button>}
              {paid && !viewer.owned && !viewer.is_developer && <button className="secondary-button gzo-buy" onClick={buy} disabled={busy}>Buy for {money(g.price)}</button>}
            </div>
            <p className="gzg-status-note">
              The game opens on a cloud GPU near you and streams to your Windows PC through Arcadia. Play time is billed per minute
              from your credits at the machine's price{freeMinutes ? ", after the free minutes" : ""}. The machine is deleted after
              your session, so saves are kept only if the game saves online.
            </p>
            <ul className="gzg-tips">{g.platforms.map((p) => <li key={p}>{PLATFORM[p]}</li>)}</ul>
            {g.runs_on && <p className="gzg-status-note">Runs on: {g.runs_on}. Only machines that meet this are offered.</p>}
          </section>

          <section className="gzg-box">
            <h2>About</h2>
            <p className="gzo-desc">{g.description}</p>
            {g.tags?.length > 0 && <div className="gzo-tags">{g.tags.map((t) => <span key={t}>{t}</span>)}</div>}
          </section>
        </div>

        {g.screenshots?.length > 0 && (
          <section className="gzo-shots" aria-label="Screenshots">
            {g.screenshots.map((s) => <img key={s} src={originalMedia(g, s)} alt={`${g.title} screenshot`} loading="lazy" />)}
          </section>
        )}

        <p className="gzg-fineprint">
          {g.title} was made and uploaded by {g.developer_name}; {GZ_NAME} checked it before publishing it.{" "}
          <button type="button" className="gzo-report" onClick={report}><Flag size={13} /> Report this game</button>
        </p>
      </article></div>
    </>
  );
}
