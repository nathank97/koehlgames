/* WINGS OF FURY: 1944. Every number that changes how the game plays lives in this file.
 * Change a value, save, reload. The rules engine, the computer players and the screens all read from here.
 *
 * Distances are meters, times are seconds, angles are degrees unless a comment says otherwise.
 * Speeds are written the way the pilot sees them (km/h). The world runs slower than real life so fights stay close:
 * SHOW_KMH is how many "shown" km/h make 1 meter per second in the world.
 */
export const VERSION = 4;              // bump when online messages change, so old and new copies don't mix
export const SHOW_KMH = 5.6;
export const TICK = 1 / 60;            // rules step
export const SEATS = 6;                // most people in one room

export const NATIONS = {
  us: { name: 'United States', short: 'USA', gun: 'thompson' },
  su: { name: 'Soviet Union', short: 'USSR', gun: 'ppsh' },
  de: { name: 'Germany', short: 'Germany', gun: 'mp40' }
};

/* top: level top speed. accel: engine pull. turn/roll/yaw: degrees per second at best speed. climb: under 1 climbs better.
 * heavy: a big four-engine type. turrets: where its two gun turrets sit on the model (meters), and how far down and up they reach (degrees).
 * dive: over 1 gains more speed in a dive. bars: the 1 to 10 bars on the aircraft screen. */
export const PLANES = {
  p51: { tag: 'P-51', name: 'P-51D Mustang', nation: 'us', type: 'fighter', hp: 1000, top: 650, accel: 13.5, turn: 50, roll: 165, yaw: 17, climb: 1.08, dive: 1.12, stall: 190, boost: 1.2, size: 1, engine: 'merlin',
    blurb: 'The fastest of the three fighters. Hit hard, keep your speed, come back around.', bars: { speed: 10, turn: 6, tough: 6, guns: 8, bombs: 0 } },
  yak9: { tag: 'Yak-9', name: 'Yak-9', nation: 'su', type: 'fighter', hp: 920, top: 600, accel: 15.8, turn: 59, roll: 185, yaw: 19, climb: 1.02, dive: 0.98, stall: 175, boost: 1.18, size: .95, engine: 'klimov',
    blurb: 'Turns inside everything. Light on armor, so stay close and keep turning.', bars: { speed: 8, turn: 10, tough: 5, guns: 8, bombs: 0 } },
  bf109: { tag: 'Bf 109', name: 'Bf 109 G', nation: 'de', type: 'fighter', hp: 970, top: 625, accel: 15.4, turn: 53, roll: 160, yaw: 17, climb: .84, dive: 1.2, stall: 182, boost: 1.22, size: .95, engine: 'daimler',
    blurb: 'Climbs like a rocket and dives well. Fight from above.', bars: { speed: 9, turn: 7, tough: 6, guns: 8, bombs: 0 } },
  b25: { tag: 'B-25', name: 'B-25 Mitchell', nation: 'us', type: 'bomber', hp: 3200, top: 405, accel: 8.6, turn: 27, roll: 78, yaw: 12, climb: 1.2, dive: 1, stall: 150, boost: 1.16, size: 1.6, engine: 'cyclone', bombs: 10, bombDmg: 1000,
    blurb: 'Soaks up damage and carries ten bombs. Slow to turn, so line up early.', bars: { speed: 4, turn: 3, tough: 10, guns: 5, bombs: 10 } },
  pe2: { tag: 'Pe-2', name: 'Pe-2', nation: 'su', type: 'bomber', hp: 2500, top: 480, accel: 10.4, turn: 36, roll: 112, yaw: 14, climb: 1.05, dive: 1.18, stall: 160, boost: 1.2, size: 1.35, engine: 'klimov', bombs: 6, bombDmg: 1320,
    blurb: 'The quick one. Six heavy bombs and the best dive of the bombers.', bars: { speed: 6, turn: 5, tough: 7, guns: 5, bombs: 7 } },
  ju88: { tag: 'Ju 88', name: 'Ju 88 A', nation: 'de', type: 'bomber', hp: 2850, top: 440, accel: 9.5, turn: 31, roll: 92, yaw: 13, climb: 1.12, dive: 1.1, stall: 155, boost: 1.18, size: 1.5, engine: 'jumo', bombs: 8, bombDmg: 1120,
    blurb: 'A bit of everything: good speed, eight bombs, solid armor.', bars: { speed: 5, turn: 4, tough: 8, guns: 5, bombs: 8 } },
  b17: { tag: 'B-17', name: 'B-17 Flying Fortress', short: 'B-17', nation: 'us', type: 'bomber', heavy: true, hp: 5600, top: 325, accel: 5.6, turn: 14, roll: 34, yaw: 7, climb: 1.3, dive: .95, stall: 135, boost: 1.12, size: 2.2, engine: 'cyclone', bombs: 24, bombDmg: 1150,
    turrets: [{ at: [0, 1.62, -4.5], min: -4, max: 86 }, { at: [0, -1.3, 1.5], min: -88, max: 4 }],
    blurb: 'Twenty-four bombs, enough for more than one target a run. Slow, so stay high and bring a gunner.', bars: { speed: 2, turn: 1, tough: 10, guns: 4, bombs: 10 } },
  pe8: { tag: 'Pe-8', name: 'Pe-8', nation: 'su', type: 'bomber', heavy: true, hp: 5200, top: 340, accel: 6, turn: 15.5, roll: 37, yaw: 7.5, climb: 1.25, dive: 1, stall: 138, boost: 1.13, size: 2.25, engine: 'klimov', bombs: 18, bombDmg: 1500,
    turrets: [{ at: [0, 1.75, 2.6], min: -4, max: 86 }, { at: [0, -1.35, .2], min: -88, max: 4 }],
    blurb: 'Fewer bombs than the Fortress, but each one hits harder. Big, slow and hard to miss.', bars: { speed: 3, turn: 2, tough: 9, guns: 4, bombs: 10 } },
  he177: { tag: 'He 177', name: 'He 177 Greif', short: 'He 177', nation: 'de', type: 'bomber', heavy: true, hp: 4900, top: 360, accel: 6.6, turn: 17, roll: 42, yaw: 8, climb: 1.2, dive: 1.08, stall: 142, boost: 1.15, size: 2.1, engine: 'jumo', bombs: 16, bombDmg: 1600,
    turrets: [{ at: [0, 1.5, -2.2], min: -4, max: 86 }, { at: [0, -1.25, 1.2], min: -88, max: 4 }],
    blurb: 'The quickest of the big ones, with sixteen heavy bombs. A little less armor.', bars: { speed: 3, turn: 2, tough: 8, guns: 4, bombs: 9 } }
};
/* 'fighter', 'bomber' or 'heavy' */
export const classOf = P => P.heavy ? 'heavy' : P.type;
export const planeFor = (nation, type) => Object.keys(PLANES).find(k => PLANES[k].nation === nation && classOf(PLANES[k]) === (type === 'bomber' || type === 'heavy' ? type : 'fighter'));

/* The host can choose which planes the attackers get. air: a list of plane keys, or nothing for all of them.
 * flyable: the plane you get for this nation and type, or the closest one that is allowed. */
export const allowed = (air, key) => !air || !air.length || air.includes(key);
export const hasClass = (air, type) => Object.keys(PLANES).some(k => classOf(PLANES[k]) === type && allowed(air, k));
export function flyable(air, nation, type) {
  const want = planeFor(nation, type); if (allowed(air, want)) return want; const L = Object.keys(PLANES).filter(k => air.includes(k)), t = classOf(PLANES[want]);
  return L.find(k => classOf(PLANES[k]) === t) || L.find(k => PLANES[k].nation === nation) || L[0] || want;
}

export const FLIGHT = {
  gravity: 9.8, idle: .28,             // idle: engine pull left at zero throttle
  boostTime: 5.5, boostRefill: 11,     // seconds of boost, seconds to refill
  turnDrag: 5.2,                       // speed lost while pulling hard
  ceiling: 2600,                       // engines fade out above this height
  boundary: 6200, boundaryHard: 6900,  // warning, then the plane is gently steered home
  scale: 1.3,                          // planes are drawn and hit a little larger than life so they read well
  stage: [.75, .5, .25],               // damage stages (share of health)
  perf: [1, 1, .95, .86],              // speed and handling left at each stage
  ram: 550, spawnShield: 3.5
};

/* rate: shots per second for the whole weapon. heat: seconds of steady fire until it overheats. far: damage starts to fade here.
 * Guns on the ground shoot in an arc. g: how hard the shot falls (meters per second, every second). k: how much the air slows it.
 * range: how far out it still counts. open: how close a plane must be before a computer gunner starts firing. */
export const WEAPONS = {
  mg8: { dmg: 14, rate: 28, speed: 720, life: 1.25, far: 450, floor: .45, spread: .0032, converge: 300, heat: 7, cool: 4.2, crit: 1.6, vsObj: .22, vsSta: .5, vsMan: 34, reach: .6 },
  mg4: { dmg: 15, rate: 14, speed: 720, life: 1.25, far: 450, floor: .45, spread: .0032, converge: 300, heat: 7.5, cool: 4.2, crit: 1.6, vsObj: .22, vsSta: .5, vsMan: 34, reach: .6 },
  rocket: { dmg: 560, speed: 210, accel: 190, life: 5, radius: 17, gap: .3, vsObj: .95, vsSta: 1.15, vsMan: .5, vsAir: 1.15 },
  bomb: { radius: 34, gap: .14, vsSta: 1.2, vsMan: .4, vsAir: .6 },
  /* torpedoes, only at sea. speed: through the water. range: how far they run. drop: hits the water faster than this (meters per second, downward) and it breaks up */
  torp: { dmg: 3200, speed: 34, range: 900, depth: 1.4, drop: 38, high: 70, radius: 26, gap: .7, vsSta: .2, vsMan: .12, vsAir: .3 },
  thompson: { name: 'M1A1 Thompson', dmg: 13, rate: 11.5, mag: 30, reload: 2.1, speed: 560, life: .75, far: 170, floor: .4, spread: .013, aim: .0055, kick: .011, crit: 1.4, vsObj: 0, vsSta: 0, vsMan: 1, reach: 1.1 },
  ppsh: { name: 'PPSh-41', dmg: 9.5, rate: 16.5, mag: 71, reload: 3, speed: 540, life: .72, far: 150, floor: .4, spread: .018, aim: .008, kick: .0075, crit: 1.4, vsObj: 0, vsSta: 0, vsMan: 1, reach: 1.1 },
  mp40: { name: 'MP40', dmg: 15.5, rate: 9, mag: 32, reload: 1.9, speed: 580, life: .78, far: 190, floor: .4, spread: .0105, aim: .0045, kick: .008, crit: 1.4, vsObj: 0, vsSta: 0, vsMan: 1, reach: 1.1 },
  aaLight: { dmg: 22, rate: 15, speed: 850, g: 13, k: .00051, life: 4.6, range: 2200, open: 950, far: 480, floor: .3, spread: .0045, heat: 6.5, cool: 3.6, crit: 1.4, vsObj: 0, vsSta: 0, vsMan: 1, reach: .8 },
  /* 20 mm shells blow up when they hit, or on their own at `burst` meters out (the real ones did it at about 2,000).
   * frag: a shell going off this close to a plane (r, meters) does up to this much damage */
  aaMedium: { dmg: 60, rate: 7, speed: 830, g: 13, k: .00045, life: 4, range: 1000, open: 1040, far: 700, floor: .6, spread: .0035, mag: 56, reload: 2.8, crit: 1.3, vsObj: 0, vsSta: 0, vsMan: 1, reach: .9, burst: 1000, frag: { r: 34, dmg: 55 } },
  /* the big ship gun: four 40 mm barrels. Farther and harder than the 20 mm, but slower to turn. Its shells burst at 1,700 m */
  aaBofors: { dmg: 120, rate: 5, speed: 860, g: 13, k: .00028, life: 6, range: 1700, open: 1500, far: 1100, floor: .6, spread: .0042, mag: 32, reload: 3.6, crit: 1.3, vsObj: 0, vsSta: 0, vsMan: 1, reach: 1, burst: 1700, frag: { r: 42, dmg: 95 } },
  /* the 88. The gun crew sets each shell to burst at the height of the plane you are aiming at. arm: it will not burst lower than this above the ground */
  flak: { dmg: 1900, speed: 820, g: 13, k: .00012, life: 8, range: 4800, open: 3600, radius: 78, fuse: 30, gap: 6, arm: 110, cone: 11, vsObj: 0, vsSta: 0, vsMan: 0, vsAir: 1 },
  /* the two turrets on a heavy bomber: with a player on them, and with the plane's own crew when nobody is */
  turret: { dmg: 19, rate: 17, speed: 760, life: 1.15, far: 420, floor: .5, spread: .0042, heat: 6.5, cool: 3.4, crit: 1.5, vsObj: 0, vsSta: .3, vsMan: 14, reach: .8 },
  crew: { dmg: 9, rate: 8, speed: 740, life: .95, far: 350, floor: .4, spread: .022, crit: 1.3, vsObj: 0, vsSta: 0, vsMan: 0, reach: .6, see: 620, on: .8, off: 1.1 }
};
/* how far a weapon reaches */
export const rangeOf = W => W.range || W.speed * (W.life || 1.2);
export const TURRET = { slew: 150, zoom: 1.7, names: ['top turret', 'belly gun'] };

export const LOADOUT = { fighterRockets: 6, torps: { fighter: 1, bomber: 2, heavy: 4 }, dogfightRocketRefill: 24, dogfightBombRefill: 28 };

/* what a plane carries. ld: 1 means torpedoes instead of its usual rockets or bombs */
export const loadOf = (P, ld) => ld ? { rk: 0, bm: LOADOUT.torps[classOf(P)] } : { rk: P.type === 'fighter' ? LOADOUT.fighterRockets : 0, bm: P.bombs || 0 };

export const STATIONS = {
  light: { name: 'Twin machine gun', weapon: 'aaLight', hp: 750, reach: 5.9, slew: 120, minEl: -8, maxEl: 86, zoom: 1.8 },
  medium: { name: '20 mm cannon', weapon: 'aaMedium', hp: 1000, reach: 5.9, slew: 68, minEl: -5, maxEl: 84, zoom: 2.4 },
  bofors: { name: '40 mm Bofors', weapon: 'aaBofors', hp: 1300, reach: 6.6, slew: 52, minEl: -8, maxEl: 85, zoom: 2.8 },
  heavy: { name: '88 mm flak', weapon: 'flak', hp: 1700, reach: 8.2, slew: 26, minEl: 3, maxEl: 82, zoom: 3.4 }
};
/* four-wheelers. Speeds in meters per second. home: seconds left alone before one goes back to its parking spot */
export const QUAD = { top: 17.5, back: 5, acc: 10, brake: 24, turn: 120, reach: 3.2, home: 45, radius: .8 };
/* wire: how hard the carrier's landing wires slow you down */
/* the base's own fighters. ready: seconds until a new one is rolled out. roll: engine pull on the ground compared with in the air */
export const PADS = { ready: 45, reach: 10, roll: .6, gear: 1.95, shield: 4, wire: 24 };
export const STATION_REPAIR = 45;
export const STATION_COVER = .4;       // share of damage a gunner takes while manning a gun

export const OBJECTIVES = {
  fuel: { letter: 'A', name: 'Fuel Depot', hp: 6200 },
  hangar: { letter: 'B', name: 'Aircraft Hangar', hp: 7600 },
  ammo: { letter: 'C', name: 'Ammunition Storage', hp: 7000 },
  radar: { letter: 'D', name: 'Radar Station', hp: 5200 },
  hq: { letter: 'E', name: 'Command Headquarters', hp: 9000 },
  /* the carrier, bow to stern. Bombs and torpedoes both count, but the island can only be hit from the air */
  bow: { letter: 'A', name: 'Bow', hp: 9400 },
  fwd: { letter: 'B', name: 'Forward Hangar', hp: 10800 },
  island: { letter: 'C', name: 'Island', hp: 6900 },
  engine: { letter: 'D', name: 'Engine Room', hp: 11800 },
  stern: { letter: 'E', name: 'Stern', hp: 9900 }
};
/* the airbase and the carrier play by the same rules (mode 'base'). sea: 1 puts the match on the ship */
export const modeName = c => c.mode !== 'base' ? 'Dogfight' : c.sea ? 'Carrier Battle' : 'Base Defense';
export const mapFor = c => c.mode !== 'base' ? 'country' : c.sea ? 'ship' : 'valley';
export const CRASH_INTO_OBJECTIVE = 180; // damage a crashing plane does to a building. Kept low on purpose.

export const SOLDIER = { hp: 100, respawn: 5, walk: 4.8, sprint: 8.8, crouch: 2.6, aimWalk: 3.2, jump: 5.4, gravity: 14, radius: .36, height: 1.82, low: 1.25, regenDelay: 6, regen: 9, leash: 950 };

export const DOGFIGHT = { kills: 10, minutes: 10, respawn: 5, killOptions: [5, 10, 15, 25], minuteOptions: [5, 10, 15, 20], spawnRing: 1500, spawnLow: 320, spawnHigh: 850, assist: .15, assistTime: 14 };
export const BASE = { minutes: 15, minuteOptions: [10, 15, 20], planes: 5, planeOptions: [3, 5, 10], respawn: 8, supplyRadius: 230, supplyWait: 4, spawnDist: 2700, spawnLow: 420, spawnHigh: 680, heavyLow: 1000, heavyHigh: 1200, gunnerWait: 2.5 };

/* Buildings get tougher or weaker so odd-sized teams stay fair: by number of attackers, then by who has more people. */
export const FAIR = { attackers: [1, 1.15, 1.55, 1.9, 2.15, 2.35, 2.5], moreAttackers: 1.32, fewerAttackers: 1 };
export const targetScale = (attackers, defenders) => FAIR.attackers[Math.min(6, attackers)] * (attackers > defenders ? FAIR.moreAttackers : attackers < defenders ? FAIR.fewerAttackers : 1);
/* planes per attacker the lobby suggests */
export const suggestPlanes = (attackers, defenders) => attackers < defenders ? 8 : attackers > defenders ? 3 : 5;

/* Computer players. aim: how far off their shots wander (degrees). react: seconds before noticing. see: how far they notice you.
 * hold: how carefully they line up before firing (degrees). turn: share of the plane's turning they use. */
export const BOTS = {
  easy: { ahead: .22, aim: 2.4, react: 1.4, see: 1400, hold: 4.5, turn: .66, burst: [.4, .9], rest: [.8, 1.8], evade: .35, bomb: 21, groundAim: 3.6 },
  normal: { ahead: .4, aim: 1.15, react: .8, see: 1900, hold: 3.2, turn: .82, burst: [.6, 1.4], rest: [.45, 1.1], evade: .65, bomb: 18, groundAim: 2.1 },
  hard: { ahead: .5, aim: .55, react: .4, see: 2500, hold: 2.4, turn: .96, burst: [.9, 2.2], rest: [.2, .6], evade: .9, bomb: 12, groundAim: 1.2 }
};

/* Graphics levels. shadow: map size (0 = off). reach: shadow distance. px: most screen pixels drawn per real pixel. */
export const QUALITY = {
  low: { shadow: 0, reach: 0, px: 1, parts: 700, trees: .45, near: 0, grass: 0, tex: 1024, debris: 40, decals: 40, aa: false, clouds: .5 },
  medium: { shadow: 1536, reach: 150, px: 1.25, parts: 1600, trees: .8, near: 300, grass: 900, tex: 2048, debris: 90, decals: 90, aa: true, clouds: .8 },
  high: { shadow: 2048, reach: 190, px: 1.75, parts: 2800, trees: 1, near: 420, grass: 2200, tex: 2048, debris: 160, decals: 140, aa: true, clouds: 1 }
};

/* Phones. stick: how far the thumb travels, in pixels. rate: how fast full stick swings the aim, compared with how fast the plane can turn.
 * leash: how far the aim may run ahead of the nose (degrees). push: how hard stick-down pushes the nose down (a mouse gets .5). look: how fast dragging aims. gunRate: degrees per second for the stick on a big gun.
 * cone, pull: aim help. Within this many degrees of the gold mark the aim leans toward it, this strongly.
 * follow: share of the target's own movement the aim keeps up with. fov, px: view width and sharpness next to a computer. */
export const TOUCH = { stick: 56, dead: .08, curve: 1.5, rate: 1.4, leash: 20, push: .8, look: { plane: 2.4, foot: 3.2, gun: 2.2 }, gunRate: 62, cone: { plane: 10, foot: 8, gun: 8 }, pull: 5, follow: .85, fov: .9, px: 1.5 };

export const NET = { send: 1 / 30, delay: .1, full: 1, hits: 1 / 12 };
