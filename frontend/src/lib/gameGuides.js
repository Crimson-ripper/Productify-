// Game info pages on play.productifynow.com (/games, /games/<slug>).
// Each page sends people to the official store to buy the game, then explains how to play it on Gamezone.
// Rules: store links in plain text (no Steam/Epic logos); pictures are the store's own header image
// (credited, hotlinked from the store) or the CC-licensed screenshots already in public/img;
// "tested" only for games we played ourselves in the pilot. Takedown requests: legal@productifynow.com.

// Games with RTX (ray tracing) settings get a bright warning: our machines don't support RTX yet.
// `rtx` is the fix shown under it.

// Epic Support-A-Creator code. Leave empty until Epic approves the application; Epic links then carry it.
export const EPIC_CREATOR_CODE = "";

export const STATUS = {
  tested: { label: "Tested by us", note: "We played it on Gamezone in our pilot." },
  should: { label: "Should work", note: "Not tested by us yet. Valve rates it as working on Steam Deck, which runs games the same way our machines do." },
  blocked: { label: "Blocked by anti-cheat", note: "Its anti-cheat does not allow play on cloud machines like ours." },
};

const steam = (id) => ({ name: "Steam", url: `https://store.steampowered.com/app/${id}/` });
const steamImg = (id, title) => ({
  src: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
  w: 460, h: 215, alt: `${title} store artwork`, credit: `${title} artwork from its Steam store page, © its publisher.`,
});
export const epicUrl = (path) => {
  const url = `https://store.epicgames.com/en-US/p/${path}`;
  return EPIC_CREATOR_CODE ? `${url}?epic_creator_id=${encodeURIComponent(EPIC_CREATOR_CODE)}` : url;
};
const epic = (path) => ({ name: "Epic Games Store", url: epicUrl(path) });
const local = (file, w, h, alt, credit) => ({ src: `/img/${file}`, w, h, alt, credit });

export const GAME_GUIDES = [
  {
    slug: "sky-children-of-the-light", title: "Sky: Children of the Light", publisher: "thatgamecompany",
    genre: "Social adventure", price: "Free to play", status: "tested",
    stores: [steam(2325290)], image: steamImg(2325290, "Sky: Children of the Light"),
    about: "A calm flying adventure across a kingdom of clouds, played with friends and strangers you meet along the way.",
    ourTest: "Played on an NVIDIA T4 in our Delhi pilot at 1080p and 60 FPS, with no dropped frames during the session.",
    tips: ["Choose 1080p 60 FPS in PG Connect; it is the smoothest setting we measured.", "Sign in to Steam inside the session; your progress is saved to your Sky account."],
  },
  {
    slug: "the-witcher-3-wild-hunt", title: "The Witcher 3: Wild Hunt", publisher: "CD PROJEKT RED",
    genre: "Open-world RPG", price: "Paid", status: "tested",
    stores: [steam(292030)], image: steamImg(292030, "The Witcher 3: Wild Hunt"),
    about: "A story-driven open-world RPG: you play Geralt of Rivia, a monster hunter searching for his adopted daughter.",
    ourTest: "Played in our pilot in its DirectX 11 mode.",
    rtx: "You can still play The Witcher 3: change the anti-aliasing option and turn off the RTX (ray tracing) settings in the game's graphics menu.",
    tips: ["In the game's launcher, pick DirectX 11 before you press Play.", "Saves go to Steam Cloud, so you can carry on in your next session."],
  },
  {
    slug: "genshin-impact", title: "Genshin Impact", publisher: "HoYoverse",
    genre: "Open-world action RPG", price: "Free to play", status: "tested",
    stores: [epic("genshin-impact")], image: null,
    about: "An anime-style open-world action RPG: explore Teyvat, switch between a team of characters and fight with elements.",
    ourTest: "Played on an NVIDIA A40 in our pilot through the Epic Games Store version.",
    tips: ["Install it from the Epic Games Store inside the session; the first download is large, so allow time.", "Progress lives on your HoYoverse account, not on the machine."],
  },
  {
    slug: "cyberpunk-2077", title: "Cyberpunk 2077", publisher: "CD PROJEKT RED",
    genre: "Open-world action RPG", price: "Paid", status: "should",
    stores: [steam(1091500)], image: steamImg(1091500, "Cyberpunk 2077"),
    about: "A first-person open-world RPG set in Night City, a megacity obsessed with power and body modification.",
    rtx: "Turn off ray tracing and path tracing in the game's graphics settings before you play.",
    tips: ["It is a heavy game: pick a machine with a fast GPU.", "Saves go to Steam Cloud, so you can carry on in your next session."],
  },
  {
    slug: "stardew-valley", title: "Stardew Valley", publisher: "ConcernedApe",
    genre: "Farming sim", price: "Paid", status: "should",
    stores: [steam(413150)], image: steamImg(413150, "Stardew Valley"),
    about: "Take over your grandfather's old farm, grow crops, raise animals and get to know the town, alone or with friends.",
    tips: ["Any machine on the list runs it; pick the cheapest one near you."],
  },
  {
    slug: "hades", title: "Hades", publisher: "Supergiant Games",
    genre: "Action roguelike", price: "Paid", status: "should",
    stores: [steam(1145360)], image: steamImg(1145360, "Hades"),
    about: "Fight your way out of the Underworld as the son of Hades, with the help of the gods of Olympus.",
    tips: ["Fast combat feels best at 60 FPS: pick the machine with the lowest delay to you."],
  },
  {
    slug: "hollow-knight", title: "Hollow Knight", publisher: "Team Cherry",
    genre: "Action platformer", price: "Paid", status: "should",
    stores: [steam(367520)], image: steamImg(367520, "Hollow Knight"),
    about: "Explore a vast ruined kingdom of insects and heroes in a hand-drawn action adventure.",
    tips: ["Precise platforming needs low delay: pick the machine with the lowest delay to you."],
  },
  {
    slug: "terraria", title: "Terraria", publisher: "Re-Logic",
    genre: "Sandbox adventure", price: "Paid", status: "should",
    stores: [steam(105600)], image: steamImg(105600, "Terraria"),
    about: "Dig, fight, explore and build in a 2D world full of bosses, biomes and secrets.",
    tips: ["Any machine on the list runs it; pick the cheapest one near you."],
  },
  {
    slug: "openttd", title: "OpenTTD", publisher: "OpenTTD contributors",
    genre: "Transport simulation", price: "Free", status: "should",
    stores: [steam(1536610)],
    image: local("og-openttd.jpg", 1000, 562, "OpenTTD: a busy isometric city with railways and bridges", "Screenshot by the OpenTTD contributors via Wikimedia Commons (GPLv2)."),
    about: "Build a transport empire of trains, roads, ships and planes in this free, open-source take on a classic tycoon game.",
    tips: ["It is free on Steam: add it to your library before the session."],
  },
  {
    slug: "valorant", title: "Valorant", publisher: "Riot Games",
    genre: "Tactical shooter", price: "Free to play", status: "blocked",
    stores: [{ name: "playvalorant.com", url: "https://playvalorant.com/" }], image: null,
    about: "A 5-versus-5 tactical shooter with agents and abilities.",
    blockedWhy: "Riot Vanguard, its anti-cheat, does not run on cloud machines like ours.",
  },
  {
    slug: "fortnite", title: "Fortnite", publisher: "Epic Games",
    genre: "Battle royale", price: "Free to play", status: "blocked",
    stores: [epic("fortnite")], image: null,
    about: "Epic's battle royale with building, seasons and many other modes.",
    blockedWhy: "Its anti-cheat does not allow the system our machines run on.",
  },
  {
    slug: "apex-legends", title: "Apex Legends", publisher: "Electronic Arts",
    genre: "Battle royale", price: "Free to play", status: "blocked",
    stores: [steam(1172470)], image: steamImg(1172470, "Apex Legends"),
    about: "A squad-based battle royale with heroes called Legends.",
    blockedWhy: "EA turned off support for the system our machines run on in 2024.",
  },
  {
    slug: "destiny-2", title: "Destiny 2", publisher: "Bungie",
    genre: "Online shooter", price: "Free to play", status: "blocked",
    stores: [steam(1085660)], image: steamImg(1085660, "Destiny 2"),
    about: "An online sci-fi shooter with raids, strikes and player-versus-player modes.",
    blockedWhy: "Its anti-cheat does not allow the system our machines run on.",
  },
  {
    slug: "pubg-battlegrounds", title: "PUBG: Battlegrounds", publisher: "KRAFTON",
    genre: "Battle royale", price: "Free to play", status: "blocked",
    stores: [steam(578080)], image: steamImg(578080, "PUBG: Battlegrounds"),
    about: "The original 100-player battle royale.",
    blockedWhy: "Its anti-cheat does not allow the system our machines run on.",
  },
];

export const findGuide = (slug) => GAME_GUIDES.find((g) => g.slug === slug);
export const GUIDE_ROUTES = ["/games", ...GAME_GUIDES.map((g) => `/games/${g.slug}`)];
