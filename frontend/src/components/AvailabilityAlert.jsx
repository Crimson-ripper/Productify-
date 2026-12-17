import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { track } from "@/lib/analytics";
import { getAttribution } from "@/lib/attribution";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const PHONE_RE = /^\+?[0-9][0-9 ()-]{6,24}$/;
const FORM = "availability_alert";

// "Tell me when GPUs are available": name + email and/or WhatsApp, under the Rent compute calculator.
const ROLES = [["independent_dev", "Independent developer"], ["startup", "Startup"], ["research", "Research / student"], ["3d_artist", "3D artist"], ["other", "Other"]];

export default function AvailabilityAlert({ workload, gpu, estimate, frequency }) {
  const [v, setV] = useState({ name: "", email: "", whatsapp: "", role: "", region: "", current_provider: "" });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState("idle"); // idle | sending | done | error
  const [serverError, setServerError] = useState("");
  const honeypot = useRef(null);
  const navigate = useNavigate();
  const set = (k) => (e) => setV((o) => ({ ...o, [k]: e.target.value }));

  const validate = () => {
    const e = {};
    if (!v.name.trim()) e.name = "Please enter your name.";
    if (!v.email.trim() && !v.whatsapp.trim()) e.email = "Give an email address or a WhatsApp number (or both).";
    if (v.email.trim() && !EMAIL_RE.test(v.email.trim())) e.email = "Please enter a valid email address.";
    if (v.whatsapp.trim() && !PHONE_RE.test(v.whatsapp.trim())) e.whatsapp = "Include your country code, e.g. +1 555 123 4567.";
    if (!consent) e.consent = "Please tick the box so we can contact you.";
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      track("form_error", { form: FORM, reason: "validation" });
      document.getElementById(`aa-${Object.keys(e)[0]}`)?.focus();
      return;
    }
    track("waitlist_submit", { form: FORM });
    setStatus("sending"); setServerError("");
    try {
      await api.post("/leads/availability", { ...v, workload, gpu_needed: gpu, monthly_spend: estimate || "", frequency: frequency || "", ...getAttribution(), consent, website: honeypot.current?.value || "" });
      track("form_success", { form: FORM });
      setStatus("done");
      // Show the waitlist confirmation page.
      navigate("/waitlist?joined=1", { state: { name: v.name.trim().split(" ")[0], via: v.email.trim() && v.whatsapp.trim() ? "both" : v.whatsapp.trim() ? "whatsapp" : "email" } });
      window.scrollTo(0, 0);
    } catch (err) {
      setStatus("error");
      setServerError(err?.response?.data?.detail && typeof err.response.data.detail === "string" ? err.response.data.detail : "Something went wrong. Please try again.");
      track("form_error", { form: FORM, reason: err?.response?.status || "network" });
    }
  };

  if (status === "done") {
    return (
      <div className="aa aa-done" role="status">
        <div className="ec-eyebrow">You're on the waitlist</div>
        <p>Thanks, {v.name.trim().split(" ")[0]}. We'll message you {v.email && v.whatsapp ? "by email and WhatsApp" : v.whatsapp ? "on WhatsApp" : "by email"} when GPUs are available for this work.</p>
      </div>
    );
  }

  const err = (k) => errors[k] && <span className="aa-err" id={`aa-${k}-err`}>{errors[k]}</span>;
  const inv = (k) => (errors[k] ? { "aria-invalid": "true", "aria-describedby": `aa-${k}-err` } : {});

  return (
    <form className="aa" onSubmit={submit} noValidate aria-labelledby="aa-title">
      <div>
        <div className="ec-eyebrow" id="aa-title">Your details</div>
        <p className="ec-hint aa-lead">GPU renting is opening to waitlist members first. Leave your name and an email address or WhatsApp number: we'll tell you when GPUs are available for this work.</p>
      </div>
      <div className="aa-grid">
        <div className="ec-field"><label htmlFor="aa-name">Name</label><input id="aa-name" autoComplete="name" value={v.name} onChange={set("name")} maxLength={120} {...inv("name")} />{err("name")}</div>
        <div className="ec-field"><label htmlFor="aa-email">Email</label><input id="aa-email" type="email" autoComplete="email" value={v.email} onChange={set("email")} maxLength={254} {...inv("email")} />{err("email")}</div>
        <div className="ec-field"><label htmlFor="aa-whatsapp">WhatsApp number</label><input id="aa-whatsapp" type="tel" autoComplete="tel" placeholder="+1 555 123 4567" value={v.whatsapp} onChange={set("whatsapp")} maxLength={40} {...inv("whatsapp")} />{err("whatsapp")}</div>
      </div>
      <div className="aa-grid aa-more">
        <div className="ec-field"><label htmlFor="aa-role">Role <span className="ec-hint">(optional)</span></label>
          <select id="aa-role" value={v.role} onChange={set("role")}><option value="">Choose…</option>{ROLES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
        <div className="ec-field"><label htmlFor="aa-region">Your country or region <span className="ec-hint">(optional)</span></label><input id="aa-region" autoComplete="country-name" value={v.region} onChange={set("region")} maxLength={120} /></div>
        <div className="ec-field"><label htmlFor="aa-current">What do you use now? <span className="ec-hint">(optional)</span></label><input id="aa-current" placeholder="Your laptop, a cloud provider, nothing yet…" value={v.current_provider} onChange={set("current_provider")} maxLength={200} /></div>
      </div>
      <input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="aa-hp" />
      <label className="aa-consent">
        <input id="aa-consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} {...inv("consent")} />
        <span>Productify can store these details and contact me about GPU availability. See the <Link to="/legal/privacy">privacy notice</Link>.</span>
      </label>
      {err("consent")}
      {status === "error" && <p className="aa-err" role="alert">{serverError}</p>}
      <button type="submit" className="primary-button ec-cta" disabled={status === "sending"}>{status === "sending" ? "Joining…" : "Join the waitlist"}</button>
    </form>
  );
}
