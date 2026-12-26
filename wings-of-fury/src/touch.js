/* Thumbs: a stick under the left one, aiming and buttons under the right one.
 * Buttons press the same switches the keyboard and mouse do, so the game itself does not care which you use. */
import { clamp } from './util.js';
import { SCR, spot } from './screen.js';
import { TOUCH } from './config.js';

/* hold: works while your finger is on it. on/off: tap to switch. tap: once per touch. mb: the mouse button it stands for */
const B = { tFire: { mb: 1 }, tRocket: { mb: 2 }, tBomb: { hold: 'bomb' }, tAim: { flip: 'aim', mb: 2 }, tBoost: { flip: 'boost', not: 'thrDn' }, tSlow: { flip: 'thrDn', not: 'boost' }, tLow: { flip: 'crouch' }, tSight: { tap: 'sight' }, tView: { tap: 'cam' }, tJump: { tap: 'jump' }, tLoad: { tap: 'reload' }, tUse: { tap: 'use' }, tWatch: { tap: 'follow' } };
export class Touch {
  constructor(el, game, on) {
    Object.assign(this, { el, game, on }); this.b = {}; for (const b of el.querySelectorAll('button')) this.b[b.id] = b; this.stick = el.querySelector('#stick'); this.nub = this.stick.firstElementChild; this.look = new Map(); this.held = new Map(); this.sid = null; this.was = {}; this.ctx = ''; /* a tap shorter than one picture still counts */ this.fresh = new Set(); this.late = [];
    const o = { passive: false }; el.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) this.start(t); }, o); el.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) this.move(t); }, o); for (const k of ['touchend', 'touchcancel']) el.addEventListener(k, e => { e.preventDefault(); for (const t of e.changedTouches) this.end(t); on.wake(); }, o);
  }
  start(t) {
    const p = spot(t), b = t.target.closest('button'), g = this.game; if (b) { const d = B[b.id]; if (b.id === 'tMenu') return this.on.menu(); if (b.id === 'tScore') return this.on.score(); if (!d) return; b.classList.add('dn'); if (d.flip) this.flip(b.id); else if (d.tap) { g.ve.add(d.tap); this.held.set(t.identifier, b.id); } else { this.held.set(t.identifier, b.id); this.fresh.add(b.id); if (d.mb) g.mb |= d.mb; else g.vk.add(d.hold); this.look.set(t.identifier, p); } if (d.flip) setTimeout(() => b.classList.remove('dn'), 120); return; }
    if (p.x < SCR.w * .44 && this.sid === null) { this.sid = t.identifier; const R = TOUCH.stick; this.cx = clamp(p.x, SCR.l + R + 6, SCR.w); this.cy = clamp(p.y, R + 6, SCR.h - R - 6 - SCR.b); this.stick.style.left = this.cx + 'px'; this.stick.style.top = this.cy + 'px'; this.stick.classList.add('on'); this.move(t); } else this.look.set(t.identifier, p);
  }
  move(t) {
    const p = spot(t), g = this.game; if (t.identifier === this.sid) { const R = TOUCH.stick; let x = (p.x - this.cx) / R, y = (p.y - this.cy) / R, l = Math.hypot(x, y); if (l > 1) { /* the stick comes along if the thumb slides too far */ this.cx += x * R * (1 - 1.35 / Math.max(l, 1.35)); this.cy += y * R * (1 - 1.35 / Math.max(l, 1.35)); x /= l; y /= l; l = 1; this.stick.style.left = this.cx + 'px'; this.stick.style.top = this.cy + 'px'; } g.stx = x; g.sty = y; this.nub.style.transform = `translate(${x * R * .62}px,${y * R * .62}px)`; return; }
    const q = this.look.get(t.identifier); if (!q) return; const e = g.world && g.world.player, k = TOUCH.look[!e || e.kind === 'plane' ? 'plane' : e.sta >= 0 || e.kind === 'gunner' ? 'gun' : 'foot'] * clamp(400 / SCR.h, .5, 1.2); g.look((p.x - q.x) * k, (p.y - q.y) * k); q.x = p.x; q.y = p.y;
  }
  end(t) { const g = this.game, i = t.identifier; if (i === this.sid) this.center(); this.look.delete(i); const id = this.held.get(i); if (!id) return; this.held.delete(i); if ([...this.held.values()].includes(id)) return; this.b[id].classList.remove('dn'); if (this.fresh.has(id)) this.late.push(id); else this.release(id); }
  release(id) { const g = this.game, d = B[id]; if (d.mb) g.mb &= ~d.mb; else if (d.hold) g.vk.delete(d.hold); }
  center() { this.sid = null; this.game.stx = this.game.sty = 0; this.nub.style.transform = ''; this.stick.classList.remove('on'); this.stick.style.left = this.stick.style.top = ''; }
  flip(id, to) { const g = this.game, d = B[id], v = to ?? !g.vk.has(d.flip); if (v) g.vk.add(d.flip); else g.vk.delete(d.flip); if (d.mb) g.mb = v ? g.mb | d.mb : g.mb & ~d.mb; if (v && d.not) g.vk.delete(d.not); }
  /* let go of everything */
  clear(all) { const g = this.game; this.fresh.clear(); this.late.length = 0; g.vk.clear(); g.ve.clear(); g.mb = 0; for (const id of this.held.values()) this.b[id].classList.remove('dn'); this.held.clear(); if (all) { this.look.clear(); this.center(); } }
  set(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  lit(id, v) { this.set(id + 'L', !!v, q => this.b[id].classList.toggle('lit', q)); }
  say(id, a, n) { this.set(id + 'T', a + n, () => { this.b[id].innerHTML = n === undefined ? a : `${a}<i>${n}</i>`; }); }
  /* once per picture: show the buttons that make sense right now */
  update() {
    const use = (g, v) => this.set('use', v, () => { this.b.tUse.textContent = v; this.b.tUse.style.visibility = v ? '' : 'hidden'; });
    const g = this.game, w = g.world, e = w && w.player; this.fresh.clear(); for (const id of this.late.splice(0)) if (![...this.held.values()].includes(id)) this.release(id); if (!e) return; const ctx = !e.alive ? 'dead' : e.kind === 'plane' ? e.P.type : e.kind === 'gunner' ? 'turret' : e.sta >= 0 ? 'gun' : e.quad >= 0 ? 'quad' : 'foot'; if (ctx !== this.ctx) { this.ctx = ctx; this.clear(); this.el.className = ctx; delete this.was.wa; } if (!e.alive) return;
    const wa = g.fol ? 'Back' : g.canWatch(e) ? 'Watch ' + { bomb: 'bombs', rocket: 'rocket', flak: 'shell', torp: 'torpedo' }[g.salvo.k] : ''; this.set('wa', wa, () => { this.b.tWatch.textContent = wa || 'Watch'; this.el.classList.toggle('shot', !!wa); this.el.classList.toggle('fol', !!g.fol); });
    use(g, g.can ? g.can.label : ''); if (e.kind === 'plane') { this.el.classList.toggle('gnd', !!g.can); this.el.classList.toggle('fish', !!e.ld); if (g.vk.has('boost') && e.boost <= .01) this.flip('tBoost', false); this.lit('tBoost', g.vk.has('boost')); this.lit('tSlow', g.vk.has('thrDn')); this.lit('tSight', g.sight); this.set('bo', Math.round(e.boost * 40), v => this.b.tBoost.style.setProperty('--v', v / 40)); this.set('he', Math.round(e.heat * 40), v => this.b.tFire.style.setProperty('--v', v / 40)); this.set('hot', !!e.hot, v => this.b.tFire.classList.toggle('hot', v)); if (e.P.type === 'bomber') { this.say('tBomb', e.ld ? 'Torpedo' : 'Bombs', e.bm); this.set('nb', !e.bm, v => this.b.tBomb.classList.toggle('no', v)); } else { const n = e.ld ? e.bm : e.rk; this.say('tRocket', e.ld ? 'Torpedo' : 'Rockets', n); this.set('nr', !n, v => this.b.tRocket.classList.toggle('no', v)); } this.say('tFire', 'Guns'); }
    else { const st = e.sta >= 0 ? w.sta[e.sta] : e.kind === 'gunner' ? e : null; this.say('tFire', 'Fire'); this.say('tAim', st ? 'Zoom' : 'Aim'); this.lit('tAim', g.vk.has('aim')); this.lit('tLow', g.vk.has('crouch')); this.set('he', st ? Math.round((st.heat || 0) * 40) : 0, v => this.b.tFire.style.setProperty('--v', v / 40)); this.set('hot', !!(st && st.hot), v => this.b.tFire.classList.toggle('hot', v)); this.el.classList.toggle('hop', !!(g.can && g.can.k === 'sta')); }
  }
}
