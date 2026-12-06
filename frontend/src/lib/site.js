// Which site this build is (2026-12-01). The same code builds two Vercel projects:
// - the main Productify site (www.productifynow.com), and
// - the Gamezone site (play.productifynow.com), built with REACT_APP_SITE=play.
// Same backend, same accounts and credits; each site has its own sign-in (logins are per address).
export const IS_PLAY = process.env.REACT_APP_SITE === "play";

export const MAIN_URL = "https://www.productifynow.com";
export const PLAY_SITE_URL = "https://play.productifynow.com";
export const SITE_URL = IS_PLAY ? PLAY_SITE_URL : MAIN_URL;

// Main site only: set REACT_APP_PLAY_URL once play.productifynow.com is live, so Gamezone links
// and the old /gamezone page go there. Unset, the main site keeps serving /gamezone itself.
export const PLAY_URL = IS_PLAY ? "" : (process.env.REACT_APP_PLAY_URL || "").replace(/\/+$/, "");

// Brand for the gaming site (confirmed 2026-12-06), its tagline, and the streaming app's name.
export const GZ_NAME = "Gamezone";
export const GZ_TAGLINE = "Play your games anywhere, without limits.";
export const APP_NAME = "Arcadia"; // the Windows streaming app (called PG Connect up to 0.2.1)
