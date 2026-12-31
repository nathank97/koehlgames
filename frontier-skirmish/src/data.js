/* The nations, their troops and their ready-made armies. All numbers are whole numbers (see sim.js for why).
 *
 * Speeds are 64ths of a pixel per step, ten steps a second. Distances are pixels. Percentages are out of 100.
 *   hp, armor (how much of a shot it stops), dmg and every (hand to hand: damage, steps between blows), reach
 *   shot: 0 none, 1 musket, 2 bow, 3 cannon. volley: 1 = fires together on command, 0 = each when ready
 *   range, acc (accuracy), reload (steps), nerve (how hard losses hit morale, lower is steadier)
 *   woods (speed in woods), spot (how close an enemy must come to see them in woods), men (how many people one counts as)
 *   gap, deep: spacing side to side and front to back
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.FSData = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const base = { role: 0, cls: 'foot', hp: 100, armor: 0, walk: 290, run: 430, dmg: 30, every: 11, reach: 17, shot: 0, volley: 0, range: 0, acc: 100, reload: 95, nerve: 100, woods: 65, spot: 170, men: 1, gap: 15, deep: 18, charge: 0, brace: 0 };
  const TYPES = [], PACE = 82, add = o => { const t = Object.assign({ id: TYPES.length }, base, o); t.walk = Math.floor(t.walk * PACE / 100); t.run = Math.floor(t.run * PACE / 100); TYPES.push(t); return TYPES.length - 1; };   // PACE: how fast the whole game moves
  const OFFICER = 1, DRUMMER = 2, FLAG = 3;
  const NATIONS = [
    { key: 'british', name: 'British', style: 'line', share: 100, about: 'Steady musket lines that reload fast and hold their nerve.',
      lead: { hp: 150, dmg: 40 }, names: ['Officer', 'Drummer', 'Color bearer'],
      troops: {
        line: { name: 'Line infantry', look: 'line', hp: 105, dmg: 31, every: 11, reach: 18, shot: 1, volley: 1, range: 390, acc: 112, reload: 82, nerve: 80 },
        horse: { name: 'Light dragoons', look: 'horse', cls: 'horse', hp: 175, walk: 580, run: 1060, dmg: 50, every: 10, reach: 22, gap: 24, deep: 42, charge: 80, woods: 50, spot: 260, men: 1.6, nerve: 90 },
        guns: { name: 'Field guns', look: 'guns', cls: 'guns', hp: 330, walk: 210, run: 270, dmg: 16, every: 12, reach: 18, shot: 3, range: 680, acc: 100, reload: 125, gap: 58, deep: 60, woods: 40, spot: 260, men: 6, nerve: 80 }
      },
      armies: [['Steady line', 'line line line line horse guns'], ['Guns forward', 'line line line guns guns horse'], ['Swift column', 'line line line horse horse guns']] },
    { key: 'spanish', name: 'Spanish', style: 'push', share: 86, about: 'Steel armor, walls of pikes and heavy lancers.',
      lead: { hp: 160, dmg: 42, armor: 25 }, names: ['Captain', 'Drummer', 'Ensign'],
      troops: {
        pike: { name: 'Pikemen', look: 'pike', hp: 130, armor: 45, walk: 270, run: 390, dmg: 43, every: 11, reach: 27, brace: 1, nerve: 80 },
        shot: { name: 'Musketeers', look: 'shot', hp: 100, dmg: 27, every: 12, shot: 1, volley: 1, range: 370, acc: 100, reload: 100, nerve: 95 },
        horse: { name: 'Lancers', look: 'horse', cls: 'horse', hp: 215, armor: 30, walk: 530, run: 980, dmg: 60, every: 11, reach: 27, gap: 25, deep: 44, charge: 130, woods: 45, spot: 260, men: 1.6, nerve: 80 },
        guns: { name: 'Bronze cannons', look: 'guns', cls: 'guns', hp: 330, walk: 200, run: 260, dmg: 16, every: 12, reach: 18, shot: 3, range: 660, acc: 95, reload: 135, gap: 58, deep: 60, woods: 40, spot: 260, men: 6, nerve: 85 }
      },
      armies: [['Pike and shot', 'pike pike shot shot horse guns'], ['Wall of pikes', 'pike pike pike shot shot guns'], ['Lancers charge', 'pike pike shot horse horse horse']] },
    { key: 'iroquois', name: 'Iroquois', style: 'ambush', share: 100, about: 'Fast on their feet, unseen in the woods until they strike.',
      lead: { hp: 150, dmg: 46, walk: 345, run: 520, woods: 100, spot: 85 }, names: ['War leader', 'Drummer', 'Standard bearer'],
      troops: {
        hunter: { name: 'Hunters', look: 'hunter', hp: 95, walk: 340, run: 510, dmg: 30, every: 10, shot: 1, range: 370, acc: 115, reload: 94, woods: 100, spot: 85, gap: 20, deep: 22, nerve: 100 },
        warrior: { name: 'Warriors', look: 'warrior', hp: 112, walk: 350, run: 540, dmg: 42, every: 8, reach: 16, woods: 100, spot: 85, gap: 18, deep: 20, nerve: 95 }
      },
      armies: [['Ambush', 'hunter hunter hunter warrior warrior warrior'], ['Long guns', 'hunter hunter hunter hunter warrior warrior'], ['War party', 'hunter hunter warrior warrior warrior warrior']] },
    { key: 'aztec', name: 'Aztec', style: 'swarm', share: 120, about: 'The biggest armies on the field. They win by numbers and speed.',
      lead: { hp: 150, dmg: 44, armor: 20, walk: 330, run: 495 }, names: ['Captain', 'Drummer', 'Banner bearer'],
      troops: {
        club: { name: 'Club warriors', look: 'club', hp: 100, armor: 22, walk: 325, run: 495, dmg: 36, every: 9, reach: 17, nerve: 85, woods: 80 },
        bow: { name: 'Bowmen', look: 'bow', hp: 78, walk: 325, run: 490, dmg: 20, every: 11, shot: 2, range: 280, acc: 100, reload: 32, nerve: 105, woods: 80, gap: 17, deep: 19 },
        jaguar: { name: 'Jaguar warriors', look: 'jaguar', hp: 140, armor: 30, walk: 335, run: 515, dmg: 50, every: 9, reach: 18, nerve: 65, woods: 90 }
      },
      armies: [['Great host', 'club club club club bow jaguar'], ['Storm of arrows', 'club club club bow bow bow'], ['Jaguar host', 'club club club jaguar jaguar bow']] }
  ];
  NATIONS.forEach((n, k) => {
    n.id = k; const lead = [];
    [['officer', 0], ['drummer', -55], ['flag', -30]].forEach(([look, d], i) => lead.push(add(Object.assign({ nation: k, key: look, name: n.names[i], look, role: OFFICER + i }, n.lead, { hp: n.lead.hp + d, dmg: i ? n.lead.dmg - 20 : n.lead.dmg, spot: n.lead.spot || 170 }))));
    n.leaders = lead; for (const t in n.troops) n.troops[t] = add(Object.assign({ nation: k, key: t }, n.troops[t]));
    n.armies = n.armies.map(([name, l]) => ({ name, list: l.split(' ').map(t => n.troops[t]) }));
  });
  const LEVELS = ['', 'Easy', 'Normal', 'Hard'];
  /* PEOPLE: what the recommended armies add up to. MOST: never more than this on the field, so phones keep up. LEAST: the smallest army */
  const SEATS = 8, PEOPLE = 1600, MOST = 3200, LEAST = 10;
  const LANDS = ['Countryside', 'Open plains', 'Mountains', 'Coast'], MAPS = [['Small', 3200], ['Medium', 4224], ['Large', 5632], ['Huge', 7168]];

  /* What one player brings: a list of formations [type, soldiers].
   * people = a fair share of the recommended 1,600, and then every nation gets what suits it. men = exactly this many, because the player says so */
  function army(nation, mix, people, men) {
    const n = NATIONS[nation], kinds = n.armies[mix].list, fair = Math.floor(people * n.share / 100);
    if (!men && fair >= 130) {
      const all = fair >= 430 ? kinds.concat(kinds) : kinds, each = fair / all.length;
      return all.map(t => { const T = TYPES[t]; return [t, T.cls === 'guns' ? Math.max(2, Math.min(6, Math.round(each / T.men / 1.9))) : Math.max(8, Math.round(each / T.men * (T.men > 1 ? 1.25 : 1)))]; });
    }
    const want = Math.max(LEAST, Math.min(MOST, men || fair)), k = want < 26 ? 1 : want < 52 ? 2 : want < 84 ? 3 : want < 120 ? 4 : want < 150 ? 5 : want < 430 ? 6 : want < 1100 ? 12 : want < 2000 ? 18 : 24, all = [];
    for (let i = 0; i < k; i++) all.push(kinds[k < 6 ? Math.floor(i * 6 / k) : i % 6]);
    const list = all.map(t => [t, 0]), foot = [], w = t => TYPES[t].cls === 'horse' ? 100 : 128; let rest = want, sum = 0;
    for (const x of list) if (TYPES[x[0]].cls === 'guns') { x[1] = Math.max(1, Math.min(8, Math.floor((want * 10 / k + 57) / 114))); rest -= x[1] * 3; } else { foot.push(x); rest -= 3; sum += w(x[0]); }
    let over = rest; for (const x of foot) { x[1] = Math.floor(rest * w(x[0]) / sum); over -= x[1]; } for (let i = 0; over > 0; i++, over--) foot[i % foot.length][1]++; return list;
  }
  const heads = list => list.reduce((n, [t, k]) => n + (TYPES[t].cls === 'guns' ? k * 3 : k + 3), 0);   // people in an army: an officer, a drummer and a flag with every formation, three men with every cannon
  return { TYPES, NATIONS, LEVELS, SEATS, PEOPLE, MOST, LEAST, LANDS, MAPS, OFFICER, DRUMMER, FLAG, army, heads };
});
