"use client";
/**
 * Keeps one match up to date in the browser. Asks the server only while the page is open and in use, less often when nothing
 * is happening, and never in a solo game. Each answer holds only what changed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Conversation, Message, PublicGame, Report, Sync } from "../game/types";
import { ApiError, chime, get, post } from "./api";

export type Turn = { n: number; report: Report };
export interface GameState { game: PublicGame | null; mine: NonNullable<Sync["mine"]> | null; convs: Conversation[]; msgs: Message[]; turns: Turn[]; error: ApiError | null; offline: boolean; skew: number }

export function useGame(id: string) {
  const [s, set] = useState<GameState>({ game: null, mine: null, convs: [], msgs: [], turns: [], error: null, offline: false, skew: 0 });
  const have = useRef({ v: 0, r: 0, m: "" }), busy = useRef(false), used = useRef(0), chatty = useRef(0), cur = useRef(s), alive = useRef(true), loadingTurns = useRef(false);
  useEffect(() => { cur.current = s; }, [s]);

  const take = useCallback((x: Sync | null) => {
    if (!x) return;
    const first = have.current.v === 0;
    have.current = { v: x.game?.version ?? have.current.v, r: x.rev, m: x.mine?.rev ?? have.current.m };
    if (x.msgs?.length) {
      const old = cur.current, mine = x.mine?.powers ?? old.mine?.powers ?? [], known = new Set(old.msgs.map((m) => m.id)), muted = new Set((x.convs ?? old.convs).filter((c) => c.muted).map((c) => c.id));
      if (x.msgs.some((m) => !known.has(m.id))) chatty.current = Date.now();
      if (!first && x.msgs.some((m) => !known.has(m.id) && m.from && !mine.includes(m.from) && !muted.has(m.conv))) chime("message");
    }
    set((o) => {
      const byId = new Map(o.msgs.map((m) => [m.id, m])); x.msgs?.forEach((m) => byId.set(m.id, m));
      return { ...o, game: x.game ?? o.game, mine: x.mine ?? o.mine, convs: x.convs ?? o.convs, msgs: x.msgs ? [...byId.values()].sort((a, b) => a.id - b.id) : o.msgs, error: null, offline: false, skew: x.now - Date.now() };
    });
  }, []);

  const sync = useCallback(async () => {
    if (busy.current || !alive.current) return; busy.current = true;
    try { const h = have.current; take(await get<Sync>(`/api/games/${id}?v=${h.v}&r=${h.r}&m=${encodeURIComponent(h.m)}`)); }
    catch (e) { const x = e as ApiError; set((o) => (x.status === 0 || x.status >= 500 ? { ...o, offline: true, error: o.game ? null : x } : { ...o, error: x })); }
    finally { busy.current = false; }
  }, [id, take]);

  /** Sends an action. Throws with a plain message if it was refused. */
  const act = useCallback(async <T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> => {
    used.current = Date.now();
    try { const r = await post<{ result: T; sync: Sync | null }>(`/api/games/${id}`, { ...body, have: have.current }); take(r.sync); return r.result; }
    catch (e) { if ((e as ApiError).status === 409) void sync(); throw e; }
  }, [id, take, sync]);

  // the asking rhythm
  useEffect(() => {
    alive.current = true; used.current = Date.now(); let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      const { game, offline } = cur.current, now = Date.now(), idle = now - used.current;
      let wait: number;
      if (document.hidden || idle > 600000) wait = 0;
      else if (offline) wait = 6000;
      else if (!game) wait = 3000;
      else if (game.config.solo) wait = 0;
      else if (game.status === "over") wait = 20000;
      else if (game.status === "lobby") wait = 3000;
      else {
        const quick = game.config.talk > 0 && game.config.talk <= 60;
        wait = now - chatty.current < 120000 ? 3000 : quick ? 4000 : idle < 60000 ? 8000 : 25000;
        if (game.deadline) { const left = game.deadline - (now + cur.current.skew); if (left > -5000 && left < wait) wait = Math.max(400, left + 350); }
      }
      if (wait) t = setTimeout(async () => { await sync(); loop(); }, wait);
    };
    const wake = () => { if (document.hidden) return; used.current = Date.now(); clearTimeout(t); void sync().then(loop); };
    const touch = () => { const n = Date.now(), slept = n - used.current > 600000; used.current = n; if (slept) wake(); };
    void sync().then(loop);
    document.addEventListener("visibilitychange", wake); addEventListener("online", wake); addEventListener("pointerdown", touch); addEventListener("keydown", touch);
    return () => { alive.current = false; clearTimeout(t); document.removeEventListener("visibilitychange", wake); removeEventListener("online", wake); removeEventListener("pointerdown", touch); removeEventListener("keydown", touch); };
  }, [sync]);

  // finished turns, fetched once each
  const want = s.game?.lastReport ?? 0, got = s.turns.length ? s.turns[s.turns.length - 1].n : 0;
  useEffect(() => {
    if (want <= got || loadingTurns.current) return; loadingTurns.current = true;
    get<{ turns: Turn[] }>(`/api/games/${id}?get=history&after=${got || Math.max(0, want - 2)}`).then((r) => set((o) => ({ ...o, turns: [...o.turns, ...r.turns.filter((t) => !o.turns.some((x) => x.n === t.n))].sort((a, b) => a.n - b.n) }))).catch(() => {}).finally(() => { loadingTurns.current = false; });
  }, [id, want, got]);

  /** The whole campaign, for the history pages. Most visits only need the last turn. */
  const loadAll = useCallback(async () => {
    const t = cur.current.turns; if (!t.length || t[0].n === 1) return;
    const r = await get<{ turns: Turn[] }>(`/api/games/${id}?get=history&after=0`); set((o) => ({ ...o, turns: r.turns }));
  }, [id]);

  const older = useCallback(async (conv: string, before: number) => { const r = await get<{ msgs: Message[] }>(`/api/games/${id}?get=older&conv=${encodeURIComponent(conv)}&before=${before}`); set((o) => { const m = new Map(o.msgs.map((x) => [x.id, x])); r.msgs.forEach((x) => m.set(x.id, x)); return { ...o, msgs: [...m.values()].sort((a, b) => a.id - b.id) }; }); return r.msgs.length; }, [id]);

  const unread = useMemo(() => {
    const u: Record<string, number> = {}, mine = s.mine?.powers ?? [];
    for (const c of s.convs) u[c.id] = 0;
    const read = Object.fromEntries(s.convs.map((c) => [c.id, c.read]));
    for (const m of s.msgs) if (m.from && !mine.includes(m.from) && m.id > (read[m.conv] ?? 0) && m.conv in u) u[m.conv]++;
    return u;
  }, [s.msgs, s.convs, s.mine]);
  const markRead = useCallback((conv: string, upTo: number) => {
    const c = cur.current.convs.find((x) => x.id === conv); if (!c || c.read >= upTo) return;
    set((o) => ({ ...o, convs: o.convs.map((x) => (x.id === conv ? { ...x, read: upTo } : x)) }));
    post(`/api/games/${id}`, { type: "read", conv, id: upTo, have: have.current }).catch(() => {});
  }, [id]);
  return { ...s, sync, act, loadAll, older, unread, markRead };
}
export type GameHook = ReturnType<typeof useGame>;
