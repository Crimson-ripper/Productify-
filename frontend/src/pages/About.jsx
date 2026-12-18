import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import SEO from "@/components/SEO";
import { ctaProps } from "@/lib/analytics";
import { ROUTES } from "@/lib/routes";

// About: who runs Productify and why. Facts only (the owner details are the ones already on /legal/contact).
const BELIEFS = [
  ["Say what's real", "We label examples as examples, show what's live and what isn't, and never promise income or speeds we haven't measured."],
  ["Both sides first", "Renters need a GPU that works; providers need their PC to stay theirs. Isolation and control come before features."],
  ["Small steps, in public", "We test with real machines, write down what broke and fix it. Our status page shows the progress."],
];

export default function About() {
  return (
    <>
      <SEO title="About Productify — who we are and why we're building it"
        description="Productify connects AI developers who need a GPU with people whose GPUs sit idle. Who runs it, why we started, and how we work."
        path="/about" />
      <section className="page-hero lp-hero ab-hero">
        <div className="eyebrow">About</div>
        <h1>GPUs sit idle while developers wait for one.</h1>
        <p>Productify connects the two: AI developers rent a GPU by the second, and people with a capable PC make it rentable, on their terms.</p>
      </section>

      <section className="lp-section" aria-labelledby="ab-story">
        <div className="lp-cols">
          <div><div className="eyebrow">Why we started</div><h2 id="ab-story">A simple mismatch</h2></div>
          <div className="lp-prose">
            <p>Training or fine-tuning a model needs a graphics card with enough memory. Most laptops don't have one, and buying a GPU for one project rarely makes sense.</p>
            <p>At the same time, millions of gaming PCs have powerful GPUs that do nothing while their owners are at work or asleep.</p>
            <p>Productify is the layer in between: we check the machines, run every rental in a sealed container, meter the time by the second and handle billing, so neither side has to trust a stranger.</p>
          </div>
        </div>
      </section>

      <section className="lp-section lp-tint" aria-labelledby="ab-proof">
        <div className="lp-cols">
          <div><div className="eyebrow">Where we are</div><h2 id="ab-proof">Closed beta, tested on real machines</h2></div>
          <div className="lp-prose">
            <p>On <b>19 October 2026</b> we ran our first end-to-end rental: a renter's PyTorch code ran on a provider's RTX 4060 laptop, a network probe showed a gap we then fixed, and the provider stopped everything from the app.</p>
            <p>Since then we've opened the renter waitlist and provider applications, and built the console, credits and the cost calculator. GPU renting opens to waitlist members in small groups as machines are approved.</p>
            <p><Link to="/status">See what's live and what's next →</Link></p>
          </div>
        </div>
      </section>

      <section className="lp-section" aria-labelledby="ab-how">
        <div className="eyebrow">How we work</div>
        <h2 id="ab-how">Three rules we hold ourselves to</h2>
        <dl className="lp-grid2 ab-grid3">
          {BELIEFS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </section>

      <section className="lp-section lp-tint" aria-labelledby="ab-who">
        <div className="lp-cols">
          <div><div className="eyebrow">Who we are</div><h2 id="ab-who">The company</h2></div>
          <div className="lp-prose">
            <p>Productify is run by <b>Aryansh Kulshreshtha</b> from Singrauli, Madhya Pradesh, India, and serves renters and providers worldwide.</p>
            <p>Questions, ideas or a partnership? Email <a href="mailto:support@productifynow.com">support@productifynow.com</a>. Business and legal details are on the <Link to="/legal/contact">contact page</Link>.</p>
          </div>
        </div>
      </section>

      <section className="lp-cta">
        <h2>Rent a GPU by the second. Or rent out yours.</h2>
        <p>Join the closed beta from either side.</p>
        <div className="hero-actions">
          <Link to={ROUTES.rentCompute} state={{ scrollTo: "lp-calc" }} className="primary-button" {...ctaProps("about_waitlist")}>Join the renter waitlist <ArrowRight size={17} /></Link>
          <Link to={ROUTES.apply} className="text-button" {...ctaProps("about_provider")}>Apply as a provider <ArrowRight size={15} /></Link>
        </div>
      </section>
    </>
  );
}
