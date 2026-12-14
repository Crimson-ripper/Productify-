import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ShieldAlert, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import ArcadiaCard from "@/components/ArcadiaCard";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { ARCADIA_FILE, ARCADIA_RELEASES_URL, ARCADIA_VERSION } from "@/lib/gamezone";
import { markStep } from "@/pages/play/GzHome";

// The Windows SmartScreen dialog, drawn in HTML/CSS (an illustration, not a screenshot of Microsoft's software).
// step 1: before "More info"; step 2: after it, with "Run anyway". The lime ring marks what to click.
function SmartScreen({ step }) {
  return (
    <figure className="ss">
      <div className="ss-win" aria-hidden="true">
        <b className="ss-title">Windows protected your PC</b>
        <p>Microsoft Defender SmartScreen prevented an unrecognized app from starting. Running this app might put your PC at risk.</p>
        {step === 1 ? <span className="ss-link ss-hit">More info</span> : (
          <dl className="ss-meta"><div><dt>App:</dt><dd>{ARCADIA_FILE}</dd></div><div><dt>Publisher:</dt><dd>Unknown publisher</dd></div></dl>
        )}
        <div className="ss-btns">
          {step === 2 && <span className="ss-btn ss-hit">Run anyway</span>}
          <span className="ss-btn">Don't run</span>
        </div>
      </div>
      <figcaption>{step === 1 ? "1. Click “More info”." : `2. Check the app is ${ARCADIA_FILE}, then click “Run anyway”.`} <small>Illustration, not a screenshot.</small></figcaption>
    </figure>
  );
}

export default function GzArcadia() {
  const { hash } = useLocation();
  useEffect(() => {                                       // links to /arcadia#install jump to the steps
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <div className="gza">
      <SEO title={`Get ${APP_NAME} · ${GZ_NAME}`} path="/arcadia"
           description={`Download ${APP_NAME} for Windows and install it step by step, including what to do when Windows SmartScreen warns you.`} />
      <header className="gza-head">
        <small>Step 1 of playing</small>
        <h1>Get {APP_NAME}</h1>
        <p>{APP_NAME} is the free Windows app that streams your {GZ_NAME} machine to your PC. Install it once; after that you only need a session code.</p>
      </header>

      <ArcadiaCard onDownload={() => markStep("downloaded")} />

      <section className="gza-panel" id="install" aria-labelledby="gza-install">
        <h2 id="gza-install">Install it, step by step</h2>
        <ol className="gzi">
          <li>
            <b>Download the installer</b>
            <p>Click <i>Download for Windows</i> above. You get <code>{ARCADIA_FILE}</code> (version {ARCADIA_VERSION}) from our <a href={ARCADIA_RELEASES_URL} target="_blank" rel="noreferrer">GitHub releases page <ExternalLink size={12} aria-hidden="true" /></a>.</p>
            <p className="gzi-tip">If your browser says the file <i>isn't commonly downloaded</i>: in Edge open the downloads list, choose <i>…</i> next to the file, then <i>Keep</i> (and <i>Keep anyway</i> if asked).</p>
          </li>
          <li>
            <b>Open the file</b>
            <p>Open your Downloads folder and double-click <code>{ARCADIA_FILE}</code>.</p>
          </li>
          <li>
            <b>Windows shows "Windows protected your PC"</b>
            <p>That's Microsoft Defender SmartScreen. Click <i>More info</i>, check the app name, then click <i>Run anyway</i>.</p>
            <div className="ss-row"><SmartScreen step={1} /><SmartScreen step={2} /></div>
            <div className="gzi-why">
              <ShieldAlert size={18} aria-hidden="true" />
              <p><b>Why this appears:</b> the {APP_NAME} installer isn't code-signed yet, so Windows doesn't recognise the publisher. It isn't a sign that something was found in the file. Only click <i>Run anyway</i> for <code>{ARCADIA_FILE}</code> downloaded from this site or our GitHub releases page; if the app name is anything else, click <i>Don't run</i>.</p>
            </div>
          </li>
          <li>
            <b>Allow the install</b>
            <p>Windows asks <i>Do you want to allow this app to make changes to your device?</i> It shows <i>Unknown publisher</i> for the same reason. Click <i>Yes</i>, then follow the installer to the end.</p>
          </li>
          <li>
            <b>Start a session and connect</b>
            <p>Go to <Link to="/play">Play</Link>, pick a machine and press Play. When the machine is ready (about 5–10 minutes), click <i>Open in {APP_NAME}</i> or open {APP_NAME} from the Start menu and type your session code. Then choose Steam or Epic Games and sign in to your own account.</p>
            <button type="button" className="secondary-button" onClick={() => { markStep("installed"); toast.success("Marked as done on your Home checklist"); }}>I've installed {APP_NAME}</button>
          </li>
        </ol>
      </section>

      <p className="gza-note">Something not working? See <Link to="/help">Help</Link>. Windows 10/11 (64-bit) only for now; Mac and phone apps aren't available yet.</p>
    </div>
  );
}
