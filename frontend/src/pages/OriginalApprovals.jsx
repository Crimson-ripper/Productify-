import { useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import { JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { CreatorTop } from "@/components/originals/Bits";
import { useAuth } from "@/contexts/AuthContext";
import { api, getErrorMessage } from "@/lib/api";
import { GZ_NAME } from "@/lib/site";
import { useList } from "@/pages/Originals";

// Admins approve creator pages here: the live version beside the new one.
function Case({ p, onDone }) {
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const decide = async (action) => {
    setBusy(true);
    try {
      await api.post(`/admin/original-pages/${p.id}/review`, { action, notes: note || "", submitted_at: p.submitted_at });
      toast.success(action === "approve" ? "Published" : "Sent back with your note");
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save your decision"));
      setBusy(false);
    }
  };
  return (
    <section className="og-case">
      <div className="og-sh"><h2>{p.public.name}</h2><small>Sent {new Date(p.submitted_at).toLocaleString()}</small></div>
      {p.next.links.length > 0 && <p>Links to check: {p.next.links.map((l) => <code key={l} style={{ marginRight: 8 }}>{l}</code>)}</p>}
      {note === null
        ? <div className="cw-tools"><button type="button" className="cg-btn go" disabled={busy} onClick={() => decide("approve")}><Check size={15} aria-hidden="true" /> Approve and publish</button><button type="button" className="cg-btn" disabled={busy} onClick={() => setNote("")}>Send back</button></div>
        : <form className="og-note" onSubmit={(e) => { e.preventDefault(); decide("reject"); }}><div><label>What should they change?<textarea className="cw-in" autoFocus required minLength={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label></div>
            <button className="cg-btn dark" disabled={busy}>Send back</button><button type="button" className="cg-btn" onClick={() => setNote(null)}>Cancel</button></form>}
      <div className="og-two"><div className="og-stack"><b>Live now</b><CreatorTop c={p.public} as="h3" preview /></div><div className="og-stack"><b>New version</b><CreatorTop c={p.next} as="h3" preview /></div></div>
    </section>
  );
}

function Queue() {
  const [data, view, reload] = useList("/admin/original-pages", "pages");
  if (!data) return view || <JugnuLoading>Loading…</JugnuLoading>;
  return data.pages.length ? data.pages.map((p) => <Case key={p.id + p.submitted_at} p={p} onDone={reload} />)
    : <section className="cg-card"><JugnuMessage kind="sleep" title="Nothing to approve">When a creator changes their page, the new version waits here.</JugnuMessage></section>;
}

export default function OriginalApprovals() {
  const { user } = useAuth();
  const admin = ["admin", "sub-admin"].includes(user?.role);
  return (
    <>
      <SEO title={`Page approvals — ${GZ_NAME}`} path="/originals/approvals" description="Approve creator pages on Gamezone Originals." />
      <div className="cg og">
        <div className="cg-head"><h1>Page approvals</h1><Link className="cg-btn" to="/originals/review">Review games</Link></div>
        {admin ? <Queue /> : <section className="cg-card"><JugnuMessage kind="lost" title="Admins only" action={<Link className="cg-btn" to="/originals">Back to Originals</Link>} /></section>}
      </div>
    </>
  );
}
