"use client";
/** The war room: map in the middle, everything else folds away. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { POWER_INFO, PROVINCES, provOf, touching, type Power } from "@/lib/map/provinces";
import { centerCount, seasonName } from "@/lib/engine/game";
import { canEnter } from "@/lib/engine/legal";
import type { Order } from "@/lib/engine/types";
import type { Plan, PlanMark } from "@/lib/game/types";
import { chime, countdown, localTime, store, useNow, usePrefs, type ApiError } from "@/lib/client/api";
import { useGame, type Turn } from "@/lib/client/useGame";
import { useOrders } from "@/lib/client/useOrders";
import { Flag } from "../map/Flag";
import { GameMap, type Arrow, type MapHandle } from "../map/GameMap";
import { Go, Icon } from "../ui/bits";
import { Chat, type Compose } from "./Chat";
import { Lobby } from "./Lobby";
import { Hand, OrderCard, OrdersPanel } from "./Orders";
import { Over } from "./Over";
import { Countries, History, Results, Settings, turnName } from "./Panels";
import { frames, orderArrow, planArrows, tint, type Frame } from "./marks";

type Tab = "orders" | "chat" | "world" | "history" | "gear";
const TABS: [Tab, string, string][] = [["orders", "Orders", "orders"], ["chat", "Diplomacy", "chat"], ["world", "Countries", "world"], ["history", "History", "history"], ["gear", "Settings", "gear"]];
interface Show { turns: Turn[]; i: number; list: Frame[]; f: number; playing: boolean; campaign?: boolean }

export function Play({ id, home, open }: { id: string; home: () => void; open: (id: string) => void }) {
  const h = useGame(id), { game: g, mine } = h, o = useOrders(h), [prefs, setPrefs] = usePrefs(), map = useRef<MapHandle>(null), root = useRef<HTMLDivElement>(null), now = useNow(1000);
  const [tab, setTab] = useState<Tab | null>(null), [conv, setConv] = useState<string | null>(null), [info, setInfo] = useState<string | null>(null), [show, setShow] = useState<Show | null>(null), [overlay, setOverlay] = useState<{ title: string; marks?: PlanMark[]; orders?: { power: Power; order: Order }[] } | null>(null);
  const [plan, setPlan] = useState<(Plan & { kind: PlanMark["kind"]; from: string | null }) | null>(null), [compose, setCompose] = useState<Compose | null>(null), [toast, setToast] = useState<{ text: string; go?: () => void } | null>(null), [peek, setPeek] = useState(false), [err, setErr] = useState(""), seen = useRef<number | null>(null), startTab = useRef(false);
  const b = g?.board ?? null, my = useMemo(() => mine?.powers ?? [], [mine]), wide = typeof window !== "undefined" && window.innerWidth > 900;
  const total = Object.entries(h.unread).reduce((n, [k, v]) => n + (h.convs.find((c) => c.id === k)?.muted ? 0 : v), 0);

  useEffect(() => { if (g && !startTab.current && g.status === "active") { startTab.current = true; if (window.innerWidth > 900) setTab("orders"); } }, [g]);
  const say = useCallback((text: string, go?: () => void) => { const t = { text, go }; setToast(t); setTimeout(() => setToast((x) => (x === t ? null : x)), go ? 7000 : 4200); }, []);
  useAlerts(h, o.todo, tab === "chat" ? conv : null, tab === "chat", say, useCallback((c: string) => { setConv(c); setTab("chat"); }, []), useCallback((t: "orders" | "world") => setTab(t), []));

  // ---- watching turns ----
  const start = useCallback((turns: Turn[], campaign = false) => { if (!turns.length) return; setPlan(null); setOverlay(null); setInfo(null); setShow({ turns, i: 0, list: frames(turns[0].report), f: 0, playing: true, campaign }); if (window.innerWidth <= 900) setTab(null); }, []);
  const newest = h.turns[h.turns.length - 1]?.n ?? 0;
  useEffect(() => {
    if (!g || !newest) return; const k = `seen:${id}`; if (seen.current === null) seen.current = store.get<number>(k, newest <= 2 ? 0 : newest - 2);
    if (newest <= seen.current) return; const fresh = h.turns.filter((t) => t.n > seen.current!).slice(-3); seen.current = newest; store.set(k, newest);
    chime("turn"); if (prefs.anim && g.status !== "lobby") start(fresh); else say(`${turnName(fresh[fresh.length - 1].report)} is in.`);
  }, [newest, g, h.turns, id, prefs.anim, start, say]);
  const step = useCallback((d: number) => setShow((s) => { if (!s) return s; const f = s.f + d; if (f >= 0 && f < s.list.length) return { ...s, f }; const i = s.i + Math.sign(d); if (i < 0) return { ...s, f: 0, playing: false }; if (i >= s.turns.length) return { ...s, playing: false }; const list = frames(s.turns[i].report); return { ...s, i, list, f: d > 0 ? 0 : list.length - 1 }; }), []);
  const fr = show?.list[show.f], fast = prefs.anim === 2 ? 0.5 : 1, lastFrame = !!show && show.f === show.list.length - 1 && show.i === show.turns.length - 1;
  useEffect(() => { if (!show?.playing) return; if (show.list[show.f]?.sound) chime("battle"); const ms = (show.campaign ? 650 : show.f === 0 ? 900 : show.f === show.list.length - 1 ? 2600 : 1500) * fast, t = setTimeout(() => step(1), ms); return () => clearTimeout(t); }, [show, step, fast]);

  // ---- planning ----
  const planTap = (p: string) => setPlan((x) => { if (!x) return x; if (x.kind === "note") return { ...x, from: x.from === p ? null : p }; if (x.kind === "defend") { const on = x.marks.some((m) => m.kind === "defend" && m.from === p); return { ...x, marks: on ? x.marks.filter((m) => !(m.kind === "defend" && m.from === p)) : [...x.marks, { kind: "defend", from: p }] }; } if (!x.from) return { ...x, from: p }; if (x.from === p) return { ...x, from: null }; const u = b?.units.find((q) => provOf(q.loc) === x.from), m: PlanMark = { kind: x.kind, from: x.from, to: p, ...(u ? { power: u.power } : {}) }, same = x.marks.findIndex((q) => q.from === m.from && q.to === m.to && q.kind === m.kind); return { ...x, from: null, marks: same >= 0 ? x.marks.filter((_, i) => i !== same) : [...x.marks, m] }; });
  const savePlan = async () => { if (!plan) return; try { const r = await h.act<{ id: string }>({ type: "plan-save", id: plan.id, name: plan.name, marks: plan.marks }); setPlan((x) => x && { ...x, id: r.id }); say("Plan saved. Only you can see it."); } catch (e) { say((e as ApiError).message); } };

  const pick = (p: string) => { if (show) return; if (plan) return planTap(p); if (overlay) setOverlay(null); if (o.tap(p)) { setInfo(null); return; } setInfo(info === p ? null : p); };
  const talk = (p: Power) => { const c = h.convs.find((x) => x.kind === "private" && x.members.includes(p) && x.members.some((m) => my.includes(m))); if (c) { setConv(c.id); setTab("chat"); setInfo(null); } };
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else root.current?.requestFullscreen?.().catch(() => setTab(null)); };
  const close = useCallback(() => setShow(null), []);

  // ---- what the map shows ----
  const arrows = useMemo((): Arrow[] => {
    if (fr) return fr.arrows; if (overlay) return [...(overlay.orders ?? []).flatMap((x, i) => { const u = b?.units.find((q) => provOf(q.loc) === x.order.unit), a = orderArrow(x.order, tint(x.power), "plan", `v${i}`, u?.loc); return a ? [a] : []; }), ...planArrows(overlay.marks ?? [], "v")];
    if (plan) return planArrows(plan.marks); if (!prefs.arrows || !b) return [];
    return Object.values(o.book).flatMap((x, i) => { const u = "unit" in x ? x.unit : "", at = b.phase === "retreats" ? b.dislodged.find((d) => provOf(d.unit.loc) === u)?.unit : o.map[u], a = orderArrow(x, at ? tint(at.power) : x.type === "build" ? POWER_INFO[PROVINCES[provOf(x.loc)].country!].color : "#f2d27a", "draft", `d${i}`, at?.loc); return a ? [a] : []; });
  }, [fr, overlay, plan, prefs.arrows, o.book, o.map, b]);
  const danger = useMemo(() => new Set(b && !fr ? Object.entries(b.centers).filter(([c, p]) => my.includes(p) && b.units.some((u) => !my.includes(u.power) && canEnter(u, c)) ).map(([c]) => c) : []), [b, my, fr]);
  const sites = useMemo(() => (b?.phase === "builds" && o.open && !show ? [...o.choice.targets] : []), [b, o.open, o.choice, show]);

  if (h.error && !g) return <div className="page"><section className="paper"><h2>{h.error.status === 403 || h.error.status === 404 ? "You can't open this match" : "Can't reach the game"}</h2><p>{h.error.message}</p>{h.error.status === 401 || h.error.status === 403 ? <p className="quiet">If it&apos;s yours, go to the menu and use your recovery code or a link from your other device.</p> : null}<div className="row"><button className="btn" onClick={() => void h.sync()}>Try again</button><button className="btn ghost" onClick={home}>Menu</button></div></section></div>;
  if (!g) return <div className="page loading"><p>Unrolling the map…</p></div>;
  if (g.status === "lobby") return <Lobby h={h} leave={home} />;
  if (!b) return null;
  if (g.status === "over" && !peek && !show) return <Over h={h} prefs={prefs} home={home} open={open} seeMap={() => setPeek(true)} campaign={() => { void h.loadAll().catch(() => {}).then(() => setPeek(true)); setTimeout(() => startAll(), 700); }} />;
  function startAll() { setShow((s) => s); document.dispatchEvent(new Event("gp-campaign")); }

  const t = now + h.skew, left = g.deadline ? g.deadline - t : null, phase = g.status === "over" ? "Over" : { movement: g.stage === "orders" ? "Final orders" : g.config.solo || g.config.combined || !g.deadline ? "Talks and orders" : "Negotiations", retreats: "Retreats", builds: "Builds and disbands", over: "" }[b.phase], mineN = my.reduce((n, p) => n + centerCount(b, p), 0), idle = g.status === "active" && b.phase === "movement" && !g.paused && (g.config.solo || !g.deadline) && !g.seats.some((s) => s.human && !s.takeover && s.acting), gone = idle && !g.seats.some((s) => s.human && centerCount(b, s.power));
  const units = fr ? fr.units : b.units, out = fr ? fr.out : b.dislodged.map((d) => d.unit), centers = fr && show ? (show.f >= show.list.length - (show.turns[show.i].report.dislodged.length && show.turns[show.i].report.phase === "movement" ? 2 : 1) ? show.turns[show.i].report.centersAfter : show.turns[show.i].report.centersBefore) : b.centers;
  const inspect = show && info && !show.playing ? info : null;
  return (
    <div ref={root} className={`play ${tab ? "open" : ""} ${plan ? "planning" : ""} ${show ? "watching" : ""}`}>
      <header className="bar">
        <button className="ic" onClick={g.status === "over" ? () => setPeek(false) : home} aria-label="Back to my games"><Icon n="back" /></button>
        <div className="season"><b>{show ? turnName(show.turns[show.i].report) : seasonName(b)}</b><span>{show ? "Reading the orders" : phase}</span></div>
        {g.paused ? <div className="clock">Paused</div> : left !== null ? <div className={`clock ${left < 60000 ? "hot" : ""}`} title={`Ends ${localTime(g.deadline!)}`}><b>{countdown(left)}</b><span>{left > 3600000 ? localTime(g.deadline!) : "left"}</span></div> : null}
        <div className="mine">{my.map((p) => <Flag key={p} p={p} size={26} />)}<b>{mineN}</b><span>center{mineN === 1 ? "" : "s"}</span></div>
        {o.acting.length > 0 && <button className="count2" onClick={() => setTab("orders")}><b>{o.todo.done}/{o.todo.of}</b><span>{o.locked ? "final" : o.submitted ? "handed in" : b.phase === "builds" ? "decided" : "ordered"}</span></button>}
        {o.open && !show && <div className="barhand"><Hand h={h} o={o} tight /></div>}
        {h.offline && <span className="off">Offline</span>}
      </header>
      <div className="stage">
        <GameMap ref={map} remember={id} start={b.units.filter((u) => my.includes(u.power)).map((u) => u.loc)} units={units} centers={centers} view={prefs} dislodged={out} selected={show ? inspect : plan?.from ?? o.pick?.unit ?? info} targets={show || plan ? undefined : o.choice.targets} soft={info && !show && !plan && !o.pick ? new Set(touching(info)) : undefined} clash={fr?.clash} build={sites} threatened={o.pick ? danger : undefined} arrows={arrows} moving={fr && show!.playing ? 900 * fast : fr ? 350 : 0} onPick={show ? (p) => { setShow({ ...show, playing: false }); setInfo(p); } : pick} />
        <div className="maptools"><button className="zoom" onClick={() => map.current?.zoom(1.5)} aria-label="Zoom in"><Icon n="plus" /></button><button className="zoom" onClick={() => map.current?.zoom(1 / 1.5)} aria-label="Zoom out"><Icon n="minus" /></button><button onClick={() => map.current?.reset()} aria-label="Show the whole map"><Icon n="world" /></button>{my.length > 0 && <button onClick={() => map.current?.focus([...b.units.filter((u) => my.includes(u.power)).map((u) => u.loc), ...Object.entries(b.centers).filter(([, p]) => my.includes(p)).map(([c]) => c)])} aria-label="Center on my country"><Icon n="flag" /></button>}<button onClick={full} aria-label="Full screen"><Icon n="full" /></button><button aria-pressed={!!plan} onClick={() => setPlan(plan ? null : { id: "", name: "My plan", marks: [], kind: "move", from: null })} aria-label="Private planning"><Icon n="pen" /></button></div>

        {show && <div className="card replay"><p className="cap" aria-live="polite">{fr?.caption}</p>
          {inspect && <div className="inspect"><Results r={show.turns[show.i].report} only={show.turns[show.i].report.outcomes.some((x) => x.unit && provOf(x.unit.loc) === inspect) ? inspect : undefined} />{!show.turns[show.i].report.outcomes.some((x) => x.unit && provOf(x.unit.loc) === inspect) && <p className="quiet">No unit stood in {PROVINCES[inspect].name}.</p>}</div>}
          <div className="acts"><button onClick={() => step(-1)} aria-label="Back one step"><Icon n="undo" /></button><button onClick={() => (lastFrame ? setShow({ ...show, i: 0, f: 0, list: frames(show.turns[0].report), playing: true }) : setShow({ ...show, playing: !show.playing }))} aria-label={lastFrame ? "Watch again" : show.playing ? "Pause" : "Play"}><Icon n={lastFrame ? "again" : show.playing ? "pause" : "play"} /></button><button onClick={() => step(1)} disabled={lastFrame} aria-label="Next step"><Icon n="next" /></button><button onClick={() => setPrefs({ anim: prefs.anim === 2 ? 1 : 2 })}>{prefs.anim === 2 ? "Fast" : "Normal"}</button><button className="main" onClick={() => { close(); setInfo(null); }}>{lastFrame ? "Done" : "Skip"}</button></div>{!show.playing && !inspect && <p className="hint">Tap a unit to see why its order worked or failed.</p>}</div>}

        {!show && plan && <div className="card plan"><div className="cardhead"><Icon n="pen" size={17} /><input value={plan.name} maxLength={40} aria-label="Plan name" onChange={(e) => setPlan({ ...plan, name: e.target.value })} /><button className="ic" onClick={() => setPlan(null)} aria-label="Close planning"><Icon n="close" size={17} /></button></div>
          <div className="acts">{([["move", "Move"], ["support", "Support"], ["convoy", "Convoy"], ["defend", "Defend"], ["note", "Note"]] as const).map(([k, l]) => <button key={k} aria-pressed={plan.kind === k} onClick={() => setPlan({ ...plan, kind: k, from: null })}>{l}</button>)}<button disabled={!plan.marks.length} onClick={() => setPlan({ ...plan, marks: plan.marks.slice(0, -1) })} aria-label="Undo last mark"><Icon n="undo" size={17} /></button></div>
          {plan.kind === "note" && plan.from && <NoteLine key={plan.from} place={PROVINCES[plan.from].name} save={(t) => setPlan({ ...plan, from: null, marks: [...plan.marks.filter((m) => !(m.kind === "note" && m.from === plan.from)), { kind: "note", from: plan.from!, note: t }] })} />}
          <p className="hint">{plan.kind === "note" ? (plan.from ? "Only you see this, unless you share the plan." : "Tap a province to pin a note on it.") : plan.from ? `From ${PROVINCES[plan.from].name} to where?` : plan.kind === "defend" ? "Tap provinces to guard." : "Any country's units. These are only notes, not orders."}</p>
          <div className="row"><button className="btn small" disabled={!plan.marks.length} onClick={() => void savePlan()}>Save</button><button className="btn small ghost" disabled={!plan.marks.length || !mine?.canTalk} onClick={() => { setTab("chat"); say("Pick who to share it with, then tap Share my plan."); }}>Share</button>{(mine?.plans ?? []).length > 0 && <select aria-label="Saved plans" value="" onChange={(e) => { const x = mine!.plans.find((q) => q.id === e.target.value); if (x) setPlan({ ...x, kind: "move", from: null }); }}><option value="">Saved plans</option>{mine!.plans.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}{plan.id && <button className="btn small ghost" onClick={() => { void h.act({ type: "plan-delete", id: plan.id }); setPlan(null); }}>Delete</button>}</div></div>}

        {!show && !plan && overlay && <div className="card"><div className="cardhead"><Icon n="eye" size={17} /><b>{overlay.title}</b><button className="ic" onClick={() => setOverlay(null)} aria-label="Hide"><Icon n="close" size={17} /></button></div><p className="hint">A proposal on your own map. Nothing has been ordered.</p></div>}
        {!show && !plan && !overlay && (o.pick || o.ask || (o.note && tab !== "orders")) && <OrderCard h={h} o={o} map={map} />}
        {!show && !plan && !overlay && !o.pick && !o.ask && info && <Place p={info} h={h} close={() => setInfo(null)} talk={talk} propose={(q) => { talk(q); setCompose({ target: info }); }} canTalk={!!mine?.canTalk} my={my} />}
        {idle && !show && !plan && !overlay && !info && <div className="card"><p>{gone ? (g.config.solo ? "Your country is gone. You can watch the others fight it out." : "No player has a country left. You can watch the computers fight it out.") : "You have no units to order this season. Hold on to a home center and you can build in winter."}</p><Go run={() => h.act({ type: "next" }).catch((e: ApiError) => setErr(e.message))}>Play the next turn</Go>{err && <p className="bad">{err}</p>}</div>}
        {toast && (toast.go ? <button className="toast" role="status" onClick={() => { toast.go!(); setToast(null); }}>{toast.text}</button> : <p className="toast" role="status">{toast.text}</p>)}
      </div>
      <nav className="tabs" aria-label="Panels">{TABS.map(([k, l, i]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(tab === k ? null : k)}><Icon n={i} /><span>{l}</span>{k === "chat" && total > 0 && <em className="count">{total > 99 ? "99+" : total}</em>}{k === "orders" && o.open && o.todo.done < o.todo.of && <em className="dot" />}</button>)}</nav>
      {tab && <aside className={`panel p-${tab}`}>
        <button className="grab" onClick={() => setTab(null)} aria-label="Close panel"><i /></button>
        {tab === "orders" && <OrdersPanel h={h} o={o} focus={(p) => { map.current?.focus([p], 3); if (!wide) setTab(null); }} />}
        {tab === "chat" && <Chat h={h} conv={conv} setConv={setConv} showPlan={(x) => { setPlan(null); setShow(null); setOverlay(x); if (x && window.innerWidth <= 900) setTab(null); if (x) map.current?.focus([...(x.orders ?? []).map((q) => q.order.unit), ...(x.marks ?? []).map((m) => m.from)], 2.4); }} copyIn={(l) => { o.copyIn(l); say("Added to your orders. You can still change them."); }} canCopy={o.open && b.phase === "movement"} draftPlan={plan?.marks.length ? plan.marks : null} compose={compose} setCompose={setCompose} />}
        {tab === "world" && <Countries h={h} talk={talk} focus={(l) => map.current?.focus(l)} />}
        {tab === "history" && <History h={h} prefs={prefs} watch={(x) => start([x])} campaign={() => start(h.turns, true)} />}
        {tab === "gear" && <Settings h={h} prefs={prefs} set={setPrefs} />}
      </aside>}
      <Campaign run={() => start(h.turns, true)} />
    </div>
  );
}
/** Short notes on the map for things that happen while you look elsewhere. */
function useAlerts(h: ReturnType<typeof useGame>, todo: { done: number; of: number }, reading: string | null, listing: boolean, say: (t: string, go?: () => void) => void, openChat: (c: string) => void, openTab: (t: "orders" | "world") => void) {
  const { game: g, mine, msgs, convs } = h, seen = useRef<number | null>(null), votes = useRef<string | null>(null), warned = useRef(""), phase = useRef<number | null>(null), now = useNow(5000);
  const last = msgs[msgs.length - 1]?.id ?? 0;
  useEffect(() => {
    if (!mine) return; if (seen.current === null) { seen.current = last; return; }
    const fresh = msgs.filter((m) => m.id > seen.current! && m.from && !mine.powers.includes(m.from) && m.conv !== reading && !convs.find((c) => c.id === m.conv)?.muted); seen.current = Math.max(seen.current, last);
    if (!fresh.length || listing) return; const m = fresh[fresh.length - 1], who = POWER_INFO[m.from!].name, kind = convs.find((c) => c.id === m.conv)?.kind;
    say(fresh.length > 1 ? `${fresh.length} new messages` : m.proposal ? `${who} sent you a proposal` : kind === "public" ? `${who} spoke to everybody` : kind === "group" ? `${who} wrote in a group` : `${who} wrote to you`, () => openChat(m.conv));
  }, [last, msgs, mine, convs, reading, listing, say, openChat]);
  const draw = g?.votes.find((v) => v.kind === "draw")?.yes.join(", ") ?? "";
  useEffect(() => { if (!g) return; if (votes.current !== null && draw && draw !== votes.current && !mine?.votes.draw) say(`In favor of a draw: ${draw}`, () => openTab("world")); votes.current = draw; }, [draw, g, mine, say, openTab]);
  const no = g?.phaseNo ?? 0, kind = g?.board?.phase, acts = !!g?.seats.some((s) => s.me && s.acting);
  useEffect(() => { if (!no) return; if (phase.current !== null && phase.current !== no && acts && (kind === "retreats" || kind === "builds")) say(kind === "retreats" ? "One of your units must retreat" : "Winter: you have builds or removals", () => openTab("orders")); phase.current = no; }, [no, kind, acts, say, openTab]);
  useEffect(() => {
    if (!g?.deadline || !g.phaseStart || !acts || todo.done >= todo.of) return; const left = g.deadline - (now + h.skew), len = g.deadline - g.phaseStart, step = [3600000, 600000, 60000].find((x) => x < len * 0.6 && left > 0 && left <= x && left > x * 0.15); if (!step) return;
    const k = `${g.phaseNo}:${g.stage}:${step}`; if (warned.current === k) return; warned.current = k; chime("turn"); say(`${countdown(left)} left, ${todo.of - todo.done} still without an order`, () => openTab("orders"));
  }, [now, g, acts, todo, h.skew, say, openTab]);
}
function NoteLine({ place, save }: { place: string; save: (t: string) => void }) { const [t, setT] = useState(""); return <form className="row" onSubmit={(e) => { e.preventDefault(); if (t.trim()) save(t.trim()); }}><input autoFocus value={t} maxLength={40} onChange={(e) => setT(e.target.value)} placeholder={`Note on ${place}`} aria-label={`Note on ${place}`} /><button className="btn small" disabled={!t.trim()}>Pin</button></form>; }
/** Lets the after-game page start the full replay once the map is on screen. */
function Campaign({ run }: { run: () => void }) { useEffect(() => { document.addEventListener("gp-campaign", run); return () => document.removeEventListener("gp-campaign", run); }, [run]); return null; }

function Place({ p, h, close, talk, propose, canTalk, my }: { p: string; h: ReturnType<typeof useGame>; close: () => void; talk: (q: Power) => void; propose: (q: Power) => void; canTalk: boolean; my: Power[] }) {
  const P = PROVINCES[p], b = h.game!.board!, u = b.units.find((x) => provOf(x.loc) === p), own = b.centers[p], last = [...h.turns].reverse().find((t) => t.report.phase === "movement")?.report, was = last?.outcomes.find((x) => x.unit && provOf(x.unit.loc) === p), who = u?.power ?? own, other = who && !my.includes(who) && h.convs.some((c) => c.kind === "private" && c.members.includes(who)) ? who : null, [more, setMore] = useState(false);
  return <div className="card"><div className="cardhead">{own && <Flag p={own} />}<b>{P.name}</b><span className="quiet">{P.abbr}</span><button className="ic" onClick={close} aria-label="Close"><Icon n="close" size={17} /></button></div>
    <p className="facts">{{ sea: "Sea", coastal: "Coast", inland: "Inland" }[P.type]}{P.center ? `. Supply center, ${own ? `held by ${POWER_INFO[own].name}` : "unclaimed"}` : ""}{P.country && P.center ? `. Home of ${POWER_INFO[P.country].name}` : ""}. {u ? `${POWER_INFO[u.power].adj} ${u.type === "A" ? "army" : "fleet"} here.` : "Empty."}</p>
    {more && <p className="facts">Next to {touching(p).map((x) => PROVINCES[x].name).join(", ")}.</p>}
    <div className="row"><button className="btn small ghost" onClick={() => setMore(!more)}>{more ? "Less" : "Neighbors"}</button>{other && <button className="btn small ghost" onClick={() => talk(other)}><Icon n="chat" size={15} />Talk to {POWER_INFO[other].name}</button>}{other && canTalk && <button className="btn small ghost" onClick={() => propose(other)}><Icon n="deal" size={15} />Propose</button>}</div>
    {more && was && last && <Results r={last} only={p} />}</div>;
}
