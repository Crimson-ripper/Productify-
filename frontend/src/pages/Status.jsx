import { Link } from "react-router-dom";
import SEO from "@/components/SEO";

// What's live, in testing and planned, plus a dated changelog. Update both lists when things change.
const STATUS = [
  ["Live", "live", [
    ["Renter waitlist", "Join from the cost calculator or the waitlist page, by email or WhatsApp."],
    ["Provider applications", "Apply to host; every machine is reviewed before renters see it."],
    ["Productify Node for Windows", "The hosting app: pairing, hardware report, pause, limits and emergency stop."],
    ["Cost calculator", "Estimate what your work will cost (beta launch prices)."],
    ["Credits", "One credit balance for every Productify service. 1 credit = US$1."],
  ]],
  ["In testing", "test", [
    ["Self-serve GPU renting", "Closed beta. Opens to waitlist members in small groups as machines are approved."],
    ["GPU console", "Start, connect to and stop instances, with live time and cost."],
    ["Productify OS (boot key, external SSD)", "Ways to host without touching Windows. Not yet available to download."],
    ["Gamezone", "Play your own PC games on a cloud GPU. Beta: you need a session code from us."],
  ]],
  ["Planned", "later", [
    ["Blender / 3D rendering", "A pilot for rendering on rented GPUs."],
    ["Templates and storage", "Ready-made environments and files that stay between rentals."],
    ["Idle auto-stop and spending caps", "So an instance never runs longer, or costs more, than you want."],
  ]],
];

const LOG = [
  ["17 Dec 2026", "Cost calculator on Rent compute, with recommended GPUs and a one-step waitlist (email or WhatsApp)."],
  ["15 Dec 2026", "Self-serve renting moved to the waitlist while we add and check more machines."],
  ["14 Dec 2026", "New GPU console: running machines, credits used and recent instances in one place."],
  ["7 Dec 2026", "One credit balance for every service, and a credits page with history."],
  ["1 Dec 2026", "Gamezone moved to its own site, play.productifynow.com."],
  ["26 Nov 2026", "Digital-products shop paused, to focus on GPU compute."],
  ["9 Nov 2026", "Windows streaming app for Gamezone available to download."],
  ["19 Oct 2026", "First end-to-end pilot rental: renter code on a provider's RTX 4060 laptop, a network gap found and fixed, emergency stop tested."],
];

export default function Status() {
  return (
    <>
      <SEO title="Status and changelog — what's live at Productify"
        description="What's live, what's in testing and what's planned at Productify, with a dated changelog of what we've shipped."
        path="/status" />
      <section className="page-hero lp-hero">
        <div className="eyebrow">Status · updated 17 Dec 2026</div>
        <h1>What's live, and what's next</h1>
        <p>We're in closed beta. This page says plainly what works today, what we're testing and what's planned.</p>
      </section>
      <section className="lp-section" aria-label="Product status">
        <div className="st-cols">
          {STATUS.map(([title, k, items]) => (
            <div key={k} className="st-col">
              <h2 className="st-h"><span className={`st-dot st-${k}`} aria-hidden="true" />{title}</h2>
              <ul>{items.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ul>
            </div>
          ))}
        </div>
      </section>
      <section className="lp-section lp-tint" aria-labelledby="st-log">
        <div className="eyebrow">Changelog</div>
        <h2 id="st-log">What we've shipped</h2>
        <ol className="st-log">
          {LOG.map(([d, t]) => <li key={d}><time>{d}</time><p>{t}</p></li>)}
        </ol>
        <p className="lp-small">Found a problem? Email <a href="mailto:support@productifynow.com">support@productifynow.com</a> or see the <Link to="/security">security page</Link>.</p>
      </section>
    </>
  );
}
