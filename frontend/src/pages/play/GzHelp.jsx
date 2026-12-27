import { Link } from "react-router-dom";
import SEO from "@/components/SEO";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { HOW_IT_WORKS, GZ_FAQ, GZ_TROUBLE } from "@/lib/gamezone";

// Gamezone app → Help: troubleshooting first (what players get stuck on), then how it works and the FAQ.
const Answers = ({ list, open }) => list.map(([q, a], i) => <details key={q} open={open && i === 0}><summary>{q}</summary><p>{a}</p></details>);
export default function GzHelp() {
  return (
    <div className="cg">
      <SEO title={`Help · ${GZ_NAME}`} path="/help" description={`Help with ${GZ_NAME} and ${APP_NAME}: Windows SmartScreen, install prompts, session codes, lag and controllers.`} />
      <div className="cg-head"><h1>Help</h1><Link className="cg-btn" to="/legal/contact">Contact us</Link></div>
      <section className="cg-card cw-qa" aria-labelledby="gz-trouble"><div className="cg-ch"><h2 id="gz-trouble">When something goes wrong</h2><Link className="cg-btn sm" to="/arcadia#install">Install guide</Link></div><Answers list={GZ_TROUBLE} open /></section>
      <section className="cg-card" aria-labelledby="gz-how"><div className="cg-ch"><h2 id="gz-how">How it works</h2></div>
        <ol className="cw-steps">{HOW_IT_WORKS.map(([t, d]) => <li key={t}><div><b>{t}</b><p>{d}</p></div></li>)}</ol></section>
      <section className="cg-card cw-qa" aria-labelledby="gz-faq"><div className="cg-ch"><h2 id="gz-faq">Questions players ask</h2></div><Answers list={GZ_FAQ} /></section>
    </div>
  );
}
