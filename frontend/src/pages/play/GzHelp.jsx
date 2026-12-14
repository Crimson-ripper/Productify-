import { Link } from "react-router-dom";
import SEO from "@/components/SEO";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { HOW_IT_WORKS, GZ_FAQ, GZ_TROUBLE } from "@/lib/gamezone";

// Gamezone app → Help: troubleshooting first (what players get stuck on), then how it works and the FAQ.
export default function GzHelp() {
  return (
    <div className="gza">
      <SEO title={`Help · ${GZ_NAME}`} path="/help" description={`Help with ${GZ_NAME} and ${APP_NAME}: Windows SmartScreen, install prompts, session codes, lag and controllers.`} />
      <header className="gza-head">
        <small>{GZ_NAME}</small>
        <h1>Help</h1>
        <p>Answers to the problems players run into most. Still stuck? <Link to="/legal/contact">Contact us</Link>.</p>
      </header>
      <section className="cxh-panel" aria-labelledby="gza-trouble">
        <h2 id="gza-trouble">Troubleshooting</h2>
        <div className="lp-faq">
          {GZ_TROUBLE.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
        <p className="cxh-empty">Installing for the first time? Follow the <Link to="/arcadia#install">step-by-step install guide</Link>.</p>
      </section>
      <section className="cxh-panel" aria-labelledby="gza-how">
        <h2 id="gza-how">How it works</h2>
        <ol className="hm-steps">
          {HOW_IT_WORKS.map(([t, d], i) => <li key={t}><span className="hm-step-n">{i + 1}</span><b>{t}</b><p>{d}</p></li>)}
        </ol>
      </section>
      <section className="cxh-panel" aria-labelledby="gza-faq">
        <h2 id="gza-faq">FAQ</h2>
        <div className="lp-faq">
          {GZ_FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>
    </div>
  );
}
