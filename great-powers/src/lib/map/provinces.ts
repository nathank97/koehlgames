/**
 * The authoritative geography: what every province is and which moves are legal.
 * Movement legality comes only from this file, never from the drawing (geometry.json).
 * Written out by hand from the supplied map and rulebook, and checked in tests/map.test.ts.
 */
export const POWERS = ["england", "france", "germany", "austria", "italy", "russia", "turkey"] as const;
export type Power = (typeof POWERS)[number];
export type Coast = "nc" | "sc" | "ec";
export type ProvinceType = "inland" | "coastal" | "sea";

export interface Province {
  id: string;
  name: string;
  abbr: string;
  type: ProvinceType;
  /** Original country, for the 34 home provinces. Neutral lands and seas have none. */
  country?: Power;
  center: boolean;
  coasts?: Coast[];
  /** Where an army can walk. */
  army: string[];
  /** Where a fleet can sail, per coast. Keys are "" or a coast; entries look like "mar" or "spa/sc". */
  fleet: Record<string, string[]>;
}

// id | name | country ("-" = neutral) | * for a supply center | army neighbours
const LAND = `
boh|Bohemia|austria||mun sil gal vie tyr
bud|Budapest|austria|*|vie gal rum ser tri
gal|Galicia|austria||war ukr rum bud vie boh sil
tri|Trieste|austria|*|tyr vie bud ser alb ven
tyr|Tyrolia|austria||mun boh vie tri ven pie
vie|Vienna|austria|*|tyr boh gal bud tri
cly|Clyde|england||edi lvp
edi|Edinburgh|england|*|cly lvp yor
lvp|Liverpool|england|*|cly edi yor wal
lon|London|england|*|yor wal
wal|Wales|england||lvp yor lon
yor|Yorkshire|england||edi lvp wal lon
bre|Brest|france|*|pic par gas
bur|Burgundy|france||par pic bel ruh mun mar gas
gas|Gascony|france||bre par bur mar spa
mar|Marseilles|france|*|gas bur pie spa
par|Paris|france|*|bre pic bur gas
pic|Picardy|france||bre par bur bel
ber|Berlin|germany|*|kie mun sil pru
kie|Kiel|germany|*|den hol ruh mun ber
mun|Munich|germany|*|ruh kie ber sil boh tyr bur
pru|Prussia|germany||ber sil war lvn
ruh|Ruhr|germany||bel hol kie mun bur
sil|Silesia|germany||mun ber pru war gal boh
apu|Apulia|italy||ven rom nap
nap|Naples|italy|*|rom apu
pie|Piedmont|italy||mar tyr ven tus
rom|Rome|italy|*|tus ven apu nap
tus|Tuscany|italy||pie ven rom
ven|Venice|italy|*|tyr tri apu rom tus pie
fin|Finland|russia||nwy swe stp
lvn|Livonia|russia||pru war mos stp
mos|Moscow|russia|*|stp lvn war ukr sev
sev|Sevastopol|russia|*|ukr mos arm rum
stp|St. Petersburg|russia|*|fin nwy lvn mos
ukr|Ukraine|russia||war mos sev rum gal
war|Warsaw|russia|*|pru sil gal ukr mos lvn
ank|Ankara|turkey|*|con smy arm
arm|Armenia|turkey||ank smy syr sev
con|Constantinople|turkey|*|bul ank smy
smy|Smyrna|turkey|*|con ank arm syr
syr|Syria|turkey||arm smy
alb|Albania|-||tri ser gre
bel|Belgium|-|*|pic bur ruh hol
bul|Bulgaria|-|*|rum ser gre con
den|Denmark|-|*|kie swe
gre|Greece|-|*|alb ser bul
hol|Holland|-|*|bel ruh kie
nwy|Norway|-|*|swe fin stp
naf|North Africa|-||tun
por|Portugal|-|*|spa
rum|Rumania|-|*|bud gal ukr sev bul ser
ser|Serbia|-|*|tri bud rum bul gre alb
spa|Spain|-|*|por gas mar
swe|Sweden|-|*|nwy fin den
tun|Tunis|-|*|naf
`;

const SEA = `
adr|Adriatic Sea|Adr
aeg|Aegean Sea|Aeg
bal|Baltic Sea|Bal
bar|Barents Sea|Bar
bla|Black Sea|Bla
eas|Eastern Mediterranean|Eas
eng|English Channel|Eng
bot|Gulf of Bothnia|Bot
gol|Gulf of Lyon|GoL
hel|Helgoland Bight|Hel
ion|Ionian Sea|Ion
iri|Irish Sea|Iri
mid|Mid-Atlantic Ocean|Mid
nat|North Atlantic Ocean|NAt
nth|North Sea|Nth
nrg|Norwegian Sea|Nrg
ska|Skagerrak|Ska
tyn|Tyrrhenian Sea|Tyn
wes|Western Mediterranean|Wes
`;

// Every fleet connection once: place : places it connects to. The reverse is filled in below.
const FLEET = `
nat: nrg cly lvp iri mid
nrg: bar nwy nth edi cly
bar: nwy stp/nc
nth: nwy ska den hel hol bel eng lon yor edi
ska: nwy swe den
hel: den kie hol
bal: den swe bot lvn pru ber kie
bot: swe fin stp/sc lvn
iri: mid eng wal lvp
eng: mid bre pic bel lon wal
mid: bre gas spa/nc spa/sc por wes naf
wes: spa/sc gol tyn tun naf
gol: spa/sc mar pie tus tyn
tyn: tus rom nap ion tun
ion: nap apu adr alb gre aeg eas tun
adr: ven tri alb apu
aeg: gre bul/sc con smy eas
eas: smy syr
bla: rum sev arm ank con bul/ec
cly: edi lvp
edi: yor
yor: lon
lon: wal
wal: lvp
bre: pic gas
pic: bel
gas: spa/nc
spa/nc: por
spa/sc: por mar
mar: pie
pie: tus
tus: rom
rom: nap
nap: apu
apu: ven
ven: tri
tri: alb
alb: gre
gre: bul/sc
bul/sc: con
bul/ec: con rum
con: ank smy
ank: arm
arm: sev
sev: rum
smy: syr
bel: hol
hol: kie
kie: den ber
ber: pru
pru: lvn
lvn: stp/sc
stp/sc: fin
fin: swe
swe: den nwy
nwy: stp/nc
naf: tun
`;

const COASTS: Record<string, Coast[]> = { stp: ["nc", "sc"], spa: ["nc", "sc"], bul: ["ec", "sc"] };
const ABBR: Record<string, string> = { stp: "StP", naf: "NAf" };
export const COAST_NAMES: Record<Coast, string> = { nc: "North Coast", sc: "South Coast", ec: "East Coast" };

function build(): Record<string, Province> {
  const out: Record<string, Province> = {};
  const fleet: Record<string, string[]> = {};
  const link = (a: string, b: string) => { (fleet[a] ??= []).push(b); };
  for (const line of FLEET.trim().split("\n")) {
    const [from, to] = line.split(":");
    for (const t of to.trim().split(" ")) { link(from, t); link(t, from); }
  }
  for (const line of LAND.trim().split("\n")) {
    const [id, name, country, star, army] = line.split("|");
    const coasts = COASTS[id];
    const f: Record<string, string[]> = {};
    if (coasts) for (const c of coasts) f[c] = fleet[`${id}/${c}`] ?? [];
    else if (fleet[id]) f[""] = fleet[id];
    out[id] = {
      id, name, abbr: ABBR[id] ?? id[0].toUpperCase() + id.slice(1), type: Object.keys(f).length ? "coastal" : "inland",
      country: country === "-" ? undefined : (country as Power), center: star === "*", coasts, army: army.split(" "), fleet: f,
    };
  }
  for (const line of SEA.trim().split("\n")) {
    const [id, name, abbr] = line.split("|");
    out[id] = { id, name, abbr, type: "sea", center: false, army: [], fleet: { "": fleet[id] } };
  }
  return out;
}

export const PROVINCES = build();
export const PROVINCE_IDS = Object.keys(PROVINCES);
export const CENTERS = PROVINCE_IDS.filter((p) => PROVINCES[p].center);
export const SEAS = PROVINCE_IDS.filter((p) => PROVINCES[p].type === "sea");
export const homeCenters = (power: Power) => CENTERS.filter((c) => PROVINCES[c].country === power);

/** "spa/nc" -> "spa" */
export const provOf = (loc: string) => (loc.length > 3 ? loc.slice(0, 3) : loc);
export const coastOf = (loc: string) => (loc.length > 3 ? (loc.slice(4) as Coast) : undefined);

export const POWER_INFO: Record<Power, { name: string; adj: string; ruler: string; color: string; ink: string; flag: string }> = {
  england: { name: "England", adj: "English", ruler: "London", color: "#2f4b8f", ink: "#ffffff", flag: "E" },
  france: { name: "France", adj: "French", ruler: "Paris", color: "#5b9bd5", ink: "#0d1a2b", flag: "F" },
  germany: { name: "Germany", adj: "German", ruler: "Berlin", color: "#4b4d52", ink: "#ffffff", flag: "G" },
  austria: { name: "Austria-Hungary", adj: "Austrian", ruler: "Vienna", color: "#a5283a", ink: "#ffffff", flag: "A" },
  italy: { name: "Italy", adj: "Italian", ruler: "Rome", color: "#3f7d4b", ink: "#ffffff", flag: "I" },
  russia: { name: "Russia", adj: "Russian", ruler: "St. Petersburg", color: "#e6e2d6", ink: "#22242a", flag: "R" },
  turkey: { name: "Turkey", adj: "Turkish", ruler: "Constantinople", color: "#d9a92e", ink: "#2a1e05", flag: "T" },
};

/** Distance in provinces, ignoring who can move where. Used by the civil disorder removal rule. */
const TOUCH: Record<string, string[]> = {};
for (const p of PROVINCE_IDS) {
  const s = new Set(PROVINCES[p].army);
  for (const list of Object.values(PROVINCES[p].fleet)) for (const t of list) s.add(provOf(t));
  TOUCH[p] = [...s];
}
export const touching = (p: string) => TOUCH[p];
