// ---------------------------------------------------------------- titans: level and class
// Every titan of the Creature Guide (guide.fallensword.com, a search for "(Titan)": 48 of them, collected 2026-12-02), by creature
// id: [name, level, class]. The game itself shows a titan's level only in the Bestiary, so this fills in for the titans that are
// not in yours yet (the Scout Tower report uses it). Hoofmaster Demonic Overlord is not in the Guide yet: its level is the one
// the Bestiary gives, and its class is not known. A new titan is added by running the same search again.
export const TITANS = {
  4612: ['The Hunted Cow (Titan)', 50, 'Beast'],
  1509: ['Deepwater Kraken (Titan)', 60, 'Aquatic'],
  2622: ['Lestus (Titan)', 60, 'Undead'],
  8465: ['Hoofmaster Demonic Overlord (Titan)', 60, ''],
  4954: ['The Chodrcane (Titan)', 75, 'Magical'],
  1153: ['Ogalith (Titan)', 100, 'Golem'],
  1443: ['Earth Guardian (Titan)', 100, 'Magical'],
  2617: ['Cyclonus Storm Lord (Titan)', 125, 'Magical'],
  2626: ['Kantec (Titan)', 125, 'Human'],
  1695: ['Fawkes Wickerman (Titan)', 180, 'Magical'],
  2618: ['Venoxa Wyvern Father (Titan)', 250, 'Dragon'],
  2624: ['Wazargs Siege Fortress (Titan)', 250, 'Mechanical'],
  1185: ['Skaldir the Chill (Titan)', 260, 'Magical'],
  1426: ['Air Guardian (Titan)', 300, 'Magical'],
  2601: ['Tommy Aches (Titan)', 300, 'Magical'],
  4675: ['Tith Ausos (Titan)', 350, 'Magical'],
  1167: ['Fuvayu (Titan)', 400, 'Demon'],
  2619: ['Echiphon the Hydra (Titan)', 450, 'Reptile'],
  2627: ['Gorgeanaka (Titan)', 450, 'Reptile'],
  4053: ['Gargantuan Clamper Wurm (Titan)', 450, 'Beast'],
  1429: ['Fire Guardian (Titan)', 500, 'Magical'],
  1326: ['Tsukiyaomo (Titan)', 550, 'Demon'],
  2621: ['Shezmu of King Sothad (Titan)', 600, 'Magical'],
  4115: ['The Invisible Invader (Titan)', 650, 'Demon'],
  1425: ['Colossus of Gurgriss (Titan)', 700, 'Golem'],
  1428: ['Water Guardian (Titan)', 700, 'Magical'],
  2930: ["Statue of Gurgriss' Wrath (Titan)", 700, 'Magical'],
  2625: ['Boteroth (Titan)', 750, 'Demon'],
  1431: ['Guardian of Elements (Titan)', 900, 'Magical'],
  1865: ['Graganath Dragonbane (Titan)', 1101, 'Beast'],
  2620: ['Krakaradon (Titan)', 1131, 'Aquatic'],
  2410: ['Epidemicus (Titan)', 1200, 'Vermin'],
  2628: ['Kojin (Titan)', 1200, 'Golem'],
  4054: ['Tyrannicus Nox (Titan)', 1400, 'Aquatic'],
  2659: ['The Elder Terror (Titan)', 1600, 'Demon'],
  3094: ['The Eater Of Time (Titan)', 1925, 'Demon'],
  3526: ['Kraganath the Destroyer (Titan)', 2200, 'Magical'],
  7057: ['Iklilian of the First Brood (Titan)', 2200, 'Magical'],
  4555: ['The Glob (Titan)', 2600, 'Magical'],
  7284: ['Zurgol the Tiny (Titan)', 2700, 'Greenskin'],
  5448: ['Steamforged Gorgeanaka (Titan)', 3500, 'Mechanical'],
  7285: ['Johari The Eyeless (Titan)', 3800, 'Golem'],
  6830: ['Boogle Woogle (Titan)', 4000, 'Magical'],
  6098: ['Flayed Colossus (Titan)', 4100, 'Undead'],
  7286: ['Doctor Morbidsteins Revenge (Titan)', 4250, 'Magical'],
  7062: ['The Nuckelavee (Titan)', 5000, 'Demon'],
  7635: ["Tanaka's Hydra (Titan)", 5525, 'Dragon'],
  7970: ['Enshrouded Gorgeanaka (Titan)', 5700, 'Reptile'],
  8464: ['Twangy Quangy (Titan)', 6000, 'Golem'],
};

// titans the Guide does not list (the Christmas ones have "(Xmas Titan)" after the name), whose creature id is not known: [name, level]
const NOT_IN_GUIDE = [
  ['Ragnarok (Titan)', 200],
  // the Christmas event titans (levels as of 2026-12-17)
  ['Krumpers (Xmas Titan)', 50],
  ['Gospa Perchta (Xmas Titan)', 225],
  ['Sylvestris the Despair Bringer (Xmas Titan)', 375],
  ['Granny Jeze (Xmas Titan)', 550],
  ['Gargantuan Nutcracker (Xmas Titan)', 900],
  ['Rhizome Biscuit Boy (Xmas Titan)', 1200],
  ['Colossal Snowman (Xmas Titan)', 1750],
  ['Mirka the Abominable (Xmas Titan)', 2000],
  ['Jolakott (Xmas Titan)', 2300],
  ['Wyld Mari (Xmas Titan)', 2900],
  ['The Exalted Crank (Xmas Titan)', 3900],
  ['Mega Flamedeer (Xmas Titan)', 4500],
  ['The Snorra Trolls (Xmas Titan)', 4750],
  ['The Roast Beast (Xmas Titan)', 5100],
];

// the same by name, for pages that only have that
export const TITAN_LEVELS = new Map(Object.keys(TITANS).map((id) => [TITANS[id][0], TITANS[id][1]]).concat(NOT_IN_GUIDE));
