"use client";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { POWER_INFO, PROVINCES, provOf } from "@/lib/map/provinces";
import { adjustment, seasonName } from "@/lib/engine/game";
import type { AnyOrder, Order } from "@/lib/engine/types";
import { convoyChoices, convoyReach, moveChoices } from "@/lib/engine/legal";
import { notation, sentence } from "@/lib/engine/text";
import type { GameHook } from "@/lib/client/useGame";
import type { OrdersHook } from "@/lib/client/useOrders";
import { Flag } from "../map/Flag";
import type { MapHandle } from "../map/GameMap";
import { Go, Icon } from "../ui/bits";

const SAVE = { "": "", saving: "Saving", saved: "Saved", failed: "Not saved" };

/** The full list of written orders. */
export function OrdersPanel({ h, o, focus }: { h: GameHook; o: OrdersHook; focus: (p: string) => void }) {
  const g = h.game!, b = g.board!, phase = b.phase, list = Object.entries(o.book), multi = o.acting.length > 1;
  const names = { movement: "Orders", retreats: "Retreats", builds: "Builds and removals", over: "Orders" }[phase];
  if (g.status === "over") return <p className="empty">The war is over. See History for every order that was given.</p>;
  if (!o.acting.length) return <p className="empty">{g.seats.some((s) => s.me) ? "You have nothing to order this phase." : "You have no country in this match any more."}</p>;
  return (
    <div className="orders">
      <div className="rowhead"><h3>{seasonName(b)} {names.toLowerCase()}</h3><span className="quiet" role="status">{SAVE[o.saving]}</span></div>
      <p className="progress"><b>{o.todo.done}</b> of {o.todo.of} {phase === "builds" ? "decided" : "units ordered"}<span className="meter"><i style={{ width: `${o.todo.of ? (o.todo.done / o.todo.of) * 100 : 0}%` }} /></span></p>
      {o.acting.map((p) => {
        const a = phase === "builds" ? adjustment(b, p, g.config.variant) : null;
        const units = phase === "retreats" ? b.dislodged.filter((d) => d.unit.power === p).map((d) => provOf(d.unit.loc)) : phase === "movement" ? b.units.filter((u) => u.power === p).map((u) => provOf(u.loc)) : [];
        return <section key={p}>{multi && <h4 className="land"><Flag p={p} />{POWER_INFO[p].name}</h4>}
          {a && <p className="quiet">{a.builds ? `You may build ${a.builds}. Tap a marked home center.` : a.removals ? `You have to remove ${a.removals}. Tap the unit${a.removals > 1 ? "s" : ""}.` : ""}</p>}
          <ul className="slips">{phase === "builds" ? list.map(([k, x]) => <Slip key={k} x={x} o={o} k={k} />) : units.map((u) => o.book[u] ? <Slip key={u} x={o.book[u]} o={o} k={u} focus={focus} /> : <li key={u} className="blank"><button onClick={() => { focus(u); if (o.open) o.setPick({ unit: u, mode: "move" }); }}><b>{PROVINCES[u].name}</b><span>{phase === "retreats" ? "Must retreat or disband" : "No order yet, will hold"}</span></button></li>)}</ul>
          {a && a.builds > list.length && o.open && <button className="btn ghost small" onClick={() => o.put({ type: "waive" })}>Leave a build unused</button>}</section>;
      })}
      {o.warnings.length > 0 && <ul className="warn">{o.warnings.map((w, i) => <li key={i}>{w.text}</li>)}</ul>}
      {o.note && <p className="bad">{o.note}</p>}
      {o.open && <div className="tools"><button className="ic" disabled={!o.canUndo} onClick={o.undo} aria-label="Undo"><Icon n="undo" /></button><button className="ic" disabled={!o.canRedo} onClick={o.redo} aria-label="Redo"><Icon n="redo" /></button><button className="btn ghost small" disabled={!list.length} onClick={o.clear}>Clear all</button>{phase === "movement" && <button className="btn ghost small" disabled={!o.todo.missing.length} onClick={o.holdRest}>Hold the rest</button>}</div>}
      <Hand h={h} o={o} />
    </div>
  );
}
/** Handing orders in: submitted orders can still change, final ones let the turn end early. */
export function Hand({ h, o, tight }: { h: GameHook; o: OrdersHook; tight?: boolean }) {
  const solo = h.game!.config.solo, untimed = !h.game!.deadline, left = o.todo.of - o.todo.done;
  if (o.robot) return <div className="hand"><p>A computer has been running your country because you missed turns.</p><Go run={() => h.act({ type: "reclaim" }).catch(() => {})}>Take back command</Go></div>;
  if (o.locked) return <div className="hand"><p><Icon n="lock" size={16} />Your orders are final. {waiting(h)}</p><Go className="btn ghost" run={() => o.send("reopen")}>Change them</Go></div>;
  if (!o.open) return null;
  const go = async () => {
    const phase = h.game!.board!.phase, names = o.todo.missing.map((p) => PROVINCES[p].name).join(", "), end = solo ? "End the turn" : "Make it final";
    const ask = left <= 0 ? "" : phase === "movement" ? (o.todo.done ? `${names} ${left > 1 ? "have" : "has"} no order and will hold. ${end} anyway?` : `You haven't ordered any units. They will all hold. ${end} anyway?`) : phase === "retreats" ? `${names} ${left > 1 ? "have" : "has"} nowhere to go yet and will be disbanded. ${end} anyway?` : `You have ${left} more to decide. Builds you skip are lost, and removals are picked for you. ${end} anyway?`;
    if (ask && !confirm(ask)) return; await o.send("finalize");
  };
  return <div className={`hand ${tight ? "tight" : ""}`}>
    {!tight && !solo && <p className="quiet">{o.submitted ? "Handed in. You can still change them until the turn ends." : untimed ? "The turn ends when everybody is final." : "Hand them in to be safe. Make them final if you don't need more time."}</p>}
    <div className="row">{!solo && !tight && <Go className="btn ghost" run={() => o.send("submit")}>{o.submitted ? "Hand in again" : "Hand in"}</Go>}<Go className="btn" run={go}>{solo ? "End turn" : "Make final"}</Go></div>
    {!tight && left > 0 && h.game!.board!.phase === "movement" && <p className="quiet">{left} without an order will hold.</p>}</div>;
}
function waiting(h: GameHook) { const w = h.game!.seats.filter((s) => s.acting && s.human && !s.takeover && !s.final && !s.me).map((s) => s.name); return w.length ? `Waiting for ${[...new Set(w)].join(", ")}.` : ""; }

function Slip({ x, o, k, focus }: { x: AnyOrder; o: OrdersHook; k: string; focus?: (p: string) => void }) {
  return <li><button onClick={() => { if ("unit" in x) { focus?.(x.unit); if (o.open) o.setPick({ unit: x.unit, mode: "move" }); } }}><b>{sentence(x, o.map)}</b><span>{notation(x, o.map)}</span></button>{o.open && <button className="ic" onClick={() => o.remove(k)} aria-label={`Delete: ${sentence(x, o.map)}`}><Icon n="trash" size={17} /></button>}</li>;
}

/** The strip at the bottom of the map: what the picked unit can do. */
export function OrderCard({ h, o, map }: { h: GameHook; o: OrdersHook; map: RefObject<MapHandle | null> }) {
  const b = h.game?.board, [top, setTop] = useState(false), card = useRef<HTMLDivElement>(null), need = o.pick ? [o.pick.unit, ...o.choice.targets].join() : "";
  // the card never sits on the provinces that are waiting to be tapped, if there is a corner where it doesn't
  useLayoutEffect(() => {
    const look = () => { const el = card.current, m = map.current, st = el?.parentElement?.getBoundingClientRect(); if (!el || !m || !st || !need) return; const r = el.getBoundingClientRect(), spots = need.split(",").map((p) => m.where(p)), hit = (y: number) => spots.filter(([a, c]) => a > r.left - 14 && a < r.right + 14 && c > y - 14 && c < y + r.height + 14).length, low = hit(st.bottom - r.height - 12), high = hit(st.top + 10); setTop(low > 0 && high < low); };
    look(); const t = setTimeout(look, 460); return () => clearTimeout(t);
  }, [need, map]);
  if (!b) return null; const cls = `card ${top ? "top" : ""}`;
  if (o.ask) return <div className={cls}><div className="cardhead"><b>{o.ask.title}</b><button className="ic" onClick={() => o.setAsk(null)} aria-label="Cancel"><Icon n="close" size={17} /></button></div><div className="acts">{o.ask.options.map((x) => <button key={x.label} onClick={() => o.put(x.order)}>{x.label}</button>)}</div></div>;
  if (!o.pick) return o.note ? <div className="card"><p className="bad">{o.note}</p></div> : null;
  const p = o.pick.unit, lost = b.phase === "retreats", u = lost ? b.dislodged.find((d) => provOf(d.unit.loc) === p)?.unit : o.map[p]; if (!u) return null;
  const x = o.book[p] as Order | undefined, sea = u.type === "F" && PROVINCES[p].type === "sea", can = sea && convoyChoices(o.map, u).length > 0;
  const byLand = x?.type === "move" && u.type === "A" && moveChoices(o.map, u).moves.includes(x.to) && convoyReach(o.map, p).includes(x.to);
  return <div ref={card} className={cls}>
    <div className="cardhead"><Flag p={u.power} /><b>{u.type === "A" ? "Army" : "Fleet"} {PROVINCES[p].name}</b><button className="ic" onClick={() => o.setPick(null)} aria-label="Done"><Icon n="close" size={17} /></button></div>
    {lost ? <div className="acts"><button onClick={() => o.put({ type: "disband", unit: p })}>Disband</button></div>
      : <div className="acts"><button aria-pressed={o.pick.mode === "move"} onClick={() => o.setPick({ unit: p, mode: "move" })}>Move</button><button onClick={() => o.put({ type: "hold", unit: p })}>Hold</button><button aria-pressed={o.pick.mode === "support"} onClick={() => o.setPick({ unit: p, mode: "support" })}>Support</button>{sea && <button aria-pressed={o.pick.mode === "convoy"} disabled={!can} onClick={() => o.setPick({ unit: p, mode: "convoy" })}>Convoy</button>}</div>}
    <p className="hint">{o.choice.hint}</p>
    {x && <p className="now"><span>{sentence(x, o.map)}</span><button className="ic" onClick={() => o.remove(p)} aria-label="Delete this order"><Icon n="trash" size={16} /></button></p>}
    {byLand && x?.type === "move" && <label className="tick"><input type="checkbox" checked={!!x.viaConvoy} onChange={(e) => o.put({ type: "move", unit: p, to: x.to, ...(e.target.checked ? { viaConvoy: true } : {}) })} />Go by sea, not by land</label>}
  </div>;
}
