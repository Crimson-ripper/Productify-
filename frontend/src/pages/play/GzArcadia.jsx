import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import { Download } from "lucide-react";
import { JugnuScene } from "@/components/console/Jugnu";
import { ARCADIA_DOWNLOAD_URL } from "@/lib/gamezone";
import { track } from "@/lib/analytics";
import { APP_NAME, GZ_NAME } from "@/lib/site";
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
          <dl className="ss-meta"><div><dt>App:</dt><dd>{APP_NAME} launcher</dd></div><div><dt>Publisher:</dt><dd>Unknown publisher</dd></div></dl>
        )}
        <div className="ss-btns">
          {step === 2 && <span className="ss-btn ss-hit">Run anyway</span>}
          <span className="ss-btn">Don't run</span>
        </div>
      </div>
      <figcaption>{step === 1 ? "1. Click “More info”." : `2. Check the app is the ${APP_NAME} launcher, then click “Run anyway”.`}</figcaption>
    </figure>
  );
}

export default function GzArcadia() {
  const { hash } = useLocation();
  useEffect(() => {                                       // links to /arcadia#install jump to the steps
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <div className="cg">
      <SEO title={`Get ${APP_NAME} · ${GZ_NAME}`} path="/arcadia"
           description={`Download ${APP_NAME} for Windows and install it step by step, including what to do when Windows SmartScreen warns you.`} />
      <div className="cg-head"><h1>Get {APP_NAME}</h1><span className="cg-tag hi">Beta</span></div>
      <div className="gz-now"><JugnuScene kind="play" fill /><div>
        <h2>One small app, then you're in</h2>
        <p>{APP_NAME} (formerly PG Connect) streams your {GZ_NAME} machine to your PC. Free, for Windows 10 and 11 (64-bit). {GZ_NAME} is in beta: you need a session code to connect, and it is not open to the public yet.</p>
        <div className="cg-acts"><a className="cg-btn go" href={ARCADIA_DOWNLOAD_URL} download onClick={() => { track("cta_click", { cta_name: "pg_connect_download" }); markStep("downloaded"); }}><Download size={16} aria-hidden="true" /> Download for Windows</a></div>
      </div></div>

      <section className="cg-card" id="install" aria-labelledby="gza-install">
        <div className="cg-ch"><h2 id="gza-install">Install it, step by step</h2></div>
        <ol className="gzi cw-how">
          <li>
            <b>Download the installer</b>
            <p>Click <i>Download for Windows</i> above to get the {APP_NAME} launcher.</p>
            <p className="gzi-tip">If your browser says the file <i>isn't commonly downloaded</i>: in Edge open the downloads list, choose <i>…</i> next to the file, then <i>Keep</i> (and <i>Keep anyway</i> if asked).</p>
          </li>
          <li>
            <b>Open the file</b>
            <p>Open your Downloads folder and double-click the {APP_NAME} launcher.</p>
          </li>
          <li>
            <b>Windows shows "Windows protected your PC"</b>
            <p>That's Microsoft Defender SmartScreen. Click <i>More info</i>, check the app name, then click <i>Run anyway</i>.</p>
            <div className="ss-row"><SmartScreen step={1} /><SmartScreen step={2} /></div>
          </li>
          <li>
            <b>Allow the install</b>
            <p>Windows asks <i>Do you want to allow this app to make changes to your device?</i> It shows <i>Unknown publisher</i>. Click <i>Yes</i>, then follow the installer to the end.</p>
          </li>
          <li>
            <b>Start a session and connect</b>
            <p>Go to <Link to="/play">Play</Link>, pick a machine and press Play. When the machine is ready (about 5–10 minutes), click <i>Open in {APP_NAME}</i> or open {APP_NAME} from the Start menu and type your session code. Then choose Steam or Epic Games and sign in to your own account.</p>
            <button type="button" className="cg-btn" onClick={() => { markStep("installed"); toast.success("Marked as done on your Home checklist"); }}>I've installed {APP_NAME}</button>
          </li>
        </ol>
      </section>

      <p>Something not working? See <Link to="/help">Help</Link>. Windows 10/11 (64-bit) only for now; Mac and phone apps aren't available yet.</p>
    </div>
  );
}
