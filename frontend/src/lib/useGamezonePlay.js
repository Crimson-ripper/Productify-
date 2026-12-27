import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { api, money, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { track } from "@/lib/analytics";
import { useLocalPrice } from "@/lib/localPrice";
import { IS_PLAY } from "@/lib/site";

// Gamezone play (flow A): pick a region and a machine near you, press Play. We rent that machine, set it up
// (5-10 minutes), then Arcadia joins it with the session code. Ending the session deletes the machine.
// Shared by GamezonePlay (landing pages) and the Gamezone app's Play page (pages/play/GzPlay.jsx).

const REGION_NAMES = typeof Intl !== "undefined" && Intl.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
export const regionName = (c) => { try { return (REGION_NAMES && REGION_NAMES.of(c)) || c; } catch { return c; } };
export const fmtTime = (s) => `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;

export default function useGamezonePlay() {
  const { user } = useAuth();
  // Play site: prices also in the visitor's currency (approximate; credits are charged in USD).
  const { local: localRaw } = useLocalPrice();
  const local = (usd) => (IS_PLAY ? localRaw(usd) : null);
  const price = (usd) => local(usd) || money(usd);
  const navigate = useNavigate();
  const [enabled, setEnabled] = useState(null);
  const [country, setCountry] = useState("");
  const [countries, setCountries] = useState([]);
  const [machines, setMachines] = useState([]);
  const [searched, setSearched] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState(false);
  const [offerId, setOfferId] = useState(null);
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lowDismissed, setLowDismissed] = useState(false);
  const poll = useRef(null);
  // ?original=<id>: play a Gamezone Original (pages/OriginalGame.jsx) instead of Steam/Epic.
  const [params, setParams] = useSearchParams();
  const originalId = params.get("original") || "";
  const [original, setOriginal] = useState(null);

  useEffect(() => {
    if (!originalId) { setOriginal(null); return; }
    api.get(`/originals/${originalId}`).then((r) => setOriginal({ ...r.data.game, viewer: r.data.viewer }), () => setOriginal(null));
  }, [originalId, user]);
  const clearOriginal = () => { params.delete("original"); setParams(params, { replace: true }); };

  const loadMachines = useCallback(async (c) => {
    setLoadingList(true);
    try {
      const res = await api.get("/gamezone/play/machines", { params: { ...(c ? { country: c } : {}), ...(originalId ? { original: originalId } : {}) } });
      setEnabled(res.data.enabled); setListError(false);
      if (!res.data.enabled) return;
      setCountry(res.data.country);
      setCountries(res.data.countries || []);
      setMachines(res.data.machines || []);
      setSearched(res.data.searched || []);
      setOfferId((cur) => (res.data.machines || []).some((m) => m.offer_id === cur) ? cur : (res.data.machines?.[0]?.offer_id ?? null));
    } catch (err) {
      setEnabled((e) => e ?? true); setListError(true);
      toast.error(getErrorMessage(err, "Couldn't load machines"));
    } finally {
      setLoadingList(false);
    }
  }, [originalId]);

  const loadSession = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get("/gamezone/play/current");
      setSession(res.data.session);
    } catch { /* keep the last state; the next poll retries */ }
  }, [user]);

  useEffect(() => { loadMachines(""); }, [loadMachines]);
  useEffect(() => { loadSession(); }, [loadSession]);

  const live = !!session && ["finding", "starting", "running"].includes(session.status);
  useEffect(() => {
    clearInterval(poll.current);
    if (live) poll.current = setInterval(loadSession, session.status === "running" ? 30000 : 8000);
    return () => clearInterval(poll.current);
  }, [live, session?.status, loadSession]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    if (!user) { navigate("/login", { state: { from: { pathname: IS_PLAY ? "/play" : "/gamezone" } } }); return; }
    if (!offerId) return;
    setBusy(true);
    try {
      const res = await api.post("/gamezone/play", { offer_id: offerId, country, ...(original ? { original_id: original.id } : {}) });
      setSession(res.data);
      setLowDismissed(false);
      track("cta_click", { cta_name: original ? "original_play" : "gamezone_play" });
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't start the session"));
      if (err?.response?.status === 409) loadMachines(country);
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    if (!window.confirm("End the session? The machine and everything on it (including your Steam/Epic sign-in) is deleted.")) return;
    setBusy(true);
    try {
      const res = await api.post(`/gamezone/play/${session.id}/end`);
      setSession(res.data.session);
      toast.success("Session ended");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't end the session"));
    } finally {
      setBusy(false);
    }
  };

  const copyCode = () => {
    navigator.clipboard?.writeText(session.join_code).then(() => toast.success("Code copied"), () => {});
  };

  const changeCountry = (c) => { setCountry(c); loadMachines(c); };
  const picked = machines.find((m) => m.offer_id === offerId);

  return { user, enabled, country, countries, machines, searched, loadingList, listError, offerId, setOfferId, session, setSession, busy,
           lowDismissed, setLowDismissed, original, originalId, clearOriginal, loadMachines, changeCountry, start, end, copyCode,
           live, picked, local, price };
}
