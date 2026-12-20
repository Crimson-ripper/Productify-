// Sample story for the Lore map (2026-12-20): "The Ballad of Daniel", our own story written for Creator Studio.
// Loaded only when the user asks for it; elements are added to "My elements" so @tags work in prompts.
export const SAMPLE = {
  elements: [
    ["vell", "Kingdom of Vell", "faction", "small kingdom, mismatched armour, blue and white banners, soldiers with breastplates on backwards", 300, 120],
    ["legion", "Hollow Legion", "faction", "enemy army from Marrow, bone-grey armour, hollow-eyed helmets, black banners", 700, 110],
    ["harrow", "Plain of Harrow", "location", "wide grassy battlefield beside a river, two enemy towers on the far bank, trampled grass", 500, 30],
    ["orla", "Captain Orla Thane", "character", "sharp-eyed woman captain, short dark hair, dented steel armour, red sash, tired expression", 130, 40],
    ["king", "King of Vell", "character", "plump cheerful king, oversized crown, fur cloak, holding a spyglass", 90, 200],
    ["grandmother", "Grandmother", "prop", "enormous ancient wooden ballista, iron fittings, moss on the frame, brass plate", 310, 265],
    ["daniel", "Daniel", "character", "round-faced cheerful lad of nineteen, messy brown hair, oversized helmet, freckles", 490, 310],
    ["eleven_daniels", "The Eleven Daniels", "character", "eleven young soldiers of different shapes, all nervous, matching oversized helmets", 170, 360],
    ["little_sister", "Daniel's little sister", "character", "small girl about eight, brown braids, holding a cloth lunch bundle above her head", 660, 385],
    ["pell", "Pell", "character", "young mage, wild purple hair, patched robe, holding a spellbook upside down", 420, 175],
    ["bireball", "Bireball", "prop", "humming purple orb of magic, swirling sparks, nobody knows what it is", 580, 210],
    ["dragon", "The Dragon", "character", "enormous red-gold dragon, lazy half-closed eyes, smoke curling from nostrils", 790, 260],
    ["goat", "The Goat", "character", "scruffy white goat with a rope collar, chewing calmly", 850, 385],
    ["farmer_gedd", "Farmer Gedd", "character", "old farmer, straw hat, grey beard, leading a goat on a rope, very confident", 880, 160],
  ],
  links: [["orla", "vell", "serves"], ["king", "vell", "rules"], ["orla", "king", "advises"], ["vell", "harrow", "fights at"], ["legion", "harrow", "fights at"],
    ["grandmother", "daniel", "fired"], ["grandmother", "eleven_daniels", "fired"], ["daniel", "eleven_daniels", "one of"], ["eleven_daniels", "vell", "soldiers"],
    ["daniel", "little_sister", "siblings"], ["pell", "vell", "mage of"], ["pell", "bireball", "casts"], ["bireball", "dragon", "scares"],
    ["dragon", "legion", "camps with?"], ["dragon", "vell", "burns tents"], ["farmer_gedd", "goat", "owns"], ["goat", "dragon", "calms"],
    ["daniel", "legion", "topples tower"], ["grandmother", "vell", "weapon of"], ["orla", "grandmother", "ordered?"]],
  threads: [
    ["Whose side is the dragon on?", "#ff7a6b", [1, 2, 6, 8], ["dragon", "legion", "vell", "goat", "farmer_gedd"], "open", "Burns both camps (II), calmed by a goat (VI), \"on the side of fire\" (VIII). Never answered."],
    ["Who gave the order?", "#ffb86b", [3], ["orla", "king", "daniel", "grandmother"], "open", "Nobody could say who gave the order. Orla, the King, or Daniel himself?"],
    ["What is a Bireball?", "#e6a3ff", [6], ["pell", "bireball", "dragon"], "open", "Pell misreads her spellbook. What else is in that book?"],
    ["What is a Daniel?", "#7fd4ff", [4, 5, 8], ["legion", "eleven_daniels", "daniel"], "paid", "Legion rumours (V) → peace terms: keep the Daniels on their side (VIII)."],
    ["Daniel's lunch", "#c8f04c", [3, 6, 7], ["daniel", "little_sister"], "paid", "Nervous first day (III) → sister brings lunch (VI) → \"Cheese. She remembered.\" (VII)"],
    ["Out of Daniels", "#9be3b0", [4, 8], ["eleven_daniels", "grandmother", "vell"], "paid", "\"We have run out of Daniels\" (IV) → all eleven polish Grandmother's plate (VIII)."],
  ],
};
