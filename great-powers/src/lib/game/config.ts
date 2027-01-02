/** Lobby settings, clock presets and deadlines. Shared by the server and the pages. */
import type { Power } from "../map/provinces";
import { POWERS } from "../map/provinces";
import { VARIANTS, type VariantId } from "../engine/variants";
import type { Difficulty } from "../ai/search";

export type Speed = "untimed" | "classic" | "quick" | "blitz" | "slow" | "custom";
export interface Config {
  variant: VariantId;
  solo: boolean;
  assign: "random" | "choose" | "host";
  speed: Speed;
  /** Minutes. 0 means no limit. */
  first: number; talk: number; write: number; retreat: number; build: number;
  /** House rule: negotiate and write orders in one window. */
  combined: boolean;
  /** Move on as soon as everybody is done. */
  early: boolean;
  /** House rule: talk at any time, also during orders, retreats and builds. */
  talkAlways: boolean;
  /** House rule: eliminated players may still send messages. */
  ghosts: boolean;
  weekends: boolean;
  tz: string;
  /** What a missed deadline uses: the saved draft, or nothing (units hold). */
  missed: "draft" | "hold";
  /** Missed movement turns before a computer steps in. 0 = never. */
  takeover: number;
  replace: boolean;
  endYear: number;
  matchHours: number;
  ai: Difficulty;
  aiBy: Partial<Record<Power, Difficulty>>;
}

type Times = Pick<Config, "first" | "talk" | "write" | "retreat" | "build">;
export const SPEEDS: Record<Exclude<Speed, "custom">, { name: string; about: string; t: Times }> = {
  untimed: { name: "No clock", about: "The turn ends when everybody is done.", t: { first: 0, talk: 0, write: 0, retreat: 0, build: 0 } },
  slow: { name: "Over days", about: "Check in when you like. One deadline a day by default.", t: { first: 1440, talk: 1320, write: 120, retreat: 720, build: 720 } },
  classic: { name: "Classic evening", about: "30 minutes to talk first, then 15 a turn.", t: { first: 30, talk: 15, write: 5, retreat: 3, build: 3 } },
  quick: { name: "Quick game", about: "5 minutes first, then 3 a turn.", t: { first: 5, talk: 3, write: 1, retreat: 1, build: 1 } },
  blitz: { name: "Blitz", about: "90 seconds to talk, 30 to write.", t: { first: 1.5, talk: 1.5, write: 0.5, retreat: 0.5, build: 0.5 } },
};
export const DEFAULT: Config = {
  variant: "standard", solo: false, assign: "random", speed: "slow", ...SPEEDS.slow.t, combined: false, early: true, talkAlways: false, ghosts: false, weekends: false, tz: "America/Chicago",
  missed: "draft", takeover: 2, replace: false, endYear: 0, matchHours: 0, ai: "normal", aiBy: {},
};

const num = (x: unknown, lo: number, hi: number, d: number) => { const n = Number(x); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const LEVELS: Difficulty[] = ["easy", "normal", "hard"];
/** Takes whatever a browser sent and returns settings that are safe to use. */
export function cleanConfig(raw: unknown, base: Config = DEFAULT): Config {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Config>, c: Config = { ...base, aiBy: { ...base.aiBy } };
  if (r.variant && r.variant in VARIANTS) c.variant = r.variant;
  if (r.assign && ["random", "choose", "host"].includes(r.assign)) c.assign = r.assign;
  if (r.speed && (r.speed === "custom" || r.speed in SPEEDS)) { c.speed = r.speed; if (r.speed !== "custom") Object.assign(c, SPEEDS[r.speed as "quick"].t); }
  if (c.speed === "custom") for (const k of ["first", "talk", "write", "retreat", "build"] as const) if (r[k] !== undefined) { const n = num(r[k], 0, 20160, c[k]); c[k] = n > 0 ? Math.max(0.5, n) : 0; }
  for (const k of ["combined", "early", "talkAlways", "ghosts", "weekends", "replace"] as const) if (typeof r[k] === "boolean") c[k] = r[k];
  if (typeof r.tz === "string" && validZone(r.tz)) c.tz = r.tz;
  if (r.missed === "draft" || r.missed === "hold") c.missed = r.missed;
  if (r.takeover !== undefined) c.takeover = Math.round(num(r.takeover, 0, 3, c.takeover));
  if (r.endYear !== undefined) { const y = Math.round(num(r.endYear, 0, 1960, 0)), first = VARIANTS[c.variant].startYear; c.endYear = y > 0 ? Math.max(first, y) : 0; }
  if (r.matchHours !== undefined) c.matchHours = num(r.matchHours, 0, 2400, 0);
  if (r.ai && LEVELS.includes(r.ai)) c.ai = r.ai;
  if (r.aiBy && typeof r.aiBy === "object") for (const p of POWERS) { const v = r.aiBy[p]; if (v && LEVELS.includes(v)) c.aiBy[p] = v; }
  // with no clock there is nothing to end the final writing window, and nobody can miss a turn
  if (!c.talk) c.write = 0;
  return c;
}
export function validZone(tz: string): boolean { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz.length < 60; } catch { return false; } }

export type Stage = "talk" | "orders" | "retreats" | "builds";
export function minutesFor(c: Config, stage: Stage, firstTurn: boolean): number {
  if (c.solo) return 0;
  if (stage === "talk") return (firstTurn ? c.first : c.talk) + (c.combined ? c.write : 0);
  return stage === "orders" ? c.write : stage === "retreats" ? c.retreat : c.build;
}
/** Is there a separate window for writing orders, with talking closed? */
export const hasWriting = (c: Config) => !c.solo && !c.combined && c.talk > 0 && c.write > 0;

const weekday = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(ms);
const weekend = (ms: number, tz: string) => ["Sat", "Sun"].includes(weekday(ms, tz));
/**
 * When a window that starts now ends. With weekend pauses, time doesn't run on Saturday or Sunday in the host's time zone.
 * Everything is counted in real elapsed time, so clock changes in spring and fall never shorten or lengthen a turn.
 */
export function deadline(start: number, minutes: number, c: Pick<Config, "weekends" | "tz">): number | null {
  if (!minutes) return null;
  let left = minutes * 60000, t = start;
  if (!c.weekends) return t + left;
  const step = 15 * 60000;
  while (left > 0) {
    const next = Math.min(t + step - (t % step || 0) || t + step, t + step), d = next - t;
    if (!weekend(t, c.tz)) { if (d >= left) return t + left; left -= d; }
    t = next;
  }
  return t;
}
export function speedText(c: Config): string {
  if (c.solo || !c.talk) return "No clock";
  const f = (m: number) => (m >= 1440 && m % 1440 === 0 ? `${m / 1440} day${m > 1440 ? "s" : ""}` : m >= 60 && m % 30 === 0 ? `${m / 60} h` : m >= 1 ? `${m} min` : `${Math.round(m * 60)} sec`);
  return c.combined ? `${f(c.talk + c.write)} a turn` : `${f(c.talk)} to talk, ${f(c.write)} to write`;
}
