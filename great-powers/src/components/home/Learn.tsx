"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { POWER_INFO } from "@/lib/map/provinces";
import { DEFAULT } from "@/lib/game/config";
import { LESSONS, runLesson, type Lesson } from "@/lib/game/lessons";
import type { Report } from "@/lib/engine/types";
import { mustAct } from "@/lib/engine/game";
import { newMemory } from "@/lib/ai/memory";
import { answerText } from "@/lib/ai/talk";
import { BASE, chime, store, usePrefs } from "@/lib/client/api";
import type { GameHook } from "@/lib/client/useGame";
import { useOrders } from "@/lib/client/useOrders";
import { GameMap, type Arrow, type MapHandle } from "../map/GameMap";
import { Flag } from "../map/Flag";
import { Icon } from "../ui/bits";
import { OrderCard } from "../game/Orders";
import { frames, orderArrow, tint } from "../game/marks";

/** The lessons use the same order screen as a real match, fed by a pretend one that lives only on this page. */
function pretend(l: Lesson): GameHook {
  const acting = mustAct(l.board), seats = [...new Set(l.board.units.map((u) => u.power).concat(l.me))].map((power) => ({ power, name: power === l.me ? "You" : "Computer", human: power === l.me, me: power === l.me, acting: power === l.me && acting.includes(power) }));
  return { game: { id: "lesson", code: "", name: "", status: "active", version: 1, config: { ...DEFAULT, solo: true }, hostName: "", iAmHost: true, members: [], board: l.board, phaseNo: 1, stage: "talk", phaseStart: null, deadline: null, endsAt: null, paused: null, seats, votes: [], ending: null, next: null, lastReport: 0 }, mine: { powers: [l.me], orders: {}, rev: "", votes: {}, plans: [], canTalk: true }, convs: [], msgs: [], turns: [], error: null, offline: false, skew: 0, sync: async () => {}, act: (async () => ({})) as GameHook["act"], loadAll: async () => {}, older: async () => 0, unread: {}, markRead: () => {} };
}

export function Learn() {
  const [n, setN] = useState(0), [done, setDone] = useState<number[]>([]); useEffect(() => { const f = () => { setDone(store.get("lessons", [])); const m = location.hash.match(/lesson=(\d+)/); if (m) setN(Math.min(LESSONS.length - 1, Number(m[1]) - 1)); }; f(); }, []);
  const finish = () => setDone((d) => { const x = [...new Set([...d, n])]; store.set("lessons", x); return x; });
  return <div className="page learn"><header className="top"><a className="ic" href={BASE} aria-label="Back to the menu"><Icon n="back" /></a><h1>Learn to play</h1></header>
    <nav className="lessons" aria-label="Lessons">{LESSONS.map((l, i) => <button key={l.title} title={l.title} aria-label={`Lesson ${i + 1}: ${l.title}`} aria-current={i === n ? "step" : undefined} className={done.includes(i) ? "done" : ""} onClick={() => setN(i)}>{i + 1}</button>)}</nav>
    <Table key={n} l={LESSONS[n]} n={n} finish={finish} next={n < LESSONS.length - 1 ? () => setN(n + 1) : null} />
    <section className="paper" id="rules"><h2>The rules in short</h2><Rules /></section></div>;
}

function Table({ l, n, finish, next }: { l: Lesson; n: number; finish: () => void; next: (() => void) | null }) {
  const h = useMemo(() => pretend(l), [l]), o = useOrders(h), [prefs] = usePrefs(), map = useRef<MapHandle>(null), [res, setRes] = useState<{ r: Report; won: boolean } | null>(null), [f, setF] = useState(0), [help, setHelp] = useState(false);
  const [text, setText] = useState(""), [log, setLog] = useState<{ me: boolean; t: string }[]>([]), list = useMemo(() => (res ? frames(res.r) : []), [res]), fr = list[f];
  useEffect(() => { const t = setTimeout(() => map.current?.focus(l.look, undefined), 250); return () => clearTimeout(t); }, [l]);
  useEffect(() => { if (!res || f >= list.length - 1) return; if (list[f]?.sound) chime("battle"); const t = setTimeout(() => setF(f + 1), 1150); return () => clearTimeout(t); }, [res, f, list]);
  const end = () => { const x = runLesson(l, Object.fromEntries(Object.entries(o.book)) as never), won = l.won(x.board, x.report); setF(0); setRes({ r: x.report, won }); if (won) { finish(); setTimeout(() => chime("win"), 1500); } };
  const again = () => { setRes(null); setF(0); o.clear(); };
  const talk = () => { if (!text.trim() || !l.talk) return; const memory = newMemory(l.talk.with, "diplomat", "normal", 7), r = answerText({ me: l.talk.with, board: l.board, variant: "standard", recent: [], memory }, l.me, text); setLog([...log, { me: true, t: text }, { me: false, t: r.text }]); setText(""); if (r.accept) { finish(); chime("win"); } };
  const deal = log.length > 0 && !!l.talk && log[log.length - 1] && !log[log.length - 1].me, ok = l.talk ? deal && /agree|word|suits|good|accept|done|ally|together/i.test(log[log.length - 1]?.t ?? "") : res?.won && f >= list.length - 1, bad = !l.talk && res && !res.won && f >= list.length - 1;
  const arrows: Arrow[] = fr ? fr.arrows : Object.values(o.book).flatMap((x, i) => { const u = "unit" in x ? (l.board.dislodged.find((d) => d.unit.loc.startsWith(x.unit))?.unit ?? o.map[x.unit]) : undefined, a = orderArrow(x, tint(l.me), "draft", `l${i}`, u?.loc); return a ? [a] : []; });
  return <section className="paper lesson"><div className="lessonmap"><GameMap ref={map} units={fr ? fr.units : l.board.units} dislodged={fr ? fr.out : l.board.dislodged.map((d) => d.unit)} centers={l.board.centers} view={{ ...prefs, stars: true, units: true }} selected={o.pick?.unit} targets={res || l.board.phase === "builds" ? undefined : o.choice.targets} build={!res && l.board.phase === "builds" ? [...o.choice.targets] : []} arrows={arrows} clash={fr?.clash} moving={fr ? 800 : 0} onPick={(p) => { if (!res) o.tap(p); }} />{!res && (o.pick || o.ask) && <OrderCard h={h} o={o} />}</div>
    <div className="lessontext"><h2><Flag p={l.me} size={28} /> {n + 1}. {l.title}</h2><p>{l.text}</p><p><b>{l.task}</b></p>
      {l.talk && <><div className="log">{log.map((m, i) => <article key={i} className={m.me ? "own" : ""} style={{ "--c": POWER_INFO[m.me ? l.me : l.talk!.with].color } as React.CSSProperties}><p>{m.t}</p></article>)}</div><div className="line"><input value={text} aria-label={`Message to ${POWER_INFO[l.talk.with].name}`} placeholder={l.talk.ask} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") talk(); }} /><button className="ic send" onClick={talk} aria-label="Send"><Icon n="send" /></button></div></>}
      {ok && <p className="good">{l.good}</p>}{bad && <p className="warn">Not quite. {fr?.caption}. {l.hint}</p>}{help && !ok && !bad && <p className="warn">{l.hint}</p>}{o.note && <p className="bad">{o.note}</p>}
      <div className="row">{!l.talk && !res && <button className="btn" onClick={end}>End turn</button>}{res && <button className={ok ? "btn ghost" : "btn"} onClick={again}>Try again</button>}{!ok && !bad && !res && <button className="btn ghost" onClick={() => setHelp(true)}>Hint</button>}{ok && next && <button className="btn" onClick={next}>Next lesson</button>}{ok && !next && <a className="btn" href={BASE}>Start playing</a>}</div></div></section>;
}

const RULES: [string, string[]][] = [
  ["The year", ["Spring: talk, write orders, everything happens at once, then retreats.", "Fall: the same, and then centers change hands.", "Winter: build or remove units to match your centers."]],
  ["Orders", ["Hold, move, support or convoy. One per unit.", "A unit without an order holds. So does one with an impossible order, and it can still be supported.", "Only one unit fits in a province."]],
  ["Strength", ["Every unit counts 1. Each support adds 1.", "You need more strength than whatever resists you. A tie changes nothing.", "You can support anybody, asked or not.", "A unit that was told to move can't get support to hold, even if its move fails."]],
  ["Support", ["The helper must be able to move to that province itself, though the coast doesn't matter.", "It has to match what the other unit really does.", "Any attack on the helper cuts it, except one from the province it is helping against. That one has to drive it out.", "Your own units never cut your own support."]],
  ["Standoffs", ["Equal forces going to the same place all stay home.", "Two units can't swap places unless one goes by sea. Three or more can go round in a circle.", "A beaten unit can still spoil a move somewhere else, but not in the province its attacker came from.", "You can't drive out your own unit, or help anybody else do it."]],
  ["Convoys", ["Fleets in sea provinces carry armies from coast to coast, through as many seas as you have fleets for.", "If a needed fleet is driven out and no other route is open, the army stays home.", "If your own fleet offers to carry an army to a neighbor, it goes by sea. Somebody else's fleet can't take it against its will."]],
  ["Split coasts", ["Spain, Bulgaria and St. Petersburg have two coasts. A fleet sits on one, but holds the whole province.", "Kiel and Constantinople let fleets through. Armies walk between Denmark and Sweden.", "Switzerland and the islands off the coast are closed."]],
  ["Retreats and winter", ["No order means the beaten unit is disbanded.", "Build only in your own empty home centers. You may leave builds unused.", "If you forget to remove a unit, the farthest one from your centers goes, fleets before armies, and units on centers last."]],
  ["Winning", ["18 centers after a Fall turn.", "Or a draw, if every surviving country agrees.", "Or the most centers when an agreed last year or time limit is reached. Ties share."]],
];
const Rules = () => <div className="ruleset">{RULES.map(([t, l]) => <section key={t}><h3>{t}</h3><ul>{l.map((x) => <li key={x}>{x}</li>)}</ul></section>)}</div>;
