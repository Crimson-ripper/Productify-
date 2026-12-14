import { Link } from "react-router-dom";
import SEO from "@/components/SEO";
import GamezonePlay from "@/components/GamezonePlay";
import { APP_NAME, GZ_NAME } from "@/lib/site";
import { ARCADIA_DOWNLOAD_URL } from "@/lib/gamezone";

// Gamezone app → Play: region, machines near you, Play; then the live session (code, Open in Arcadia, End).
export default function GzPlay() {
  return (
    <div className="gza">
      <SEO title={`Play · ${GZ_NAME}`} path="/play" description={`Pick a gaming machine near you and play your own Steam or Epic games through ${APP_NAME}.`} />
      <GamezonePlay downloadUrl={ARCADIA_DOWNLOAD_URL} />
      <p className="gza-note">First time? <Link to="/arcadia">Install {APP_NAME}</Link> before you press Play: the machine is ready in about 5–10 minutes, and {APP_NAME} connects to it with your session code.</p>
    </div>
  );
}
