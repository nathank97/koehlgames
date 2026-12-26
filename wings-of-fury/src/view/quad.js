/* The four-wheeler: one model, copied for each one on the base. */
import { THREE, TAU } from '../util.js';
import { Builder, hex } from './make.js';

const H = Math.PI / 2; let kit = null;
export function quadModel() {
  if (!kit) {
    const B = new Builder(), O = hex('#8d955f'), D = hex('#6d7449'), S = hex('#8f9496'), box = (m, w, h, l, x, y, z, t, o = {}) => B.box(m, w, h, l, x, y, z, { tint: t, flat: true, ...o });
    /* tires with a chunky tread, hubs */
    for (const a of [-1, 1]) for (const z of [-.68, .66]) { const x = a * .47, r = z < 0 ? .29 : .31, w = z < 0 ? .22 : .28; B.cyl('dark', r, w, x, r, z, { rz: H, seg: 18, tint: [.75, .75, .72], flat: true }); for (let i = 0; i < 12; i++) { const t = i / 12 * TAU; box('dark', w + .02, .05, .07, x, r + Math.cos(t) * r, z + Math.sin(t) * r, [.6, .6, .58], { rx: t }); } B.cyl('metal', r * .48, w + .03, x, r, z, { rz: H, seg: 12, tint: O, flat: true }); B.bar('metal', .03, x * .7, r, z, a * .16, .46, z * .8, { tint: S, flat: true }); B.bar('metal', .035, a * .3, r + .05, z, a * .2, .68, z * .72, { tint: [.85, .55, .3], flat: true }); }
    /* frame, engine, body */
    box('metal', .3, .16, 1.2, 0, .42, 0, S); box('dark', .34, .26, .42, 0, .5, .02, [1.2, 1.2, 1.2]); box('metal', .36, .2, .5, 0, .74, -.32, O); box('metal', .3, .12, .34, 0, .87, -.26, O, { rx: -.2 });
    for (const a of [-1, 1]) for (const z of [-.68, .66]) { box('metal', .3, .035, .56, a * .45, .68, z, O); box('metal', .3, .035, .2, a * .45, .62, z + .35, O, { rx: .7 }); box('metal', .3, .035, .2, a * .45, .62, z - .35, O, { rx: -.7 }); box('metal', .03, .1, .6, a * .6, .65, z, D); } for (const a of [-1, 1]) box('metal', .22, .03, .5, a * .36, .3, 0, D);
    box('cloth', .32, .13, .72, 0, .84, .26, hex('#6b5a42')); box('cloth', .3, .16, .16, 0, .9, .6, hex('#6b5a42'), { rx: -.3 });
    /* handlebars, lights, racks with a crate and a jerry can */
    B.bar('metal', .025, 0, .8, -.42, 0, 1.06, -.3, { tint: S, flat: true }); B.bar('metal', .018, -.38, 1.08, -.2, 0, 1.06, -.3, { tint: S, flat: true }); B.bar('metal', .018, .38, 1.08, -.2, 0, 1.06, -.3, { tint: S, flat: true }); for (const a of [-1, 1]) { B.bar('dark', .026, a * .27, 1.075, -.22, a * .4, 1.08, -.19, { flat: true }); B.cyl('glass', .07, .06, a * .15, .78, -.62, { rx: H, seg: 12, flat: true }); B.cyl('metal', .08, .05, a * .15, .78, -.58, { rx: H, seg: 12, tint: D, flat: true }); }
    for (const z of [-.78, .82]) { for (const a of [-1, 0, 1]) B.bar('metal', .014, a * .26, .8, z - .24, a * .26, .8, z + .24, { tint: S, flat: true }); for (const q of [-.24, 0, .24]) B.bar('metal', .014, -.3, .8, z + q, .3, .8, z + q, { tint: S, flat: true }); } box('planks', .44, .24, .32, -.02, .94, .86, hex('#a7a16f')); box('metal', .16, .32, .3, .27, .96, -.78, D); box('metal', .5, .14, .05, 0, .55, -1.02, D);
    kit = B.build({ moving: true });
  }
  const g = new THREE.Group(), o = kit.clone(); g.add(o); g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = true; } }); return g;
}
