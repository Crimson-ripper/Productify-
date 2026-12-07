import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

// Arcadia's browser sign-in (2026-12-07): Arcadia opens this page with a random state, the player confirms,
// and we hand Arcadia a one-time code through productify://signin. Works for Google and email accounts.
export default function ArcadiaSignIn() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const state = params.get("state") || "";
  const valid = /^[A-Za-z0-9_-]{16,64}$/.test(state);
  const [status, setStatus] = useState("");

  const handOff = async () => {
    setStatus("sending");
    try {
      const r = await api.post("/auth/app-code", { state });
      window.location.href = r.data.redirect;
      setStatus("done");
    } catch (e) {
      setStatus(getErrorMessage(e, "Couldn't sign Arcadia in. Try again."));
    }
  };

  return (
    <section className="dashboard-page" data-testid="arcadia-signin">
      <h1>Sign in to Arcadia<em>.</em></h1>
      {!valid ? (
        <p className="subtitle">This link didn't come from Arcadia. Open Arcadia and choose "Sign in with browser" again.</p>
      ) : status === "done" ? (
        <p className="subtitle">Arcadia is signed in. If your browser asked to open Arcadia, allow it. You can close this tab.</p>
      ) : (
        <>
          <p className="subtitle">Arcadia on this computer will be signed in as <b>{user?.email}</b>. Only continue if you just asked Arcadia to sign in.</p>
          {status && status !== "sending" && <p role="alert">{status}</p>}
          <button type="button" className="primary-button" onClick={handOff} disabled={status === "sending"} style={{ marginTop: 16 }}>
            {status === "sending" ? "Signing in…" : "Sign in Arcadia"}
          </button>
        </>
      )}
    </section>
  );
}
