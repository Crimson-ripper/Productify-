import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SEO from "@/components/SEO";
import SessionTable from "@/components/play/SessionTable";
import { JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { api, money } from "@/lib/api";
import { GZ_NAME } from "@/lib/site";

// Gamezone app → My sessions: every session (newest first) with its time and what it cost you.
export default function GzSessions() {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); api.get("/gamezone/play/history").then((r) => setRows(r.data.sessions)).catch(() => setFailed(true)); }, []);
  useEffect(() => { load(); }, [load]);
  const total = (rows || []).reduce((a, s) => a + Number(s.player_cost || 0), 0);
  return (
    <div className="cg">
      <SEO title={`My sessions · ${GZ_NAME}`} path="/sessions" description={`Your ${GZ_NAME} sessions, how long they ran and what they cost.`} />
      <div className="cg-head"><h1>My sessions</h1>{rows?.length > 0 && <span>{rows.length} session{rows.length === 1 ? "" : "s"}, <b className="cg-n">{money(total)}</b> in total</span>}</div>
      {!rows && !failed && <JugnuLoading>Jugnu is fetching your sessions…</JugnuLoading>}
      {(rows || failed) && <section className="cg-card">
        {failed ? <JugnuMessage kind="error" title="Couldn't load your sessions" action={<button type="button" className="cg-btn" onClick={load}>Try again</button>}>This page lost its connection. That doesn't stop a session that is already running.</JugnuMessage>
          : rows.length ? <SessionTable rows={rows} />
            : <JugnuMessage kind="sleep" title="No sessions yet" action={<Link className="cg-btn go" to="/play">Pick a machine</Link>}>Play once, and your time and cost are listed here.</JugnuMessage>}
      </section>}
      <p>Setup time isn't charged. Charges also appear in your <Link className="cw-a" to="/usage">credit history</Link>.</p>
    </div>
  );
}
