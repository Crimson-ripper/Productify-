import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import SEO from "@/components/SEO";
import { JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { CreatorTop, GameCard } from "@/components/originals/Bits";
import { api } from "@/lib/api";
import { GZ_NAME } from "@/lib/site";

// A creator's public page: their banner, bio, links, pick and every live game.
export default function OriginalCreator() {
  const { slug } = useParams();
  const [c, setC] = useState(undefined);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let on = true;
    setC(undefined);
    api.get(`/originals/creators/${slug}`).then((r) => on && setC(r.data.creator), (e) => on && setC(e.response?.status === 404 ? null : false));
    return () => { on = false; };
  }, [slug, tries]);
  if (!c) {
    return <div className="cg og">{c === undefined ? <JugnuLoading>Jugnu is fetching this page…</JugnuLoading> : c === null
      ? <section className="cg-card"><JugnuMessage as="h1" kind="lost" title="Creator not found" action={<Link className="cg-btn" to="/originals/creators">See all creators</Link>}>They may have no games live right now.</JugnuMessage></section>
      : <section className="cg-card"><JugnuMessage kind="error" title="Couldn't load this page" action={<button type="button" className="cg-btn" onClick={() => setTries((n) => n + 1)}>Try again</button>}>This page lost its connection.</JugnuMessage></section>}</div>;
  }
  return (
    <>
      <SEO title={`${c.name} on ${GZ_NAME} Originals`} path={`/originals/creators/${c.slug}`} description={`${c.bio || `Games by ${c.name}.`} Play them on a cloud GPU through ${GZ_NAME}.`} />
      <div className="cg og">
        <CreatorTop c={c} />
        <section className="og-sec"><h2>All games by {c.name}</h2><div className="og-grid">{c.games.map((g) => <GameCard key={g.id} game={g} by={false} />)}</div></section>
      </div>
    </>
  );
}
