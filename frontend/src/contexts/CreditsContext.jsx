import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

// The signed-in user's credit balance, shared by the navbar and every page (2026-12-09).
// Refreshed every 20 s while a machine runs (60 s otherwise), when the tab comes back, and at once
// whenever any page calls refreshCredits() or fires window "credits:changed" (purchases, claims).
const Ctx = createContext({ credits: null, live: null, running: 0, refreshCredits: () => {} });
export const useCredits = () => useContext(Ctx);
export const creditsChanged = () => window.dispatchEvent(new Event("credits:changed"));

export function CreditsProvider({ children }) {
  const { user } = useAuth() || {};
  const [state, setState] = useState({ credits: null, live: null, running: 0 });
  const timer = useRef(null);

  const refreshCredits = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data } = await api.get("/credits/balance");
      setState({ credits: data.compute_credits ?? 0, live: data.live_credits ?? data.compute_credits ?? 0, running: data.running || 0 });
    } catch { /* keep the last value */ }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) { setState({ credits: null, live: null, running: 0 }); return undefined; }
    refreshCredits();
    const onVisible = () => { if (document.visibilityState === "visible") refreshCredits(); };
    const onChange = () => refreshCredits();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("credits:changed", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("credits:changed", onChange);
    };
  }, [user?.id, refreshCredits]);

  useEffect(() => {
    if (!user?.id) return undefined;
    timer.current = setInterval(() => { if (document.visibilityState === "visible") refreshCredits(); }, state.running ? 20000 : 60000);
    return () => clearInterval(timer.current);
  }, [user?.id, state.running, refreshCredits]);

  return <Ctx.Provider value={{ ...state, refreshCredits }}>{children}</Ctx.Provider>;
}
