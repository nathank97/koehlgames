"use client";
/** Writing orders by tapping: pick a unit, pick what it does, pick where. Drafts save themselves to the server. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PROVINCES, provOf, type Power } from "../map/provinces";
import { adjustment, closedProvinces } from "../engine/game";
import { checkOrder, convoyChoices, moveChoices, supportChoices, unitMap } from "../engine/legal";
import type { AnyOrder, BuildOrder, Order, Unit } from "../engine/types";
import type { ApiError } from "./api";
import { chime } from "./api";
import type { GameHook } from "./useGame";

export type Mode = "move" | "support" | "convoy";
export interface Pick { unit: string; mode: Mode; from?: string }
export interface Ask { title: string; options: { label: string; order: AnyOrder }[] }
type Book = Record<string, AnyOrder>;
const key = (o: AnyOrder, i: number) => ("unit" in o ? o.unit : o.type === "build" ? `b:${provOf(o.loc)}` : `w:${i}`);

export function useOrders(h: GameHook) {
  const { game, mine } = h, b = game?.board ?? null, phaseNo = game?.phaseNo ?? 0, powers = useMemo(() => mine?.powers ?? [], [mine]);
  const [book, setBook] = useState<Book>({}), [past, setPast] = useState<Book[]>([]), [future, setFuture] = useState<Book[]>([]), [pick, setPick] = useState<Pick | null>(null), [ask, setAsk] = useState<Ask | null>(null);
  const [saving, setSaving] = useState<"" | "saving" | "saved" | "failed">(""), [note, setNote] = useState(""), dirty = useRef(false), loaded = useRef(-1), timer = useRef<ReturnType<typeof setTimeout>>(undefined), latest = useRef(book);
  const map = useMemo(() => (b ? unitMap(b.units) : {}), [b]), closed = useMemo(() => (b && game ? closedProvinces(b, game.config.variant) : new Set<string>()), [b, game]);
  const acting = useMemo(() => game?.seats.filter((s) => s.me && s.acting).map((s) => s.power) ?? [], [game]);
  const locked = !!acting.length && acting.every((p) => mine?.orders[p]?.final), submitted = !!acting.length && acting.every((p) => mine?.orders[p]?.submitted), robot = !!game?.seats.some((s) => s.me && s.takeover);
  const open = !!b && game?.status === "active" && !game.paused && acting.length > 0 && !locked && !robot;
  useEffect(() => { latest.current = book; }, [book]);

  // what the server has, when a turn starts or another device changed it
  useEffect(() => {
    if (!mine || !game || (loaded.current === phaseNo && dirty.current)) return;
    const next: Book = {}; for (const p of powers) (mine.orders[p]?.draft ?? []).forEach((o, i) => { next[key(o, i)] = o; });
    if (loaded.current !== phaseNo) { setPast([]); setFuture([]); setPick(null); setAsk(null); setNote(""); setSaving(""); dirty.current = false; }
    loaded.current = phaseNo; setBook(next);
  }, [mine, phaseNo, powers, game]);

  const ownerOf = useCallback((k: string, o: AnyOrder): Power | undefined => {
    if (!b) return; if (o.type === "build") return PROVINCES[provOf(o.loc)].country; if (o.type === "waive") return powers.find((p) => adjustment(b, p, game!.config.variant).builds > 0);
    return b.dislodged.find((d) => provOf(d.unit.loc) === k)?.unit.power ?? map[k]?.power;
  }, [b, map, powers, game]);
  const byPower = useCallback((x: Book) => { const out: Partial<Record<Power, AnyOrder[]>> = {}; for (const p of acting) out[p] = []; for (const [k, o] of Object.entries(x)) { const p = ownerOf(k, o); if (p && out[p]) out[p]!.push(o); } return out; }, [acting, ownerOf]);

  const save = useCallback(async () => {
    clearTimeout(timer.current); if (!dirty.current) return; setSaving("saving");
    const sent = latest.current;
    try { await h.act({ type: "draft", phaseNo, orders: byPower(sent) }); if (latest.current === sent) { dirty.current = false; setSaving("saved"); } } catch (e) { setSaving("failed"); setNote((e as ApiError).message); if ((e as ApiError).status === 409) dirty.current = false; }
  }, [h, phaseNo, byPower]);
  const write = useCallback((next: Book, keep = true) => {
    if (keep) { setPast((p) => [...p.slice(-40), latest.current]); setFuture([]); }
    latest.current = next; setBook(next); dirty.current = true; setSaving("saving"); setNote(""); clearTimeout(timer.current); timer.current = setTimeout(() => void save(), 650);
  }, [save]);
  useEffect(() => { const f = () => { if (dirty.current) void save(); }; document.addEventListener("visibilitychange", f); addEventListener("pagehide", f); return () => { document.removeEventListener("visibilitychange", f); removeEventListener("pagehide", f); }; }, [save]);

  const put = useCallback((o: AnyOrder) => { chime("order"); write({ ...latest.current, [key(o, Object.keys(latest.current).length)]: o }); setPick(null); setAsk(null); }, [write]);
  const remove = useCallback((k: string) => { const n = { ...latest.current }; delete n[k]; write(n); }, [write]);

  /** Provinces that make sense to tap next. */
  const choice = useMemo((): { targets: Set<string>; hint: string } => {
    const none = { targets: new Set<string>(), hint: "" }; if (!b || !open) return none;
    if (b.phase === "builds") { const t = new Set<string>(); for (const p of acting) { const a = adjustment(b, p, game!.config.variant); if (a.builds) a.sites.forEach((s) => t.add(s)); if (a.removals) b.units.filter((u) => u.power === p).forEach((u) => t.add(provOf(u.loc))); } return { targets: t, hint: "" }; }
    if (!pick) return none;
    if (b.phase === "retreats") { const d = b.dislodged.find((x) => provOf(x.unit.loc) === pick.unit); return { targets: new Set(d?.options.map(provOf) ?? []), hint: d?.options.length ? "Tap where it should go, or disband it." : "Nowhere to go." }; }
    const u = map[pick.unit]; if (!u) return none; const name = PROVINCES[pick.unit].name;
    if (pick.mode === "move") { const c = moveChoices(map, u, closed); return { targets: new Set([...c.moves, ...c.convoys].map(provOf)), hint: `Tap where ${name} should go.` }; }
    if (pick.mode === "support") {
      if (!pick.from) return { targets: new Set(b.units.filter((x) => x !== u).filter((x) => { const s = supportChoices(map, u, x, closed); return s.hold || s.moves.length; }).map((x) => provOf(x.loc))), hint: "Tap the unit to support. It can be anybody's." };
      const s = supportChoices(map, u, map[pick.from], closed); return { targets: new Set([...s.moves, ...(s.hold ? [pick.from] : [])]), hint: `Tap where ${PROVINCES[pick.from].name} is going${s.hold ? ", or tap it again to support it holding" : ""}.` };
    }
    const c = convoyChoices(map, u, closed); if (!pick.from) return { targets: new Set(c.map((x) => x.army)), hint: c.length ? "Tap the army to carry." : "No army is close enough to carry." };
    return { targets: new Set(c.find((x) => x.army === pick.from)?.to ?? []), hint: `Tap where to take ${PROVINCES[pick.from].name}.` };
  }, [b, open, pick, map, closed, acting, game]);

  const tap = useCallback((p: string): boolean => {
    if (!b || !open) return false; setNote("");
    if (b.phase === "retreats") {
      const d = b.dislodged.find((x) => provOf(x.unit.loc) === p && powers.includes(x.unit.power));
      if (pick && choice.targets.has(p)) { const from = b.dislodged.find((x) => provOf(x.unit.loc) === pick.unit)!, o = from.options.filter((x) => provOf(x) === p); if (o.length > 1) setAsk({ title: "Which coast?", options: o.map((to) => ({ label: to.endsWith("nc") ? "North coast" : to.endsWith("sc") ? "South coast" : "East coast", order: { type: "retreat", unit: pick.unit, to } })) }); else put({ type: "retreat", unit: pick.unit, to: o[0] }); return true; }
      if (d) { setPick({ unit: p, mode: "move" }); return true; } setPick(null); return false;
    }
    if (b.phase === "builds") {
      for (const q of acting) {
        const a = adjustment(b, q, game!.config.variant);
        if (a.removals && map[p]?.power === q) { if (latest.current[p]) remove(p); else if (Object.keys(latest.current).filter((k) => ownerOf(k, latest.current[k]) === q).length < a.removals) put({ type: "remove", unit: p }); else setNote(`You only have to remove ${a.removals}.`); return true; }
        if (a.builds && a.sites.includes(p)) {
          const k = `b:${p}`, used = Object.entries(latest.current).filter(([x, o]) => ownerOf(x, o) === q && x !== k).length, P = PROVINCES[p];
          if (used >= a.builds && !latest.current[k]) { setNote(`You have ${a.builds} build${a.builds > 1 ? "s" : ""}. Delete one first.`); return true; }
          const opts: Ask["options"] = [{ label: "Army", order: { type: "build", unitType: "A", loc: p } }, ...(P.type === "coastal" ? (P.coasts ? P.coasts.map((c) => ({ label: `Fleet, ${c === "nc" ? "north" : "south"} coast`, order: { type: "build", unitType: "F", loc: `${p}/${c}` } as BuildOrder })) : [{ label: "Fleet", order: { type: "build", unitType: "F", loc: p } as BuildOrder }]) : [])];
          setAsk({ title: `Build in ${P.name}`, options: opts }); return true;
        }
      }
      return false;
    }
    const mineHere = map[p] && powers.includes(map[p].power) && acting.includes(map[p].power);
    if (pick && choice.targets.has(p)) {
      const u = map[pick.unit];
      if (pick.mode === "move") {
        const c = moveChoices(map, u, closed), at = c.moves.filter((s) => provOf(s) === p);
        if (at.length > 1) { setAsk({ title: `Which coast of ${PROVINCES[p].name}?`, options: at.map((to) => ({ label: to.endsWith("nc") ? "North coast" : to.endsWith("sc") ? "South coast" : "East coast", order: { type: "move", unit: pick.unit, to } })) }); return true; }
        put({ type: "move", unit: pick.unit, to: at[0] ?? p }); return true;
      }
      if (!pick.from) { setPick({ ...pick, from: p }); return true; }
      if (pick.mode === "support") { put(p === pick.from ? { type: "support", unit: pick.unit, from: p } : { type: "support", unit: pick.unit, from: pick.from, to: p }); return true; }
      put({ type: "convoy", unit: pick.unit, from: pick.from, to: p }); return true;
    }
    if (mineHere) { setPick(pick?.unit === p ? null : { unit: p, mode: "move" }); return true; }
    if (pick) { setPick(null); return pick.mode !== "move" || !!pick.from; }
    return false;
  }, [b, open, pick, choice, map, closed, powers, acting, game, put, remove, ownerOf]);

  const todo = useMemo((): { done: number; of: number; missing: string[] } => {
    if (!b) return { done: 0, of: 0, missing: [] };
    if (b.phase === "builds") { const of = acting.reduce((n, p) => { const a = adjustment(b, p, game!.config.variant); return n + (a.builds || a.removals); }, 0); return { done: Math.min(of, Object.keys(book).length), of, missing: [] }; }
    const all = b.phase === "retreats" ? b.dislodged.filter((d) => acting.includes(d.unit.power)).map((d) => provOf(d.unit.loc)) : b.units.filter((u) => acting.includes(u.power)).map((u) => provOf(u.loc));
    return { done: all.filter((u) => book[u]).length, of: all.length, missing: all.filter((u) => !book[u]) };
  }, [b, book, acting, game]);
  const warnings = useMemo(() => { const out: { unit: string; text: string }[] = []; if (b?.phase !== "movement") return out; const seen: Record<string, string> = {};
    for (const o of Object.values(book) as Order[]) { const c = checkOrder(map, null, o, closed); if (!c.ok) out.push({ unit: o.unit, text: c.reason }); if (o.type === "move") { const t = provOf(o.to); if (seen[t] && map[seen[t]]?.power === map[o.unit]?.power) out.push({ unit: o.unit, text: `Two of your units are going to ${PROVINCES[t].name}. They will block each other unless one has more support.` }); seen[t] = o.unit; } if (o.type === "support" && map[o.from] && powers.includes(map[o.from].power)) { const t = book[o.from] as Order | undefined; if (t && (o.to ? t.type !== "move" || provOf(t.to) !== provOf(o.to) : t.type === "move")) out.push({ unit: o.unit, text: `${PROVINCES[o.unit].name} supports something ${PROVINCES[o.from].name} isn't doing.` }); } }
    return out; }, [b, book, map, closed, powers]);

  const send = useCallback(async (type: "submit" | "finalize" | "reopen") => {
    clearTimeout(timer.current); dirty.current = false;
    try { await h.act({ type, phaseNo, orders: byPower(latest.current) }); setSaving("saved"); setPick(null); if (type === "finalize") chime("order"); return null; } catch (e) { setNote((e as ApiError).message); return (e as ApiError).message; }
  }, [h, phaseNo, byPower]);

  return {
    book, pick, setPick, ask, setAsk, put, remove, tap, choice, todo, warnings, saving, note, setNote, open, locked, submitted, acting, robot, map, send,
    canUndo: past.length > 0, canRedo: future.length > 0,
    undo: () => { const p = past[past.length - 1]; if (!p) return; setPast(past.slice(0, -1)); setFuture([latest.current, ...future]); write(p, false); },
    redo: () => { const f = future[0]; if (!f) return; setFuture(future.slice(1)); setPast([...past, latest.current]); write(f, false); },
    clear: () => write({}),
    holdRest: () => { const n = { ...latest.current }; for (const u of todo.missing) n[u] = { type: "hold", unit: u }; write(n); },
    copyIn: (list: Order[]) => { const n = { ...latest.current }; for (const o of list) if (map[o.unit] && acting.includes(map[o.unit].power)) n[o.unit] = o; write(n); },
  };
}
export type OrdersHook = ReturnType<typeof useOrders>;
export const unitAt = (units: Unit[], p: string) => units.find((u) => provOf(u.loc) === p);
