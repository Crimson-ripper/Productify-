import { useRef } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Link2, ThumbsUp } from "lucide-react";
import { API, money } from "@/lib/api";
import { BROWSER_GAMES } from "@/lib/browserGames";
import "@/originals.css";

// Shared pieces of the Originals library (2027-01-01): covers, game cards, creator banners, pictures and page tops.
export const originalMedia = (game, name) => (name ? `${API}/originals/${game.id}/media/${name}` : null);
export const creatorMedia = (c, name) => (name ? `${API}/originals/creators/${c.id}/media/${name}` : null);
// Our own games that run in the browser, in the shape of an uploaded game so the same cards can show them.
export const WEB_GAMES = BROWSER_GAMES.map((g) => ({ ...g, id: `web-${g.slug}`, web: true, price: 0, likes: 0, dislikes: 0, play_hours: 0 }));
export const PATTERNS = [["stars", "Stars"], ["waves", "Waves"], ["bricks", "Bricks"], ["checks", "Checks"]];
export const COLORS = [["#ffd3cb", "Peach"], ["#ff7d5c", "Coral"], ["#ffc648", "Yellow"], ["#c8f04c", "Lime"], ["#2fc7a4", "Teal"], ["#8fd8ff", "Sky"], ["#a893ff", "Violet"], ["#1c1440", "Night"], ["#14210e", "Forest"]];

export function likePct(g) {
  const votes = (g.likes || 0) + (g.dislikes || 0);
  return votes ? Math.round((100 * g.likes) / votes) : null;
}
export function ago(iso) {
  const d = Math.floor((Date.now() - new Date(iso)) / 864e5);
  if (!iso || Number.isNaN(d)) return "";
  if (d < 7) return "New this week";
  return d < 30 ? `${d} days ago` : d < 60 ? "1 month ago" : `${Math.floor(d / 30)} months ago`;
}
export const priceOf = (g) => (g.price > 0 ? money(g.price) : "Free");
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function OriginalCover({ game, eager, alt }) {
  const src = game.web ? game.cover : originalMedia(game, game.cover);
  if (src) return <img src={src} alt={alt ?? `${game.title} cover`} loading={eager ? "eager" : "lazy"} />;
  return <div className="og-noart" aria-hidden="true"><span>{game.title}</span></div>;
}

export function GameCard({ game: g, note, by = true }) {
  const pct = likePct(g);
  return (
    <article className="og-gm">
      <div className="cv"><OriginalCover game={g} alt="" />{g.promo_active && <span className="og-free">{g.promo_minutes} min free</span>}{g.web && <span className="og-free web">Play in browser</span>}</div>
      <div className="bd">
        <h3><Link to={`/originals/${g.slug}`}>{g.title}</Link></h3>
        {by && (g.creator ? <Link className="by" to={`/originals/creators/${g.creator}`}>{g.developer_name}</Link> : <span className="by">{g.developer_name}</span>)}
        <div className="ft">{pct != null && <span><ThumbsUp size={14} aria-hidden="true" /> {pct}%<span className="jsr"> liked</span></span>}<span>{note || g.genre || "Indie"}</span><b>{priceOf(g)}</b></div>
      </div>
    </article>
  );
}

// A row that scrolls sideways, by touch or with the two buttons.
export function Shelf({ title, games, note }) {
  const row = useRef(null);
  const move = (d) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <section className="og-sec">
      <div className="og-sh"><h2>{title}</h2>
        {games.length > 4 && <span className="arr"><button type="button" className="cx-ic" onClick={() => move(-1)} aria-label={`${title}: back`}><ChevronLeft size={18} /></button><button type="button" className="cx-ic" onClick={() => move(1)} aria-label={`${title}: more`}><ChevronRight size={18} /></button></span>}</div>
      <div className="og-slide" ref={row}>{games.map((g) => <GameCard key={g.id} game={g} note={note?.(g)} />)}</div>
    </section>
  );
}

const range = (n) => [...Array(n).keys()];
const DRAW = {
  stars: () => [[6, 5], [14, 11], [23, 4], [31, 14], [40, 7], [52, 3], [60, 12], [71, 6], [80, 13], [87, 4], [9, 19], [47, 17], [18, 30], [36, 26], [57, 24], [66, 33], [83, 27], [28, 38], [75, 38], [4, 36]].map(([x, y], i) => i % 3
    ? <rect key={i} x={x} y={y} width="1" height="1" /> : <path key={i} d={`M${x - 1} ${y}h3v1h-3zM${x} ${y - 1}h1v1h-1zM${x} ${y + 1}h1v1h-1z`} />),
  waves: () => range(5).flatMap((j) => range(12).map((i) => <path key={`${i}-${j}`} d={`M${i * 8 + (j % 2) * 4} ${4 + j * 8}h4v1h4v1h-4v-1h-4z`} />)),
  bricks: () => range(8).map((j) => <path key={j} d={`M0 ${j * 6 + 5}h92v1h-92z${range(9).map((i) => `M${i * 13 + (j % 2) * 6} ${j * 6}h1v5h-1z`).join("")}`} />),
  checks: () => range(6).flatMap((j) => range(6).map((i) => <rect key={`${i}-${j}`} x={i * 16 + (j % 2) * 8} y={j * 8} width="8" height="8" />)),
};
const dark = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r * 0.3 + g * 0.59 + b * 0.11 < 120; };

// c: what the API returns for a creator. bannerUrl / avatarUrl: pictures chosen in the editor that aren't saved yet.
export function Banner({ c }) {
  const game = c.banner?.startsWith("game:") && c.games?.find((g) => `game:${g.id}` === c.banner);
  const src = c.bannerUrl || creatorMedia(c, c.banner_image) || (game && originalMedia(game, game.cover));
  if (src) return <img className="og-ban" src={src} alt="" />;
  const draw = DRAW[c.banner] || DRAW.stars;
  return <svg className="og-ban" viewBox="0 0 92 43" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="92" height="43" fill={c.color} /><g fill={dark(c.color) ? "#fff" : "#14210e"} opacity=".28">{draw()}</g></svg>;
}

// No picture yet: a small pixel badge made from the creator's id, always the same for the same creator.
function Badge({ id, color }) {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const on = range(20).filter((i) => ((h >>> i) & 1) || i % 4 === 3);
  return <svg viewBox="-1 -1 10 7" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="-3" y="-3" width="14" height="12" fill={color} />
    <g fill={dark(color) ? "#f3f7ec" : "#14210e"}>{on.map((i) => <g key={i}><rect x={i % 4} y={Math.floor(i / 4)} width="1" height="1" /><rect x={7 - (i % 4)} y={Math.floor(i / 4)} width="1" height="1" /></g>)}</g></svg>;
}
export function Avatar({ c }) {
  const src = c.avatarUrl || creatorMedia(c, c.avatar);
  return <span className="og-ava">{src ? <img src={src} alt="" /> : <Badge id={c.id} color={c.color} />}</span>;
}

export function CreatorCard({ c }) {
  return (
    <article className="og-cr">
      <div><Banner c={c} /></div>
      <div className="bd"><Avatar c={c} /><h3><Link to={`/originals/creators/${c.slug}`}>{c.name}</Link></h3>
        <p>{c.bio || plural(c.games.length, "game") + " on Originals"}</p>
        <div className="minis">{c.games.slice(0, 3).map((g) => <span key={g.id}><OriginalCover game={g} /></span>)}</div></div>
    </article>
  );
}

const hostOf = (url) => { try { const u = new URL(url); return u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "")); } catch { return url; } };
// The top of a creator page; `as` keeps the heading order right in the editor's preview and on the approvals page.
export function CreatorTop({ c, as: H = "h1", preview, hint }) {
  const pin = c.games.find((g) => g.id === c.pin);
  return (
    <>
      <div className="og-page">
        <div className="bn"><Banner c={c} /></div>
        <div className="hd"><Avatar c={c} />
          <div><H>{c.name || "Your name"}</H>
            {(c.bio || hint) && <p className="bio">{c.bio || "Your short bio goes here."}</p>}
            <div className="lk">{c.links.filter(Boolean).map((l) => (preview ? <span key={l}><Link2 size={15} aria-hidden="true" /> {hostOf(l)}</span> : <a key={l} href={l} target="_blank" rel="nofollow ugc noopener noreferrer"><Link2 size={15} aria-hidden="true" /> {hostOf(l)}</a>))}
              {c.since && <span>On Originals since {new Date(c.since).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>}</div></div>
          <div className="nums"><div><b>{c.games.length}</b>{c.games.length === 1 ? "game" : "games"}</div><div><b>{Math.round(c.play_hours)}</b>hours played</div>{c.liked != null && <div><b>{c.liked}%</b>liked</div>}</div>
        </div>
      </div>
      {pin && <section className="og-pin" style={{ "--k": c.color }}>
        <div className="art"><OriginalCover game={pin} eager /></div>
        <div className="tx"><span>The creator's pick</span><h2>{pin.title}</h2>{pin.tagline && <p>{pin.tagline}</p>}
          <div className="row">{!preview && <Link className="cg-btn dark" to={`/originals/${pin.slug}`}>See the game</Link>}<b>{priceOf(pin)}</b></div></div>
      </section>}
    </>
  );
}
