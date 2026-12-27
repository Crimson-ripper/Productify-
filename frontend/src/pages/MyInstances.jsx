import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { api, getErrorMessage } from "@/lib/api";
import { useCredits } from "@/contexts/CreditsContext";
import SEO from "@/components/SEO";
import InstanceTable, { stopInstance } from "@/components/console/InstanceTable";
import { Jugnu, JugnuLoading, JugnuMessage } from "@/components/console/Jugnu";
import { Skeleton } from "@/components/console/Viz";
import useInstances from "@/lib/useInstances";

const TABS = [["all", "All"], ["running", "Running"], ["paused", "Paused"], ["terminated", "Ended"]];

export default function MyInstances() {
  const { list, error, reload, seconds, cost } = useInstances(12000);
  const { refreshCredits } = useCredits();
  const [tab, setTab] = useState("all");
  const tabs = TABS.filter(([id]) => id !== "paused" || (list || []).some((i) => i.status === "paused"));
  const rows = (list || []).filter((i) => tab === "all" || i.status === tab);
  const count = (id) => (id === "all" ? (list || []).length : (list || []).filter((i) => i.status === id).length);
  const act = async (i, action) => {
    try {
      if (action === "terminate") { if (!(await stopInstance(i))) return; } else await api.post(`/instances/${i.id}/action`, { action });
      toast.success({ terminate: "Machine stopped", pause: "Machine paused", resume: "Machine running again" }[action]);
      reload(); refreshCredits();
    } catch (err) { toast.error(getErrorMessage(err, `Couldn't ${action === "terminate" ? "stop" : action} the machine`)); }
  };
  const start = <Link to="/rentals" className="cg-btn go"><Plus size={16} aria-hidden="true" /> New instance</Link>;
  return (
    <div className="cg">
      <SEO title="My GPU instances · Productify" description="See and manage the GPU instances you've started on Productify." path="/instances" />
      <div className="cg-head"><h1>My instances</h1>
        <span className="cg-seg" role="group" aria-label="Show">{tabs.map(([id, l]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{l}{list ? ` ${count(id)}` : ""}</button>)}</span></div>
      {!list && !error && <JugnuLoading>Jugnu is fetching your instances…</JugnuLoading>}
      {error && list && <div className="cg-card cg-alert" role="alert"><Jugnu mood="oops" /><div><b>This list may be out of date</b><p>The connection dropped, so times and costs here are from the last update.</p></div><button type="button" className="cg-btn" onClick={reload}>Try again</button></div>}
      <section className="cg-card">
        {!list ? (error
          ? <JugnuMessage kind="error" title="Couldn't load your instances" action={<button type="button" className="cg-btn" onClick={reload}>Try again</button>}>This page lost its connection. That doesn't stop or change machines that are already running.</JugnuMessage>
          : <div className="cg-pad"><Skeleton h={180} /></div>)
          : rows.length ? <InstanceTable rows={rows} seconds={seconds} cost={cost} onStop={(i) => act(i, "terminate")} onAction={act} />
            : <JugnuMessage kind="sleep" title={tab === "all" ? "No instances yet" : `Nothing ${TABS.find((t) => t[0] === tab)[1].toLowerCase()}`} action={start}>Jugnu is asleep. Machines you start are listed here with their time and cost.</JugnuMessage>}
      </section>
    </div>
  );
}
