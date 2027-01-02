/** Clocks, lessons, turn replays and the after-game numbers. */
import { describe, expect, test } from "vitest";
import { POWERS } from "@/lib/map/provinces";
import { DEFAULT, cleanConfig, deadline, speedText } from "@/lib/game/config";
import { LESSONS, runLesson } from "@/lib/game/lessons";
import { newBoard, resolveMovement } from "@/lib/engine/game";
import type { Order } from "@/lib/engine/types";
import { frames } from "@/components/game/marks";
import { lies, stats } from "@/components/game/Over";
import { yearly } from "@/components/game/Panels";
import { seasonIndex } from "@/lib/diplomacy/proposals";
import type { Message } from "@/lib/game/types";

const T = (s: string) => Date.parse(s), day = 1440, zone = { tz: "America/Chicago" };
describe("clocks", () => {
  test("a day is 24 hours, also when the clocks change", () => { expect(deadline(T("2027-03-13T18:00:00Z"), day, { ...zone, weekends: false })).toBe(T("2027-03-14T18:00:00Z")); });
  test("weekends don't count when they are paused", () => {
    expect(deadline(T("2027-01-08T18:00:00Z"), day, { ...zone, weekends: true })).toBe(T("2027-01-11T18:00:00Z")); // Friday noon → Monday noon
    expect(deadline(T("2027-01-09T18:00:00Z"), 60, { ...zone, weekends: true })).toBe(T("2027-01-11T07:00:00Z")); // Saturday → an hour into Monday
    expect(deadline(T("2027-01-05T18:00:00Z"), day, { ...zone, weekends: true })).toBe(T("2027-01-06T18:00:00Z"));
  });
  test("the weekend the clocks change is skipped whole", () => { expect(deadline(T("2027-03-12T18:00:00Z"), day, { ...zone, weekends: true })).toBe(T("2027-03-15T17:00:00Z")); });
  test("no clock means no deadline", () => { expect(deadline(0, 0, { ...zone, weekends: true })).toBeNull(); expect(speedText(cleanConfig({ speed: "untimed" }))).toBe("No clock"); });
  test("settings from a browser are made safe", () => {
    const c = cleanConfig({ variant: "nope", speed: "custom", talk: -5, write: 1e9, tz: "Mars/Base", takeover: 99, ai: "god", endYear: 1850, matchHours: "x" });
    expect(c.variant).toBe("standard"); expect(c.talk).toBe(0); expect(c.write).toBe(0); expect(c.tz).toBe(DEFAULT.tz); expect(c.takeover).toBe(3); expect(c.ai).toBe("normal"); expect(c.endYear).toBe(1901); expect(c.matchHours).toBe(0);
  });
});

describe("lessons", () => {
  const S: (Record<string, unknown> | null)[] = [
    { par: { type: "move", unit: "par", to: "bur" } }, { lon: { type: "move", unit: "lon", to: "nth" } }, { mun: { type: "hold", unit: "mun" } },
    { par: { type: "move", unit: "par", to: "bur" }, mar: { type: "support", unit: "mar", from: "par", to: "bur" } },
    { par: { type: "move", unit: "par", to: "bur" }, gas: { type: "support", unit: "gas", from: "par", to: "bur" }, ruh: { type: "move", unit: "ruh", to: "mun" } },
    { vie: { type: "move", unit: "vie", to: "gal" } }, { lon: { type: "move", unit: "lon", to: "nwy" }, nth: { type: "convoy", unit: "nth", from: "lon", to: "nwy" } }, { kie: { type: "move", unit: "kie", to: "den" } },
    { ser: { type: "retreat", unit: "ser", to: "gre" } }, { a: { type: "build", unitType: "A", loc: "par" }, b: { type: "build", unitType: "F", loc: "mar" } }, null,
    { bur: { type: "move", unit: "bur", to: "mun" } }, { sil: { type: "move", unit: "sil", to: "ber" }, pru: { type: "support", unit: "pru", from: "sil", to: "ber" } },
  ];
  test.each(LESSONS.map((l, i) => [l.title, i] as const))("%s can be solved, and doing nothing doesn't solve it", (_t, i) => {
    const l = LESSONS[i], s = S[i]; if (!s) { expect(l.talk).toBeTruthy(); return; }
    const win = runLesson(l, s as never); expect(l.won(win.board, win.report)).toBe(true);
    if (l.title !== "Hold your ground") { const no = runLesson(l, {}); expect(l.won(no.board, no.report)).toBe(false); }
  });
});

describe("replays and numbers", () => {
  const o: Record<string, Order> = { par: { type: "move", unit: "par", to: "bur" }, mun: { type: "move", unit: "mun", to: "bur" }, mar: { type: "support", unit: "mar", from: "par", to: "bur" }, kie: { type: "move", unit: "kie", to: "den" }, lon: { type: "move", unit: "lon", to: "nth" } };
  const r = resolveMovement(newBoard(), o);
  test("the replay starts where the turn started and ends where it ended", () => {
    const f = frames(r.report), key = (u: { power: string; type: string; loc: string }) => `${u.power}${u.type}${u.loc}`; expect(f[0].units.map(key).sort()).toEqual(newBoard().units.map(key).sort()); expect(f[f.length - 1].units.map(key).sort()).toEqual(r.board.units.map(key).sort());
    for (const x of f) expect(new Set(x.units.map((u) => u.id)).size).toBe(x.units.length);
  });
  test("counts supports, and a yearly line for every country", () => { const s = stats([{ n: 1, report: r.report }]); expect(s.france.support).toBe(1); expect(yearly([{ n: 1, report: r.report }])[0].n.russia).toBe(4); expect(Object.keys(s)).toHaveLength(POWERS.length); });
  test("a broken promise shows up after the game", () => {
    const m = { id: 1, conv: "x", from: "germany", text: "", at: 0, when: "Spring 1901", status: "accepted", proposal: { kind: "dmz", season: seasonIndex(newBoard()), provinces: ["bur"] }, answers: { france: "accepted" } } as unknown as Message;
    expect(lies([m], [{ n: 1, report: r.report }]).join(" ")).toMatch(/Burgundy/);
  });
});
