import { APP_NAME } from "@/lib/site";

// Arcadia (called PG Connect up to 0.2.1): GPLv3 fork of Moonlight, published on GitHub Releases
// like Productify Node. Direct file link so the browser downloads instead of opening GitHub.
export const ARCADIA_VERSION = "0.2.3";
export const ARCADIA_FILE = `Arcadia-Setup-${ARCADIA_VERSION}-x64.msi`;
export const ARCADIA_RELEASES_URL = "https://github.com/Crimson-ripper/PG-Connect/releases";
export const ARCADIA_DOWNLOAD_URL = `${ARCADIA_RELEASES_URL}/download/pfy-v${ARCADIA_VERSION}/${ARCADIA_FILE}`;

// Play site (2026-12-06, from the gamezone-brand preview): how it works and the FAQ.
export const HOW_IT_WORKS = [
  [`Download ${APP_NAME}`, "Install our free streaming app on your Windows 10/11 PC."],
  ["Pick a machine", "Choose a gaming PC near you. Closer machines mean less delay."],
  ["Press Play", `We set the machine up for you in about 5–10 minutes, then ${APP_NAME} connects to it.`],
  ["Sign in and play", "Choose Steam or Epic Games, sign in to your own account and play the games you own. Or pick a Gamezone Original."],
  ["End the session", "Billing stops and the machine is deleted with everything on it. Your progress stays in Steam's or Epic's cloud saves."],
];

export const GZ_FAQ = [
  ["Which games can I play?", "Games you own on Steam or the Epic Games Store, plus Gamezone Originals made by independent developers. We don't sell or include Steam or Epic games: you sign in to your own account. Some online games may not allow playing from a cloud PC."],
  ["What do I need?", `A Windows 10 or 11 (64-bit) PC with the ${APP_NAME} app, a controller or keyboard and mouse, and a fast, stable internet connection. A wired connection or 5 GHz Wi-Fi works best.`],
  ["How much does it cost?", "Each machine shows its price per hour. You're billed per minute from your credits, only while the machine is ready for you. Prices in your currency are approximate; credits are charged in US dollars."],
  ["What if my credit runs low?", "We warn you with a popup and an email before it runs out. When your credit reaches zero, the session ends."],
  ["Is my Steam or Epic account safe?", "You sign in yourself on a machine that only you are using. When the session ends, the machine is deleted with everything on it, including your sign-in."],
  ["What happens to my saved games?", "Your progress is kept through Steam's and Epic's cloud saves, so you can carry on next time on any machine."],
  ["How long does it take to start?", "Usually about 5–10 minutes while we prepare the machine. You're not charged during setup."],
  ["Can I play on a Mac or phone?", `Originals marked "Play in browser" work on phones and any computer with a modern browser. Everything else needs ${APP_NAME}, which is available for Windows 10/11 PCs only for now.`],
];

// Gamezone app → Help (2026-12-14): problems players hit, in the order they meet them.
export const GZ_TROUBLE = [
  ["Windows says \"Windows protected your PC\"", `That's Microsoft Defender SmartScreen. It appears because the ${APP_NAME} installer isn't code-signed yet, not because something was found in it. Click "More info", check the app is the ${APP_NAME} launcher, then click "Run anyway". The full steps with pictures are on the Get ${APP_NAME} page.`],
  ["My browser says the file \"isn't commonly downloaded\"", `Edge and Chrome show this for new files that few people have downloaded yet. In Edge open the downloads list, choose "…" next to the file, then "Keep" (and "Keep anyway" if asked). Only do this for the ${APP_NAME} launcher downloaded from this site.`],
  ["Windows asks \"Do you want to allow this app to make changes to your device?\"", "That's the normal Windows prompt for installing software. It shows \"Unknown publisher\" because the installer isn't signed yet. Click Yes to install."],
  ["Windows Firewall asks about network access", `If Windows Defender Firewall asks whether ${APP_NAME} may use the network, allow it on private networks so it can reach your gaming machine.`],
  ["The session code doesn't work", "Codes only work while the session is running. Check My sessions: if the session ended (for example after 10 minutes without connecting, or when credit ran out), start a new one."],
  ["The game is laggy or blurry", "Pick a machine closer to you (lower delay), use a wired connection or 5 GHz Wi-Fi, and close downloads and video calls on your network."],
  ["My controller doesn't work", `Connect the controller to your PC before you open ${APP_NAME}. If it still isn't detected, unplug it and plug it back in while ${APP_NAME} is open.`],
];
