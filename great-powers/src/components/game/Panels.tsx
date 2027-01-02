"use client";
/** Countries, history with charts, and match settings. */
import { useEffect, useMemo, useState } from "react";
import { CENTERS, POWERS, POWER_INFO, PROVINCES, provOf, type Power } from "@/lib/map/provinces";
import { adjustment, centerCount, seasonName } from "@/lib/engine/game";
import { explain, notation, placeName } from "@/lib/engine/text";
import { unitMap } from "@/lib/engine/legal";
import type { Report } from "@/lib/engine/types";
import { VARIANTS } from "@/lib/engine/variants";
import { speedText } from "@/lib/game/config";
import { canPush, turnOffPush, turnOnPush, type Prefs, store, type ApiError } from "@/lib/client/api";
import type { GameHook, Turn } from "@/lib/client/useGame";
import { Flag } from "../map/Flag";
import { colorOf } from "../map/GameMap";
import { Copy, Go, Icon, Seg, Toggle } from "../ui/bits";

export function Countries({ h, talk, focus }: { h: GameHook; talk: (p: Power) => void; focus: (l: string[]) => void }) {
  const g = h.game!, b = g.board!, v = g.config.variant, [err, setErr] = useState("");
  const rows = g.seats.map((s) => ({ s, n: centerCount(b, s.power), a: b.units.filter((u) => u.power === s.power && u.type === "A").length, f: b.units.filter((u) => u.power === s.power && u.type === "F").length, d: adjustment(b, s.power, v) })).sort((x, y) => y.n - x.n || POWERS.indexOf(x.s.power) - POWERS.indexOf(y.s.power));
  const target = VARIANTS[v].target, free = CENTERS.filter((c) => !b.centers[c]).length, draw = g.votes.find((x) => x.kind === "draw");
  const vote = (body: Record<string, unknown>) => h.act({ type: "vote", ...body }).then(() => setErr(""), (e: ApiError) => setErr(e.message)), alive = g.seats.some((s) => s.me && (centerCount(b, s.power) || b.units.some((u) => u.power === s.power)));
  return <div className="countries">
    <table><thead><tr><th>Country</th><th title="Supply centers">Centers</th><th>Armies</th><th>Fleets</th><th title="Builds or removals this winter">+/−</th></tr></thead><tbody>
      {rows.map(({ s, n, a, f, d }) => <tr key={s.power} className={!n && !a && !f ? "gone" : ""}><th scope="row"><button onClick={() => focus(b.units.filter((u) => u.power === s.power).map((u) => u.loc))}><Flag p={s.power} size={26} /><span><b>{POWER_INFO[s.power].name}</b><i>{s.me ? "You" : s.human ? `${s.name}${s.takeover ? ", computer standing in" : ""}` : s.level ? `Computer, ${s.level}` : "Nobody"}{g.status === "active" && s.acting && s.human && !s.takeover ? (s.final ? ", final" : s.submitted ? ", handed in" : "") : ""}{s.personality ? `, ${s.personality}` : ""}</i></span></button></th><td><b>{n}</b></td><td>{a}</td><td>{f}</td><td>{b.phase === "builds" ? (d.builds ? `+${d.builds}` : d.removals ? `−${d.removals}` : "") : ""}</td></tr>)}
    </tbody></table>
    <p className="quiet">{target} centers win{VARIANTS[v].countBy === "player" ? ", counted per player" : ""}. {free ? `${free} still unclaimed.` : ""}</p>
    <div className="picks">{g.seats.filter((s) => !s.me && (s.human || s.level)).map((s) => <button key={s.power} onClick={() => talk(s.power)}><Icon n="chat" size={15} />{POWER_INFO[s.power].name}</button>)}</div>
    {g.status === "active" && alive && <section className="votes"><h3>Draw</h3><p className="quiet">Every surviving country has to agree, computers too. Votes are cleared after each turn.</p>{draw && <p>In favor: {draw.yes.join(", ") || "nobody"} ({draw.yes.length} of {draw.need})</p>}
      <div className="row">{h.mine?.votes.draw ? <Go className="btn ghost" run={() => vote({ kind: "draw", value: false })}>Withdraw my vote</Go> : <Go className="btn ghost" run={() => vote({ kind: "draw" })}>Vote for a draw</Go>}</div></section>}
    {g.status === "active" && !g.config.solo && <section className="votes"><h3>Pause</h3>{g.paused ? <><p>Paused until {new Date(g.paused.until ?? 0).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric" })}.</p><Go className="btn ghost" run={() => vote({ kind: "resume" })}>{h.mine?.votes.resume ? "You voted to resume" : "Vote to resume now"}</Go></>
      : <><p className="quiet">The clock stops if every surviving player agrees.</p><div className="row">{[[24, "1 day"], [72, "3 days"], [168, "1 week"], [336, "2 weeks"]].map(([x, l]) => { const k = `pause:${x}`, t = g.votes.find((q) => q.kind === k); return <Go key={k} className={`btn ghost small ${h.mine?.votes[k] ? "on" : ""}`} run={() => vote({ kind: k, value: !h.mine?.votes[k] })}>{l}{t?.yes.length ? ` (${t.yes.length}/${t.need})` : ""}</Go>; })}</div></>}</section>}
    {g.config.replace && g.seats.some((s) => s.human && !s.me && ((s.missed ?? 0) > 0 || s.takeover)) && <section className="votes"><h3>Missing players</h3>{g.seats.filter((s) => s.human && !s.me && ((s.missed ?? 0) > 0 || s.takeover)).map((s) => <p key={s.power}>{s.name} ({POWER_INFO[s.power].name}) missed {s.missed} turn{s.missed === 1 ? "" : "s"}. <Go className="btn ghost small" run={() => vote({ kind: `replace:${s.power}` })}>Vote to replace</Go></p>)}{h.mine?.replaceCode && <p>Seat code for the new player: <b className="code">{h.mine.replaceCode}</b> <Copy text={h.mine.replaceCode}>Copy</Copy></p>}</section>}
    {err && <p className="bad">{err}</p>}
  </div>;
}

/** Centers held after each year, from the finished turns. */
export function yearly(turns: Turn[]): { year: number; n: Record<Power, number> }[] {
  const out: { year: number; n: Record<Power, number> }[] = [], count = (c: Record<string, Power>) => Object.fromEntries(POWERS.map((p) => [p, Object.values(c).filter((x) => x === p).length])) as Record<Power, number>;
  for (const { report: r } of turns) { if (!out.length) out.push({ year: r.year - 1, n: count(r.centersBefore) }); if (r.season === "fall") { const y = { year: r.year, n: count(r.centersAfter) }; if (out[out.length - 1].year === r.year) out[out.length - 1] = y; else out.push(y); } }
  return out;
}
/** How many countries share each number of centers. */
const tally = (n: Record<Power, number>) => POWERS.reduce<Record<number, number>>((m, p) => (n[p] ? { ...m, [n[p]]: (m[n[p]] ?? 0) + 1 } : m), {});
export function CenterChart({ turns, cb }: { turns: Turn[]; cb: boolean }) {
  const d = useMemo(() => yearly(turns), [turns]), [at, setAt] = useState<number | null>(null); if (d.length < 2) return <p className="quiet">The chart starts after the first year.</p>;
  const W = 320, H = 170, L = 22, R = 12 + 17.5 * Math.max(1, ...Object.values(tally(d[d.length - 1].n))), B = 20, max = Math.max(8, ...d.flatMap((y) => Object.values(y.n))), x = (i: number) => L + (i * (W - L - R)) / (d.length - 1), y = (n: number) => 8 + (1 - n / max) * (H - B - 8), sel = at ?? d.length - 1, here = POWERS.map((p) => ({ p, n: d[sel].n[p] })).filter((q) => q.n || d.some((z) => z.n[q.p])).sort((a, b) => b.n - a.n);
  const step = Math.max(1, Math.ceil(d.length / 7));
  // one label for every height at the right edge, so tied countries share it
  const fin = d[d.length - 1].n, ends = [...new Set(POWERS.map((p) => fin[p]))].filter(Boolean).sort((a, b) => b - a).map((n) => ({ n, y: y(n), who: POWERS.filter((p) => fin[p] === n).map((p) => POWER_INFO[p].name.slice(0, 3)) })); ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 9) e.y = ends[i - 1].y + 9; });
  return <figure className="chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Supply centers held by each country, year by year" onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(d.length - 1, Math.round((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / (d.length - 1)))))); }} onPointerLeave={() => setAt(null)}>
    {[0, 6, 12, 18].filter((n) => n <= max).map((n) => <g key={n}><path d={`M${L} ${y(n)}H${W - R}`} stroke={n === 18 ? "#8a2f1d" : "#000"} strokeOpacity={n === 18 ? 0.7 : 0.14} strokeDasharray={n === 18 ? "4 3" : undefined} /><text x={L - 5} y={y(n) + 3} textAnchor="end">{n}</text></g>)}
    {d.map((q, i) => (i % step === 0 || i === d.length - 1) && (i === d.length - 1 || d.length - 1 - i >= step * 0.6) ? <text key={q.year} x={x(i)} y={H - 5} textAnchor="middle">{i === 0 ? "Start" : q.year}</text> : null)}
    {at !== null && <path d={`M${x(sel)} 8V${H - B}`} stroke="#000" strokeOpacity=".3" />}
    {POWERS.map((p) => <g key={p}><path d={d.map((q, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(q.n[p]).toFixed(1)}`).join("")} fill="none" stroke="#1a1208" strokeWidth="3.4" strokeLinejoin="round" opacity=".55" /><path d={d.map((q, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(q.n[p]).toFixed(1)}`).join("")} fill="none" stroke={colorOf(p, cb)} strokeWidth="2.1" strokeLinejoin="round" />{at !== null && <circle cx={x(sel)} cy={y(d[sel].n[p])} r="3" fill={colorOf(p, cb)} stroke="#1a1208" />}</g>)}
    {ends.map((e) => <text key={e.n} x={W - R + 4} y={e.y + 3} className="end">{e.who.join(" ")}</text>)}
  </svg><figcaption>{at === null || sel === 0 ? (sel === 0 ? "Start" : d[sel].year) : d[sel].year}: {here.map((q) => `${POWER_INFO[q.p].name} ${q.n}`).join(", ")}</figcaption></figure>;
}

export function History({ h, prefs, watch, campaign }: { h: GameHook; prefs: Prefs; watch: (t: Turn) => void; campaign: () => void }) {
  const { loadAll } = h; useEffect(() => { void loadAll().catch(() => {}); }, [loadAll]);
  const turns = h.turns, [open, setOpen] = useState<number | null>(null);
  if (!turns.length) return <p className="empty">Nothing has happened yet. Every finished turn will be kept here.</p>;
  const out = turns.flatMap((t) => t.report.eliminated.map((p) => `${POWER_INFO[p].name} fell in ${t.report.year}.`));
  return <div className="history"><CenterChart turns={turns} cb={prefs.colorblind} />{out.length > 0 && <p className="quiet">{out.join(" ")}</p>}
    <button className="btn ghost wide" onClick={campaign}><Icon n="play" size={16} />Watch the whole campaign</button>
    <ol className="turns">{[...turns].reverse().map((t) => <li key={t.n}><div><button className="tname" aria-expanded={open === t.n} onClick={() => setOpen(open === t.n ? null : t.n)}><b>{turnName(t.report)}</b><span>{turnLine(t.report)}</span></button><button className="ic" onClick={() => watch(t)} aria-label={`Watch ${turnName(t.report)}`}><Icon n="play" size={17} /></button></div>{open === t.n && <Results r={t.report} />}</li>)}</ol></div>;
}
export const turnName = (r: Report) => `${seasonName({ year: r.year, season: r.season, phase: r.phase })}${r.phase === "retreats" ? " retreats" : ""}`;
function turnLine(r: Report): string { const bits: string[] = []; if (r.captured.length) bits.push(`${r.captured.length} center${r.captured.length > 1 ? "s" : ""} taken`); if (r.phase === "movement" && r.dislodged.length) bits.push(`${r.dislodged.length} driven out`); if (r.phase === "builds") bits.push(`${r.outcomes.filter((o) => o.code === "built").length} built, ${r.outcomes.filter((o) => o.code === "removed").length} removed`); if (!bits.length) bits.push(`${r.outcomes.filter((o) => o.code === "moved").length || r.outcomes.length} ${r.phase === "movement" ? "moves" : "orders"}`); return bits.join(", "); }

/** Every order of a turn with its reason. */
export function Results({ r, only }: { r: Report; only?: string }) {
  const map = unitMap(r.before), [open, setOpen] = useState<string | null>(only ?? null);
  if (r.phase !== "movement") for (const d of r.dislodged) map[provOf(d.unit.loc)] = d.unit;
  return <div className="results">{POWERS.map((p) => { const list = r.outcomes.filter((o) => o.power === p && (!only || (o.unit && provOf(o.unit.loc) === only))); if (!list.length) return null;
    return <section key={p}><h4><Flag p={p} size={18} />{POWER_INFO[p].name}</h4><ul>{list.map((o, i) => { const k = `${p}${i}`, e = explain(o, [...r.before, ...r.dislodged.map((d) => d.unit)]), isOpen = open === k || !!only; return <li key={k} className={o.ok ? "ok" : "no"}><button aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : k)}><span>{notation(o.order, map)}{o.missing && r.phase === "movement" ? " (no order)" : ""}</span><i>{o.dislodgedFrom ? "driven out" : o.ok ? "" : { bounced: "standoff", blocked: "failed", cut: "cut", unmatched: "not used", illegal: "not possible", "no-convoy": "no convoy", "convoy-failed": "convoy failed", "own-unit": "failed", "idle-convoy": "not used", disbanded: "disbanded", "retreat-clash": "both lost", dislodged: "driven out" }[o.code as string] ?? "failed"}</i></button>{isOpen && <div className="why"><b>{e.title}</b>{e.lines.map((l, j) => <p key={j}>{l}</p>)}</div>}</li>; })}</ul></section>; })}
    {!only && r.captured.length > 0 && <p className="quiet">{r.captured.map((c) => `${POWER_INFO[c.to].name} took ${placeName(c.center)}${c.from ? ` from ${POWER_INFO[c.from].name}` : ""}.`).join(" ")}</p>}</div>;
}

export function Settings({ h, prefs, set }: { h?: GameHook; prefs: Prefs; set: (p: Partial<Prefs>) => void }) {
  const [push, setPush] = useState(false), [msg, setMsg] = useState(""), g = h?.game; useEffect(() => { setPush(store.get("push", false)); }, []);
  const n = prefs.notify, hours = Array.from({ length: 24 }, (_, i) => [i, new Date(2000, 0, 1, i).toLocaleTimeString([], { hour: "numeric" })] as const), note = (x: Partial<Prefs["notify"]>) => set({ notify: { ...n, ...x, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } });
  return <div className="settings">
    {g && <section><h3>This match</h3><dl><dt>Name</dt><dd>{g.name}</dd><dt>Countries</dt><dd>{VARIANTS[g.config.variant].name}</dd><dt>Clock</dt><dd>{speedText(g.config)}{g.config.weekends ? ", weekends off" : ""}</dd><dt>Talking</dt><dd>{g.config.solo ? "Until you end the turn" : g.config.talkAlways ? "At any time (house rule)" : g.config.combined ? "While orders are written (house rule)" : "Only before orders are written"}</dd><dt>Ends</dt><dd>{VARIANTS[g.config.variant].target} centers{g.config.endYear ? `, or after Fall ${g.config.endYear}` : ""}{g.endsAt ? `, or ${new Date(g.endsAt).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</dd>{!g.config.solo && <><dt>Missed turns</dt><dd>{g.config.missed === "draft" ? "Your saved draft is used." : "Units hold."} {g.config.takeover ? `A computer steps in after ${g.config.takeover}.` : ""}</dd></>}</dl>
      {!g.config.solo && <Toggle on={!n.mutedGames.includes(g.id)} set={(v) => note({ mutedGames: v ? n.mutedGames.filter((x) => x !== g.id) : [...n.mutedGames, g.id] })}>Notify me about this match</Toggle>}</section>}
    <section><h3>Map</h3><div className="field"><span>Province names</span><Seg label="Province names" value={prefs.labels} set={(labels) => set({ labels })} options={[["abbr", "Short"], ["name", "Full"], ["none", "Off"]]} /></div>
      <Toggle on={prefs.arrows} set={(arrows) => set({ arrows })}>Order arrows</Toggle><Toggle on={prefs.units} set={(units) => set({ units })}>Units</Toggle><Toggle on={prefs.stars} set={(stars) => set({ stars })}>Supply centers</Toggle><Toggle on={prefs.political} set={(political) => set({ political })} hint="Colors by who owns it now. Off shows the 1901 borders.">Show who owns what</Toggle><Toggle on={prefs.terrain} set={(terrain) => set({ terrain })}>Mountains, woods and rivers</Toggle><Toggle on={prefs.colorblind} set={(colorblind) => set({ colorblind })} hint="Different colors, with a pattern for each country.">Easier colors</Toggle></section>
    <section><h3>Sound and motion</h3><Toggle on={prefs.sound} set={(sound) => set({ sound })}>Sounds</Toggle><div className="field"><span>When a turn is revealed</span><Seg label="Replay speed" value={prefs.anim} set={(anim) => set({ anim })} options={[[0, "Skip it"], [1, "Normal"], [2, "Fast"]]} /></div></section>
    <section><h3>Notifications on this device</h3><p className="quiet">They say which match needs you, never what a message says.</p>
      <Go className={push ? "btn ghost" : "btn"} run={async () => { setMsg(""); try { if (push) { await turnOffPush(); setPush(false); } else { const e = await turnOnPush(); if (e) setMsg(e); else { setPush(true); note({}); } } } catch { setMsg("That didn't work. Try again later."); } }}><Icon n="bell" size={17} />{push ? "Turn off" : "Turn on"}</Go>{msg && <p className="bad">{msg}</p>}{!canPush() && !msg && <p className="quiet">This browser may not support them.</p>}
      {push && <><Toggle on={n.turns} set={(turns) => note({ turns })}>New turns</Toggle><Toggle on={n.deadlines} set={(deadlines) => note({ deadlines })}>Deadline reminders</Toggle><Toggle on={n.messages} set={(messages) => note({ messages })}>Messages</Toggle>
        <div className="field"><span>Quiet hours</span><div className="row"><select aria-label="Quiet from" value={n.quietFrom ?? ""} onChange={(e) => note({ quietFrom: e.target.value === "" ? null : Number(e.target.value), quietTo: n.quietTo ?? 7 })}><option value="">None</option>{hours.map(([i, l]) => <option key={i} value={i}>{l}</option>)}</select>{n.quietFrom !== null && <>to<select aria-label="Quiet until" value={n.quietTo ?? 7} onChange={(e) => note({ quietTo: Number(e.target.value) })}>{hours.map(([i, l]) => <option key={i} value={i}>{l}</option>)}</select></>}</div></div></>}</section>
  </div>;
}
export const provinceFacts = (p: string) => PROVINCES[p];
