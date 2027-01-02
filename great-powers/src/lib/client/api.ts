"use client";
/** Talking to the server, remembering small things in this browser, sounds and notifications. */
import { useCallback, useEffect, useState } from "react";

export const BASE = "/great-powers";
export class ApiError extends Error { status: number; setup?: boolean; constructor(m: string, status: number, setup?: boolean) { super(m); this.status = status; this.setup = setup; } }

async function read<T>(r: Response): Promise<T> {
  let b: Record<string, unknown> = {};
  try { b = await r.json(); } catch { /* not JSON: a proxy page or an outage */ }
  if (!r.ok) throw new ApiError((b.error as string) || "The server didn't answer. Check your connection.", r.status, !!b.setup);
  return b as T;
}
const wrap = async <T>(f: () => Promise<Response>): Promise<T> => { let r: Response; try { r = await f(); } catch { throw new ApiError("You seem to be offline. Nothing was sent.", 0); } return read<T>(r); };
export const get = <T>(path: string) => wrap<T>(() => fetch(BASE + path, { cache: "no-store" }));
export const post = <T>(path: string, body: unknown) => wrap<T>(() => fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json", "x-gp": "1" }, body: JSON.stringify(body) }));

/** localStorage that never throws (private windows, full disks). */
export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem("gp:" + k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } },
  set(k: string, v: unknown) { try { if (v === undefined) localStorage.removeItem("gp:" + k); else localStorage.setItem("gp:" + k, JSON.stringify(v)); } catch { /* fine */ } },
};

export interface Prefs { sound: boolean; colorblind: boolean; anim: number; labels: "abbr" | "name" | "none"; terrain: boolean; arrows: boolean; political: boolean; stars: boolean; units: boolean; notify: { messages: boolean; turns: boolean; deadlines: boolean; quietFrom: number | null; quietTo: number | null; tz: string; mutedGames: string[] } }
export const PREFS: Prefs = { sound: true, colorblind: false, anim: 1, labels: "abbr", terrain: true, arrows: true, political: true, stars: true, units: true, notify: { messages: true, turns: true, deadlines: true, quietFrom: null, quietTo: null, tz: "America/Chicago", mutedGames: [] } };
export interface Me { id: string; name: string; prefs: Partial<Prefs> }

const loadPrefs = (): Prefs => ({ ...PREFS, ...store.get<Partial<Prefs>>("prefs", {}) });
export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [p, set] = useState<Prefs>(PREFS);
  useEffect(() => { const load = () => set(loadPrefs()); load(); addEventListener("gp-prefs", load); return () => removeEventListener("gp-prefs", load); }, []);
  const change = useCallback((x: Partial<Prefs>) => { const n = { ...loadPrefs(), ...x }; store.set("prefs", n); dispatchEvent(new Event("gp-prefs")); if (x.notify) post("/api/me", { prefs: { notify: n.notify } }).catch(() => {}); }, []);
  return [p, change];
}

export function useMe() {
  const [me, setMe] = useState<Me | null | undefined>(undefined), [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(() => get<{ me: Me | null }>("/api/me").then((r) => { setMe(r.me); setError(null); }, (e) => { setError(e); setMe(null); }), []);
  useEffect(() => { void load(); }, [load]);
  return { me, setMe, error, reload: load };
}

// ---- sound: a few soft notes made on the spot, so there are no files to load ----
let ctx: AudioContext | null = null;
export function chime(kind: "message" | "turn" | "order" | "battle" | "win") {
  if (!loadPrefs().sound) return;
  try {
    ctx ??= new AudioContext(); const t = ctx.currentTime;
    const note = (f: number, at: number, len: number, vol = 0.05, type: OscillatorType = "triangle") => { const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(vol, t + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len); o.connect(g).connect(ctx!.destination); o.start(t + at); o.stop(t + at + len + 0.02); };
    if (kind === "message") { note(660, 0, 0.18); note(880, 0.09, 0.25); }
    if (kind === "turn") { note(196, 0, 0.5, 0.07); note(294, 0.14, 0.5, 0.06); note(392, 0.28, 0.8, 0.06); }
    if (kind === "order") note(520, 0, 0.06, 0.03, "sine");
    if (kind === "battle") { note(70, 0, 0.35, 0.14, "sine"); note(52, 0.05, 0.5, 0.1, "sine"); }
    if (kind === "win") [262, 330, 392, 523, 659].forEach((f, i) => note(f, i * 0.13, 0.9, 0.05));
  } catch { /* no sound is fine */ }
}

// ---- notifications ----
export const canPush = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** Returns null when it worked, or what to do about it. */
export async function turnOnPush(): Promise<string | null> {
  if (!canPush()) return /iphone|ipad/i.test(navigator.userAgent) ? "On an iPhone, first add the game to your home screen (Share, then Add to Home Screen) and open it from there." : "This browser can't show notifications.";
  if ((await Notification.requestPermission()) !== "granted") return "Notifications are blocked for this site. You can allow them in the browser's site settings.";
  const reg = await navigator.serviceWorker.ready, { key } = await get<{ key: string }>("/api/push");
  const bytes = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  await post("/api/push", { subscription: sub.toJSON() }); store.set("push", true);
  return null;
}
export async function turnOffPush() { try { const reg = await navigator.serviceWorker.getRegistration(BASE + "/"); await (await reg?.pushManager.getSubscription())?.unsubscribe(); } catch { /* already off */ } await post("/api/push", { subscription: null }); store.set("push", undefined); }

export function useNow(every = 1000) { const [n, set] = useState(0); useEffect(() => { const f = () => set(Date.now()); f(); const t = setInterval(f, every); return () => clearInterval(t); }, [every]); return n; }
export function countdown(ms: number): string {
  if (ms <= 0) return "0:00";
  const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}:${String(s % 60).padStart(2, "0")}`;
}
export const localTime = (t: number) => new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }).format(t);
