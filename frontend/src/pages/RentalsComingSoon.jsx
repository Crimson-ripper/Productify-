import { Link } from "react-router-dom";
import { ArrowRight, Cpu, Plug, Timer, ShieldCheck } from "lucide-react";
import SEO from "@/components/SEO";
import { ctaProps } from "@/lib/analytics";
import { ROUTES } from "@/lib/routes";

const STEPS = [
  [Cpu, "Pick a GPU", "Choose an NVIDIA graphics card by memory (VRAM) and hourly price."],
  [Plug, "Start an instance", "We start a locked-down container with Python, PyTorch and JupyterLab ready."],
  [Timer, "Pay by the second", "Credits are used only while your instance runs. Stop it any time."],
  [ShieldCheck, "Isolated and checked", "Every machine is reviewed first. Your work runs in its own sealed container."],
];

const FAQ = [
  ["Why isn't it open yet?", "We're adding and checking more machines first, so that when you press Start there is a GPU ready for you."],
  ["When will it open?", "We're opening to waitlist members first, in small groups. Join the waitlist and we'll email you when it's your turn."],
  ["What will it cost?", "Each GPU model has one hourly price, shown before you start, and you pay by the second. See the pricing page for how billing works."],
  ["Can I still use Productify now?", "Yes. You can join the renter waitlist, or apply to host your own GPU and earn when it's rented."],
];

export default function RentalsComingSoon() {
  return (
    <div className="ch rcs">
      <SEO
        title="GPU rentals — coming soon · Productify"
        description="Rent NVIDIA GPUs by the second for AI work, with PyTorch and JupyterLab ready. Self-serve renting is coming soon: join the waitlist to get early access."
        path="/rentals"
      />
      <section className="ch-card rcs-hero">
        <span className="ch-eyebrow"><i aria-hidden="true" /> GPU rentals · coming soon</span>
        <h1>Self-serve GPU renting is coming soon</h1>
        <p>Soon you'll be able to pick an NVIDIA GPU, start it in seconds and run your AI code, paying only for the seconds you use. We're adding and checking machines first, so there's a GPU ready when you need one.</p>
        <div className="ch-hero-actions">
          <Link to={ROUTES.waitlist} className="ch-btn lime" {...ctaProps("rentals_soon_waitlist")}>Join the waitlist <ArrowRight size={16} /></Link>
          <Link to={ROUTES.apply} className="ch-btn white" {...ctaProps("rentals_soon_host")}>Host your GPU</Link>
        </div>
        <p className="rcs-note">Waitlist members get access first.</p>
      </section>

      <section aria-labelledby="rcs-how">
        <h2 id="rcs-how" className="rcs-h2">How it will work</h2>
        <ol className="rcs-steps">
          {STEPS.map(([Icon, t, d], i) => (
            <li key={t} className="ch-card">
              <span className="rcs-n">{i + 1}</span>
              <Icon size={20} aria-hidden="true" />
              <b>{t}</b>
              <p>{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="ch-card" aria-labelledby="rcs-faq">
        <h2 id="rcs-faq" className="rcs-h2">Questions</h2>
        {FAQ.map(([q, a]) => (
          <details key={q} className="rcs-faq"><summary>{q}</summary><p>{a}</p></details>
        ))}
        <p className="rcs-note">More on <Link to="/pricing">pricing</Link> and <Link to="/security">security</Link>.</p>
      </section>
    </div>
  );
}
