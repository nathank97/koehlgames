"use client";
/**
 * The campaign map. It only draws and reports taps; what a tap means is decided elsewhere.
 * While you drag or pinch, the finished picture is moved as one piece (cheap). When you stop, it is redrawn sharp.
 */
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import geo from "@/lib/map/geometry.json";
import { CENTERS, POWER_INFO, PROVINCES, PROVINCE_IDS, coastOf, provOf, type Power } from "@/lib/map/provinces";
import type { Unit } from "@/lib/engine/types";
import { ARMY, DEFS, FLEET } from "./pieces";

type XY = [number, number];
const AT = geo.at as unknown as Record<string, { u: XY; l: XY; c?: XY; coast?: Record<string, XY> }>;
const LAND = geo.land as Record<string, string>, SEA = geo.sea as Record<string, string>;
export const spot = (loc: string): XY => { const a = AT[provOf(loc)], c = coastOf(loc); return (c && a.coast?.[c]) || a.u; };

export interface Arrow { id: string; kind: "move" | "hold" | "support" | "convoy" | "retreat" | "build" | "remove" | "note"; /** words pinned to a province */ note?: string; from: string; to?: string; /** for support and convoy: the unit being helped */ via?: string; /** what a build will be */ unit?: "A" | "F"; color: string; state?: "plan" | "draft" | "ok" | "fail" | "cut"; dim?: boolean }
export interface View { terrain: boolean; political: boolean; stars: boolean; units: boolean; labels: "abbr" | "name" | "none"; colorblind: boolean }
export const VIEW: View = { terrain: true, political: true, stars: true, units: true, labels: "abbr", colorblind: false };
export interface MapHandle { reset(): void; focus(provs: string[], zoom?: number): void; zoom(by: number): void; /** Where a province is on the screen right now. */ where(loc: string): XY }
export interface MapProps {
  ref?: Ref<MapHandle>;
  units: Unit[]; centers: Record<string, Power>; view?: View;
  dislodged?: Unit[]; selected?: string | null; targets?: Set<string>; soft?: Set<string>; clash?: string[]; build?: string[]; threatened?: Set<string>;
  arrows?: Arrow[]; onPick?: (prov: string, loc?: string) => void; remember?: string; /** Where a phone looks first. */ start?: string[]; moving?: number; still?: boolean; label?: string;
}

/** A second set of colors, told apart by lightness too, with patterns on top. */
const CB: Record<Power, string> = { england: "#0b3c6f", france: "#74b3e8", germany: "#33363b", austria: "#c8502b", italy: "#2c8a7a", russia: "#f1ecdd", turkey: "#e8b93b" };
export const colorOf = (p: Power, cb = false) => (cb ? CB[p] : POWER_INFO[p].color);
const NEUTRAL = "#cfba90";
const light = (p?: Power) => !p || p === "russia" || p === "turkey" || p === "france";

/** Everything that only changes when a center changes hands. */
const Ground = memo(function Ground({ centers, view }: { centers: Record<string, Power>; view: View }) {
  const fill = (p: string) => { const o = view.political ? (PROVINCES[p].center ? centers[p] : ownerNear(p, centers)) : PROVINCES[p].country; return o ? colorOf(o, view.colorblind) : NEUTRAL; };
  const pat = (p: string) => { const o = PROVINCES[p].center ? centers[p] : ownerNear(p, centers); return view.colorblind && o ? `url(#cb-${o})` : ""; };
  return (
    <g>
      <rect x="-1400" y="-1200" width={geo.w + 2800} height={geo.h + 2400} fill="#15304c" />
      {PROVINCE_IDS.filter((p) => SEA[p]).map((p) => <path key={p} d={SEA[p]} fill="url(#gp-sea)" />)}
      <g fill="none" stroke="#a9cdd6" strokeLinejoin="round" pointerEvents="none">
        <path d={geo.coast} strokeWidth="38" opacity=".06" /><path d={geo.coast} strokeWidth="24" opacity=".08" /><path d={geo.coast} strokeWidth="12" opacity=".13" /><path d={geo.coast} strokeWidth="5" opacity=".26" />
        <path d={geo.sealines} strokeWidth="1.5" opacity=".5" strokeDasharray="8 5" stroke="#c6dde4" />
      </g>
      <g pointerEvents="none"><path d={geo.isles} fill="#b6a37b" stroke="#2a2013" strokeWidth="1.1" /><path d={geo.swiss} fill="#a5967a" /></g>
      {Object.keys(LAND).map((p) => <path key={p} d={LAND[p]} fill={fill(p)} className="land" />)}
      {view.colorblind && Object.keys(LAND).map((p) => pat(p) && <path key={p} d={LAND[p]} fill={pat(p)} pointerEvents="none" />)}
      <g pointerEvents="none">
        {view.terrain && <image href="/great-powers/terrain.webp" width={geo.w} height={geo.h} preserveAspectRatio="none" />}
        {view.terrain && <path d={geo.rivers} fill="none" stroke="#2c5470" strokeWidth="1.3" opacity=".42" />}
        <path d={geo.lakes + geo.inland} fill="#2a4d6c" stroke="#1a2c3d" strokeWidth="1" />
        {Object.keys(LAND).map((p) => <path key={p} d={LAND[p]} fill="none" stroke="#1e160c" strokeOpacity=".5" strokeWidth="1.4" />)}
        <path d={geo.nations} fill="none" stroke="#1a1208" strokeWidth="3.4" strokeLinejoin="round" /><path d={geo.coast} fill="none" stroke="#17110a" strokeWidth="2.1" strokeLinejoin="round" />
        {(["cross", "kiel"] as const).map((k) => { const [[a, b], [c, d]] = geo.spots[k] as XY[]; return <path key={k} d={`M${a} ${b}L${c} ${d}`} stroke="#fbf3dc" strokeWidth="9" strokeDasharray="2.2 2.6" opacity=".85" />; })}
        <Rose />
        <path d={`M-1400-1200H${geo.w + 1400}V${geo.h + 1200}H-1400zM0 0V${geo.h}H${geo.w}V0z`} fill="#101f33" />
        <rect width={geo.w} height={geo.h} fill="none" stroke="#b8914a" strokeWidth="5" /><rect x="-9" y="-9" width={geo.w + 18} height={geo.h + 18} fill="none" stroke="#b8914a" strokeWidth="1.6" />
      </g>
    </g>
  );
});
/** Land without a center takes the color of its home country while that country still stands there. */
function ownerNear(p: string, centers: Record<string, Power>): Power | undefined { const c = PROVINCES[p].country; return c && CENTERS.some((x) => centers[x] === c) ? c : undefined; }

const Rose = () => (
  <g transform="translate(100 118)" opacity=".62" fill="none" stroke="#d9c48d">
    <circle r="58" strokeWidth="1.4" /><circle r="52" strokeWidth=".7" /><circle r="17" strokeWidth=".9" />
    {Array.from({ length: 32 }, (_, i) => <path key={i} d={`M0-52V${i % 4 ? -48 : -44}`} strokeWidth=".8" transform={`rotate(${i * 11.25})`} />)}
    {[45, 135, 225, 315].map((a) => <path key={a} d="M0-38L5-5 0 0-5-5z" fill="#8f7a4a" strokeWidth=".8" transform={`rotate(${a})`} />)}
    {[0, 90, 180, 270].map((a) => <g key={a} transform={`rotate(${a})`}><path d="M0-50L7-7 0 0z" fill="#d9c48d" stroke="none" /><path d="M0-50L-7-7 0 0z" fill="#5f5232" stroke="#d9c48d" strokeWidth=".6" /></g>)}
    <text y="-63" textAnchor="middle" fill="#d9c48d" stroke="none" fontSize="17" className="maplabel">N</text>
  </g>
);

const Piece = memo(function Piece({ type }: { type: "A" | "F" }) { return <g dangerouslySetInnerHTML={{ __html: type === "A" ? ARMY : FLEET }} />; });
/** One or two words of a unit for screen readers. */
const unitTitle = (u: Unit) => `${POWER_INFO[u.power].adj} ${u.type === "A" ? "army" : "fleet"} in ${PROVINCES[provOf(u.loc)].name}`;

/** Curved so that two units moving toward each other don't draw on the same line. */
function curve(a: XY, b: XY, bend = 0.13, cutEnd = 20, cutStart = 14) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, cx = (a[0] + b[0]) / 2 - dy * bend, cy = (a[1] + b[1]) / 2 + dx * bend;
  const t1 = Math.min(0.42, cutStart / len), t2 = 1 - Math.min(0.42, cutEnd / len), pt = (t: number): XY => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * cx + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * cy + t * t * b[1]];
  const s = pt(t1), e = pt(t2), m = pt(0.5), q: XY = [2 * m[0] - (s[0] + e[0]) / 2, 2 * m[1] - (s[1] + e[1]) / 2];
  const ang = Math.atan2(e[1] - q[1], e[0] - q[0]);
  return { d: `M${s[0].toFixed(1)} ${s[1].toFixed(1)}Q${q[0].toFixed(1)} ${q[1].toFixed(1)} ${e[0].toFixed(1)} ${e[1].toFixed(1)}`, end: e, ang, mid: m };
}
function ArrowMark({ a, k }: { a: Arrow; k: number }) {
  const from = spot(a.from), bad = a.state === "fail" || a.state === "cut", color = bad ? "#8d877b" : a.color, w = 5.5 * k, cls = `arrow ${a.state ?? ""} ${a.dim ? "dim" : ""}`;
  const head = (c: { end: XY; ang: number }, size = 1) => <path d="M7 0L-9-8.5-5 0-9 8.5z" transform={`translate(${c.end[0]} ${c.end[1]}) rotate(${(c.ang * 180) / Math.PI}) scale(${k * size})`} fill={color} stroke="#120d06" strokeWidth="1.4" />;
  const cross = (p: XY) => <g transform={`translate(${p[0]} ${p[1]}) scale(${k})`}><circle r="9" fill="#2b1a14" stroke="#e7d6ac" strokeWidth="1.2" /><path d="M-4-4L4 4M4-4L-4 4" stroke="#ff8f7a" strokeWidth="2.6" strokeLinecap="round" /></g>;
  if (a.kind === "hold" || (a.kind === "support" && !a.to && !a.via)) return <g className={cls}><ellipse cx={from[0]} cy={from[1] + 4} rx={33 * k} ry={23 * k} fill="none" stroke="#120d06" strokeWidth={w * 0.95} opacity=".5" /><ellipse cx={from[0]} cy={from[1] + 4} rx={33 * k} ry={23 * k} fill="none" stroke={color} strokeWidth={w * 0.55} /></g>;
  if (a.kind === "build" || a.kind === "remove") return <g className={cls} transform={`translate(${from[0]} ${from[1]}) scale(${k})`}><circle r="30" fill="none" stroke={a.kind === "build" ? "#f2d27a" : "#ff8f7a"} strokeWidth="3.5" strokeDasharray="7 4" />{a.unit && <g opacity=".82" style={{ color: a.color }}><Piece type={a.unit} /></g>}</g>;
  if (a.kind === "note") { const t = (a.note ?? "").slice(0, 40), w2 = t.length * 7.4 + 16; return <g className={cls} transform={`translate(${from[0]} ${from[1] - 30 * k}) scale(${k * 1.6})`}><path d={`M${-w2 / 2}-13H${w2 / 2}V9H6L0 17-6 9H${-w2 / 2}z`} fill="#fbf3da" stroke="#3a2a14" strokeWidth="1.3" /><text textAnchor="middle" y="3" fontSize="14" fill="#20170b" fontFamily="var(--body)">{t}</text></g>; }
  if (a.kind === "move" || a.kind === "retreat") {
    const c = curve(from, spot(a.to!)), col = a.kind === "retreat" && !bad ? "#ffb13d" : color;
    return <g className={cls}><path d={c.d} fill="none" stroke="#120d06" strokeWidth={w * 1.5} opacity=".55" strokeLinecap="round" /><path d={c.d} fill="none" stroke={col} strokeWidth={w * 0.85} strokeLinecap="round" strokeDasharray={a.state === "plan" ? `${10 * k} ${7 * k}` : undefined} />{head(c, 1.15)}{bad && cross(c.mid)}</g>;
  }
  if (a.kind === "support") {
    const target = spot(a.via!), goal = a.to ? curve(target, spot(a.to)).mid : target, c = curve(from, goal, 0.05, a.to ? 5 : 27 * k);
    return <g className={cls}><path d={c.d} fill="none" stroke="#120d06" strokeWidth={w * 1.1} opacity=".5" strokeLinecap="round" /><path d={c.d} fill="none" stroke={color} strokeWidth={w * 0.6} strokeDasharray={`${9 * k} ${6 * k}`} strokeLinecap="round" />{a.to ? <circle cx={c.end[0]} cy={c.end[1]} r={6 * k} fill={color} stroke="#120d06" strokeWidth="1.3" /> : <ellipse cx={target[0]} cy={target[1] + 4} rx={34 * k} ry={24 * k} fill="none" stroke={color} strokeWidth={w * 0.5} strokeDasharray={`${9 * k} ${6 * k}`} />}{bad && cross(c.mid)}</g>;
  }
  const A = spot(a.via!), B = spot(a.to!), c1 = curve(A, from, 0.06, 4, 20), c2 = curve(from, B, 0.06, 24, 4), col = bad ? color : "#8fd3ff";
  return <g className={cls}>{[c1, c2].map((c, i) => <g key={i}><path d={c.d} fill="none" stroke="#0a1626" strokeWidth={w} opacity=".5" strokeLinecap="round" /><path d={c.d} fill="none" stroke={col} strokeWidth={w * 0.62} strokeDasharray={`.1 ${8 * k}`} strokeLinecap="round" /></g>)}<circle cx={from[0]} cy={from[1]} r={31 * k} fill="none" stroke={col} strokeWidth={w * 0.4} strokeDasharray={`.1 ${7 * k}`} strokeLinecap="round" />{bad && cross(c1.mid)}</g>;
}

const OVER = 0.3; // how far the picture reaches past the window on each side, so a drag has something to show
const MINZ = 0.9, MAXZ = 7;

export function GameMap(props: MapProps) {
  const { units, centers, view = VIEW, dislodged = [], selected, targets, soft, clash = [], build = [], threatened, arrows = [], onPick, remember, start: startAt, moving = 0, still, label = "Map of Europe", ref } = props;
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), size = useRef({ w: 1, h: 1 });
  /** Center of the window in map units, and zoom relative to "the whole map fits". */
  const cam = useRef({ x: geo.w / 2, y: geo.h / 2, z: 1 }), drawn = useRef({ x: 0, y: 0, z: 1 }), timer = useRef<ReturnType<typeof setTimeout>>(undefined), glide = useRef(0);
  const [px, setPx] = useState(0.5), [ready, setReady] = useState(false), [near, setNear] = useState<{ x: number; y: number; list: string[] } | null>(null);

  const fit = () => Math.min(size.current.w / geo.w, size.current.h / geo.h);
  /** On a phone held upright, start by filling the height, not by showing a tiny strip. */
  const from = useRef(startAt);
  const homeZoom = () => { const { w, h } = size.current, f = fit(); return Math.min(2.4, Math.max(1, Math.min((h * 0.92) / (geo.h * f), 2.4) * (w < h ? 0.96 : 0) || 1)); };
  const clampCam = () => { const c = cam.current, s = fit() * c.z, hw = size.current.w / s / 2, hh = size.current.h / s / 2, m = 60; c.z = Math.min(MAXZ, Math.max(MINZ, c.z)); c.x = hw * 2 >= geo.w + m * 2 ? geo.w / 2 : Math.min(geo.w + m - hw, Math.max(hw - m, c.x)); c.y = hh * 2 >= geo.h + m * 2 ? geo.h / 2 : Math.min(geo.h + m - hh, Math.max(hh - m, c.y)); };
  const commit = useCallback(() => {
    const s = svg.current; if (!s) return; const { w, h } = size.current, c = cam.current, px = fit() * c.z, W = (w * (1 + OVER * 2)) / px, H = (h * (1 + OVER * 2)) / px;
    s.setAttribute("viewBox", `${c.x - W / 2} ${c.y - H / 2} ${W} ${H}`); s.style.transform = ""; drawn.current = { ...c };
    setPx(Math.round(px * 40) / 40 || 0.025);
    if (remember) try { sessionStorage.setItem("gp-cam:" + remember, JSON.stringify(c)); localStorage.setItem("gp-cam:" + remember, JSON.stringify(c)); } catch { /* fine */ }
  }, [remember]);
  const slide = useCallback(() => {
    clampCam(); const s = svg.current; if (!s) return; const c = cam.current, d = drawn.current, f = fit(), r = c.z / d.z;
    s.style.transform = `translate(${(d.x - c.x) * f * c.z}px, ${(d.y - c.y) * f * c.z}px) scale(${r})`;
    clearTimeout(timer.current); timer.current = setTimeout(commit, r > 1.7 || r < 0.6 ? 60 : 140);
    // clampCam only reads refs, so it never goes stale
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit]);
  const flyTo = useCallback((to: { x: number; y: number; z: number }) => {
    cancelAnimationFrame(glide.current); const a = { ...cam.current }, t0 = performance.now(), ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 420;
    const step = (t: number) => { const p = Math.min(1, (t - t0) / ms), e = 1 - (1 - p) ** 3; cam.current = { x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e, z: a.z * (to.z / a.z) ** e }; slide(); if (p < 1) glide.current = requestAnimationFrame(step); };
    glide.current = requestAnimationFrame(step);
  }, [slide]);
  useImperativeHandle(ref, () => ({
    reset: () => flyTo({ x: geo.w / 2, y: geo.h / 2, z: 1 }),
    zoom: (by) => flyTo({ ...cam.current, z: Math.min(MAXZ, Math.max(MINZ, cam.current.z * by)) }),
    focus: (provs, zoom) => { const p = provs.map(spot); if (!p.length) return; const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), w = Math.max(...xs) - Math.min(...xs) + 260, h = Math.max(...ys) - Math.min(...ys) + 240, f = fit(); flyTo({ x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2, z: zoom ?? Math.min(4, Math.max(1, Math.min(size.current.w / (w * f), size.current.h / (h * f)))) }); },
    where: (loc) => { const r = box.current!.getBoundingClientRect(), [x, y] = spot(loc), s = fit() * cam.current.z; return [r.left + r.width / 2 + (x - cam.current.x) * s, r.top + r.height / 2 + (y - cam.current.y) * s]; },
  }), [flyTo]);

  useLayoutEffect(() => {
    const el = box.current!; let first = true;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; size.current = { w: r.width, h: r.height };
      if (first) { first = false; let c: typeof cam.current | null = null; if (remember) try { c = JSON.parse(localStorage.getItem("gp-cam:" + remember) || "null"); } catch { /* fresh start */ } cam.current = c && Number.isFinite(c.x + c.y + c.z) ? c : { x: r.width < r.height ? (from.current?.length ? from.current.reduce((n, l) => n + spot(l)[0], 0) / from.current.length : geo.w * 0.47) : geo.w * 0.5, y: geo.h / 2, z: homeZoom() }; setReady(true); }
      clampCam(); commit();
    });
    ro.observe(el); return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit, remember]);

  // ---- hands ----
  const pts = useRef(new Map<number, { x: number; y: number }>()), start = useRef<{ x: number; y: number; t: number; moved: boolean; cam: { x: number; y: number; z: number }; dist: number; mid: { x: number; y: number } } | null>(null), lastTap = useRef(0);
  const toMap = (cx: number, cy: number): XY => { const r = box.current!.getBoundingClientRect(), s = fit() * cam.current.z; return [cam.current.x + (cx - r.left - r.width / 2) / s, cam.current.y + (cy - r.top - r.height / 2) / s]; };
  const zoomAt = (cx: number, cy: number, by: number) => { const c = cam.current, [mx, my] = toMap(cx, cy), z = Math.min(MAXZ, Math.max(MINZ, c.z * by)), r = c.z / z; cam.current = { x: mx - (mx - c.x) * r, y: my - (my - c.y) * r, z }; slide(); };
  useEffect(() => { const el = box.current!; const wheel = (e: WheelEvent) => { e.preventDefault(); cancelAnimationFrame(glide.current); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0016))); }; el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel); });
  const begin = () => { const p = [...pts.current.values()], mid = { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length }; start.current = { ...mid, t: performance.now(), moved: start.current?.moved ?? false, cam: { ...cam.current }, dist: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0, mid }; };
  const down = (e: React.PointerEvent) => { if (e.button > 0) return; cancelAnimationFrame(glide.current); setNear(null); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.current.size === 1) start.current = null; begin(); };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !start.current) return; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.current.values()], s = start.current, mid = { x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length };
    if (!s.moved && Math.hypot(mid.x - s.mid.x, mid.y - s.mid.y) < 7 && p.length < 2) return;
    if (!s.moved) { s.moved = true; try { box.current!.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } }
    const z = p.length > 1 && s.dist ? Math.min(MAXZ, Math.max(MINZ, (s.cam.z * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / s.dist)) : s.cam.z, r = box.current!.getBoundingClientRect(), f = fit();
    // the spot under the fingers stays under the fingers
    const ax = s.cam.x + (s.mid.x - r.left - r.width / 2) / (f * s.cam.z), ay = s.cam.y + (s.mid.y - r.top - r.height / 2) / (f * s.cam.z);
    cam.current = { x: ax - (mid.x - r.left - r.width / 2) / (f * z), y: ay - (mid.y - r.top - r.height / 2) / (f * z), z }; slide();
  };
  const provAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-p]") as HTMLElement | null)?.dataset.p;
  const up = (e: React.PointerEvent) => {
    if (!pts.current.delete(e.pointerId)) return; const s = start.current;
    if (pts.current.size) { begin(); return; }
    start.current = null; if (!s || s.moved || e.type === "pointercancel") return;
    byMouse.current = e.pointerType === "mouse"; const now = performance.now(), here = provAt(e.clientX, e.clientY);
    lastTap.current = now;
    if (!onPick) return;
    // a fingertip covers more than one small province: work out which one was meant, or ask
    if (e.pointerType !== "mouse") {
      const seen = new Map<string, number>(); if (here) seen.set(here, 2);
      for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, rad = i % 2 ? 15 : 9, p = provAt(e.clientX + Math.cos(a) * rad, e.clientY + Math.sin(a) * rad); if (p) seen.set(p, (seen.get(p) ?? 0) + 1); }
      const wanted = [...seen.keys()].filter((p) => targets?.has(p));
      if (wanted.length === 1) return onPick(wanted[0]);
      const pool = (wanted.length ? wanted : [...seen.keys()]).sort((a, b) => seen.get(b)! - seen.get(a)!), px = fit() * cam.current.z;
      if (pool.length > 1 && (wanted.length > 1 || (px < 0.75 && seen.get(pool[0])! < 9 && pool.some((p) => SMALL.has(p))))) { const r = box.current!.getBoundingClientRect(); setNear({ x: Math.min(r.width - 150, Math.max(8, e.clientX - r.left - 70)), y: Math.min(r.height - 40 - pool.length * 42, Math.max(8, e.clientY - r.top + 14)), list: pool.slice(0, 5) }); return; }
      if (pool[0]) onPick(pool[0]); return;
    }
    if (here) onPick(here);
  };
  const byMouse = useRef(true), dbl = (e: React.MouseEvent) => { if (byMouse.current) { zoomAt(e.clientX, e.clientY, 1.8); } };

  /** Pieces and names shrink more slowly than the map, so they stay readable from afar. */
  const k = Math.min(2.2, Math.max(0.8, 29 / (48 * px))), lab = Math.min(24, Math.max(11, 11.5 / px)), ground = useMemo(() => <Ground centers={centers} view={view} />, [centers, view]);
  /** A name steps aside when a large piece stands on it. */
  const full = new Set(units.map((u) => provOf(u.loc)));
  const labelAt = (p: string): XY => { const a = AT[p], [x, y] = a.l; if (!full.has(p) || !view.units) return [x, y]; const u = spot(units.find((q) => provOf(q.loc) === p)!.loc), dx = x - u[0], dy = y - u[1], need = 17 * k + lab * 0.45; return Math.abs(dx) < 28 * k + lab && Math.abs(dy) < need ? (Math.abs(dx) > 30 * k ? [u[0] + Math.sign(dx) * (28 * k + lab), y] : [x, u[1] + (dy < 0 ? -need : need)]) : [x, y]; };
  const out = new Set(dislodged.map((u) => provOf(u.loc)));
  return (
    <div ref={box} className={`map ${still ? "still" : ""}`} role="application" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={dbl}>
      <svg ref={svg} className="mapsvg" style={{ left: `${-OVER * 100}%`, top: `${-OVER * 100}%`, width: `${100 + OVER * 200}%`, height: `${100 + OVER * 200}%`, visibility: ready ? "visible" : "hidden" }} preserveAspectRatio="xMidYMid meet">
        <defs>
          <g dangerouslySetInnerHTML={{ __html: DEFS }} />
          <radialGradient id="gp-sea" gradientUnits="userSpaceOnUse" cx="900" cy="850" r="1300"><stop offset="0" stopColor="#2e5475" /><stop offset=".6" stopColor="#1f3f5f" /><stop offset="1" stopColor="#15304c" /></radialGradient>
          {(Object.keys(CB) as Power[]).map((p, i) => <pattern key={p} id={`cb-${p}`} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform={`rotate(${[45, 0, 90, -45, 45, 0, 20][i]})`}>{i === 1 || i === 5 ? <circle cx="7" cy="7" r="1.7" fill="#000" opacity=".25" /> : <path d="M0 7H14" stroke={light(p) ? "#000" : "#fff"} strokeWidth={i === 4 ? 3 : 1.6} opacity=".22" />}</pattern>)}
        </defs>
        {ground}
        <g pointerEvents="none">
          {[...(soft ?? [])].map((p) => <path key={p} d={LAND[p] ?? SEA[p]} className="soft" />)}
          {[...(targets ?? [])].map((p) => <path key={p} d={LAND[p] ?? SEA[p]} className="target" />)}
          {selected && <path d={LAND[selected] ?? SEA[selected]} className="sel" />}
        </g>
        {view.stars && <g pointerEvents="none">{CENTERS.map((c) => { const o = centers[c], [x, y] = AT[c].c!; return <g key={c} transform={`translate(${x} ${y}) scale(${Math.max(0.85, k * 0.9)})`} className={`star ${threatened?.has(c) ? "danger" : ""} ${build.includes(c) ? "site" : ""}`}><circle r="8.6" fill={o ? "#f7eed6" : "none"} stroke={o ? colorOf(o, view.colorblind) : "#2a1d0f"} strokeWidth={o ? 2.6 : 1.5} /><circle r="8.9" fill="none" stroke="#1a1208" strokeWidth=".9" /><path d="M0-5.8L1.7-1.9 5.8-1.7 2.6 1 3.6 5.1 0 2.9-3.6 5.1-2.6 1-5.8-1.7-1.7-1.9z" fill={o ? "#7c1d1d" : "#2a1d0f"} /></g>; })}</g>}
        {view.labels !== "none" && <g pointerEvents="none" className="maplabel" textAnchor="middle">{PROVINCE_IDS.map((p) => { const P = PROVINCES[p], [x, y] = labelAt(p), sea = P.type === "sea", o = P.center ? centers[p] : ownerNear(p, centers), dark = light(o); return <text key={p} x={x} y={y + lab * 0.32} fontSize={view.labels === "name" ? lab * 0.84 : sea ? lab * 1.15 : lab} fill={sea ? "#cfe2e8" : dark ? "#20170b" : "#fff7e2"} stroke={sea ? "#132640" : dark ? "#f6ecd2" : "#1a120a"} strokeOpacity={sea ? 0.5 : 0.55} className={sea ? "sea" : ""}>{view.labels === "name" ? P.name : P.abbr}</text>; })}</g>}
        <g pointerEvents="none">{arrows.filter((a) => a.kind === "convoy" || a.kind === "support" || a.kind === "hold").map((a) => <ArrowMark key={a.id} a={a} k={k} />)}</g>
        <g pointerEvents="none">{arrows.filter((a) => !(a.kind === "convoy" || a.kind === "support" || a.kind === "hold")).map((a) => <ArrowMark key={a.id} a={a} k={k} />)}</g>
        {clash.map((p) => { const [x, y] = AT[p].u; return <g key={p} pointerEvents="none" className="burst" transform={`translate(${x} ${y})`}><path d="M0-40L9-16 32-27 20-6 42 4 18 9 26 33 4 19-10 40-13 17-36 24-21 4-42-9-17-12-24-34-5-19z" transform={`scale(${k})`} /></g>; })}
        <g fill="transparent">{HIT.map((p) => <path key={p} data-p={p} d={LAND[p] ?? SEA[p]} className="hit"><title>{PROVINCES[p].name}</title></path>)}</g>
        {view.units && <g>{units.map((u) => { const [x, y] = spot(u.loc), p = provOf(u.loc), shove = out.has(p) ? -16 : 0; return <g key={unitKey(u)} data-p={p} className={`unit ${selected === p ? "on" : ""}`} style={{ transform: `translate(${x}px, ${y + shove * 0.4}px) scale(${k})`, color: colorOf(u.power, view.colorblind), transitionDuration: `${moving}ms` }}><title>{unitTitle(u)}</title><rect x="-30" y="-24" width="60" height="44" fill="transparent" /><Piece type={u.type} /></g>; })}
          {dislodged.map((u) => { const [x, y] = spot(u.loc), p = provOf(u.loc); return <g key={"d" + unitKey(u)} data-p={p} className="unit beaten" style={{ transform: `translate(${x + 24 * k}px, ${y + 24 * k}px) scale(${k * 0.9}) rotate(-9deg)`, color: colorOf(u.power, view.colorblind), transitionDuration: `${moving}ms` }}><title>{unitTitle(u)}, driven out</title><circle r="31" className="ring" /><Piece type={u.type} /></g>; })}</g>}
      </svg>
      {near && <div className="chooser" style={{ left: near.x, top: near.y }} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>{near.list.map((p) => <button key={p} onClick={() => { setNear(null); onPick?.(p); }}>{PROVINCES[p].name}</button>)}</div>}
    </div>
  );
}
/** Seas first: their drawn shapes run on underneath the land, and the land must win the tap. */
const HIT = [...PROVINCE_IDS].sort((a, b) => Number(PROVINCES[b].type === "sea") - Number(PROVINCES[a].type === "sea"));
/** Provinces easily missed with a finger when the whole map is showing. */
const SMALL = new Set("cly edi lvp yor wal lon bel hol den ruh tyr pie tus rom nap apu alb ser gre con ska hel iri eng vie boh pic bul par".split(" "));
let keyCount = 0; const keyed = new WeakMap<Unit, string>();
/** Keeps the same piece on the board while it moves, so it slides instead of jumping. Replays set `loc` on copies and pass the id along. */
export type Tracked = Unit & { id?: string };
function unitKey(u: Tracked): string { if (u.id) return u.id; let k = keyed.get(u); if (!k) { k = `${u.power}${u.type}${u.loc}-${keyCount++}`; keyed.set(u, k); } return k; }
