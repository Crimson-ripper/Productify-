import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import SEO from "@/components/SEO";
import { ctaProps } from "@/lib/analytics";
import { ROUTES } from "@/lib/routes";

// Creator Studio (2026-12-04): AI animated video on rented GPUs. Being built and tested, so the page
// takes waitlist sign-ups only; nothing here is rentable yet (CLAUDE.md honesty rules).
const PARTS = [
  ["Animated video", "Turn a text prompt or a still image into a short animated clip, with open video models running on a rented NVIDIA GPU."],
  ["Images and characters", "Make the first frame or a character with an image model, then animate it so it looks the same in every shot."],
  ["Voice, music and sound", "Add a voice-over, background music and sound effects. Stock music and sounds come from CC0 (public domain) sources."],
  ["Captions and finishing", "Automatic subtitles, upscaling and smoother motion for the final export."],
  ["Edit and export", "Arrange clips, voice, music and captions on a simple timeline and download an MP4."],
];

export default function CreatorStudio() {
  return (
    <>
      <SEO
        title="Creator Studio — AI animated video on cloud GPUs · Productify"
        description="Creator Studio is Productify's upcoming workspace for AI animated video: video, image, voice, music and captions on rented NVIDIA GPUs. Join the waitlist."
        path={ROUTES.creatorStudio}
      />
      <section className="page-hero lp-hero">
        <div className="eyebrow">Creator Studio · coming soon</div>
        <h1>AI animated video, on a GPU you rent by the hour</h1>
        <p>
          One browser workspace for making short animated videos with open-source AI models. We're building and testing
          it now; join the waitlist and we'll tell you when you can try it.
        </p>
        <div className="hero-actions">
          <Link to={ROUTES.waitlist} className="primary-button" {...ctaProps("creator_studio_waitlist")}>Join the waitlist <ArrowRight size={17} /></Link>
        </div>
      </section>
      <section className="lp-section" aria-label="What it will include">
        <h2>What it will include</h2>
        <div className="lp-faq">
          {PARTS.map(([t, d]) => <details key={t} open><summary>{t}</summary><p>{d}</p></details>)}
        </div>
      </section>
      <section className="lp-section lp-tint" aria-label="Good to know">
        <h2>Good to know</h2>
        <div className="lp-faq">
          <details open><summary>Is it available now?</summary><p>Not yet. It's being built and tested; prices and GPU options will be shown once it's ready.</p></details>
          <details open><summary>Who owns what I make?</summary><p>We only include models whose licences allow commercial use of what you create.</p></details>
        </div>
      </section>
    </>
  );
}
