import { Link } from "react-router-dom";
import { GZ_NAME, APP_NAME } from "@/lib/site";
import { ARCADIA_DOWNLOAD_URL } from "@/lib/gamezone";
import { track } from "@/lib/analytics";

// The "Download for Windows" card for the Arcadia app (play home, main-site Gamezone page, Get Arcadia page).
// onDownload: lets the Gamezone app tick "Download Arcadia" on its getting-started checklist.
export default function ArcadiaCard({ guide = false, onDownload }) {
  return (
    <section className="gz-client-wrap" aria-labelledby="gz-client-title">
      <div className="gz-client">
        <img className="gz-client-mark gz-client-logo" src="/img/arcadia.svg" width="48" height="48" alt="" aria-hidden="true" />
        <div className="gz-client-text">
          <div className="gz-client-eyebrow">Pilot · Windows 10/11 (64-bit)</div>
          <h2 id="gz-client-title">{APP_NAME}</h2>
          <p>
            Our game-streaming app for {GZ_NAME} sessions (formerly PG Connect). Gamezone is in a closed pilot: you need a
            session code from Productify to connect, and it is not open to the public yet.
          </p>
          {guide && <p className="gz-client-guide"><Link to="/arcadia#install">Windows shows a warning when you install it: here's what to do</Link></p>}
        </div>
        <div className="gz-client-actions">
          <a className="primary-button" href={ARCADIA_DOWNLOAD_URL} download
             onClick={() => { track("cta_click", { cta_name: "pg_connect_download" }); onDownload?.(); }}>
            Download for Windows
          </a>
        </div>
      </div>
    </section>
  );
}
