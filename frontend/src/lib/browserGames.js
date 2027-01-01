// Gamezone Originals that run in the player's own browser (2027-01-01): no cloud machine, no Arcadia, no credits.
// The game is a static page under public/games/<slug>/ and is listed first on /originals.
// To add one: put its files in that folder and add an entry here. Use a slug no uploaded Original has
// (this list wins on /originals/<slug>). `rooms` turns true once the game's online rooms server is live.
export const BROWSER_GAMES = [
  {
    slug: "bhaago",
    title: "Bhaago! Zordaar Aa Raha Hai",
    genre: "Horror comedy",
    developer_name: "Productify",
    tagline: "A dead film star wants one more audience: you. Find five star keys and get out of his haveli.",
    description: "Zordaar Zalim was the biggest action hero of his time. He is dead now, but nobody has told him the film is over.\n\nCook his kheer, play the bell tune, crank the old projector, unblock the royal toilet and crack the safe. Every chore gives you a star key, and five keys open the gate. Listen for squeaky shoes: that's him. If the squeaking stops, he has taken them off.\n\nHide in wardrobes, throw whoopee cushions to lure him away, and watch out for Gulabo, his lion.",
    tags: ["First person", "Jump scares", "Puzzles", "Hinglish voice lines"],
    controls: [["PC", "Keyboard and mouse. Every key can be changed in Settings."], ["Phone", "On-screen thumb controls. Turn the phone sideways."]],
    warning: "Loud jump scares and sudden flashes of movement. Choose \"Softer\" in the game's Settings for quieter, slower ones.",
    rooms: false,
    src: "/games/bhaago/index.html",
    cover: "/games/bhaago/cover.jpg",
    screenshots: [["/games/bhaago/chase.jpg", "Zordaar chasing the player down a stone corridor"], ["/games/bhaago/kitchen.jpg", "The haveli kitchen with a giant cauldron"], ["/games/bhaago/trail.jpg", "A bedroom door opening onto the corridor, with film posters on the wall"]],
  },
];

export const browserGame = (slug) => BROWSER_GAMES.find((g) => g.slug === slug) || null;
