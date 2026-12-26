/* The aircraft carrier and the sea around it. Same job as map.js does for the airbase: where things stand and what is solid. No graphics.
 * The ship points its bow toward -Z. Sea level is height 0. Everybody walks and rolls on the flight deck, which counts as the ground there. */
import { V3, clamp, lerp, smooth, TAU } from './util.js';
import { OBJECTIVES, STATIONS } from './config.js';
import { Colliders } from './map.js';

/* half: half the length of the deck. w: half its width. deck: height of the deck over the water. walk: the narrow catwalk just below the deck edge.
 * hull: half the width of the ship's body, which is narrower than its deck. */
export const SHIP = { half: 165, w: 26, deck: 19, walk: 2.4, low: 18.6, hull: 19, keel: -9, lane: 0 };
const S = SHIP;
/* half the deck's width at this point along the ship: narrower at the bow, a little at the stern */
export const deckWidth = z => z < -128 ? lerp(S.w, 14, smooth(-128, -S.half - 4, z)) : z > 146 ? lerp(S.w, 22, smooth(146, S.half, z)) : S.w;
/* half the hull's width at the waterline: a sharp bow, a rounded stern */
export const hullWidth = z => z < -70 ? S.hull * Math.sqrt(clamp((z + 163) / 93, 0, 1)) : z > 110 ? S.hull * (1 - .34 * smooth(110, 162, z)) : S.hull;
/* the ship is split into sections from bow to stern, each one a target: [key, from, to] */
const PARTS = [['bow', -165, -88], ['fwd', -88, -8], ['engine', -8, 78], ['stern', 78, 165]];
/* guns, out over the water on both sides: [kind, side, along the ship] */
const GUNS = [['light', -1, -120], ['medium', -1, -90], ['bofors', -1, -58], ['medium', -1, -29], ['heavy', -1, 0], ['light', -1, 31], ['bofors', -1, 60], ['medium', -1, 92], ['light', -1, 122],
  ['medium', 1, -120], ['light', 1, -90], ['bofors', 1, -58], ['light', 1, -29], ['heavy', 1, 0], ['medium', 1, 31], ['bofors', 1, 60], ['light', 1, 92], ['medium', 1, 122]];
export const TUB = { light: [31, 4.3], medium: [31, 4.3], bofors: [32, 5], heavy: [33.6, 6.3] };

export function makeShip() {
  const col = new Colliders(), m = { id: 'ship', name: 'The carrier', sea: SHIP, y0: 0, seed: 44, river: { y: 0, w: 0 }, zones: [], roads: [], paved: [], items: [], villages: [], objectives: [], stations: [], spawns: [], supply: [], quads: [], pads: [], trees: [], treeGrid: new Map(), trails: [], col, sky: 0 }, tubs = [];
  const on = (x, z) => Math.abs(z) < S.half && Math.abs(x) < deckWidth(z);
  m.deckAt = on;
  m.h = (x, z) => { if (on(x, z)) return S.deck; if (Math.abs(x) > 42 || Math.abs(z) > S.half) return 0; if (Math.abs(z) < 134 && Math.abs(x) < S.w + S.walk) return S.low; for (const t of tubs) if ((x - t[0]) ** 2 + (z - t[1]) ** 2 < t[2] * t[2]) return S.low; return 0; };
  m.normal = (x, z, o = new V3()) => o.set(0, 1, 0); m.water = (x, z) => m.h(x, z) === 0; m.pavedAt = () => 'deck'; m.roadDist = () => 1e9; m.inZone = () => false; m.riverZ = () => 0; m.riverDist = () => 1e9; m.land = () => 'sea';
  /* the hull and the deck, cut into sections. People stand on the deck because it is the ground, so these only stop planes and shots */
  const target = (key, x, z, hx, hz, r, cols, top) => { const i = m.objectives.length, o = { i, key, ...OBJECTIVES[key], x, y: S.deck, z, hx, hz, r, top, cols }; m.objectives.push(o); return o; };
  const solid = { man: false };
  for (const [key, a, b] of PARTS) {
    const i = m.objectives.length, cols = [], n = key === 'bow' ? 5 : key === 'stern' ? 3 : 1;
    for (let k = 0; k < n; k++) { const z0 = lerp(a, b, k / n), z1 = lerp(a, b, (k + 1) / n), z = (z0 + z1) / 2, w = Math.max(1.5, hullWidth(z)), d = deckWidth(z); cols.push(col.box(0, (S.keel + 16) / 2, z, w, (16 - S.keel) / 2, (z1 - z0) / 2, 0, { ...solid, obj: i }), col.box(0, 17.45, z, d, 1.5, (z1 - z0) / 2, 0, { ...solid, obj: i })); }
    for (const c of cols) c.low = 99; /* it burns, but the deck stays put so people can still walk and take off */
    target(key, 0, (a + b) / 2, S.w, (b - a) / 2, 30, cols, S.deck + 1);
    if (key === 'fwd') { /* the island: bridge, radar and funnel, on the right side */
      const q = m.objectives.length, y = S.deck, B = (x, z, w, l, h, up = 0, low = 5) => { const c = col.box(x, y + up + h / 2, z, w / 2, h / 2, l / 2, 0, { obj: q }); c.low = low; return c; };
      target('island', 17, -40, 5, 23, 22, [B(17, -40, 8.5, 44, 9), B(17, -48, 7.5, 18, 8, 9, .1), B(17, -26, 6.5, 12, 13, 9, .1), B(17, -49, 2, 2, 17, 17, .1)], y + 34);
    }
  }
  /* guns on platforms that stick out from the deck edge, open toward the deck, with a steel shield around the rest */
  for (const [type, side, z] of GUNS) {
    const [cx, r] = TUB[type], x = cx * side, i = m.stations.length, gap = side < 0 ? Math.PI / 2 : -Math.PI / 2, big = type === 'heavy', y = S.low; tubs.push([x, z, r + .5]);
    const n = 11; for (let k = 0; k < n; k++) { const a = gap + (k + 1) / (n + 1) * TAU; const w = TAU * r / (n + 1) * .53; col.box(x + Math.sin(a) * r, y + .6, z + Math.cos(a) * r, w, .6, .14, a, { man: false }); /* taller for people than it looks, so nobody hops over the side */ col.box(x + Math.sin(a) * r, y + 1.9, z + Math.cos(a) * r, w, 1.9, .14, a, { air: false, shot: false }); }
    const c = col.cyl(x, y + 1.3, z, big ? 2.8 : type === 'bofors' ? 2.2 : 1.9, 1.3, { sta: i, man: false, shot: false }); col.cyl(x, y + .6, z, big ? 1.7 : type === 'bofors' ? 1.2 : .8, .6, { air: false });
    m.stations.push({ i, type, ...STATIONS[type], /* armored tubs */ hp: STATIONS[type].hp * 1.6, minEl: big ? 0 : -14, x, y, z, yaw0: gap, seat: big ? 2.3 : type === 'bofors' ? 1.7 : 1.35, col: c, side }); m.items.push({ k: 'station', sea: 1, i, type, x, y, z, ry: gap, r, side });
  }
  /* rails on the outside of the catwalk, so nobody walks off by accident. The bow and the stern are open */
  for (const sd of [-1, 1]) { const cut = m.stations.filter(q => q.side === sd).map(q => [q.z, Math.sqrt(TUB[q.type][1] ** 2 - (TUB[q.type][0] - S.w - S.walk) ** 2) - .15]).sort((a, b) => a[0] - b[0]); let z = -134; for (const [c, r] of [...cut, [134, 0]]) { const e = c - r, l = e - z; if (l > .5) { col.box(sd * (S.w + S.walk), S.low + 1.2, z + l / 2, .08, 1.2, l / 2, 0, { air: false, shot: false }); m.items.push({ k: 'rail', x: sd * (S.w + S.walk), y: S.low, z: z + l / 2, ry: 0, l }); } z = c + r; } for (const e of [-134, 134]) col.box(sd * (S.w + S.walk / 2), S.low + 1.2, e, S.walk / 2, 1.2, .08, 0, { air: false, shot: false }); }
  /* a few things on deck beside the island */
  const y = S.deck, box = (x, yy, z, w, h, l, o) => col.box(x, y + yy + h / 2, z, w / 2, h / 2, l / 2, 0, o);
  m.items.push({ k: 'crates', x: 18, y, z: -12.5, ry: .1, v: 0 }, { k: 'crates', x: 16.6, y, z: -67, ry: .4, v: 1 }, { k: 'barrels', x: 20.6, y, z: -14.6, ry: 0, v: 0 }, { k: 'crane', x: 19, y, z: 14, ry: 0 }); box(18.6, 0, -12, 3.4, 1.2, 3.4); box(17, 0, -67, 2.6, 1.1, 1.8); box(19, 0, 14, 2.6, 2.2, 5);
  /* fighters lined up near the stern, nose toward the open deck. Deck tractors stand in for the airbase's four-wheelers */
  for (const [z, plane] of [[142, 'p51'], [118, 'bf109'], [94, 'yak9'], [70, 'p51']]) m.pads.push({ i: m.pads.length, x: -16.6, z, y, yaw: -.42, plane });
  for (const [x, z, yaw] of [[22.6, 16, 0], [-22.6, -15, Math.PI], [22.6, 76, 0], [-22.6, -105, Math.PI]]) m.quads.push({ i: m.quads.length, x, z, y, yaw });
  m.spawns = [[11, -2, -Math.PI / 2], [-9, 22, Math.PI / 2], [10, 46, -Math.PI / 2], [-10, -44, Math.PI / 2], [8, 104, -Math.PI / 2], [4, -84, 0]];
  m.supply = [{ x: -2350, y: 390, z: -350 }, { x: 2350, y: 390, z: -200 }]; m.center = { x: 0, y: 0, z: 0 };
  return m;
}
