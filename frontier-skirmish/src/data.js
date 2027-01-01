/* The nations, their troops and their ready-made armies. All numbers are whole numbers (see sim.js for why).
 *
 * Speeds are 64ths of a pixel per step, ten steps a second. Distances are pixels. Percentages are out of 100.
 *   hp, armor (how much of a shot it stops), dmg and every (hand to hand: damage, steps between blows), reach
 *   shot: 0 none, 1 musket, 2 bow, 3 cannon. volley: 1 = fires together on command, 0 = each when ready
 *   range, acc (accuracy), reload (steps), nerve (how hard losses hit morale, lower is steadier)
 *   woods (speed in woods), spot (how close an enemy must come to see them in woods), men (how many people one counts as)
 *   gap, deep: spacing side to side and front to back
 *   Build-up only: cost of one (food wood stone gold iron coal), drill (steps to train one at the normal length), home (where: 4 the fort, 5 the stable)
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.FSData = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const base = { role: 0, cls: 'foot', hp: 100, armor: 0, walk: 290, run: 430, dmg: 30, every: 11, reach: 17, shot: 0, volley: 0, range: 0, acc: 100, reload: 95, nerve: 100, woods: 65, spot: 170, men: 1, gap: 15, deep: 18, charge: 0, brace: 0, cost: '', drill: 16, home: 4 };
  const TYPES = [], PACE = 82, add = o => { const t = Object.assign({ id: TYPES.length }, base, o); t.walk = Math.floor(t.walk * PACE / 100); t.run = Math.floor(t.run * PACE / 100); TYPES.push(t); return TYPES.length - 1; };   // PACE: how fast the whole game moves
  const OFFICER = 1, DRUMMER = 2, FLAG = 3;
  const NATIONS = [
    { key: 'british', town: ['Town hall', 'Cottages', 'Mill', 'Mine', 'Fort', 'Stable', 'Blockhouse'], need: [46, 15, 8, 14, 11, 6], name: 'British', style: 'line', share: 100, about: 'Steady musket lines that reload fast and hold their nerve.', grow: 'Strong muskets and field guns. They cost iron and coal and take time to train.',
      lead: { hp: 150, dmg: 40 }, names: ['Officer', 'Drummer', 'Color bearer'],
      troops: {
        line: { name: 'Line infantry', look: 'line', hp: 105, dmg: 31, every: 11, reach: 18, shot: 1, volley: 1, range: 390, acc: 112, reload: 82, nerve: 80, cost: '15 0 0 12 10 5', drill: 15 },
        horse: { name: 'Light dragoons', look: 'horse', cls: 'horse', hp: 175, walk: 580, run: 1060, dmg: 50, every: 10, reach: 22, gap: 24, deep: 42, charge: 80, woods: 50, spot: 260, men: 1.6, nerve: 90, cost: '40 0 0 26 12 4', drill: 24, home: 5 },
        guns: { name: 'Field guns', look: 'guns', cls: 'guns', hp: 330, walk: 210, run: 270, dmg: 16, every: 12, reach: 18, shot: 3, range: 1300, acc: 100, reload: 125, gap: 58, deep: 60, woods: 40, spot: 260, men: 6, nerve: 80, cost: '0 40 0 90 120 60', drill: 130 }
      },
      armies: [['Steady line', 'line line line line horse guns'], ['Guns forward', 'line line line guns guns horse'], ['Swift column', 'line line line horse horse guns']] },
    { key: 'spanish', town: ['Mission', 'Adobe houses', 'Mill', 'Mine', 'Presidio', 'Stable', 'Watchtower'], need: [46, 15, 8, 14, 11, 6], name: 'Spanish', style: 'push', share: 86, about: 'Steel armor, walls of pikes and heavy lancers.', grow: 'Cheap pikes hold the town while lancers and bronze cannons are made.',
      lead: { hp: 160, dmg: 42, armor: 25 }, names: ['Captain', 'Drummer', 'Ensign'],
      troops: {
        pike: { name: 'Pikemen', look: 'pike', hp: 130, armor: 45, walk: 270, run: 390, dmg: 43, every: 11, reach: 27, brace: 1, nerve: 80, cost: '15 5 0 10 10 0', drill: 13 },
        shot: { name: 'Musketeers', look: 'shot', hp: 100, dmg: 27, every: 12, shot: 1, volley: 1, range: 370, acc: 100, reload: 100, nerve: 95, cost: '15 0 0 13 10 6', drill: 16 },
        horse: { name: 'Lancers', look: 'horse', cls: 'horse', hp: 215, armor: 30, walk: 530, run: 980, dmg: 60, every: 11, reach: 27, gap: 25, deep: 44, charge: 130, woods: 45, spot: 260, men: 1.6, nerve: 80, cost: '45 0 0 30 16 3', drill: 26, home: 5 },
        guns: { name: 'Bronze cannons', look: 'guns', cls: 'guns', hp: 330, walk: 200, run: 260, dmg: 16, every: 12, reach: 18, shot: 3, range: 1250, acc: 95, reload: 135, gap: 58, deep: 60, woods: 40, spot: 260, men: 6, nerve: 85, cost: '0 40 0 95 115 60', drill: 140 }
      },
      armies: [['Pike and shot', 'pike pike shot shot horse guns'], ['Wall of pikes', 'pike pike pike shot shot guns'], ['Lancers charge', 'pike pike shot horse horse horse']] },
    { key: 'iroquois', town: ['Council house', 'Longhouse', 'Corn field', 'Mine', 'Palisade fort', 'War lodge', 'Watch post'], need: [48, 22, 7, 14, 6, 3], name: 'Iroquois', style: 'ambush', share: 100, about: 'Fast on their feet, unseen in the woods until they strike.', grow: 'Trains twice as fast as the Europeans and needs little iron. No cannons.',
      lead: { hp: 150, dmg: 46, walk: 345, run: 520, woods: 100, spot: 85 }, names: ['War leader', 'Drummer', 'Standard bearer'],
      troops: {
        hunter: { name: 'Hunters', look: 'hunter', hp: 95, walk: 340, run: 510, dmg: 30, every: 10, shot: 1, range: 370, acc: 115, reload: 94, woods: 100, spot: 85, gap: 20, deep: 22, nerve: 100, cost: '16 8 0 10 6 2', drill: 8 },
        warrior: { name: 'Warriors', look: 'warrior', hp: 112, walk: 350, run: 540, dmg: 42, every: 8, reach: 16, woods: 100, spot: 85, gap: 18, deep: 20, nerve: 95, cost: '18 10 0 8 0 0', drill: 7, home: 5 }
      },
      armies: [['Ambush', 'hunter hunter hunter warrior warrior warrior'], ['Long guns', 'hunter hunter hunter hunter warrior warrior'], ['War party', 'hunter hunter warrior warrior warrior warrior']] },
    { key: 'aztec', town: ['Great temple', 'Mud-brick houses', 'Maize field', 'Mine', 'House of spears', 'Jaguar house', 'Watchtower'], need: [53, 25, 7, 15, 0, 0], name: 'Aztec', style: 'swarm', share: 120, about: 'The biggest armies on the field. They win by numbers and speed.', grow: 'Trains fastest of all and needs no iron or coal. No muskets, no cannons.',
      lead: { hp: 150, dmg: 44, armor: 20, walk: 330, run: 495 }, names: ['Captain', 'Drummer', 'Banner bearer'],
      troops: {
        club: { name: 'Club warriors', look: 'club', hp: 100, armor: 22, walk: 325, run: 495, dmg: 36, every: 9, reach: 17, nerve: 85, woods: 80, cost: '11 7 0 4 0 0', drill: 5 },
        bow: { name: 'Bowmen', look: 'bow', hp: 78, walk: 325, run: 490, dmg: 20, every: 11, shot: 2, range: 280, acc: 100, reload: 32, nerve: 105, woods: 80, gap: 17, deep: 19, cost: '10 10 0 4 0 0', drill: 6 },
        jaguar: { name: 'Jaguar warriors', look: 'jaguar', hp: 140, armor: 30, walk: 335, run: 515, dmg: 50, every: 9, reach: 18, nerve: 65, woods: 90, cost: '22 8 0 14 0 0', drill: 10, home: 5 }
      },
      armies: [['Great host', 'club club club club bow jaguar'], ['Storm of arrows', 'club club club bow bow bow'], ['Jaguar host', 'club club club jaguar jaguar bow']] }
  ];
  NATIONS.forEach((n, k) => {
    n.id = k; const lead = [];
    [['officer', 0], ['drummer', -55], ['flag', -30]].forEach(([look, d], i) => lead.push(add(Object.assign({ nation: k, key: look, name: n.names[i], look, role: OFFICER + i }, n.lead, { hp: n.lead.hp + d, dmg: i ? n.lead.dmg - 20 : n.lead.dmg, spot: n.lead.spot || 170 }))));
    n.leaders = lead; for (const t in n.troops) n.troops[t] = add(Object.assign({ nation: k, key: t }, n.troops[t]));
    n.folk = add({ nation: k, key: 'folk', name: 'Peasants', look: 'folk', cls: 'folk', hp: 60, walk: 360, run: 430, dmg: 15, every: 12, reach: 16, shot: n.key === 'aztec' ? 2 : 1, range: 300, acc: 45, reload: 170, drill: 0, cost: '25' });   // they shoot only from inside a building
    n.armies = n.armies.map(([name, l]) => ({ name, list: l.split(' ').map(t => n.troops[t]) }));
  });
  TYPES.forEach(T => { const c = String(T.cost).split(' ').map(Number); T.cost = [0, 1, 2, 3, 4, 5].map(i => c[i] || 0); T.worth = T.cost.reduce((a, b) => a + b, 0) + (T.cls === 'folk' ? 0 : T.cls === 'guns' ? 75 : 25); });   // worth: what it counts for in the score, with the peasants it was made from
  const LEVELS = ['', 'Easy', 'Normal', 'Hard'];

  /* ---------- Build-up ---------- */
  const GOODS = ['Food', 'Wood', 'Stone', 'Gold', 'Iron', 'Coal'], LENGTHS = [['Short', 15, 4], ['Normal', 30, 2], ['Long', 60, 1]], RICH = [['Little', 45], ['Normal', 100], ['Plenty', 250]], GIFTS = [0, 50, 100, 200];   // lengths: minutes, and how fast everything grows. gifts: extra goods for a computer player, in percent
  /* Everything about a town is for an army of 400 people. Bigger and smaller armies get bigger and smaller numbers, so every size grows at the same pace.
   * cost in wood and stone. work: how long one peasant would need, in steps at the long length. r: how wide it is (pixels from the middle). half: half its plot in land squares, times two
   * hold: how many fit inside. jobs: how many can work there (a mine has its own numbers, MINERS) */
  const TOWN = [
    { key: 'center', cost: [0, 380, 380, 0, 0, 0], work: 6000, hp: 3200, r: 88, half: 3, hold: 50, jobs: 0, sight: 10 },
    { key: 'house', cost: [0, 80, 20, 0, 0, 0], work: 900, hp: 1000, r: 54, half: 2, hold: 12, jobs: 0, sight: 7 },
    { key: 'farm', cost: [0, 100, 20, 0, 0, 0], work: 1000, hp: 1000, r: 40, half: 4, hold: 12, jobs: 12, sight: 7 },
    { key: 'mine', cost: [0, 80, 0, 0, 0, 0], work: 800, hp: 1000, r: 44, half: 2, hold: 15, jobs: 1, sight: 7 },
    { key: 'fort', cost: [0, 200, 260, 0, 0, 0], work: 4000, hp: 4600, r: 92, half: 3, hold: 60, jobs: 0, sight: 10 },
    { key: 'stable', cost: [0, 180, 100, 0, 0, 0], work: 2400, hp: 1800, r: 72, half: 3, hold: 20, jobs: 0, sight: 8 },
    { key: 'block', cost: [0, 90, 80, 0, 0, 0], work: 1200, hp: 1900, r: 40, half: 2, hold: 20, jobs: 0, sight: 12 }
  ];
  /* A mine starts with room for 5, whatever the size of the army, and every enlargement adds 5. BIGGER: what the first one costs in wood and stone; the second twice that, the third three times */
  const MINERS = [5, 10, 15, 20], BIGGER = [0, 80, 60, 0, 0, 0];
  const CENTER = 0, HOUSE = 1, FARM = 2, MINE = 3, FORT = 4, STABLE = 5, BLOCK = 6;
  const UPS = [{ name: 'Weapons', cost: [0, 0, 0, 150, 80, 50], home: FORT, about: '10% more damage' }, { name: 'Training', cost: [150, 0, 0, 120, 0, 0], home: FORT, about: 'Troops train faster' }, { name: 'Gathering', cost: [0, 150, 0, 80, 0, 0], home: CENTER, about: '20% more from every job' }], UPMAX = 3;
  const START = [400, 480, 360, 200, 120, 60], FOLK = 7, LOWEST = 60;   // goods at the start, one in how many of the limit are there at the start (times 100 / the limit), and the smallest limit
  const scaled = (v, cap) => v && Math.max(1, Math.floor(v * cap / 400)), price = (cost, cap) => cost.map(v => v && Math.max(5, Math.floor(v * cap / 2000) * 5));
  const company = (t, cap) => { const T = TYPES[t], n = Math.max(12, Math.min(72, Math.floor(cap / 12))); return T.cls === 'guns' ? Math.max(1, Math.min(5, Math.floor(cap / 130))) : T.cls === 'horse' ? Math.max(9, Math.floor(n * 6 / 10)) : n; };   // how many one press of a training button makes, leaders and all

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
  return { TYPES, NATIONS, LEVELS, SEATS, PEOPLE, MOST, LEAST, LANDS, MAPS, OFFICER, DRUMMER, FLAG, army, heads, GOODS, LENGTHS, RICH, GIFTS, TOWN, CENTER, HOUSE, FARM, MINE, FORT, STABLE, BLOCK, UPS, UPMAX, MINERS, BIGGER, START, FOLK, LOWEST, scaled, price, company };
});
