"use client";
/** After the war: final standings, numbers, and, if every person agrees, all the secret conversations. */
import { useEffect, useMemo, useRef, useState } from "react";
import { POWERS, POWER_INFO, PROVINCES, provOf, type Power } from "@/lib/map/provinces";
import { centerCount, seasonName } from "@/lib/engine/game";
import { describeProposal, KIND_NAMES, type Proposal } from "@/lib/diplomacy/proposals";
import { unitMap } from "@/lib/engine/legal";
import { sentence } from "@/lib/engine/text";
import type { Order, Report } from "@/lib/engine/types";
import type { Conversation, Message } from "@/lib/game/types";
import { ApiError, get } from "@/lib/client/api";
import type { GameHook, Turn } from "@/lib/client/useGame";
import type { Prefs } from "@/lib/client/api";
import { Flag } from "../map/Flag";
import { Go, Icon } from "../ui/bits";
import { CenterChart, Results, yearly } from "./Panels";

const why = { solo: "won the war outright", draw: "share a draw", "turn-limit": "lead when the last year ends", "time-limit": "lead when time runs out" };
export function stats(turns: Turn[]) {
  const s = Object.fromEntries(POWERS.map((p) => [p, { won: 0, lost: 0, support: 0, convoys: 0, beat: 0, taken: 0, peak: 0, until: 0 }])) as Record<Power, { won: number; lost: number; support: number; convoys: number; beat: number; taken: number; peak: number; until: number }>;
  for (const { report: r } of turns) {
    for (const o of r.outcomes) {
      if (r.phase === "movement" && o.order.type === "move") { const t = provOf(o.order.to), hit = r.before.some((u) => provOf(u.loc) === t && u.power !== o.power) || (r.centersBefore[t] && r.centersBefore[t] !== o.power); if (hit) { if (o.ok) s[o.power].won++; else s[o.power].lost++; } }
      if (o.code === "supported") s[o.power].support++; if (o.code === "convoyed") s[o.power].convoys++;
    }
    if (r.phase === "movement") for (const d of r.dislodged) { const by = r.before.find((u) => provOf(u.loc) === d.from); if (by) s[by.power].beat++; }
    for (const c of r.captured) s[c.to].taken++;
  }
  for (const y of yearly(turns)) for (const p of POWERS) { s[p].peak = Math.max(s[p].peak, y.n[p]); if (y.n[p]) s[p].until = y.year; }
  return s;
}

export function Over({ h, prefs, home, open, campaign, seeMap }: { h: GameHook; prefs: Prefs; home: () => void; open: (id: string) => void; campaign: () => void; seeMap: () => void }) {
  const g = h.game!, b = g.board!, e = g.ending!, { loadAll, turns } = h, [err, setErr] = useState(""), [all, setAll] = useState<{ convs: Conversation[]; msgs: Message[] } | null>(null), told = useRef(false);
  useEffect(() => { void loadAll().catch(() => {}); }, [loadAll]);
  const s = stats(turns), rank = g.seats.filter((x) => x.human || x.level).map((x) => ({ x, n: centerCount(b, x.power) })).sort((p, q) => Number(e.winners.includes(q.x.power)) - Number(e.winners.includes(p.x.power)) || q.n - p.n || s[q.x.power].until - s[p.x.power].until);
  const mine = useMemo(() => h.mine?.powers ?? [], [h.mine]), won = mine.some((p) => e.winners.includes(p)), vote = g.votes.find((v) => v.kind === "reveal"), people = g.members.length, done = vote && vote.yes.length >= people, days = g.ending && h.turns.length ? g.ending.at : 0;
  // one line for the Koehl Games stats page, once per match and device
  useEffect(() => {
    if (told.current || !mine.length || location.hostname !== "koehlgames.vercel.app") return; told.current = true;
    const k = `gp:told:${g.id}`; try { if (localStorage.getItem(k)) return; localStorage.setItem(k, "1"); } catch { return; }
    const t = document.createElement("script"); t.src = "/shared/koehl-stats.js"; t.onload = () => (window as unknown as { KoehlStats?: { match(x: unknown): void } }).KoehlStats?.match({ result: e.reason === "draw" ? "draw" : won ? "win" : "loss", rivals: people - 1, mode: g.config.solo ? "solo" : g.config.variant }); document.head.append(t);
  }, [mine, g, e, won, people]);
  return <div className="page over"><header className="top"><button className="ic" onClick={home} aria-label="Back to my games"><Icon n="back" /></button><h1>{g.name}</h1></header>
    <section className="paper verdict"><div className="flags">{e.winners.map((p) => <Flag key={p} p={p} size={54} />)}</div><h2>{e.winners.map((p) => POWER_INFO[p].name).join(", ").replace(/, ([^,]*)$/, " and $1")} {e.winners.length === 1 ? why[e.reason].replace("lead ", "leads ").replace("share", "shares") : why[e.reason].replace("won the war outright", "won the war together")}</h2><p className="quiet">{seasonName(b)}. {won ? (e.reason === "draw" ? "You share the draw." : "Well played.") : mine.length ? "Not this time." : ""}</p>
      <div className="row"><Go className="btn" run={() => h.act<{ game: string }>({ type: "rematch" }).then((r) => open(r.game), (x: ApiError) => setErr(x.message))}>Rematch</Go><Go className="btn ghost" run={() => h.act<{ game: string }>({ type: "rematch", shuffle: true }).then((r) => open(r.game), (x: ApiError) => setErr(x.message))}>Rematch, new countries</Go><button className="btn ghost" onClick={campaign}><Icon n="play" size={16} />Watch the campaign</button><button className="btn ghost" onClick={seeMap}><Icon n="eye" size={16} />See the map</button></div>{g.next && !g.config.solo && <p>A rematch is waiting. Tap Rematch to join it.</p>}{err && <p className="bad">{err}</p>}</section>
    <section className="paper"><h2>Final standing</h2><div className="scroll"><table className="final"><thead><tr><th>Country</th><th>Centers</th><th>Best</th><th>Lasted until</th><th>Attacks won</th><th>Attacks lost</th><th>Supports</th><th>Convoys</th><th>Drove out</th><th>Centers taken</th><th>Messages</th></tr></thead><tbody>{rank.map(({ x, n }) => { const q = s[x.power]; return <tr key={x.power}><th scope="row"><span><Flag p={x.power} /><span><b>{POWER_INFO[x.power].name}</b><i>{x.human ? x.name : x.personality ?? "Computer"}</i></span></span></th><td><b>{n}</b></td><td>{q.peak || n}</td><td>{n ? "The end" : q.until}</td><td>{q.won}</td><td>{q.lost}</td><td>{q.support}</td><td>{q.convoys}</td><td>{q.beat}</td><td>{q.taken}</td><td>{g.messagesSent?.[x.power] ?? 0}</td></tr>; })}</tbody></table></div><CenterChart turns={h.turns} cb={prefs.colorblind} />{days > 0 && <p className="quiet">{h.turns.length} phases played. Finished {new Date(days).toLocaleDateString([], { month: "long", day: "numeric" })}.</p>}</section>
    <section className="paper"><h2>Open the secret conversations?</h2>{all ? <Reveal all={all} turns={h.turns} /> : done ? <><p>Everybody agreed.</p><Go className="btn" run={() => get<{ convs: Conversation[]; msgs: Message[] }>(`/api/games/${g.id}?get=reveal`).then(setAll, (x: ApiError) => setErr(x.message))}>Read them</Go></>
      : <><p>If every person who played says yes, you can all read every private message and see who promised what to whom. One no, or no answer, keeps them closed. The host can&apos;t overrule that.</p><p className="quiet">{vote?.yes.length ? `${vote.yes.join(", ")} said yes` : "Nobody has said yes"} ({vote?.yes.length ?? 0} of {people}).</p><div className="row">{h.mine?.votes.reveal ? <Go className="btn ghost" run={() => h.act({ type: "vote", kind: "reveal", value: false })}>Take back my yes</Go> : <Go className="btn" run={() => h.act({ type: "vote", kind: "reveal" })}>Yes, open them</Go>}</div></>}</section>
    <div className="row"><button className="btn ghost" onClick={home}>My games</button><a className="btn ghost" href="/">Koehl Games</a></div>
  </div>;
}

/** Everything that was said, season by season, next to what was actually ordered. */
function Reveal({ all, turns }: { all: { convs: Conversation[]; msgs: Message[] }; turns: Turn[] }) {
  const seasons = [...new Set(all.msgs.map((m) => m.when))], [at, setAt] = useState(seasons[0] ?? ""), [who, setWho] = useState<Power | "">(""), conv = Object.fromEntries(all.convs.map((c) => [c.id, c])), rep = turns.find((t) => t.report.phase === "movement" && seasonName(t.report) === at)?.report;
  const list = all.msgs.filter((m) => m.when === at && (!who || m.from === who || conv[m.conv]?.members.includes(who)) && conv[m.conv]?.kind !== "public"), broken = useMemo(() => turns.length ? lies(all.msgs, turns) : [], [all, turns]);
  return <div className="reveal">{broken.length > 0 && <details open><summary>Broken promises ({broken.length})</summary><ul>{broken.slice(0, 60).map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
    <div className="row"><select aria-label="Season" value={at} onChange={(e) => setAt(e.target.value)}>{seasons.map((x) => <option key={x}>{x}</option>)}</select><select aria-label="Country" value={who} onChange={(e) => setWho(e.target.value as Power)}><option value="">Everybody</option>{POWERS.map((p) => <option key={p} value={p}>{POWER_INFO[p].name}</option>)}</select></div>
    <div className="log">{list.length ? list.map((m) => { const c = conv[m.conv], to = c.members.filter((x) => x !== m.from); return <article key={m.id} style={{ "--c": m.from ? POWER_INFO[m.from].color : "#777" } as React.CSSProperties}><h4>{m.from && <Flag p={m.from} size={16} />}{m.from && POWER_INFO[m.from].name} to {to.map((x) => POWER_INFO[x].name).join(", ")}</h4><p>{m.text}</p>{m.proposal && <p className="quiet">{KIND_NAMES[m.proposal.kind]}: {describeProposal(m.proposal, m.from!, rep?.before ?? [])} <b>{{ open: "No answer", accepted: "Agreed", declined: "Turned down", countered: "Countered", expired: "No answer" }[m.status ?? "open"]}.</b></p>}</article>; }) : <p className="empty">Nobody spoke in private.</p>}</div>{rep && <details><summary>What was ordered in {at}</summary><Results r={rep} /></details>}</div>;
}
/** Compares accepted deals with the orders that followed. */
export function lies(msgs: Message[], turns: Turn[]): string[] {
  const out: string[] = [], reps = turns.filter((t) => t.report.phase === "movement").map((t) => t.report), idx = (r: Report) => r.year * 2 + (r.season === "fall" ? 1 : 0), same = (a: Order, x?: Order) => !!x && a.type === x.type && ("to" in a && a.to ? provOf(a.to) : "") === ("to" in x && x.to ? provOf(x.to) : "") && ("from" in a ? a.from : "") === ("from" in x ? x.from : "");
  const hit = (r: Report, a: Power, t: Power) => r.outcomes.find((o) => o.power === a && "to" in o.order && o.order.to && o.order.type !== "convoy" && (r.centersBefore[provOf(o.order.to)] === t || r.before.some((u) => u.power === t && provOf(u.loc) === provOf((o.order as { to: string }).to))));
  for (const m of msgs) {
    if (!m.proposal || !m.from || m.status !== "accepted") continue; const p: Proposal = m.proposal, others = Object.keys(m.answers ?? {}) as Power[], r = reps.find((x) => idx(x) === p.season); if (!r) continue;
    for (const o of p.orders ?? []) { const got = r.outcomes.find((x) => x.unit && provOf(x.unit.loc) === o.order.unit)?.order as Order | undefined; if (!same(o.order, got)) { const map = unitMap(r.before); out.push(`${seasonName(r)}: ${POWER_INFO[o.power].name} agreed to "${sentence(o.order, map)}", but ordered ${got ? `"${sentence(got, map)}"` : "nothing"}.`); } }
    if (p.kind === "dmz") for (const a of [m.from, ...others]) for (const x of p.provinces ?? []) if (r.outcomes.some((o) => o.power === a && o.order.type === "move" && provOf(o.order.to) === x)) out.push(`${seasonName(r)}: ${POWER_INFO[a].name} agreed to stay out of ${PROVINCES[x].name}, and moved there.`);
    if (["peace", "alliance", "ceasefire"].includes(p.kind)) for (const q of others.length ? others : []) for (const [a, t] of [[m.from, q], [q, m.from]] as const) { const bad = reps.find((x) => idx(x) >= p.season && idx(x) < p.season + 4 && hit(x, a, t)); if (bad) { out.push(`${seasonName(r)}: ${POWER_INFO[a].name} agreed to peace with ${POWER_INFO[t].name}, and attacked in ${seasonName(bad)}.`); break; } }
  }
  return [...new Set(out)];
}
