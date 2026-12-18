import { Link } from "react-router-dom";
import { ArrowRight, Box, ShieldCheck, SlidersHorizontal, BadgeCheck } from "lucide-react";
import SEO from "@/components/SEO";
import { ctaProps } from "@/lib/analytics";
import { ROUTES } from "@/lib/routes";

// Homepage, redesign option A (clean light). Structure follows CLAUDE.md §4; all claims are real:
// the hero log is our pilot rental on 19 Oct 2026, and renting is shown as waitlist / closed beta.

const LOG = [
  ["4:29 pm", "Agent started on the provider's PC", "ok"],
  ["4:29 pm", "Secure tunnel connected", "ok"],
  ["4:40 pm", "Renter's instance started", "running"],
  ["4:46 pm", "PyTorch sees CUDA (RTX 4060 Laptop)", "ok"],
  ["4:48 pm", "8000 × 8000 matrix multiply on the GPU", "ok"],
  ["4:57 pm", "Network probe: home network blocked", "fixed"],
  ["5:15 pm", "Emergency stop from the provider app", "done"],
];

const USES = [
  ["AI development", "Prototype and debug in JupyterLab with Python and PyTorch on an NVIDIA GPU."],
  ["Fine-tuning", "Adapt open models to your data with LoRA, on GPUs with 16–24 GB of VRAM."],
  ["Model testing", "Run and compare models you can't fit on your laptop, then stop and pay nothing more."],
  ["3D rendering", "Blender rendering on rented GPUs. Coming later as a pilot.", "Later"],
];

const STEPS = [
  ["Choose a GPU", "Pick by memory (VRAM) and hourly price."],
  ["Start a rental", "We start a sealed container with PyTorch and JupyterLab."],
  ["Connect securely", "Open JupyterLab or a terminal in your browser."],
  ["Track usage", "See time and credits used while it runs. Billed by the second."],
  ["Stop", "Stop any time. The container and its files are deleted."],
];

const TRUST = [
  [Box, "Sealed containers", "Renter jobs can't see the host's files, folders or home network."],
  [BadgeCheck, "Reviewed machines", "Every GPU is checked by us before renters can see it."],
  [SlidersHorizontal, "Provider in control", "Hosts choose when the machine is available and can stop everything at once."],
  [ShieldCheck, "Honest status", "We're in closed beta with payments in test mode. We'll tell you what's live and what isn't."],
];

export default function HomeA() {
  return (
    <div className="ha">
      <SEO
        title="Productify — Rent GPU compute · Earn with your hardware"
        description="Computing power when you need it: rent an NVIDIA GPU by the second for AI work with PyTorch and JupyterLab, or make your idle GPU rentable. Closed beta: join the waitlist."
        path="/"
        jsonLd={{ "@context": "https://schema.org", "@type": "WebSite", name: "Productify", url: "https://www.productifynow.com" }}
      />

      <section className="ha-hero" aria-labelledby="ha-title">
        <div className="ha-hero-text">
          <span className="ha-pill">Rent compute · Earn with hardware</span>
          <h1 id="ha-title">Computing power <em>when you need it.</em></h1>
          <p className="ha-tagline">Rent a GPU by the second. Or rent out yours.</p>
          <p className="ha-lead">Rent an NVIDIA GPU by the second for your AI work, with PyTorch and JupyterLab ready. Or make the idle GPU in your gaming PC rentable, on your terms.</p>
          <div className="ha-cta">
            <Link to={ROUTES.rentCompute} state={{ scrollTo: "lp-calc" }} className="ha-btn" {...ctaProps("home_hero_waitlist")}>Join the renter waitlist</Link>
            <Link to={ROUTES.apply} className="ha-btn ha-btn-2" {...ctaProps("home_hero_provider")}>Apply as a provider</Link>
          </div>
          <p className="ha-fine">Closed beta · payments in test mode · no card needed to join</p>
        </div>
        <figure className="ha-log" aria-label="Log of our pilot rental on 19 October 2026">
          <div className="ha-log-bar"><i /><i /><i /><span>pilot-test-2026-10-19.log</span></div>
          <ol>
            {LOG.map(([t, what, s]) => (
              <li key={what}><span className="ha-t">{t}</span><span>{what}</span><span className={`ha-s ha-s-${s}`}>{s.toUpperCase()}</span></li>
            ))}
          </ol>
          <figcaption>A real rental from our pilot on 19 October 2026: a renter's code ran on a provider's RTX 4060 laptop.</figcaption>
        </figure>
      </section>

      <section className="ha-sec ha-video" aria-labelledby="ha-video">
        <div className="ha-head"><div className="ha-k">In 30 seconds</div><h2 id="ha-video">How renting a GPU works</h2></div>
        <figure>
          <video src="/video/how-renting-works.mp4" poster="/video/how-renting-works.jpg" controls muted playsInline preload="none" width="1280" height="720"
            aria-describedby="ha-video-cap" />
          <figcaption id="ha-video-cap">An illustration of the five steps: choose a GPU, start a rental, connect securely, track usage, stop. Prices shown are examples.</figcaption>
        </figure>
      </section>

      <section className="ha-sec ha-paths" aria-label="Two ways to use Productify">
        <article>
          <img src="/img/gx-rtx3090.jpg" width="1200" height="675" alt="A Gigabyte GeForce RTX 3090 graphics card on a wooden table" loading="lazy" />
          <div>
            <div className="ha-k">For AI developers</div>
            <h3>Rent a GPU</h3>
            <p>Fine-tune, test and train models on real NVIDIA GPUs. Pick by VRAM, pay by the second, stop any time.</p>
            <Link to={ROUTES.rentCompute} className="ha-more" {...ctaProps("home_path_rent")}>Estimate your cost <ArrowRight size={16} /></Link>
          </div>
        </article>
        <article>
          <img src="/img/gx-pc-dark.jpg" width="1920" height="1280" alt="The inside of a black gaming PC, lit in white" loading="lazy" />
          <div>
            <div className="ha-k">For PC owners</div>
            <h3>Earn with your hardware</h3>
            <p>Pair your PC with our app, choose when it's available and stop everything instantly. Earnings depend on how often it's rented; there's no guaranteed income.</p>
            <Link to={ROUTES.earnWithHardware} className="ha-more" {...ctaProps("home_path_earn")}>See how hosting works <ArrowRight size={16} /></Link>
          </div>
        </article>
      </section>

      <section className="ha-sec" aria-labelledby="ha-uses">
        <div className="ha-head"><div className="ha-k">Use cases</div><h2 id="ha-uses">What you can run</h2></div>
        <div className="ha-grid4">
          {USES.map(([t, d, tag]) => (
            <div key={t} className="ha-card"><b>{t}{tag && <span className="ha-tag">{tag}</span>}</b><p>{d}</p></div>
          ))}
        </div>
      </section>

      <section className="ha-sec" aria-labelledby="ha-how">
        <div className="ha-head"><div className="ha-k">How it works</div><h2 id="ha-how">From sign-up to running code in five steps</h2></div>
        <ol className="ha-steps">
          {STEPS.map(([t, d], i) => <li key={t}><span>{i + 1}</span><b>{t}</b><p>{d}</p></li>)}
        </ol>
      </section>

      <section className="ha-sec" aria-labelledby="ha-trust">
        <div className="ha-head"><div className="ha-k">Security</div><h2 id="ha-trust">Built so both sides can trust it</h2></div>
        <div className="ha-grid4">
          {TRUST.map(([Icon, t, d]) => <div key={t} className="ha-card"><Icon size={20} aria-hidden="true" /><b>{t}</b><p>{d}</p></div>)}
        </div>
        <p className="ha-links">
          <Link to={ROUTES.security || "/security"}>How isolation works</Link>
          <Link to={ROUTES.pricing || "/pricing"}>How pricing works</Link>
          <Link to={ROUTES.faq || "/faq"}>FAQ</Link>
        </p>
      </section>

      <section className="ha-final" aria-labelledby="ha-final">
        <h2 id="ha-final">Want a GPU when the beta opens?</h2>
        <p>Tell us what you want to run. We invite people in small groups.</p>
        <div className="ha-cta">
          <Link to={ROUTES.rentCompute} state={{ scrollTo: "lp-calc" }} className="ha-btn ha-btn-lime" {...ctaProps("home_final_waitlist")}>Join the renter waitlist</Link>
          <Link to={ROUTES.apply} className="ha-btn ha-btn-ghost" {...ctaProps("home_final_provider")}>Apply as a provider</Link>
        </div>
      </section>
    </div>
  );
}
