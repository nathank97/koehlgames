/** Plays whole games between computers and reports how they went. npm run sim -- <games> <level> <last year> [show] */
import { POWERS, type Power } from "@/lib/map/provinces";
import { adjustment, centerCount, isAlive, mustAct, newBoard, resolveBuilds, resolveMovement, resolveRetreats, winner } from "@/lib/engine/game";
import { PERSONALITIES, newMemory, remember, type Memory } from "@/lib/ai/memory";
import { decideBuilds, decideOrders, decideRetreats } from "@/lib/ai/decide";
import { holdTalks } from "@/lib/ai/council";
import { voteDraw, type View } from "@/lib/ai/talk";
import { checkOrder, unitMap } from "@/lib/engine/legal";
import { checkBuild } from "@/lib/engine/game";
import type { Report } from "@/lib/engine/types";
import type { Difficulty } from "@/lib/ai/search";

const [games, level, last, show] = [Number(process.argv[2] || 10), process.argv[3] || "mixed", Number(process.argv[4] || 1920), process.argv[5]];
const sum: Record<Power, { c: number; solo: number; out: number; top: number }> = Object.fromEntries(POWERS.map((p) => [p, { c: 0, solo: 0, out: 0, top: 0 }])) as never;
const byWho: Record<string, { n: number; c: number; solo: number }> = {};
const byLevel: Record<string, { n: number; c: number; solo: number }> = {};
const t = { orders: 0, illegal: 0, moves: 0, ownSup: 0, forSup: 0, conv: 0, convDone: 0, retreats: 0, builds: 0, deals: 0, asked: 0, broken: 0, msgs: 0, solos: 0, draws: 0, turns: 0, ms: 0, worst: 0, years: 0, captured: 0, fleetCap: 0 };
for (let g = 0; g < games; g++) {
  let b = newBoard(); const recent: Report[] = [], mem: Partial<Record<Power, Memory>> = {};
  const levels: Difficulty[] = ["easy", "normal", "hard"];
  POWERS.forEach((p, i) => { mem[p] = newMemory(p, PERSONALITIES[(i * 3 + g * 5 + (g >> 2)) % 7], level === "mixed" ? levels[(i + g) % 3] : (level as Difficulty), g * 977 + i); });
  const view = (p: Power): View => ({ me: p, board: b, variant: "standard", recent: recent.slice(-8), memory: mem[p]! });
  let end = "";
  while (!end) {
    const t0 = Date.now(), acting = mustAct(b); t.turns++;
    let rep: Report;
    if (b.phase === "movement") {
      const views = Object.fromEntries(POWERS.filter((p) => isAlive(b, p)).map((p) => [p, view(p)])) as Partial<Record<Power, View>>;
      const talk = holdTalks(views, []); for (const p of POWERS) if (views[p]) mem[p] = views[p]!.memory;
      t.msgs += talk.length; t.asked += talk.filter((x) => x.proposal).length; t.deals += talk.filter((x) => x.status === "accepted").length;
      if (show) for (const m of talk) console.log(`   ${m.from.slice(0, 3)}>${m.to.slice(0, 3)} ${m.text}${m.status ? ` [${m.proposal!.kind} ${m.status}]` : ""}`);
      const o: Record<string, never> = {}, map = unitMap(b.units);
      for (const p of acting) for (const x of decideOrders(view(p))) { t.orders++; if (!checkOrder(map, p, x).ok) t.illegal++; if (x.type === "move") t.moves++; if (x.type === "convoy") t.conv++; if (x.type === "support") { if (map[x.from].power === p) t.ownSup++; else t.forSup++; } o[x.unit] = x as never; }
      const r = resolveMovement(b, o); rep = r.report; b = r.board;
      t.convDone += rep.outcomes.filter((x) => x.code === "convoyed").length;
      for (const p of POWERS) { const was = mem[p]!.pacts.filter((x) => x.status === "broken").length; mem[p] = remember(mem[p]!, p, rep); t.broken += Math.max(0, mem[p]!.pacts.filter((x) => x.status === "broken" && x.by !== p).length - was); }
    } else if (b.phase === "retreats") {
      const o: Record<string, never> = {}; for (const p of acting) for (const x of decideRetreats(view(p))) { o[x.unit] = x as never; t.retreats++; }
      const r = resolveRetreats(b, o); rep = r.report; b = r.board;
    } else {
      const o: Partial<Record<Power, never>> = {}; for (const p of acting) { const x = decideBuilds(view(p)), a = adjustment(b, p); for (const y of x) { t.builds++; if (checkBuild(b, p, y)) t.illegal++; } if (x.length !== (a.builds || a.removals)) t.illegal++; o[p] = x as never; }
      const r = resolveBuilds(b, o); rep = r.report; b = r.board; for (const p of POWERS) mem[p] = remember(mem[p]!, p, rep);
    }
    recent.push(rep); t.captured += rep.captured.length;
    const dt = Date.now() - t0; t.ms += dt; t.worst = Math.max(t.worst, dt);
    if (show && rep.captured.length) console.log(rep.year, POWERS.map((p) => p.slice(0, 3) + centerCount(b, p)).join(" "));
    const w = winner(b, "standard");
    if (w) { end = `solo ${w.winners[0]}`; sum[w.winners[0]].solo++; t.solos++; byWho[mem[w.winners[0]]!.personality] ??= { n: 0, c: 0, solo: 0 }; byWho[mem[w.winners[0]]!.personality].solo++; }
    else if (b.year > last) end = "time";
    else if (b.phase === "movement" && b.season === "spring" && b.year >= 1908 && POWERS.filter((p) => isAlive(b, p)).every((p) => voteDraw(view(p)))) { end = "draw"; t.draws++; }
  }
  t.years += b.year - 1901;
  const c = POWERS.map((p) => centerCount(b, p)), top = Math.max(...c);
  POWERS.forEach((p, i) => { sum[p].c += c[i] / games; if (!c[i]) sum[p].out++; if (c[i] === top) sum[p].top++; const w = (byWho[mem[p]!.personality] ??= { n: 0, c: 0, solo: 0 }); w.n++; w.c += c[i]; const l = (byLevel[mem[p]!.difficulty] ??= { n: 0, c: 0, solo: 0 }); l.n++; l.c += c[i]; if (c[i] >= 18) l.solo++; });
  console.log(String(g + 1).padStart(3), b.year, end.padEnd(14), POWERS.map((p, i) => `${p.slice(0, 3)} ${String(c[i]).padStart(2)}`).join("  "));
}
console.log("\ncountry    average  top  solo  out"); for (const p of POWERS) console.log(p.padEnd(10), sum[p].c.toFixed(1).padStart(6), String(sum[p].top).padStart(5), String(sum[p].solo).padStart(5), String(sum[p].out).padStart(5));
console.log("\npersonality"); for (const [k, w] of Object.entries(byWho)) console.log(k.padEnd(12), (w.c / Math.max(1, w.n)).toFixed(1), "solo", w.solo);
console.log("\nlevel"); for (const [k, w] of Object.entries(byLevel)) console.log(k.padEnd(12), (w.c / w.n).toFixed(1), "solo", w.solo);
console.log("\n", { ...t, msPerTurn: Math.round(t.ms / t.turns) });
