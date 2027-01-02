import type { NextRequest } from "next/server";
import { createPlayer, Refused } from "@/lib/server/auth";
import { act, createMatch, joinMatch } from "@/lib/server/actions";
import { q, SCHEMA } from "@/lib/server/db";
import { reply } from "@/lib/server/http";
import { loadGame, reconcile } from "@/lib/server/match";
import { pushKeys } from "@/lib/server/push";
import { sync } from "@/lib/server/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const ZERO = { version: 0, rev: 0, mine: "" };

/**
 * A check of the real hosting, for test versions only: the live site answers 404. It uses the test tables and removes what it made.
 *   ?run            plays a short three-person match straight on the database
 *   ?clock          starts a match with 30-second clocks and leaves it alone
 *   ?look=<id>      shows how far that match got by itself (looking doesn't move it)
 *   ?clean=<id>     removes it
 */
export async function GET(req: NextRequest) {
  if (process.env.VERCEL_ENV === "production" || SCHEMA !== "test_great_powers") return new Response("Not found", { status: 404 });
  const u = req.nextUrl.searchParams;
  return reply(async () => {
    if (u.has("run")) { const r = await play(); return r; }
    if (u.has("clock")) { const { id } = await start({ speed: "custom", first: 0.5, talk: 0.5, write: 0.5, retreat: 0.5, build: 0.5, takeover: 2, ai: "easy" }); return { id, now: new Date().toISOString() }; }
    if (u.has("look")) return look(String(u.get("look")));
    if (u.has("clean")) return { removed: await clean(String(u.get("clean"))) };
    throw new Refused("Say what to check.");
  });
}
async function start(config: Record<string, unknown>) {
  const ps = await Promise.all([1, 2, 3].map((i) => createPlayer(`Selftest ${i}`, "Selftest").then((x) => x.player))), id = await createMatch(ps[0], { name: "Selftest", config: { assign: "choose", ...config } }), g = (await loadGame(id))!;
  for (const p of ps.slice(1)) await joinMatch(p, g.code);
  for (let i = 0; i < 3; i++) { await act(ps[i], id, { type: "want", want: i }); await act(ps[i], id, { type: "ready", ready: true }); }
  await act(ps[0], id, { type: "start" }); return { id, ps };
}
async function play() {
  const t0 = Date.now(), ok: Record<string, boolean> = {}, { id, ps } = await start({ speed: "slow", ai: "normal" }), started = Date.now() - t0;
  try {
    const s = await Promise.all(ps.map((p) => sync(p, id, ZERO))), mine = s.map((x) => x.mine!.powers[0]), conv = s[0].convs!.find((c) => c.kind === "private" && c.members.includes(mine[1]))!.id;
    await act(ps[0], id, { type: "say", conv, text: "selftest-secret" });
    const see = await Promise.all(ps.map((p) => sync(p, id, ZERO)));
    ok.onlyTheTwoCanRead = [true, true, false].every((w, i) => JSON.stringify(see[i]).includes("selftest-secret") === w);
    const unit = s[0].game!.board!.units.find((x) => x.power === mine[0])!; await act(ps[0], id, { type: "draft", phaseNo: 1, orders: { [mine[0]]: [{ type: "hold", unit: unit.loc.split("/")[0] }] } });
    const spy = await Promise.all(ps.slice(1).map((p) => sync(p, id, ZERO))); ok.ordersStaySecret = spy.every((x) => !(mine[0] in (x.mine!.orders ?? {})));
    const t1 = Date.now(); await Promise.all(ps.map((p, i) => act(p, id, { type: "finalize", phaseNo: 1, orders: { [mine[i]]: [] } }))); const turn = Date.now() - t1;
    // the clock runs out twice (talks, then orders) while twelve visitors arrive at the same moment
    for (let i = 0; i < 2; i++) { await q(`update $S.games set deadline = now() - interval '1 second' where id = $1`, [id]); await Promise.all(Array.from({ length: 12 }, () => reconcile(id))); }
    const h = await q<{ phase_no: number }>(`select phase_no from $S.history where game_id = $1 order by phase_no`, [id]); ok.turnsPlayedOnce = h.length >= 2 && h.every((r, i) => Number(r.phase_no) === i + 1);
    ok.pushKeys = !!(await pushKeys());
    return { ok, allGood: Object.values(ok).every(Boolean), ms: { start: started, threePeopleEndATurn: turn, all: Date.now() - t0 }, phases: h.length };
  } finally { await clean(id); }
}
async function look(id: string) {
  const [g] = await q(`select phase_no, stage, status, deadline, updated_at, board->>'year' as year, board->>'season' as season from $S.games where id = $1 and name = 'Selftest'`, [id]); if (!g) throw new Refused("Not a selftest match.", 404);
  return { ...g, turns: Number((await q(`select count(*) as n from $S.history where game_id = $1`, [id]))[0].n), takenOver: Number((await q(`select count(*) as n from $S.seats where game_id = $1 and takeover`, [id]))[0].n), now: new Date().toISOString() };
}
/** Removes one selftest match and its three pretend players, and nothing else. */
async function clean(id: string) {
  const [g] = await q(`select id from $S.games where id = $1 and name = 'Selftest'`, [id]); if (!g) return 0;
  const who = (await q(`select player_id from $S.members where game_id = $1`, [id])).map((r) => r.player_id);
  // everything else of the match goes with it
  await q(`delete from $S.games where id = $1`, [id]); await q(`delete from $S.devices where player_id = any($1)`, [who]); await q(`delete from $S.players where id = any($1) and name like 'Selftest %'`, [who]); return 1;
}
