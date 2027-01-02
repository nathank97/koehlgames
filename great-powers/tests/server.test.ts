/**
 * Online play against a real database engine: PGlite by default, or a Postgres server when GP_TEST_PG is set
 * (that one allows truly simultaneous requests).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { useConnection, withTables, q, type Query } from "@/lib/server/db";
import { createPlayer, devices, makeLink, makeRecovery, playerByToken, redeem, revoke } from "@/lib/server/auth";
import { act, createMatch, joinMatch } from "@/lib/server/actions";
import { history, myGames, older, revealed, sweep, sync } from "@/lib/server/sync";
import { convId, loadGame, loadSeats, publicConv, reconcile } from "@/lib/server/match";
import { POWERS, type Power } from "@/lib/map/provinces";
import { mustAct } from "@/lib/engine/game";
import type { Sync } from "@/lib/game/types";
import { createECDH, randomBytes } from "node:crypto";
import { generateRequestDetails } from "web-push";
import { pushKeys } from "@/lib/server/push";

const ZERO = { version: 0, rev: 0, mine: "" };
let close = async () => {}, raw: Query;
beforeAll(async () => {
  if (process.env.GP_TEST_PG) {
    const pg = (await import("pg")).default, pool = new pg.Pool({ connectionString: process.env.GP_TEST_PG, max: 20 });
    await pool.query("drop schema if exists test_great_powers cascade");
    raw = async (t, p) => (await pool.query(t, p as unknown[])).rows; close = () => pool.end();
  } else {
    const { PGlite } = await import("@electric-sql/pglite"), db = new PGlite();
    raw = async (t, p) => (await db.query(t, p as unknown[])).rows as never; close = () => db.close();
  }
  useConnection(withTables(raw));
});
afterAll(async () => { useConnection(undefined); await close(); });

const people = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => createPlayer(`P${i}`, "Test").then((x) => x.player)));
/** A started match with n people, each having picked the country with their number. */
async function match(n: number, config: Record<string, unknown> = {}) {
  const ps = await people(n), id = await createMatch(ps[0], { name: "Test", config: { assign: "choose", speed: "slow", ai: "easy", ...config } });
  const g = (await loadGame(id))!;
  for (const p of ps.slice(1)) await joinMatch(p, g.code);
  for (let i = 0; i < n; i++) { await act(ps[i], id, { type: "want", want: i }); await act(ps[i], id, { type: "ready", ready: true }); }
  await act(ps[0], id, { type: "start" });
  return { ps, id };
}
const no = (w: () => Promise<unknown>, re?: RegExp) => expect(w()).rejects.toThrow(re);
const orders = (s: Sync, p: Power, list: unknown[]) => ({ phaseNo: s.game!.phaseNo, orders: { [p]: list } });
const late = (id: string) => q(`update $S.games set deadline = now() - interval '1 second' where id = $1`, [id]);

describe("seven people", () => {
  it("each gets a country, and nobody sees anybody else's orders or talks, the host included", async () => {
    const { ps, id } = await match(7);
    const s = await Promise.all(ps.map((p) => sync(p, id, ZERO)));
    expect(s.map((x) => x.mine!.powers[0])).toEqual([...POWERS]);
    expect(new Set(s.map((x) => x.game!.status))).toEqual(new Set(["active"]));
    await act(ps[1], id, { type: "draft", ...orders(s[1], "france", [{ type: "move", unit: "par", to: "pic" }]) });
    await act(ps[1], id, { type: "submit", ...orders(s[1], "france", [{ type: "move", unit: "par", to: "pic" }, { type: "move", unit: "bre", to: "mid" }]) });
    for (const i of [0, 2, 3, 4, 5, 6]) {
      const o = await sync(ps[i], id, ZERO), t = JSON.stringify(o);
      expect(t).not.toContain('"pic"'); expect(t).not.toContain('"mid"');
      expect(Object.keys(o.mine!.orders)).not.toContain("france");
      expect(o.game!.seats.find((x) => x.power === "france")!.submitted).toBe(true); // only that they are in
    }
    expect((await sync(ps[1], id, ZERO)).mine!.orders.france!.submitted!.length).toBe(2);
    // private talk between England and France
    const conv = convId(id, "england", "france");
    await act(ps[0], id, { type: "say", conv, text: "Secret channel deal" });
    for (const i of [2, 3, 4, 5, 6]) {
      const o = await sync(ps[i], id, ZERO);
      expect(JSON.stringify(o)).not.toContain("Secret"); expect(o.convs!.some((c) => c.id === conv)).toBe(false);
      await no(() => act(ps[i], id, { type: "say", conv, text: "hi" }), /part of that/);
      expect(await older(ps[i], id, conv, 1e9)).toEqual([]);
      await act(ps[i], id, { type: "read", conv, id: 5 });
    }
    expect((await q(`select count(*) as n from $S.reads where conv_id = $1`, [conv]))[0].n).toEqual(expect.anything());
    expect(Number((await q(`select count(*) as n from $S.reads where conv_id = $1`, [conv]))[0].n)).toBe(0);
    expect((await sync(ps[1], id, ZERO)).msgs!.some((m) => m.text === "Secret channel deal")).toBe(true);
    // public
    await act(ps[3], id, { type: "say", conv: publicConv(id), text: "Hello, Europe" });
    expect((await sync(ps[6], id, ZERO)).msgs!.some((m) => m.text === "Hello, Europe")).toBe(true);
    // a group: only its members know it exists
    const { conv: grp } = (await act(ps[0], id, { type: "group", members: ["france", "russia"], name: "Against Berlin" })) as { conv: string };
    await act(ps[5], id, { type: "say", conv: grp, text: "I am in" });
    expect((await sync(ps[1], id, ZERO)).convs!.some((c) => c.id === grp)).toBe(true);
    expect(JSON.stringify(await sync(ps[2], id, ZERO))).not.toContain("Against Berlin");
    await no(() => act(ps[2], id, { type: "say", conv: grp, text: "Hi" }));
    // somebody who isn't in the match at all
    const [out] = await people(1);
    await no(() => sync(out, id, ZERO), /not in this game/); await no(() => history(out, id, 0)); await no(() => act(out, id, { type: "say", conv: grp, text: "x" }));
    // can't speak as somebody else
    await act(ps[2], id, { type: "say", conv: publicConv(id), as: "france", text: "I am France" });
    expect((await sync(ps[2], id, ZERO)).msgs!.find((m) => m.text === "I am France")!.from).toBe("germany");
  });

  it("everybody finalizing at the same instant resolves the turn exactly once", async () => {
    const { ps, id } = await match(7), s = await sync(ps[0], id, ZERO);
    await Promise.all(ps.map((p, i) => act(p, id, { type: "finalize", phaseNo: s.game!.phaseNo, orders: { [POWERS[i]]: [] } })));
    const g = (await loadGame(id))!, h = await history(ps[0], id, 0);
    expect(g.phaseNo).toBe(2); expect(h.length).toBe(1); expect(g.board!.season).toBe("fall");
    expect(h[0].report.outcomes.length).toBe(22);
  });

  it("twenty late visitors at once resolve an overdue turn exactly once", async () => {
    const { ps, id } = await match(7, { combined: true });
    await act(ps[0], id, { type: "submit", phaseNo: 1, orders: { england: [{ type: "move", unit: "lon", to: "nth" }] } });
    await late(id);
    await Promise.all(Array.from({ length: 20 }, () => reconcile(id)));
    const h = await history(ps[0], id, 0), g = (await loadGame(id))!;
    expect(h.length).toBe(1); expect(g.phaseNo).toBe(2);
    expect(g.board!.units.some((u) => u.loc === "nth" && u.power === "england")).toBe(true);
    expect((await loadSeats(id)).map((x) => x.missed)).toEqual([0, 1, 1, 1, 1, 1, 1]);
  });
});

describe("orders", () => {
  it("refuses a write meant for a turn that has ended, other people's units, and changes to final orders", async () => {
    const { ps, id } = await match(2);
    await no(() => act(ps[0], id, { type: "draft", phaseNo: 9, orders: { england: [] } }), /turn is over/);
    await act(ps[0], id, { type: "submit", phaseNo: 1, orders: { england: [{ type: "move", unit: "par", to: "pic" }, { type: "move", unit: "lon", to: "nth" }], france: [{ type: "hold", unit: "par" }] } });
    expect((await sync(ps[0], id, ZERO)).mine!.orders).toEqual({ england: expect.objectContaining({ submitted: [{ type: "move", unit: "lon", to: "nth" }] }) });
    expect((await sync(ps[1], id, ZERO)).mine!.orders.france).toBeUndefined();
    await act(ps[0], id, { type: "finalize", phaseNo: 1, orders: { england: [{ type: "move", unit: "lon", to: "eng" }] } });
    await no(() => act(ps[0], id, { type: "draft", phaseNo: 1, orders: { england: [] } }), /final/);
    await act(ps[0], id, { type: "reopen", phaseNo: 1 });
    await act(ps[0], id, { type: "draft", phaseNo: 1, orders: { england: [] } });
    const r = (await act(ps[0], id, { type: "submit", phaseNo: 1, orders: { england: [{ type: "move", unit: "lvp", to: "nth" }] } })) as { problems: { reason: string }[] };
    expect(r.problems[0].reason).toMatch(/Armies can't enter the sea/);
  });
  it("two devices of one player share the same seat and drafts", async () => {
    const { player, token } = await createPlayer("Two", "Desk"), code = (await makeLink(player.id)).code, t2 = (await redeem(code, "Phone"))!, phone = (await playerByToken(t2))!, desk = (await playerByToken(token))!;
    expect(phone.id).toBe(desk.id); expect(phone.device).not.toBe(desk.device);
    const id = await createMatch(desk, { solo: true, power: "france", config: { ai: "easy" } });
    await act(desk, id, { type: "draft", phaseNo: 1, orders: { france: [{ type: "move", unit: "par", to: "bur" }] } });
    expect((await sync(phone, id, ZERO)).mine!.orders.france!.draft).toEqual([{ type: "move", unit: "par", to: "bur" }]);
    await Promise.all([act(desk, id, { type: "finalize", phaseNo: 1, orders: { france: [{ type: "move", unit: "par", to: "bur" }] } }), act(phone, id, { type: "finalize", phaseNo: 1, orders: { france: [{ type: "move", unit: "par", to: "bur" }] } }).catch(() => null)]);
    expect((await history(desk, id, 0)).filter((h) => h.report.year === 1901 && h.report.season === "spring" && h.report.phase === "movement").length).toBe(1);
  });
});

describe("the clock with nobody connected", () => {
  it("closes talks, then resolves, then goes on, with computers stepping in after missed turns", async () => {
    const { ps, id } = await match(2, { takeover: 2, missed: "draft" });
    await act(ps[1], id, { type: "draft", phaseNo: 1, orders: { france: [{ type: "move", unit: "mar", to: "spa" }] } });
    await late(id); await reconcile(id);
    let g = (await loadGame(id))!;
    expect([g.phaseNo, g.stage]).toEqual([1, "orders"]);
    await no(() => act(ps[0], id, { type: "say", conv: publicConv(id), text: "hello?" }), /closed/);
    expect((await sync(ps[0], id, ZERO)).mine!.canTalk).toBe(false);
    await late(id); await reconcile(id);
    g = (await loadGame(id))!;
    expect(g.board!.units.some((u) => u.loc === "spa" && u.power === "france")).toBe(true); // the saved draft counted
    const seats = async () => Object.fromEntries((await loadSeats(id)).map((s) => [s.power, s]));
    expect((await seats()).england.missed).toBe(1); expect((await seats()).france.missed).toBe(0);
    for (let i = 0; i < 12 && !(await seats()).england.takeover; i++) { await late(id); await reconcile(id); }
    expect((await seats()).england.takeover).toBe(true);
    expect((await seats()).england.player).toBe(ps[0].id); // still their seat
    g = (await loadGame(id))!;
    if (mustAct(g.board!).includes("england")) await no(() => act(ps[0], id, { type: "draft", phaseNo: g.phaseNo, orders: { england: [] } }), /computer is running/);
    await act(ps[0], id, { type: "reclaim" });
    expect((await seats()).england.takeover).toBe(false); expect((await seats()).england.missed).toBe(0);
  });
  it("the daily sweep catches a lost callback, and a long outage costs nobody extra turns", async () => {
    const { id } = await match(3, { combined: true });
    await q(`update $S.games set deadline = now() - interval '5 days' where id = $1`, [id]);
    expect(await sweep()).toBeGreaterThan(0);
    const g = (await loadGame(id))!; expect(g.phaseNo).toBe(2); expect(g.deadline!).toBeGreaterThan(Date.now() + 3600000);
  });
  it("ends on the time limit and on the last year", async () => {
    const a = await match(2, { matchHours: 5 }); await q(`update $S.games set ends_at = now() - interval '1 minute' where id = $1`, [a.id]); await reconcile(a.id);
    expect((await loadGame(a.id))!.ending).toMatchObject({ reason: "time-limit", winners: ["russia"] });
    const b = await match(2, { endYear: 1901, combined: true });
    for (let i = 0; i < 6 && (await loadGame(b.id))!.status === "active"; i++) { await late(b.id); await reconcile(b.id); }
    expect((await loadGame(b.id))!.ending!.reason).toBe("turn-limit");
  });
  it("pauses when everybody agrees, and resumes with the time that was left", async () => {
    const { ps, id } = await match(2);
    await act(ps[0], id, { type: "vote", kind: "pause:24" }); expect((await loadGame(id))!.paused).toBeNull();
    await act(ps[1], id, { type: "vote", kind: "pause:24" }); let g = (await loadGame(id))!;
    expect(g.paused).not.toBeNull(); expect(g.deadline).toBeNull();
    await no(() => act(ps[0], id, { type: "draft", phaseNo: 1, orders: {} }), /paused/);
    await q(`update $S.games set paused = json_build_object('until', 1, 'left', 3600000) where id = $1`, [id]); await reconcile(id);
    g = (await loadGame(id))!; expect(g.paused).toBeNull(); expect(Math.abs(g.deadline! - Date.now() - 3600000)).toBeLessThan(5000);
  });
  it("survives the database failing halfway: nothing is half-written and the next try works", async () => {
    const { ps, id } = await match(2, { combined: true }); await late(id);
    let n = 0; useConnection(withTables(async (t, p) => { if (/insert into \S+history/.test(t) && n++ === 0) throw Object.assign(new Error("connection lost"), { code: "08006" }); return raw(t, p); }));
    await no(() => reconcile(id), /connection lost/);
    expect((await loadGame(id))!.phaseNo).toBe(1); expect((await history(ps[0], id, 0)).length).toBe(0);
    await reconcile(id); useConnection(withTables(raw));
    expect((await loadGame(id))!.phaseNo).toBe(2); expect((await history(ps[0], id, 0)).length).toBe(1);
  });
});

describe("getting back in", () => {
  it("one-time links, recovery codes, and turning devices off", async () => {
    const { player, token } = await createPlayer("Nathan", "Desk"), id = await createMatch(player, { solo: true, config: { ai: "easy" } });
    const { code } = await makeLink(player.id), phone = (await redeem(code.toLowerCase(), "Phone"))!;
    expect(await redeem(code, "Thief")).toBeNull(); // works once
    expect((await myGames((await playerByToken(phone))!)).map((g) => g.id)).toEqual([id]);
    const old = await makeLink(player.id); await q(`update $S.links set expires_at = now() - interval '1 second'`); expect(await redeem(old.code, "Late")).toBeNull();
    const r1 = await makeRecovery(player.id), r2 = await makeRecovery(player.id);
    expect(await redeem(r1, "Old code")).toBeNull();
    const fresh = (await redeem(r2, "New laptop"))!; expect((await playerByToken(fresh))!.id).toBe(player.id);
    const me = (await playerByToken(token))!; expect((await devices(me)).length).toBe(3);
    await revoke(me, (await playerByToken(phone))!.device); expect(await playerByToken(phone)).toBeNull(); expect(await playerByToken(fresh)).not.toBeNull();
    const g = (await loadGame(id))!; expect(await redeem(g.code, "Room code is not a key")).toBeNull();
    const [stored] = await q(`select recovery from $S.players where id = $1`, [player.id]); expect(stored.recovery).toMatch(/^[0-9a-f]{64}$/); // only a fingerprint is kept
  });
  it("the host leaving the lobby passes it on; a started game doesn't need the host", async () => {
    const ps = await people(3), id = await createMatch(ps[0], { config: {} }), g = (await loadGame(id))!; await joinMatch(ps[1], g.code); await new Promise((r) => setTimeout(r, 15)); await joinMatch(ps[2], g.code);
    await act(ps[0], id, { type: "leave" }); expect((await loadGame(id))!.host).toBe(ps[1].id);
    await no(() => act(ps[2], id, { type: "start" }), /host/); await no(() => act(ps[1], id, { type: "start" }), /ready/);
    await act(ps[2], id, { type: "ready", ready: true }); await act(ps[1], id, { type: "start" });
    expect((await loadGame(id))!.status).toBe("active"); await no(() => joinMatch(ps[0], g.code), /already started/);
    expect((await myGames(ps[2]))[0].need).toBe("action");
  });
  it("a replacement needs the others' yes, and can't read what was said before", async () => {
    const { ps, id } = await match(3, { replace: true, takeover: 1, combined: true }), secret = convId(id, "france", "germany");
    await act(ps[1], id, { type: "say", conv: secret, text: "Old secret" });
    await late(id); await act(ps[0], id, { type: "submit", phaseNo: 1, orders: { england: [{ type: "hold", unit: "lon" }] } }).catch(() => null); await reconcile(id);
    const [fresh] = await people(1);
    await no(() => act(ps[0], id, { type: "vote", kind: "replace:austria" }), /hasn't missed/);
    await act(ps[0], id, { type: "reclaim" }); await act(ps[2], id, { type: "reclaim" });
    await act(ps[0], id, { type: "vote", kind: "replace:france" }); await act(ps[2], id, { type: "vote", kind: "replace:france" });
    const code = (await sync(ps[0], id, ZERO)).mine!.replaceCode!; expect(code).toHaveLength(8);
    expect((await sync(ps[1], id, ZERO)).mine!.replaceCode).toBeUndefined();
    await joinMatch(fresh, code); const s = await sync(fresh, id, ZERO);
    expect(s.mine!.powers).toEqual(["france"]); expect(JSON.stringify(s.msgs ?? [])).not.toContain("Old secret"); expect(await older(fresh, id, secret, 1e9)).toEqual([]);
    expect((await sync(ps[1], id, ZERO)).mine!.powers).toEqual([]); await no(() => joinMatch(ps[1], code));
  });
});

describe("computers", () => {
  it("answer people, keep to their own conversations, and play on through a solo game", async () => {
    const [p] = await people(1), id = await createMatch(p, { solo: true, power: "france", config: { ai: "normal" } });
    let s = await sync(p, id, ZERO);
    expect(s.mine!.powers).toEqual(["france"]); expect(s.game!.seats.filter((x) => !x.human).length).toBe(6);
    expect(s.convs!.every((c) => c.members.includes("france"))).toBe(true);
    expect((s.msgs ?? []).every((m) => s.convs!.some((c) => c.id === m.conv))).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/personality|trust|rival/);
    await act(p, id, { type: "say", conv: convId(id, "england", "france"), text: "Shall we agree to peace this year?" });
    s = await sync(p, id, { ...ZERO, rev: s.rev }); expect(s.msgs!.filter((m) => m.from === "england").length).toBe(1);
    await act(p, id, { type: "say", conv: convId(id, "france", "germany"), proposal: { kind: "dmz", provinces: ["bur"], season: 0 } });
    s = await sync(p, id, ZERO); const pr = s.msgs!.find((m) => m.from === "france" && m.proposal)!; expect(pr.status).toMatch(/accepted|declined|countered/);
    const open = s.msgs!.find((m) => m.from !== "france" && m.status === "open"); if (open) { await act(p, id, { type: "answer", id: open.id, answer: "accepted" }); expect((await sync(p, id, ZERO)).msgs!.find((m) => m.id === open.id)!.status).toBe("accepted"); }
    for (let i = 0; i < 25; i++) { const g = (await loadGame(id))!; if (g.status !== "active") break; if (!mustAct(g.board!).includes("france")) { await act(p, id, { type: "next" }); continue; } await act(p, id, { type: "finalize", phaseNo: g.phaseNo, orders: {} }); }
    const g = (await loadGame(id))!, h = await history(p, id, 0);
    expect(g.board!.year).toBeGreaterThanOrEqual(1904); expect(new Set(h.map((x) => x.report.phase)).size).toBeGreaterThan(1);
    expect(h.map((x) => x.n)).toEqual(h.map((_, i) => i + 1)); // no gaps, no repeats
  }, 60000);
  it("a country with centers but no units can go on and build again", async () => {
    const [p] = await people(1), id = await createMatch(p, { solo: true, power: "france", config: { ai: "easy" } }), g = (await loadGame(id))!;
    await no(() => act(p, id, { type: "next" }), /isn't over/);
    await q(`update $S.games set board = $2::json, version = version + 1 where id = $1`, [id, JSON.stringify({ ...g.board!, units: g.board!.units.filter((u) => u.power !== "france") })]);
    for (let i = 0; i < 6; i++) { const b = (await loadGame(id))!.board!; if (mustAct(b).includes("france")) break; await act(p, id, { type: "next" }); }
    const b = (await loadGame(id))!.board!; expect(b.phase).toBe("builds"); expect(mustAct(b)).toContain("france");
  });
  it("a draw needs every surviving country, computers included", async () => {
    const { ps, id } = await match(7); for (const p of ps.slice(0, 6)) await act(p, id, { type: "vote", kind: "draw" });
    expect((await loadGame(id))!.status).toBe("active"); expect((await sync(ps[0], id, ZERO)).game!.votes.find((v) => v.kind === "draw")!.yes.length).toBe(6);
    await act(ps[6], id, { type: "vote", kind: "draw" }); expect((await loadGame(id))!.ending).toMatchObject({ reason: "draw" }); expect((await loadGame(id))!.ending!.winners.length).toBe(7);
    const two = await match(2); for (const p of two.ps) await act(p, two.id, { type: "vote", kind: "draw" }); expect((await loadGame(two.id))!.status).toBe("active"); // computers say no in 1901
  });
  it("opens the conversations only when every person agrees", async () => {
    const { ps, id } = await match(3); await act(ps[0], id, { type: "say", conv: convId(id, "england", "france"), text: "Between us" });
    await no(() => revealed(ps[2], id)); await q(`update $S.games set ends_at = now() - interval '1 minute' where id = $1`, [id]); await reconcile(id);
    await act(ps[0], id, { type: "vote", kind: "reveal" }); await act(ps[1], id, { type: "vote", kind: "reveal" }); await no(() => revealed(ps[0], id), /agreed/);
    await act(ps[2], id, { type: "vote", kind: "reveal", value: false }); await no(() => revealed(ps[0], id));
    await act(ps[2], id, { type: "vote", kind: "reveal" }); const r = await revealed(ps[2], id); expect(r.msgs.some((m) => m.text === "Between us")).toBe(true); expect(r.convs.length).toBe(22);
    const [out] = await people(1); await no(() => revealed(out, id));
  });
  it("rematch brings everybody into one new lobby", async () => {
    const { ps, id } = await match(2, { matchHours: 1 }); await q(`update $S.games set ends_at = now() - interval '1 minute' where id = $1`, [id]); await reconcile(id);
    const a = (await act(ps[0], id, { type: "rematch" })) as { game: string }, b = (await act(ps[1], id, { type: "rematch" })) as { game: string };
    expect(b.game).toBe(a.game); expect((await loadGame(a.game))!.status).toBe("lobby");
  });
});

describe("official games for fewer players", () => {
  it("needs the exact number of people and gives each all their countries", async () => {
    const ps = await people(3), id = await createMatch(ps[0], { config: { variant: "three", assign: "choose" } }), g = (await loadGame(id))!;
    await no(() => act(ps[0], id, { type: "start" }), /exactly 3/);
    for (const p of ps.slice(1)) { await joinMatch(p, g.code); await act(p, id, { type: "ready", ready: true }); }
    const [x] = await people(1); await no(() => joinMatch(x, g.code), /full/);
    await act(ps[0], id, { type: "want", want: 0 }); await act(ps[0], id, { type: "start" });
    const s = await sync(ps[0], id, ZERO); expect(s.mine!.powers).toEqual(["england", "germany", "austria"]);
    await act(ps[0], id, { type: "submit", phaseNo: 1, orders: { england: [{ type: "move", unit: "lon", to: "nth" }], germany: [{ type: "move", unit: "kie", to: "den" }], austria: [{ type: "move", unit: "vie", to: "gal" }], france: [{ type: "hold", unit: "par" }] } });
    expect(Object.keys((await sync(ps[0], id, ZERO)).mine!.orders).sort()).toEqual(["austria", "england", "germany"]);
  });
});

describe("notifications", () => {
  it("makes its signing keys once, keeps them, and can sign and encrypt a note with them", async () => {
    const k = await pushKeys(), again = await pushKeys(); expect(again).toEqual(k); expect(await q(`select 1 from $S.settings where key = 'push'`)).toHaveLength(1);
    const phone = createECDH("prime256v1"); phone.generateKeys();
    const d = generateRequestDetails({ endpoint: "https://push.example.com/x", keys: { p256dh: phone.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") } }, "Your orders are needed", { vapidDetails: { subject: "https://koehlgames.vercel.app/great-powers", ...k } });
    expect(String((d.headers as Record<string, string>).Authorization)).toMatch(/^vapid t=/); expect(d.body!.toString()).not.toContain("orders");
  });
});

describe("offers and plans", () => {
  it("a counteroffer closes the first offer and opens the new one", async () => {
    const { ps, id } = await match(2), s = await Promise.all(ps.map((p) => sync(p, id, ZERO))), [a, b] = s.map((x) => x.mine!.powers[0]), conv = s[0].convs!.find((c) => c.kind === "private" && c.members.includes(b))!.id, season = 1901 * 2;
    await act(ps[0], id, { type: "say", conv, text: "", proposal: { kind: "peace", season } });
    const first = (await sync(ps[1], id, ZERO)).msgs!.find((m) => m.proposal && m.from === a)!; await act(ps[1], id, { type: "say", conv, text: "Rather this", replyTo: first.id, proposal: { kind: "alliance", season } }); await act(ps[1], id, { type: "answer", id: first.id, answer: "countered" });
    const now = (await sync(ps[0], id, ZERO)).msgs!.filter((m) => m.conv === conv && m.proposal); expect(now.map((m) => [m.proposal!.kind, m.status])).toEqual([["peace", "countered"], ["alliance", "open"]]);
    await no(() => act(ps[1], id, { type: "answer", id: first.id, answer: "accepted" }), /settled/);
  });
  it("a saved plan keeps its notes, and only its owner gets it", async () => {
    const { ps, id } = await match(2); await act(ps[0], id, { type: "plan-save", name: "North", marks: [{ kind: "note", from: "nth", note: "Hold this <b>always</b>" }, { kind: "note", from: "lon" }, { kind: "move", from: "lon", to: "nth" }] });
    const mine = (await sync(ps[0], id, ZERO)).mine!.plans; expect(mine[0].marks.map((m) => m.kind)).toEqual(["note", "move"]); expect(mine[0].marks[0].note).toContain("Hold this"); expect((await sync(ps[1], id, ZERO)).mine!.plans).toHaveLength(0);
  });
});
