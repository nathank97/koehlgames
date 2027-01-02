/**
 * Reads what a person typed: who and where they mention, and what they seem to want.
 * It knows common diplomatic requests, not language. When it isn't sure it says so, and the computer asks.
 */
import { POWERS, POWER_INFO, PROVINCES, PROVINCE_IDS, type Power } from "../map/provinces";

export type Intent =
  | "peace" | "alliance" | "ask-support" | "offer-support" | "attack" | "dmz" | "convoy" | "territory" | "draw"
  | "accept" | "decline" | "greet" | "thanks" | "plans" | "trust" | "threat" | "accuse" | "moving" | "info" | "unknown";
export interface Reading { intent: Intent; powers: Power[]; places: string[]; from?: string; to?: string; text: string }

const NICK: [RegExp, Power][] = [
  [/\b(england|english|britain|british|london's|uk)\b/i, "england"], [/\b(france|french|paris's)\b/i, "france"], [/\b(germany|german|germans|berlin's|kaiser)\b/i, "germany"],
  [/\b(austria|austrian|austrians|austria-hungary|hungary|hungarian|habsburgs?)\b/i, "austria"], [/\b(italy|italian|italians)\b/i, "italy"], [/\b(russia|russian|russians|tsar|czar)\b/i, "russia"], [/\b(turkey|turkish|turks?|ottomans?)\b/i, "turkey"],
];
const ALIAS: [RegExp, string][] = [
  [/\b(english channel|the channel|channel)\b/i, "eng"], [/\b(gulf of bothnia|bothnia)\b/i, "bot"], [/\b(gulf of lyons?|lyon)\b/i, "gol"], [/\b(he[l]+igoland( bight)?|heligoland)\b/i, "hel"], [/\b(mid[- ]?atlantic( ocean)?|the atlantic)\b/i, "mid"],
  [/\b(north atlantic( ocean)?)\b/i, "nat"], [/\b(eastern med(iterranean)?|east med)\b/i, "eas"], [/\b(western med(iterranean)?|west med)\b/i, "wes"], [/\b(black sea)\b/i, "bla"], [/\b(baltic( sea)?)\b/i, "bal"], [/\b(adriatic( sea)?)\b/i, "adr"],
  [/\b(aegean( sea)?)\b/i, "aeg"], [/\b(barents( sea)?)\b/i, "bar"], [/\b(ionian( sea)?)\b/i, "ion"], [/\b(irish sea)\b/i, "iri"], [/\b(north sea)\b/i, "nth"], [/\b(norwegian sea)\b/i, "nrg"], [/\b(skagerr?ac?k)\b/i, "ska"], [/\b(tyrr?h?enian( sea)?)\b/i, "tyn"],
  [/\b(st\.? ?petersburg|saint petersburg|petersburg|stp)\b/i, "stp"], [/\b(constantinople|istanbul|constant)\b/i, "con"], [/\b(rumania|romania|roumania)\b/i, "rum"], [/\b(serbia|servia)\b/i, "ser"], [/\b(tyrolia|tyrol|tirol)\b/i, "tyr"], [/\b(netherlands|dutch|holland)\b/i, "hol"],
  [/\b(belgium|belgian)\b/i, "bel"], [/\b(tunis|tunisia)\b/i, "tun"], [/\b(north africa)\b/i, "naf"], [/\b(marseilles?)\b/i, "mar"], [/\b(ruhr)\b/i, "ruh"], [/\b(livonia)\b/i, "lvn"], [/\b(ukraine)\b/i, "ukr"], [/\b(denmark|danish)\b/i, "den"], [/\b(norway|norwegian)\b(?! sea)/i, "nwy"], [/\b(sweden|swedish)\b/i, "swe"],
];
/** Short names that are also everyday words only count when written like an abbreviation. */
const WORDY = new Set(["war", "bar", "par", "mar", "den", "con", "bud", "gal", "pie", "sil", "tun", "nap", "ion", "mid", "wal", "bur", "ber", "ser", "mos", "rom", "bel", "hol", "fin", "gas", "pic", "lon", "apu", "eng", "sev", "bot", "pru", "por", "spa", "arm", "ank", "gre", "swe", "rum", "bal", "hel", "ska", "iri", "nat", "wes", "eas", "tus", "ven", "syr", "smy", "tri", "vie", "edi", "cly", "yor", "kie", "mun", "ruh", "boh", "tyr", "lvn", "ukr", "alb", "bul", "adr", "aeg", "nth", "nrg", "tyn", "gol", "bla", "naf", "nwy", "lvp", "bre"]);

/** Places in the order they are mentioned. */
export function findPlaces(text: string): { id: string; at: number }[] {
  const hits: { id: string; at: number; len: number }[] = [];
  const add = (id: string, re: RegExp) => { for (const m of text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))) hits.push({ id, at: m.index, len: m[0].length }); };
  for (const [re, id] of ALIAS) add(id, re);
  for (const p of PROVINCE_IDS) {
    const name = PROVINCES[p].name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    add(p, new RegExp(`\\b${name}\\b`, "i"));
    const ab = PROVINCES[p].abbr;
    add(p, WORDY.has(p) ? new RegExp(`\\b(?:${ab}|${ab.toUpperCase()})\\b(?=\\s*(?:[-–—>(,./]|$|to\\b|from\\b|and\\b|or\\b|S\\b|C\\b|into\\b))|(?<=(?:\\b[AF] |[-–—>]\\s?|\\bto |\\binto |\\bfrom |\\bin ))(?:${ab}|${ab.toUpperCase()})\\b`) : new RegExp(`\\b${ab}\\b`));
  }
  hits.sort((a, b) => a.at - b.at || b.len - a.len);
  const out: { id: string; at: number }[] = []; let end = -1;
  for (const h of hits) { if (h.at < end) continue; end = h.at + h.len; if (out[out.length - 1]?.id !== h.id) out.push({ id: h.id, at: h.at }); }
  return out;
}
export const findPowers = (text: string): Power[] => NICK.map(([re, p]) => ({ p, i: text.search(re) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i).map((x) => x.p);

const R = (s: string) => new RegExp(s, "i");
const RULES: [Intent, RegExp][] = [
  ["accuse", R("\\b(you (lied|betrayed|stabbed|broke|attacked|promised)|liar|backstabb|traitor|why did you|you said you|your word means|broken? (your|our) (word|promise|deal|agreement))")],
  ["draw", R("\\b(draw|call it (a day|even|quits)|share the (win|victory)|end (the|this) game)\\b")],
  ["threat", R("\\b(or else|you('| wi)ll (regret|pay|be sorry)|i('| wi)ll (destroy|crush|wipe|end|come for) you|last warning|don'?t make me|back off|i('| wi)ll attack you)\\b")],
  ["convoy", R("\\b(convoy|ferry|ship (my|the) army|carry (my|the) army|transport)\\b")],
  ["territory", R("\\b(you (can )?(take|get|have|keep) .{2,60}\\b(i|i'll|me|we)\\b.{0,12}\\b(take|get|have|keep)?|i('ll)? (take|get|keep|have) .{2,60}\\byou\\b.{0,12}\\b(take|get|have|keep)|split|divide|carve up)\\b")],
  ["offer-support", R("\\b((i|we)( can| will|'ll| could| would|'d)?( gladly| happily)? (support|back|help|assist)( you|ing you| your)?|want (my )?(support|help)|need (my )?(support|help)\\?|offer(ing)? (you )?(my )?support)\\b")],
  ["ask-support", R("\\b(support|back me|help me|assist me|lend me|give me a hand|cover (me|my))\\b")],
  ["dmz", R("\\b(dmz|demilitari[sz]ed?|stay out|keep out|keep (the |your \\w+ out of )?.{0,30}(clear|empty|open|free|out of)|leave .{2,30} (empty|open|alone)|nobody (enters|goes)|no one (enters|goes)|neither of us|don'?t (enter|move (in)?to|go (in)?to)|stay away from|bounce)\\b")],
  ["peace", R("\\b(peace|truce|cease-?fire|non-?aggression|leave (me|each other|us) alone|not attack|don'?t attack (me|each other)|won'?t attack|no war|stop (attacking|fighting)|friends?|friendly|get along|nap\\b|pact|treaty)\\b")],
  ["attack", R("\\b(attack|go after|gang up|hit|strike|take (out|down|on)|move against|crush|eliminate|squeeze|invade|stop|deal with|finish( off)?)\\b")],
  ["alliance", R("\\b(all(y|ies|iance|ied)|team up|work together|join (me|forces|us)|partner|stick together|side with me|cooperate|coalition)\\b")],
  ["trust", R("\\b(trust (you|me)|with me\\?|still (on|friends|allies|good|agreed)|do we have a deal|are we good|can i count on|promise me|keep your word|honest)\\b")],
  ["plans", R("\\b(what('s| is| are) (your|you|the) ?(plan|plans|doing|thinking|up to|going)|your (plan|plans|move|moves|next)|where are you (going|moving|headed)|what will you|what do you (want|think|plan)|tell me your|any plans|who are you (attacking|going))\\b")],
  ["moving", R("\\b((i|we)('m| am|'re| are|'ll| will| plan to| want to| intend to)?( be)?( going| moving| heading| planning)?( to)? (move|moving|go|going|head|heading|take|taking|attack|send|sending)\\b)")],
  ["thanks", R("\\b(thank(s| you)|appreciate|much obliged|cheers)\\b")],
  ["greet", R("^\\s*(hi|hello|hey|greetings|good (day|morning|evening|afternoon)|howdy|yo|salut|sup)\\b")],
];
const YES = R("^\\s*(yes|yep|yeah|yup|sure|ok(ay)?|deal|agreed?|accepted?|i accept|i agree|sounds good|fine|done|absolutely|of course|you got it|works for me|let'?s do it|i'?m in|count me in|good)\\b");
const NO = R("^\\s*(no|nope|nah|never|can'?t|i can'?t|not (now|yet|this)|decline|i decline|refuse|no way|sorry|forget it)\\b");

export function read(text: string): Reading {
  const t = text.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim(), found = findPlaces(t), powers = findPowers(t.replace(/english channel|norwegian sea|irish sea/gi, ""));
  const places = found.map((f) => f.id);
  const r: Reading = { intent: "unknown", powers, places, text: t };
  const arrow = t.match(/\bfrom\b/i), into = t.search(/\b(into|to|toward|against|on|at)\b/i);
  if (found.length >= 2) {
    const fi = arrow ? found.find((f) => f.at > arrow.index!) : undefined;
    if (fi) { r.from = fi.id; r.to = found.find((f) => f !== fi)?.id; } else if (/[-–—>]|\bto\b|\binto\b/i.test(t)) { r.from = found[0].id; r.to = found[1].id; } else r.to = found[0].id;
  } else if (found.length === 1) { if (arrow && found[0].at > arrow.index! && into < 0) r.from = found[0].id; else r.to = found[0].id; }
  const hit = RULES.find(([, re]) => re.test(t));
  const short = t.split(" ").length <= 9;
  if (short && YES.test(t) && (!hit || ["peace", "trust", "greet", "attack", "alliance"].includes(hit[0]))) r.intent = "accept";
  else if (short && NO.test(t) && (!hit || hit[0] === "trust" || hit[0] === "peace")) r.intent = "decline";
  else if (hit) r.intent = hit[0];
  else if (powers.length || places.length) r.intent = "info";
  // "let's attack Russia" with "together" or "ally" is an alliance; "I won't attack you" is peace
  if (r.intent === "attack" && /\b(won'?t|not|don'?t|never)\b.{0,12}\battack/i.test(t)) r.intent = "peace";
  if (r.intent === "alliance" && places.length && /\b(support|attack)\b/i.test(t)) r.intent = /support/i.test(t) ? "ask-support" : "attack";
  return r;
}
export const powerNames = (l: Power[]) => l.map((p) => POWER_INFO[p].name).join(" and ");
export { POWERS };
