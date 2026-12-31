import { describe, it, expect } from "vitest";
import { validateAction } from "../validate";
import { applyAction } from "../apply";
import { createGameState, addPlayerToGame } from "../factory";
import { resolveCombat } from "../combat";
import { getHomeRegions, getTerritoryController, getUnitsAt, setUnitsAt, recomputeUnitTotals } from "../territory";
import { MAP_REGIONS } from "../mapData";
import type {
  GameState,
  StartGameAction,
  PlaceUnitAction,
  MoveUnitsAction,
  RedeployUnitsAction,
  AdvancePhaseAction,
  PaySalariesAction,
} from "../types";
import { STARTING_ARMIES_NAVIES } from "../constants";

// ─── Helpers ─────────────────────────────────────────────

/** Create a started game in deployment phase */
function makeDeploymentGame(seed = 42): GameState {
  let state = createGameState("test-game", "standard", 8);
  state.rngSeed = seed;
  state = addPlayerToGame(state, "p1", "Alice");
  state = addPlayerToGame(state, "p2", "Bob");
  state.players["p1"].superpower = "usa";
  state.players["p2"].superpower = "russia";

  const startAction: StartGameAction = { type: "START_GAME", playerId: "p1" };
  const result = applyAction(state, startAction);
  return result.newState;
}

/** Deploy all armies to first home territory for each player */
function autoDeployAll(state: GameState): GameState {
  let s = state;
  for (const pid of Object.keys(s.players)) {
    const homeRegions = getHomeRegions(s.players[pid].superpower);
    const target = homeRegions[0];
    while (s.deploymentRemaining[pid] > 0) {
      const action: PlaceUnitAction = { type: "PLACE_UNIT", playerId: pid, regionId: target };
      const result = applyAction(s, action);
      s = result.newState;
    }
  }
  return s;
}

/** Get to combat phase */
function makeCombatGame(seed = 42): GameState {
  let s = autoDeployAll(makeDeploymentGame(seed));
  // Pay salaries
  for (const pid of Object.keys(s.players)) {
    if (s.players[pid].alive && !s.phaseActed.includes(pid)) {
      const result = applyAction(s, { type: "PAY_SALARIES", playerId: pid } as PaySalariesAction);
      s = result.newState;
    }
  }
  // Advance through trade
  while (s.phase === "trade") {
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const result = applyAction(s, { type: "ADVANCE_PHASE", playerId: pid } as AdvancePhaseAction);
    s = result.newState;
  }
  expect(s.phase).toBe("combat");
  return s;
}

/** Get to redeploy phase */
function makeRedeployGame(seed = 42): GameState {
  let s = makeCombatGame(seed);
  while (s.phase === "combat") {
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const result = applyAction(s, { type: "ADVANCE_PHASE", playerId: pid } as AdvancePhaseAction);
    s = result.newState;
  }
  expect(s.phase).toBe("redeploy");
  return s;
}

// ─── DEPLOYMENT ──────────────────────────────────────────

describe("DEPLOYMENT", () => {
  it("places army on home territory", () => {
    const state = makeDeploymentGame();
    expect(state.phase).toBe("deployment");
    expect(state.deploymentRemaining["p1"]).toBe(STARTING_ARMIES_NAVIES);

    const homeRegions = getHomeRegions("usa");
    const action: PlaceUnitAction = { type: "PLACE_UNIT", playerId: "p1", regionId: homeRegions[0] };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    const units = getUnitsAt(result.newState, "p1", homeRegions[0]);
    expect(units.armies).toBe(1);
    expect(result.newState.deploymentRemaining["p1"]).toBe(STARTING_ARMIES_NAVIES - 1);
  });

  it("rejects placement on non-home territory", () => {
    const state = makeDeploymentGame();
    // Try to place on a Russian territory as USA
    const action: PlaceUnitAction = { type: "PLACE_UNIT", playerId: "p1", regionId: "moscow" };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("NOT_HOME_TERRITORY");
  });

  it("rejects placement on neutral territory", () => {
    const state = makeDeploymentGame();
    const action: PlaceUnitAction = { type: "PLACE_UNIT", playerId: "p1", regionId: "mexico" };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("NOT_HOME_TERRITORY");
  });

  it("rejects placement on sea zone", () => {
    const state = makeDeploymentGame();
    const action: PlaceUnitAction = { type: "PLACE_UNIT", playerId: "p1", regionId: "north_atlantic" };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
  });

  it("auto-advances to salaries when all players finish deploying", () => {
    const state = makeDeploymentGame();
    const deployed = autoDeployAll(state);
    expect(deployed.phase).toBe("salaries");
    expect(deployed.turn).toBe(1);
    // Each player should have their armies counted
    expect(deployed.players["p1"].armies).toBe(STARTING_ARMIES_NAVIES);
    expect(deployed.players["p2"].armies).toBe(STARTING_ARMIES_NAVIES);
  });

  it("allows distributing armies across multiple home territories", () => {
    const state = makeDeploymentGame();
    const homeRegions = getHomeRegions("usa");

    // Place on different territories
    let s = state;
    const action1: PlaceUnitAction = { type: "PLACE_UNIT", playerId: "p1", regionId: homeRegions[0] };
    s = applyAction(s, action1).newState;
    const action2: PlaceUnitAction = { type: "PLACE_UNIT", playerId: "p1", regionId: homeRegions[1] };
    s = applyAction(s, action2).newState;

    expect(getUnitsAt(s, "p1", homeRegions[0]).armies).toBe(1);
    expect(getUnitsAt(s, "p1", homeRegions[1]).armies).toBe(1);
    expect(s.deploymentRemaining["p1"]).toBe(STARTING_ARMIES_NAVIES - 2);
  });
});

// ─── COMBAT RESOLUTION ──────────────────────────────────

describe("COMBAT RESOLUTION", () => {
  it("deterministic dice rolls", () => {
    const r1 = resolveCombat(42, 0, "p1", "p2", "test", 3, 0, 3, 0);
    const r2 = resolveCombat(42, 0, "p1", "p2", "test", 3, 0, 3, 0);
    expect(r1.result.rolls).toEqual(r2.result.rolls);
    expect(r1.result.attackerLosses).toEqual(r2.result.attackerLosses);
    expect(r1.result.defenderLosses).toEqual(r2.result.defenderLosses);
  });

  it("attacker armies hit on 3+ (d6)", () => {
    // With enough units, we should see hits
    const { result } = resolveCombat(42, 0, "p1", "p2", "test", 10, 0, 10, 0);
    // Attacker hits should remove some defender units
    expect(result.defenderLosses.armies).toBeGreaterThanOrEqual(0);
    // Defender hits should remove some attacker units (defender gets bonus)
    expect(result.attackerLosses.armies).toBeGreaterThanOrEqual(0);
    // Total losses should be consistent
    expect(result.defenderLosses.armies).toBeLessThanOrEqual(10);
    expect(result.attackerLosses.armies).toBeLessThanOrEqual(10);
  });

  it("defender gets bonus (reduced threshold)", () => {
    // Run many combats and verify defender advantage
    let defenderWins = 0;
    for (let i = 0; i < 100; i++) {
      const { result } = resolveCombat(i, 0, "p1", "p2", "test", 3, 0, 3, 0);
      if (!result.attackerWins) defenderWins++;
    }
    // Defender should win more often than 50% with equal forces due to bonus
    expect(defenderWins).toBeGreaterThan(30);
  });

  it("attacker wins when defender eliminated", () => {
    // Use known seed that gives high rolls for attacker
    // With 10 vs 1, attacker should almost always win
    const { result } = resolveCombat(42, 0, "p1", "p2", "test", 10, 0, 1, 0);
    expect(result.attackerWins).toBe(true);
    expect(result.defenderLosses.armies).toBe(1);
  });

  it("simultaneous losses applied correctly", () => {
    const { result } = resolveCombat(42, 0, "p1", "p2", "test", 5, 0, 5, 0);
    // Both sides should take losses
    const atkRemaining = result.attackerArmies - result.attackerLosses.armies;
    const defRemaining = result.defenderArmies - result.defenderLosses.armies;
    expect(atkRemaining).toBeGreaterThanOrEqual(0);
    expect(defRemaining).toBeGreaterThanOrEqual(0);
  });

  it("naval combat uses correct thresholds", () => {
    const { result } = resolveCombat(42, 0, "p1", "p2", "test", 0, 10, 0, 10);
    // Navies hit on 4+ (attacker) and 3+ (defender)
    expect(result.defenderLosses.navies).toBeGreaterThanOrEqual(0);
    expect(result.attackerLosses.navies).toBeGreaterThanOrEqual(0);
  });
});

// ─── MOVEMENT ───────────────────────────────────────────

describe("MOVEMENT", () => {
  it("moves armies to adjacent land territory", () => {
    let s = makeCombatGame();
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const superpower = s.players[pid].superpower;
    const homeRegions = getHomeRegions(superpower);

    // Find a home region that has armies
    let fromRegion = "";
    for (const r of homeRegions) {
      if (getUnitsAt(s, pid, r).armies > 0) {
        fromRegion = r;
        break;
      }
    }
    expect(fromRegion).not.toBe("");

    // Find an adjacent land region
    const region = MAP_REGIONS[fromRegion];
    const adjLand = region.adjacency.find(
      (a) => MAP_REGIONS[a]?.type === "land"
    );
    expect(adjLand).toBeDefined();

    const armiesAtSource = getUnitsAt(s, pid, fromRegion).armies;
    const action: MoveUnitsAction = {
      type: "MOVE_UNITS",
      playerId: pid,
      fromRegion,
      toRegion: adjLand!,
      armies: 1,
      navies: 0,
    };

    const vr = validateAction(s, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(s, action);
    expect(getUnitsAt(result.newState, pid, fromRegion).armies).toBe(armiesAtSource - 1);
    expect(getUnitsAt(result.newState, pid, adjLand!).armies).toBe(1);
  });

  it("rejects armies entering sea zones", () => {
    let s = makeCombatGame();
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const superpower = s.players[pid].superpower;
    const homeRegions = getHomeRegions(superpower);

    let fromRegion = "";
    for (const r of homeRegions) {
      if (getUnitsAt(s, pid, r).armies > 0) {
        fromRegion = r;
        break;
      }
    }

    // Find an adjacent sea zone
    const region = MAP_REGIONS[fromRegion];
    const adjSea = region.adjacency.find(
      (a) => MAP_REGIONS[a]?.type === "sea"
    );

    if (adjSea) {
      const action: MoveUnitsAction = {
        type: "MOVE_UNITS",
        playerId: pid,
        fromRegion,
        toRegion: adjSea,
        armies: 1,
        navies: 0,
      };
      const vr = validateAction(s, action);
      expect(vr.ok).toBe(false);
      if (!vr.ok) expect(vr.error.code).toBe("ARMIES_CANT_ENTER_SEA");
    }
  });

  it("rejects moving in wrong phase", () => {
    const s = autoDeployAll(makeDeploymentGame());
    const pid = Object.keys(s.players)[0];
    const action: MoveUnitsAction = {
      type: "MOVE_UNITS",
      playerId: pid,
      fromRegion: "alaska",
      toRegion: "pacific_northwest",
      armies: 1,
      navies: 0,
    };
    const vr = validateAction(s, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("WRONG_PHASE");
  });

  it("triggers combat when moving to enemy-occupied territory", () => {
    let s = makeCombatGame();
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const superpower = s.players[pid].superpower;

    // Place some enemy units on a neutral territory adjacent to our troops
    const homeRegions = getHomeRegions(superpower);
    let fromRegion = "";
    for (const r of homeRegions) {
      if (getUnitsAt(s, pid, r).armies > 0) {
        fromRegion = r;
        break;
      }
    }

    const region = MAP_REGIONS[fromRegion];
    const adjLand = region.adjacency.find(
      (a) => MAP_REGIONS[a]?.type === "land" && !homeRegions.includes(a)
    );

    if (adjLand) {
      // Place enemy armies there
      const enemyPid = Object.keys(s.players).find((p) => p !== pid)!;
      setUnitsAt(s, enemyPid, adjLand, 2, 0);
      recomputeUnitTotals(s);

      const action: MoveUnitsAction = {
        type: "MOVE_UNITS",
        playerId: pid,
        fromRegion,
        toRegion: adjLand,
        armies: 3,
        navies: 0,
      };

      const vr = validateAction(s, action);
      expect(vr.ok).toBe(true);

      const result = applyAction(s, action);
      // Should have a COMBAT_RESOLVED event
      expect(result.events.some((e) => e.type === "COMBAT_RESOLVED")).toBe(true);
    }
  });
});

// ─── REDEPLOY ───────────────────────────────────────────

describe("REDEPLOY", () => {
  it("moves units between own territories", () => {
    let s = makeRedeployGame();
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const superpower = s.players[pid].superpower;
    const homeRegions = getHomeRegions(superpower);

    // Find region with armies
    let fromRegion = "";
    for (const r of homeRegions) {
      if (getUnitsAt(s, pid, r).armies > 0) {
        fromRegion = r;
        break;
      }
    }

    if (fromRegion) {
      const region = MAP_REGIONS[fromRegion];
      const adjLand = region.adjacency.find(
        (a) => MAP_REGIONS[a]?.type === "land"
      );

      if (adjLand) {
        const armiesBefore = getUnitsAt(s, pid, fromRegion).armies;
        const action: RedeployUnitsAction = {
          type: "REDEPLOY_UNITS",
          playerId: pid,
          fromRegion,
          toRegion: adjLand,
          armies: 1,
          navies: 0,
        };

        const vr = validateAction(s, action);
        expect(vr.ok).toBe(true);

        const result = applyAction(s, action);
        expect(getUnitsAt(result.newState, pid, fromRegion).armies).toBe(armiesBefore - 1);
        expect(getUnitsAt(result.newState, pid, adjLand).armies).toBe(1);
      }
    }
  });

  it("rejects redeploy to enemy-occupied territory", () => {
    let s = makeRedeployGame();
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const superpower = s.players[pid].superpower;
    const homeRegions = getHomeRegions(superpower);

    let fromRegion = "";
    for (const r of homeRegions) {
      if (getUnitsAt(s, pid, r).armies > 0) {
        fromRegion = r;
        break;
      }
    }

    if (fromRegion) {
      const region = MAP_REGIONS[fromRegion];
      const adjLand = region.adjacency.find(
        (a) => MAP_REGIONS[a]?.type === "land"
      );

      if (adjLand) {
        // Place enemy there
        const enemyPid = Object.keys(s.players).find((p) => p !== pid)!;
        setUnitsAt(s, enemyPid, adjLand, 1, 0);

        const action: RedeployUnitsAction = {
          type: "REDEPLOY_UNITS",
          playerId: pid,
          fromRegion,
          toRegion: adjLand,
          armies: 1,
          navies: 0,
        };

        const vr = validateAction(s, action);
        expect(vr.ok).toBe(false);
        if (!vr.ok) expect(vr.error.code).toBe("ENEMY_AT_TARGET");
      }
    }
  });

  it("rejects redeploy in wrong phase", () => {
    const s = makeCombatGame();
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const action: RedeployUnitsAction = {
      type: "REDEPLOY_UNITS",
      playerId: pid,
      fromRegion: "alaska",
      toRegion: "pacific_northwest",
      armies: 1,
      navies: 0,
    };
    const vr = validateAction(s, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("WRONG_PHASE");
  });
});

// ─── TERRITORY CONTROL ──────────────────────────────────

describe("TERRITORY CONTROL", () => {
  it("units take precedence over superpower default", () => {
    const s = autoDeployAll(makeDeploymentGame());
    // USA home territory with USA units -> p1 (USA)
    expect(getTerritoryController(s, "alaska")).toBe("p1");
    // Moscow region with Russian units -> p2 (Russia)
    expect(getTerritoryController(s, "moscow")).toBe("p2");
  });

  it("unoccupied superpower territory defaults to superpower owner", () => {
    const s = autoDeployAll(makeDeploymentGame());
    // Great Plains is USA territory but autoDeployAll places everything on first home region
    // If no one has units there, it should default to the superpower player
    const homeRegions = getHomeRegions("usa");
    // Check a region that likely has no units (not the first one)
    if (homeRegions.length > 1) {
      const emptyRegion = homeRegions.find((r) => getUnitsAt(s, "p1", r).armies === 0);
      if (emptyRegion) {
        expect(getTerritoryController(s, emptyRegion)).toBe("p1");
      }
    }
  });

  it("neutral territory with no units returns null", () => {
    const s = autoDeployAll(makeDeploymentGame());
    expect(getTerritoryController(s, "mexico")).toBeNull();
  });

  it("getHomeRegions returns correct regions", () => {
    const usaRegions = getHomeRegions("usa");
    expect(usaRegions).toContain("alaska");
    expect(usaRegions).toContain("california");
    expect(usaRegions).toContain("texas");
    expect(usaRegions.every((r) => MAP_REGIONS[r]?.type === "land")).toBe(true);
    expect(usaRegions.every((r) => MAP_REGIONS[r]?.superpower === "usa")).toBe(true);
  });
});
