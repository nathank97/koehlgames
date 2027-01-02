import { describe, expect, it } from "vitest";
import { CENTERS, POWERS, PROVINCES, PROVINCE_IDS, SEAS, coastOf, homeCenters, provOf, touching } from "@/lib/map/provinces";
import geo from "@/lib/map/geometry.json";
import { newBoard } from "@/lib/engine/game";

const fleetFrom = (loc: string) => PROVINCES[provOf(loc)].fleet[coastOf(loc) ?? ""];
describe("map", () => {
  it("has 75 provinces: 56 land, 19 sea, 14 of them inland, 34 centers, 12 neutral", () => {
    expect(PROVINCE_IDS.length).toBe(75);
    expect(SEAS.length).toBe(19);
    expect(PROVINCE_IDS.length - SEAS.length).toBe(56);
    expect(PROVINCE_IDS.filter((p) => PROVINCES[p].type === "inland").length).toBe(14);
    expect(CENTERS.length).toBe(34);
    expect(CENTERS.filter((c) => !PROVINCES[c].country).length).toBe(12);
    expect(new Set(PROVINCE_IDS.map((p) => PROVINCES[p].abbr.toLowerCase())).size).toBe(75);
  });
  it("starts with 22 units on 22 home centers", () => {
    const b = newBoard();
    expect(b.units.length).toBe(22);
    expect(Object.keys(b.centers).length).toBe(22);
    for (const p of POWERS) { const n = p === "russia" ? 4 : 3; expect(homeCenters(p).length).toBe(n); expect(b.units.filter((u) => u.power === p).length).toBe(n); }
    for (const u of b.units) expect(b.centers[provOf(u.loc)]).toBe(u.power);
    expect(b.units.find((u) => u.loc.startsWith("stp"))!.loc).toBe("stp/sc");
  });
  it("connects both ways, only to real places, and only to places that type can enter", () => {
    for (const p of PROVINCE_IDS) {
      const P = PROVINCES[p];
      for (const q of P.army) { expect(PROVINCES[q].army).toContain(p); expect(PROVINCES[q].type).not.toBe("sea"); }
      if (P.type === "sea") expect(P.army).toEqual([]);
      if (P.type === "inland") expect(P.fleet).toEqual({});
      for (const [c, list] of Object.entries(P.fleet)) {
        expect(list.length).toBeGreaterThan(0);
        expect(new Set(list).size).toBe(list.length);
        for (const q of list) { expect(PROVINCES[provOf(q)].type).not.toBe("inland"); expect(!!PROVINCES[provOf(q)].coasts).toBe(q.length > 3); expect(fleetFrom(q)).toContain(p + (c ? "/" + c : "")); }
      }
    }
  });
  it("split coasts", () => {
    expect(PROVINCES.spa.fleet.nc.sort()).toEqual(["gas", "mid", "por"]);
    expect(PROVINCES.spa.fleet.sc.sort()).toEqual(["gol", "mar", "mid", "por", "wes"]);
    expect(PROVINCES.stp.fleet.nc.sort()).toEqual(["bar", "nwy"]);
    expect(PROVINCES.stp.fleet.sc.sort()).toEqual(["bot", "fin", "lvn"]);
    expect(PROVINCES.bul.fleet.ec.sort()).toEqual(["bla", "con", "rum"]);
    expect(PROVINCES.bul.fleet.sc.sort()).toEqual(["aeg", "con", "gre"]);
  });
  it("canals, straits and false neighbors", () => {
    expect(fleetFrom("kie")).toEqual(expect.arrayContaining(["hel", "bal", "hol", "ber", "den"]));
    expect(fleetFrom("con")).toEqual(expect.arrayContaining(["bla", "aeg", "bul/ec", "bul/sc", "ank", "smy"]));
    expect(PROVINCES.den.army.sort()).toEqual(["kie", "swe"]);
    expect(fleetFrom("den")).toEqual(expect.arrayContaining(["ska", "bal", "nth", "hel", "swe", "kie"]));
    expect(fleetFrom("bal")).not.toContain("ska");
    expect(fleetFrom("den")).not.toContain("ber");
    expect(fleetFrom("rom")).not.toContain("ven");
    expect(fleetFrom("rom")).not.toContain("apu");
    expect(fleetFrom("ank")).not.toContain("smy");
    expect(fleetFrom("aeg")).not.toContain("bla");
    expect(fleetFrom("eng").sort()).toEqual(["bel", "bre", "iri", "lon", "mid", "nth", "pic", "wal"]); // rulebook diagram 2
    expect(PROVINCES.par.army.sort()).toEqual(["bre", "bur", "gas", "pic"]); // diagram 1
  });
  it("has 206 borders in all, and no connection to Switzerland", () => {
    expect(PROVINCE_IDS.reduce((n, p) => n + touching(p).length, 0) / 2).toBe(206);
    expect(PROVINCES.swi).toBeUndefined();
  });
  it("draws every province, with a spot for its piece, its name and its star", () => {
    const at = geo.at as Record<string, { u: number[]; l: number[]; c?: number[]; coast?: Record<string, number[]> }>;
    for (const p of PROVINCE_IDS) {
      const shape = (geo.land as Record<string, string>)[p] ?? (geo.sea as Record<string, string>)[p];
      expect(shape?.length, p).toBeGreaterThan(20);
      expect(at[p].u.length + at[p].l.length).toBe(4);
      expect(!!at[p].c, p).toBe(PROVINCES[p].center);
      expect(Object.keys(at[p].coast ?? {}).sort()).toEqual([...(PROVINCES[p].coasts ?? [])].sort());
    }
  });
});
