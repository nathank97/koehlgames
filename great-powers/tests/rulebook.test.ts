/** Every numbered diagram in the supplied Sixth Edition rulebook, plus its worked examples and four sample turns. */
import { describe, expect, it } from "vitest";
import { run, sorted } from "./helpers";

// number | orders | provinces whose orders fail | units driven out
const DIAGRAMS: [string, string, string, string][] = [
  ["4 standoff in an empty province", "Germany: A Ber-Sil\nRussia: A War-Sil", "ber war", ""],
  ["4b standoff leaves a holding unit alone", "Germany: A Ber-Sil\nRussia: A War-Sil\nAustria: A Sil Holds", "ber war", ""],
  ["5 one stuck unit stops the rest", "Germany: F Kiel-Ber; A Ber-Pru\nRussia: A Pru-Holds", "kie ber", ""],
  ["6 no trading places", "Germany: F Ber-Pru; A Pru-Ber", "ber pru", ""],
  ["7 three units rotate", "England: A Hol-Bel; F Bel-Nth\nFrance: F Nth-Hol", "", ""],
  ["8 supported attack", "France: A Mar-Bur; A Gas S A Mar-Bur\nGermany: A Bur-Holds", "bur", "bur"],
  ["9 support from the sea", "Germany: A Sil-Pru; F Bal S A Sil-Pru\nRussia: A Pru-Holds", "pru", "pru"],
  ["10 supported standoff", "France: F GoL-Tyn; F Wes S F GoL-Tyn\nItaly: F Nap-Tyn; F Rom S F Nap-Tyn", "gol nap", ""],
  ["11 supported hold", "France: F GoL-Tyn; F Wes S F GoL-Tyn\nItaly: F Tyn-Holds; F Rom S F Tyn", "gol", ""],
  ["12 a beaten unit still causes a standoff elsewhere", "Austria: A Boh-Mun; A Tyr S A Boh-Mun\nGermany: A Mun-Sil; A Ber S A Mun-Sil\nRussia: A War-Sil; A Pru S A War-Sil", "mun war", "mun"],
  ["13 but not where its attacker came from", "Turkey: A Bul-Rum\nRussia: A Rum-Bul; A Ser S A Rum-Bul; A Sev-Rum", "bul", "bul"],
  ["14 not even with support", "Turkey: A Bul-Rum; F Bla S A Bul-Rum\nRussia: A Rum-Bul; A Gre S A Rum-Bul; A Ser S A Rum-Bul; A Sev-Rum", "bul", "bul"],
  ["15 support is cut", "Germany: A Pru-War; A Sil S A Pru-War\nRussia: A War-Holds; A Boh-Sil", "pru sil boh", ""],
  ["16 not by the unit under attack", "Germany: A Pru-War; A Sil S A Pru-War\nRussia: A War-Sil", "war", "war"],
  ["17 unless it drives the helper out", "Germany: F Ber-Pru; A Sil S F Ber-Pru\nRussia: A Pru-Sil; A War S A Pru-Sil; F Bal-Pru", "ber sil bal", "sil"],
  ["18 a beaten unit still cuts support", "Germany: A Ber-Holds; A Mun-Sil\nRussia: A Pru-Ber; A Sil S A Pru-Ber; A Boh-Mun; A Tyr S A Boh-Mun", "mun pru sil", "mun"],
  ["19 convoy", "England: A Lon-Nwy; F Nth C A Lon-Nwy", "", ""],
  ["20 convoy through three seas and two countries", "England: A Lon-Tun; F Eng C A Lon-Tun; F Mid C A Lon-Tun\nFrance: F Wes C English A Lon-Tun", "", ""],
  ["22 no driving out your own unit", "France: A Par-Bur; A Mar S A Par-Bur; A Bur-Holds", "par", ""],
  ["23 even when it meant to leave", "France: A Par-Bur; A Bur-Mar\nGermany: A Ruh S French A Par-Bur\nItaly: A Mar-Bur", "par bur mar", ""],
  ["24 or with your own help", "Germany: A Ruh-Bur; A Mun-Holds\nFrance: A Par S German A Ruh-Bur; A Bur-Holds", "ruh", ""],
  ["25 unexpected help doesn't change that", "Germany: A Mun-Tyr; A Ruh-Mun; A Sil-Mun\nAustria: A Tyr-Mun; A Boh S German A Sil-Mun", "mun ruh sil tyr", ""],
  // The book prints F Nth-Den without an underline, but its text says the two attacks on Denmark stand each other off.
  ["26 attacking your own unit to block another", "England: F Den-Kiel; F Nth-Den; F Hel S F Nth-Den\nRussia: A Ber-Kiel; F Ska-Den; F Bal S F Ska-Den", "den nth ber ska", ""],
  ["27 standoff with yourself, spoiled", "Austria: A Ser-Bud; A Vie-Bud\nRussia: A Gal S Austrian A Ser-Bud", "vie", ""],
  ["28 trading places by convoy", "England: A Lon-Bel; F Nth C A Lon-Bel\nFrance: A Bel-Lon; F Eng C A Bel-Lon", "", ""],
  ["29 a second route saves the convoy", "England: A Lon-Bel; F Eng C A Lon-Bel; F Nth C A Lon-Bel\nFrance: F Bre-Eng; F Iri S F Bre-Eng", "eng", "eng"],
  ["30 a convoyed army can't protect its own convoy", "France: A Tun-Nap; F Tyn C A Tun-Nap\nItaly: F Ion-Tyn; F Nap S F Ion-Tyn", "tun tyn", "tyn"],
  ["31 unless another route is open", "France: A Tun-Nap; F Tyn C A Tun-Nap; F Ion C A Tun-Nap\nItaly: F Rom-Tyn; F Nap S F Rom-Tyn", "tun rom nap", ""],
  ["32 and then it can win", "France: A Tun-Nap; F Tyn C A Tun-Nap; F Ion C A Tun-Nap; A Apu S A Tun-Nap\nItaly: F Rom-Tyn; F Nap S F Rom-Tyn", "rom nap", "nap"],
];

describe("rulebook diagrams", () => {
  for (const [name, orders, failed, out] of DIAGRAMS) it(`diagram ${name}`, () => {
    const r = run(orders);
    expect(r.failed).toBe(sorted(failed));
    expect(r.out).toBe(sorted(out));
  });

  it("diagram 21 a beaten fleet breaks the convoy; the other fleet is unharmed", () => {
    const r = run("France: A Spa-Nap; F GoL C A Spa-Nap; F Tyn C A Spa-Nap\nItaly: F Ion-Tyn; F Tun S F Ion-Tyn");
    expect(r.at("spa")).toBe("france A");
    expect(r.at("tyn")).toBe("italy F");
    expect(r.out).toBe("tyn");
    expect(r.at("gol")).toBe("france F");
  });

  it("diagram 24, continued: Germany's own support from Munich would do it", () => {
    expect(run("Germany: A Ruh-Bur; A Mun S A Ruh-Bur\nFrance: A Par S German A Ruh-Bur; A Bur-Holds").out).toBe("bur");
  });

  it("diagram 32 note: with the Italian orders swapped, Tyrrhenian is driven out and Naples moves in", () => {
    const r = run("France: A Tun-Nap; F Tyn C A Tun-Nap; F Ion C A Tun-Nap; A Apu S A Tun-Nap\nItaly: F Nap-Tyn; F Rom S F Nap-Tyn");
    expect(r.out).toBe("tyn");
    expect(r.at("tyn")).toBe("italy F");
    expect(r.at("nap")).toBe("france A");
  });

  it("page 10: support for Munich to Silesia doesn't help it go to Tyrolia, or hold", () => {
    const r = run("Germany: A Mun-Tyr; A Boh S A Mun-Sil");
    expect(r.outcomes.find((o) => o.unit!.loc === "boh")!.code).toBe("unmatched");
  });

  it("page 13: support can't be convoyed, and a convoy to the wrong place fails", () => {
    expect(run("Russia: A Rum-Arm\nTurkey: F Bla C A Rum-Ank").at("rum")).toBe("russia A");
  });

  it("page 16: an impossible order means hold, and that unit can be supported", () => {
    const r = run("France: A Bur-Edi; A Par S A Bur\nGermany: A Mun-Bur; A Ruh S A Mun-Bur");
    expect(r.out).toBe("");
    expect(r.at("bur")).toBe("france A");
  });

  it("page 18: support naming the wrong coast is no good, naming the right one is", () => {
    const go = (coast: string) => run(`France: F Mid-Spa(nc); F Por S F Mid-Spa(${coast})\nItaly: A Spa Holds`).out;
    expect(go("sc")).toBe("");
    expect(go("nc")).toBe("spa");
  });
  it("page 10: support into a split province without naming a coast counts", () => {
    expect(run("France: F Mid-Spa(nc); F Wes S F Mid-Spa\nItaly: A Spa Holds").out).toBe("spa");
  });

  it("page 19: driven out by a convoyed neighbor, a unit may retreat to where the attacker came from", () => {
    const sea = run("England: A Edi-Yor; F Nth C A Edi-Yor; A Lon S A Edi-Yor\nGermany: A Yor H");
    expect(sea.dislodged[0].options).toContain("edi");
    const land = run("England: A Edi-Yor; A Lon S A Edi-Yor\nGermany: A Yor H");
    expect(land.dislodged[0].options).not.toContain("edi");
  });
});

describe("sample game, pages 20 to 22", () => {
  it("Spring 1901", () => {
    const r = run(`Austria: A Vie-Tri; A Bud-Gal; F Tri-Alb
England: A Lvp-Yor; F Lon-Nth; F Edi-Nrg
France: A Par-Bur; A Mar-Spa; F Bre-Pic
Germany: A Ber-Kie; A Mun-Ruh; F Kie-Den
Italy: A Ven-Pie; A Rom-Ven; F Nap-Ion
Russia: A Mos-Ukr; A War-Gal; F StP(sc)-Bot; F Sev-Bla
Turkey: A Con-Bul; A Smy-Con; F Ank-Bla`);
    expect(r.failed).toBe(sorted("bud war sev ank"));
    expect(r.out).toBe("");
  });
  it("Fall 1901", () => {
    const r = run(`Austria: A Tri Holds; A Bud-Ser; F Alb-Gre
England: A Yor-Nwy; F Nth C A Yor-Nwy; F Nrg-Bar
France: A Bur-Mar; A Spa-Por; F Pic-Bel
Germany: A Kie-Hol; A Ruh-Bel; F Den Holds
Italy: A Ven Holds; A Pie-Mar; F Ion-Tun
Russia: A Ukr S F Sev-Rum; A War-Gal; F Bot-Swe; F Sev-Rum
Turkey: A Bul-Ser; A Con-Bul; F Ank-Bla`);
    expect(r.failed).toBe(sorted("bud bur pic ruh pie bul con"));
  });
  it("Spring 1902", () => {
    const r = run(`Austria: A Tri-Bud; A Vie-Bud; A Bud-Ser; F Gre Holds
England: A Nwy-StP; F Nth-Nwy; F Bar S A Nwy-StP; F Edi-Nth
France: A Bur S F Pic-Bel; A Por-Spa; F Pic-Bel; F Mar Holds
Germany: A Hol-Bel; A Ruh S A Hol-Bel; A Mun-Bur; F Den Holds; F Kie-Hol
Italy: A Ven Holds; A Pie-Mar; F Tun-Wes; F Nap-Tyn
Russia: A Ukr S F Rum; A Gal-Bud; A StP-Nwy; A Sev S F Rum; F Swe S A StP-Nwy; F Rum Holds
Turkey: A Bul-Rum; A Con-Bul; A Smy-Arm; F Bla S A Bul-Rum`);
    expect(r.failed).toBe(sorted("tri vie gal nwy stp nth edi bur pic mun pie bul con"));
    expect(r.out).toBe("");
    expect(r.at("bel")).toBe("germany A");
  });
  it("Fall 1902", () => {
    const r = run(`Austria: A Vie-Gal; A Tri-Bud; A Ser S Turkish A Bul-Rum; F Gre Holds
England: A Nwy-StP; F Bar S A Nwy-StP; F Nth-Nwy; F Edi-Nth
France: A Bur-Bel; F Pic S A Bur-Bel; A Spa S F Mar; F Mar S A Spa
Germany: A Ruh-Bur; A Mun S A Ruh-Bur; A Bel S A Ruh-Bur; F Den-Swe; F Hol S A Bel
Italy: A Ven-Pie; A Pie-Mar; F Wes-NAf; F Tyn-GoL
Russia: A StP-Nwy; F Swe S A StP-Nwy; F Rum S A Sev; A Sev S F Rum; A Gal S F Rum; A Ukr S A Sev
Turkey: A Bul-Rum; A Con-Bul; A Arm-Sev; F Bla S A Bul-Rum`);
    expect(r.failed).toBe(sorted("vie bur mar den ven pie stp swe rum sev gal arm"));
    expect(r.out).toBe(sorted("rum stp bur"));
    const opts = Object.fromEntries(r.dislodged.map((d) => [d.unit.loc, d.options]));
    expect(opts.rum).toEqual([]);
    expect(opts.stp).toContain("mos");
    expect(opts.bur).toContain("gas");
  });
});
