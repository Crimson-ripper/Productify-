import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

// The signed-in user's instances, refreshed while the tab is visible, with time and cost counted up between refreshes.
export default function useInstances(everyMs = 30000) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(false);
  const [at, setAt] = useState(Date.now());
  const [, tick] = useState(0);
  const reload = useCallback(() => api.get("/instances")
    .then((r) => { setList(r.data); setAt(Date.now()); setError(false); })
    .catch(() => setError(true)), []);
  useEffect(() => {
    reload();
    const poll = setInterval(() => { if (document.visibilityState === "visible") reload(); }, everyMs);
    const sec = setInterval(() => tick((x) => x + 1), 1000);
    return () => { clearInterval(poll); clearInterval(sec); };
  }, [reload, everyMs]);
  const extra = (i) => (i.status === "running" ? (Date.now() - at) / 1000 : 0);
  const seconds = (i) => (i.live_runtime_seconds || 0) + extra(i);
  const cost = (i) => Number(i.live_cost || 0) + extra(i) / 3600 * Number(i.hourly_price || 0);
  return { list, error, reload, seconds, cost };
}
