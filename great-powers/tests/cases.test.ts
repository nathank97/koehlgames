/** Cases beyond the rulebook's pictures: the usual public test situations, retreats, winter, winning, and the official small games. */
import { describe, expect, it } from "vitest";
import { run, sorted } from "./helpers";
import { adjustment, checkBuild, civilDisorderRemovals, closedProvinces, groupsNow, leaders, mustAct, newBoard, resolveBuilds, resolveMovement, resolveRetreats, winner } from "@/lib/engine/game";
import { VARIANTS } from "@/lib/engine/variants";
import { adjudicate } from "@/lib/engine/adjudicate";
import { explain } from "@/lib/engine/text";
import type { Board, Unit } from "@/lib/engine/types";
import type { Power } from "@/lib/map/provinces";

// name | orders | failed | driven out
const CASES: [string, string, string, string][] = [
  ["a fleet can't go inland or an army to sea", "England: F Nth-Nwy; A Lvp-Iri\nGermany: F Kie-Mun", "lvp kie", ""],
  ["coasts: no sailing from Rome to Venice", "Italy: F Rom-Ven", "rom", ""],
  ["coasts: a fleet must name the coast when it has two", "France: F Por-Spa", "por", ""],
  ["coasts: with one possible coast it needn't", "France: F Gas-Spa", "", ""],
  ["coasts: a coast out of reach", "France: F Gas-Spa(sc)", "gas", ""],
  ["coasts: support reaches the whole province", "France: F Gas-Spa(nc); F Mar S F Gas-Spa\nItaly: F Wes-Spa(sc)", "wes", ""],
  ["coasts: but not into a province the helper can't enter", "France: F Mar-Gas; F Spa(nc) S F Mar-Gas\nItaly: A Gas Holds", "mar spa", ""],
  ["coasts: an attack from the other coast still cuts support", "Italy: F Wes-Spa(sc)\nFrance: F Mid S F Spa; F Spa(nc) S F Mid", "wes spa", ""],
  ["circles: three armies", "Turkey: F Ank-Con; A Con-Smy; A Smy-Ank", "", ""],
  ["circles: with help from outside", "Turkey: F Ank-Con; A Con-Smy; A Smy-Ank; A Bul S F Ank-Con", "", ""],
  ["circles: broken by an attack", "Turkey: F Ank-Con; A Con-Smy; A Smy-Ank; A Bul-Con", "ank con smy bul", ""],
  ["circles: an attacked convoy in the chain still works", "Austria: A Tri-Ser; A Ser-Bul\nTurkey: A Bul-Tri; F Aeg C A Bul-Tri; F Ion C A Bul-Tri; F Adr C A Bul-Tri\nItaly: F Nap-Ion", "nap", ""],
  ["circles: a broken convoy stops the chain", "Austria: A Tri-Ser; A Ser-Bul\nTurkey: A Bul-Tri; F Aeg C A Bul-Tri; F Ion C A Bul-Tri; F Adr C A Bul-Tri\nItaly: F Nap-Ion; F Tun S F Nap-Ion", "tri ser bul aeg ion adr", "ion"],
  ["circles: two armies trade places by sea", "England: F Nth C A Lon-Bel; A Lon-Bel\nFrance: F Eng C A Bel-Lon; A Bel-Lon", "", ""],
  ["support: equal help on both sides changes nothing", "Austria: F Adr S A Tri-Ven; A Tri-Ven\nItaly: A Ven Holds; A Tyr S A Ven", "tri", ""],
  ["support: cutting works", "Austria: F Adr S A Tri-Ven; A Tri-Ven; A Vie-Tyr\nItaly: A Ven Holds; A Tyr S A Ven", "vie tyr ven", "ven"],
  ["support: a moving unit can't be held", "Germany: A Ber S A Pru; F Bal C A Ber-Swe; A Pru-Sil\nRussia: F Lvn S A War-Pru; A War-Pru", "ber bal", ""],
  ["support: no help for a hold once it was ordered to move", "Austria: A Vie-Bud; F Tri S A Vie\nRussia: A Gal-Vie; A Boh S A Gal-Vie\nItaly: A Ser-Bud", "vie tri ser", "vie"],
  ["support: a beaten helper's support is gone", "Germany: F Kie-Ber; A Ber-Sil; A Mun S A Ber-Sil\nRussia: A Sil Holds; A Boh-Mun; A Tyr S A Boh-Mun", "kie ber mun", "mun"],
  ["support: your own attack doesn't cut your own support", "Austria: A Tri S A Bud-Ser; A Vie-Tri; A Bud-Ser", "vie", ""],
  ["beleaguered garrison: two equal attacks leave it alone", "England: F Nth Holds; F Yor S F Nth\nFrance: F Bel S F Hol-Nth; F Hol-Nth\nGermany: F Hel S F Ska-Nth; F Ska-Nth", "hol ska", ""],
  ["beleaguered garrison: almost in a circle", "England: F Nth-Den\nGermany: F Hol S F Hel-Nth; F Hel-Nth; F Den-Hel\nRussia: F Ska S F Nwy-Nth; F Nwy-Nth", "nth hel den nwy", ""],
  ["beleaguered garrison: a country's own help can't drive out its unit", "England: F Nth-Den; F Yor S F Nwy-Nth\nGermany: F Den Holds\nRussia: F Nwy-Nth", "nth nwy", ""],
  ["head to head: the stronger side wins", "Germany: A Ber-Pru; F Kie-Ber; A Sil S A Ber-Pru\nRussia: A Pru-Ber", "pru", "pru"],
  ["head to head: your own unit is safe", "Germany: A Ber-Kie; F Kie-Ber; A Mun S A Ber-Kie", "ber kie", ""],
  ["head to head: a third party gets nothing from the fight", "England: F Den-Kie; F Hel S F Den-Kie\nGermany: F Kie-Den; A Ruh-Kie", "kie ruh", "kie"],
  ["convoy: a fleet on the coast can't convoy", "Turkey: A Gre-Smy; F Con C A Gre-Smy", "gre con", ""],
  ["convoy: being attacked isn't enough to stop it", "England: F Nth C A Lon-Hol; A Lon-Hol\nGermany: F Ska-Nth", "ska", ""],
  ["convoy: nor is a standoff on top of it", "England: F Nth C A Lon-Hol; A Lon-Hol\nFrance: F Eng-Nth; F Bel S F Eng-Nth\nGermany: F Ska-Nth; F Den S F Ska-Nth", "eng ska", ""],
  ["convoy: a lost convoy attacks nobody", "England: F Nth C A Lon-Hol; A Lon-Hol\nGermany: A Hol S A Bel; A Bel S A Hol; F Hel S F Ska-Nth; F Ska-Nth\nFrance: A Pic-Bel; A Bur S A Pic-Bel", "nth lon pic bel", "nth"],
  ["convoy: and causes no standoff", "England: F Nth C A Lon-Hol; A Lon-Hol\nGermany: F Hel S F Ska-Nth; F Ska-Nth; A Bel-Hol", "nth lon", "nth"],
  ["convoy: by land when only strangers offer a boat", "France: A Pic-Bel\nEngland: F Eng C A Pic-Bel\nGermany: F Nth-Eng; F Wal S F Nth-Eng", "eng", "eng"],
  ["convoy: by sea when the boat is your own", "France: A Pic-Bel; F Eng C A Pic-Bel\nGermany: F Nth-Eng; F Wal S F Nth-Eng", "eng pic", "eng"],
  ["convoy: by sea when you ask for it", "France: A Pic-Bel via convoy\nEngland: F Eng C A Pic-Bel\nGermany: F Nth-Eng; F Wal S F Nth-Eng", "eng pic", "eng"],
  ["paradox: simple", "England: F Lon S F Wal-Eng; F Wal-Eng\nFrance: A Bre-Lon; F Eng C A Bre-Lon", "bre eng", "eng"],
  ["paradox: simple, with a second convoy", "England: F Lon S F Wal-Eng; F Wal-Eng\nFrance: A Bre-Lon; F Eng C A Bre-Lon\nItaly: F Iri C A NAf-Wal; F Mid C A NAf-Wal; A NAf-Wal", "bre eng", "eng"],
  ["paradox: the fleet under siege", "England: F Lon S F Wal-Eng; F Wal-Eng\nFrance: A Bre-Lon; F Eng C A Bre-Lon\nGermany: F Nth S F Bel-Eng; F Bel-Eng", "wal bre bel", ""],
  ["paradox: the same, and the army would win", "England: F Lon S F Wal-Eng; F Wal-Eng\nFrance: A Bre-Lon; F Eng C A Bre-Lon; F Yor S A Bre-Lon\nGermany: F Nth S F Bel-Eng; F Bel-Eng", "wal bre bel eng", ""],
  ["paradox: the landing would cut the help its own convoy needs", "England: F Nth C A Lon-Bel; A Lon-Bel; F Eng S A Lon-Bel\nFrance: F Bel S F Nth\nGermany: F Hel S F Ska-Nth; F Ska-Nth", "ska lon nth", ""],
  ["paradox: second order, no answer fits", "England: F Edi-Nth; F Lon S F Edi-Nth; F Iri-Eng; F Mid S F Iri-Eng\nFrance: A Bre-Lon; F Eng C A Bre-Lon; F Bel Holds\nRussia: A Nwy-Bel; F Nth C A Nwy-Bel", "bre nwy eng nth", "eng nth"],
];

describe("situations", () => {
  for (const [name, orders, failed, out] of CASES) it(name, () => {
    const r = run(orders);
    expect({ failed: r.failed, out: r.out }).toEqual({ failed: sorted(failed), out: sorted(out) });
  });

  it("gives the same answer whatever order countries and units are listed in", () => {
    const text = CASES.map((c) => c[1]).filter((t) => t.split("\n").length > 1);
    for (const t of text) {
      const a = run(t), b = run(t.split("\n").reverse().map((l) => { const [p, o] = l.split(":"); return `${p}:${o.split(";").reverse().join(";")}`; }).join("\n"));
      expect([b.failed, b.out, b.standoffs]).toEqual([a.failed, a.out, a.standoffs]);
    }
  });

  it("explains every result in words", () => {
    for (const c of CASES) { const r = run(c[1]); for (const o of r.outcomes) { const e = explain(o, r.outcomes.map((x) => x.unit!)); expect(e.title.length).toBeGreaterThan(3); expect(e.lines.join(" ")).not.toMatch(/undefined|NaN/); } }
    const r = run("France: A Par-Bur; A Mar S A Par-Bur\nGermany: A Bur Holds; A Mun S A Bur");
    expect(explain(r.outcomes.find((o) => o.unit!.loc === "par")!, r.outcomes.map((o) => o.unit!)).lines.join(" ")).toMatch(/strength 2.*strength 2/);
  });
});

const board = (units: string, extra: Partial<Board> = {}): Board => ({
  year: 1901, season: "spring", phase: "movement", centers: {}, dislodged: [],
  units: units.split(";").filter(Boolean).map((s) => { const [power, type, loc] = s.trim().split(" "); return { power, type, loc } as Unit; }), ...extra,
});
const O = { hold: (u: string) => ({ type: "hold" as const, unit: u }), move: (u: string, to: string) => ({ type: "move" as const, unit: u, to }), sup: (u: string, from: string, to?: string) => ({ type: "support" as const, unit: u, from, to }) };

describe("retreats", () => {
  const b = board("austria A tri; austria A bud; turkey A alb; turkey A ser; italy A vie");
  const beaten = () => resolveMovement(b, { tri: O.move("tri", "ser"), bud: O.sup("bud", "tri", "ser") }).board;
  it("offers only open neighbors: not occupied, not the attacker's home, not a standoff", () => {
    const d = beaten();
    expect(d.phase).toBe("retreats");
    expect(d.dislodged[0].options.sort()).toEqual(["bul", "gre", "rum"]);
    const s = adjudicate(board("germany A mun; germany A ruh; france A bur; italy A mar; austria A par; england F pic; england A bre").units, { mun: O.move("mun", "bur"), ruh: O.sup("ruh", "mun", "bur"), par: O.move("par", "gas"), mar: O.move("mar", "gas") });
    expect(s.standoffs).toEqual(["gas"]);
    expect(s.dislodged[0].options.sort()).toEqual(["bel"]);
  });
  it("no order means disbanded", () => {
    const r = resolveRetreats(beaten(), {});
    expect(r.board.units.some((u) => u.loc === "ser" && u.power === "turkey")).toBe(false);
    expect(r.report.outcomes[0].code).toBe("disbanded");
    expect(r.board.season).toBe("fall");
  });
  it("two units retreating to one place are both lost", () => {
    const x: Board = board("", { phase: "retreats", dislodged: [{ unit: { power: "italy", type: "A", loc: "boh" }, from: "mun", options: ["vie", "gal"] }, { unit: { power: "turkey", type: "A", loc: "bud" }, from: "ser", options: ["vie"] }] });
    const r = resolveRetreats(x, { boh: { type: "retreat", unit: "boh", to: "vie" }, bud: { type: "retreat", unit: "bud", to: "vie" } });
    expect(r.board.units).toEqual([]);
    expect(r.report.outcomes.map((o) => o.code)).toEqual(["retreat-clash", "retreat-clash"]);
  });
  it("a unit with nowhere to go is removed at once, and nobody is asked", () => {
    const r = resolveMovement(board("france A por; italy F spa/sc; italy F mid"), { spa: O.move("spa", "por"), mid: O.sup("mid", "spa", "por") });
    expect(r.board.phase).toBe("movement");
    expect(r.board.units.length).toBe(2);
  });
});

describe("centers and winter", () => {
  it("centers change hands only after Fall", () => {
    let b = newBoard();
    b = resolveMovement(b, { vie: O.move("vie", "bud"), bud: O.move("bud", "ser") }).board;
    expect(b.centers.ser).toBeUndefined();
    const r = resolveMovement(b, { ser: O.move("ser", "gre") });
    expect(r.board.centers.ser).toBeUndefined(); // passed through in Spring
    expect(r.board.centers.gre).toBe("austria");
    expect(r.report.captured).toEqual([{ center: "gre", from: undefined, to: "austria" }]);
    expect(r.board.phase).toBe("builds");
    expect(mustAct(r.board)).toEqual(["austria"]);
  });
  it("a center left empty stays owned", () => {
    let b = newBoard();
    b = resolveMovement(b, { par: O.move("par", "bur") }).board;
    b = resolveMovement(b, {}).board;
    expect(b.centers.par).toBe("france");
    expect([b.year, b.season, b.phase]).toEqual([1902, "spring", "movement"]);
  });
  const w = (p: Power, centers: string, units: string) => board(units, { season: "fall", phase: "builds", centers: Object.fromEntries(centers.split(" ").map((c) => [c, p])) });
  it("builds only in empty home centers still held", () => {
    const b = w("france", "par bre bel hol spa por", "france F bre; france A bel; france A hol");
    expect(adjustment(b, "france")).toEqual({ builds: 1, removals: 0, sites: ["par"] });
    expect(checkBuild(b, "france", { type: "build", unitType: "F", loc: "par" })).toMatch(/inland/);
    expect(checkBuild(b, "france", { type: "build", unitType: "A", loc: "bel" })).toBeTruthy();
    expect(resolveBuilds(b, { france: [{ type: "build", unitType: "A", loc: "par" }, { type: "build", unitType: "A", loc: "mar" }] }).board.units.length).toBe(4);
  });
  it("St. Petersburg fleets need a coast, and builds can be waived", () => {
    const b = w("russia", "stp mos war sev rum", "russia A rum");
    expect(checkBuild(b, "russia", { type: "build", unitType: "F", loc: "stp" })).toMatch(/coast/);
    expect(checkBuild(b, "russia", { type: "build", unitType: "F", loc: "stp/nc" })).toBeNull();
    expect(resolveBuilds(b, { russia: [{ type: "waive" }, { type: "build", unitType: "F", loc: "stp/nc" }] }).board.units.length).toBe(2);
  });
  it("civil disorder removes the farthest unit first, fleets before armies, then by name, centers last", () => {
    expect(civilDisorderRemovals(w("russia", "mos", "russia A mos; russia A lvn; russia F bar; russia A gal"), "russia", 3)).toEqual(["bar", "gal", "lvn"]);
    expect(civilDisorderRemovals(w("italy", "rom nap", "italy A apu; italy F tyn; italy A tus"), "italy", 1)).toEqual(["tyn"]);
    expect(civilDisorderRemovals(w("italy", "rom nap", "italy A apu; italy A tus"), "italy", 1)).toEqual(["apu"]);
    // a unit far away on a supply center outlasts one at home that isn't on any
    expect(civilDisorderRemovals(w("france", "par mar", "france A par; france A gas; france A mos"), "france", 1)).toEqual(["gas"]);
  });
  it("missing removals use that rule", () => {
    const r = resolveBuilds(w("france", "par", "france A par; france A gas; france F nrg"), {});
    expect(r.board.units.map((u) => u.loc)).toEqual(["par"]);
    expect(r.report.outcomes.every((o) => o.missing)).toBe(true);
  });
});

describe("winning", () => {
  const own = (n: number, p: Power, rest: Power = "turkey") => Object.fromEntries(Object.keys(newBoard().centers).concat("bel bul den gre hol nwy por rum ser spa swe tun".split(" ")).map((c, i) => [c, i < n ? p : rest]));
  it("18 centers win, 17 don't", () => {
    expect(winner(board("", { centers: own(18, "france") }), "standard")).toEqual({ reason: "solo", winners: ["france"] });
    expect(winner(board("", { centers: own(17, "france", "italy") }), "standard")).toBeNull();
  });
  it("most centers win on time, ties share", () => {
    expect(leaders(board("", { centers: own(17, "france") }), "standard", "turn-limit").winners.sort()).toEqual(["france", "turkey"]);
  });
});

describe("official games for fewer players", () => {
  it("covers every country once", () => {
    for (const v of Object.values(VARIANTS)) { expect([...v.groups.flat(), ...v.idle].sort()).toEqual([...VARIANTS.standard.groups.flat()].sort()); expect(v.groups.length).toBe(v.players); }
  });
  it("six players: Italy holds, takes support from players, gives none, and is removed when beaten", () => {
    const b = { ...newBoard("six") };
    b.units = board("italy A ven; italy A rom; austria A tri; austria A tyr; france A pie").units;
    expect(mustAct(b, "six")).not.toContain("italy");
    const held = resolveMovement(b, { rom: O.sup("rom", "ven"), pie: O.sup("pie", "ven"), tri: O.move("tri", "ven"), tyr: O.sup("tyr", "tri", "ven") }, "six");
    expect(held.report.dislodged).toEqual([]);
    const lost = resolveMovement(b, { rom: O.sup("rom", "ven"), tri: O.move("tri", "ven"), tyr: O.sup("tyr", "tri", "ven") }, "six");
    expect(lost.board.phase).toBe("movement");
    expect(lost.board.units.some((u) => u.loc === "ven" && u.power === "italy")).toBe(false);
  });
  it("two players: Italy is shut in 1914, then joins whoever wins the toss", () => {
    let b = newBoard("two");
    expect(b.year).toBe(1914);
    expect(closedProvinces(b, "two").size).toBe(6);
    b = resolveMovement(b, { mar: O.move("mar", "pie"), tri: O.move("tri", "ven") }, "two").board;
    expect(b.units.some((u) => u.loc === "pie")).toBe(false);
    b = resolveMovement(b, {}, "two", () => 0.9).board;
    expect(b.italyJoined).toBe(1);
    expect(b.year).toBe(1915);
    expect(groupsNow(b, "two")[1]).toContain("italy");
    expect(closedProvinces(b, "two").size).toBe(0);
    expect(mustAct(b, "two")).toContain("italy");
  });
  it("two players: 24 centers between your countries wins", () => {
    const c = { ...newBoard("two").centers };
    "ber mun kie ank con smy bul rum ser".split(" ").forEach((x) => { c[x] = "france"; });
    "gre bel hol den".split(" ").forEach((x) => { c[x] = "england"; });
    expect(winner({ ...newBoard("two"), centers: c }, "two")?.winners).toEqual(undefined);
    c.nwy = "russia"; c.swe = "russia"; c.por = "france"; c.spa = "france";
    expect(winner({ ...newBoard("two"), centers: c }, "two")?.winners.sort()).toEqual(["england", "france", "russia"]);
  });
});
