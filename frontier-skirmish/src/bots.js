/* Simulated players for the proof test. They stand in for people: each one lives on one device, picks at random when and what
 * to do, and sends ordinary orders. Nobody else knows what they will do, so the devices can only stay in step through the orders.
 * (The real computer players come in stage 2.) */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./sim.js')); else root.FSBots = make(root.FSSim); })(typeof self !== 'undefined' ? self : this, function (S) {
  'use strict';
  function create(sim, who) {
    let next = 5 + Math.random() * 20;
    const pick = a => a[Math.random() * a.length | 0];
    return function think() {   // call once a step. Answers with a list of orders, usually empty
      if (sim.tick < next) return []; next = sim.tick + 8 + Math.random() * 22;
      const mine = []; for (let f = who * sim.FP; f < (who + 1) * sim.FP; f++) if (sim.fst[f] === 1 && sim.fN[f] > 3) mine.push(f);
      if (!mine.length) return [];
      const f = pick(mine), t = sim.ftyp[f], near = sim.fnear[f], d = sim.fnd[f], out = []; if (near < 0) return [];
      if (Math.random() < 0.12) out.push([who, S.SHAPE, [f], d < 260 && t === S.MUSKET && sim.ftyp[near] === S.HORSE ? S.SQUARE : pick([S.LINE, S.LINE, S.COLUMN])]);
      else if (sim.fshape[f] !== S.LINE && d < 330 && Math.random() < 0.7) out.push([who, S.SHAPE, [f], S.LINE]);
      if (Math.random() < 0.12) out.push([who, S.MOVE, [f], (sim.fx[f] / S.SUB | 0) + (Math.random() * 500 - 250 | 0), (sim.fy[f] / S.SUB | 0) + (Math.random() * 500 - 250 | 0), Math.random() * 256 | 0]);
      else if (t === S.MUSKET) { if (Math.random() < 0.03) out.push([who, S.CHARGE, [f], near]); else if (sim.ford[f] !== S.ATTACK || Math.random() < 0.2) out.push([who, S.ATTACK, [f], near]); }
      else if (d < 420 && Math.random() < 0.3) out.push([who, S.CHARGE, [f], near]);
      else if (d > 420) { const k = 340 / d; out.push([who, S.MOVE, [f], (sim.fx[near] + (sim.fx[f] - sim.fx[near]) * k) / S.SUB | 0, (sim.fy[near] + (sim.fy[f] - sim.fy[near]) * k) / S.SUB | 0, -1]); }
      return out;
    };
  }
  return { create };
});
