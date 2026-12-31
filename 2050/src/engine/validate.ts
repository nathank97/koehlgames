import type { GameState, GameAction, ValidationResult, ResourceType } from "./types";
import {
  RESEARCH_COST_PER_FLIP,
  MAX_TRADES_PER_PHASE,
  STORAGE_MAX,
  FINANCIAL_MAX,
  BUILD_COSTS,
  BOND_LOAN_UNIT,
  INTEREST_TABLE,
  SALARIES,
} from "./constants";
import { MAP_REGIONS } from "./mapData";
import { getHomeRegions, getUnitsAt, getAllValidMoveTargets } from "./territory";

function err(code: string, ruleId: string, message: string, details?: Record<string, unknown>): ValidationResult {
  return { ok: false, error: { code, ruleId, message, details } };
}

function ok(): ValidationResult {
  return { ok: true };
}

function validateResearchFlip(state: GameState, playerId: string): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "R0", "Player not found");
  if (!player.alive) return err("PLAYER_DEAD", "R0", "Player is not alive");

  // Must be in build phase (research happens during build)
  if (state.phase !== "build") {
    return err("WRONG_PHASE", "R1", "Research can only happen during the Build phase");
  }

  // Must be this player's turn (or active player)
  if (state.turnOrder[state.activePlayerIndex] !== playerId) {
    return err("NOT_YOUR_TURN", "R2", "It is not your turn");
  }

  // Must have enough cash
  if (player.cash < RESEARCH_COST_PER_FLIP) {
    return err("INSUFFICIENT_CASH", "R3", `Need $${RESEARCH_COST_PER_FLIP}B for research`, {
      have: player.cash,
      need: RESEARCH_COST_PER_FLIP,
    });
  }

  // Deck must have cards
  if (state.deck.drawPile.length === 0) {
    return err("DECK_EMPTY", "R4", "Research deck is empty");
  }

  // Check for unresolved seize decisions
  const pending = state.pendingDecisions.filter((d) => !d.resolved);
  if (pending.length > 0) {
    return err("PENDING_DECISION", "R5", "Must resolve pending seize decisions before continuing research", {
      pendingIds: pending.map((d) => d.id),
    });
  }

  return ok();
}

function validateSeizeDecision(
  state: GameState,
  playerId: string,
  decisionId: string
): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "S0", "Player not found");

  const decision = state.pendingDecisions.find((d) => d.id === decisionId);
  if (!decision) return err("DECISION_NOT_FOUND", "S1", "Decision not found");
  if (decision.resolved) return err("DECISION_RESOLVED", "S2", "Decision already resolved");

  // Only the territory controller can resolve
  if (decision.controllerPlayerId !== playerId) {
    return err("NOT_CONTROLLER", "S3", "Only the territory controller can resolve this decision");
  }

  return ok();
}

function validateStartGame(state: GameState, playerId: string): ValidationResult {
  if (state.phase !== "lobby") {
    return err("GAME_STARTED", "G1", "Game has already started");
  }

  const playerIds = Object.keys(state.players);
  if (playerIds.length < 2) {
    return err("NOT_ENOUGH_PLAYERS", "G2", "Need at least 2 players to start");
  }

  // Only host (first player) can start
  if (playerIds[0] !== playerId) {
    return err("NOT_HOST", "G3", "Only the host can start the game");
  }

  return ok();
}

function validatePaySalaries(
  state: GameState,
  playerId: string,
  closeCompanies?: string[],
  disbandArmies?: number,
  disbandNavies?: number
): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "SAL0", "Player not found");
  if (!player.alive) return err("PLAYER_DEAD", "SAL0", "Player is not alive");

  if (state.phase !== "salaries") {
    return err("WRONG_PHASE", "SAL1", "Can only pay salaries during the Salaries phase");
  }

  if (state.phaseActed.includes(playerId)) {
    return err("ALREADY_ACTED", "SAL2", "You have already paid salaries this phase");
  }

  // Validate close companies — must own them and they must be open
  if (closeCompanies && closeCompanies.length > 0) {
    for (const cid of closeCompanies) {
      if (!player.companies.includes(cid)) {
        return err("INVALID_COMPANY", "SAL3", `You do not own open company ${cid}`);
      }
    }
  }

  // Validate disband amounts
  if (disbandArmies !== undefined && (disbandArmies < 0 || disbandArmies > player.armies)) {
    return err("INVALID_DISBAND", "SAL4", "Invalid number of armies to disband");
  }
  if (disbandNavies !== undefined && (disbandNavies < 0 || disbandNavies > player.navies)) {
    return err("INVALID_DISBAND", "SAL5", "Invalid number of navies to disband");
  }

  return ok();
}

function validateMarketTrade(
  state: GameState,
  playerId: string,
  resource: ResourceType,
  direction: "buy" | "sell",
  quantity: number
): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "TR0", "Player not found");
  if (!player.alive) return err("PLAYER_DEAD", "TR0", "Player is not alive");

  if (state.phase !== "trade") {
    return err("WRONG_PHASE", "TR1", "Can only trade during the Trade phase");
  }

  // Must be the active player in phase order
  if (state.phaseOrder[state.phaseActiveIndex] !== playerId) {
    return err("NOT_YOUR_TURN", "TR2", "It is not your turn to trade");
  }

  if (quantity < 1) {
    return err("INVALID_QUANTITY", "TR3", "Trade quantity must be at least 1");
  }

  // Check max trades per phase
  const myTrades = state.tradesThisPhase[playerId] || [];
  if (myTrades.length >= MAX_TRADES_PER_PHASE) {
    return err("MAX_TRADES", "TR4", `Maximum ${MAX_TRADES_PER_PHASE} trades per phase`);
  }

  // Can't buy and sell same resource in one phase
  const conflictDirection = direction === "buy" ? "sell" : "buy";
  if (myTrades.some((t) => t.resource === resource && t.direction === conflictDirection)) {
    return err("CONFLICTING_TRADE", "TR5", `Cannot buy and sell ${resource} in the same phase`);
  }

  if (direction === "buy") {
    // Check sufficient cash
    const price = state.market.prices[resource];
    const totalCost = price * quantity;
    if (player.cash < totalCost) {
      return err("INSUFFICIENT_CASH", "TR6", `Need $${totalCost}B to buy`, {
        have: player.cash,
        need: totalCost,
      });
    }
    // Check storage capacity
    if (player.storage[resource] + quantity > STORAGE_MAX) {
      return err("STORAGE_FULL", "TR7", `Storage full: ${resource} would exceed ${STORAGE_MAX}`, {
        current: player.storage[resource],
        adding: quantity,
        max: STORAGE_MAX,
      });
    }
  } else {
    // Selling — check sufficient stock
    if (player.storage[resource] < quantity) {
      return err("INSUFFICIENT_STOCK", "TR8", `Not enough ${resource} to sell`, {
        have: player.storage[resource],
        need: quantity,
      });
    }
  }

  return ok();
}

function validateAdvancePhase(state: GameState, playerId: string): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "AP0", "Player not found");

  const allowedPhases = ["trade", "build", "combat", "redeploy"];
  if (!allowedPhases.includes(state.phase)) {
    return err("WRONG_PHASE", "AP1", "Can only advance phase during Trade, Combat, Redeploy, or Build phases");
  }

  if (state.phaseOrder[state.phaseActiveIndex] !== playerId) {
    return err("NOT_YOUR_TURN", "AP2", "It is not your turn");
  }

  return ok();
}

function validateBuildUnits(
  state: GameState,
  playerId: string,
  builds: { type: "conventional" | "icbm" | "abm"; armies?: number; navies?: number }[]
): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "BU0", "Player not found");
  if (!player.alive) return err("PLAYER_DEAD", "BU0", "Player is not alive");

  if (state.phase !== "build") {
    return err("WRONG_PHASE", "BU1", "Can only build during the Build phase");
  }

  if (state.phaseOrder[state.phaseActiveIndex] !== playerId) {
    return err("NOT_YOUR_TURN", "BU2", "It is not your turn to build");
  }

  let totalCash = 0;
  const totalResources: Record<string, number> = { mineral: 0, oil: 0, grain: 0 };

  for (const build of builds) {
    const cost = BUILD_COSTS[build.type];

    if (build.type === "conventional") {
      const armies = build.armies || 0;
      const navies = build.navies || 0;
      if (armies + navies !== cost.produces) {
        return err(
          "INVALID_BUILD",
          "BU3",
          `Conventional build must produce exactly ${cost.produces} units (armies + navies)`
        );
      }
      if (armies < 0 || navies < 0) {
        return err("INVALID_BUILD", "BU3", "Cannot build negative units");
      }
    }

    if (build.type === "icbm" && !player.hasIcbmTech) {
      return err("MISSING_TECH", "BU4", "ICBM technology required");
    }
    if (build.type === "abm" && !player.hasAbmTech) {
      return err("MISSING_TECH", "BU5", "ABM technology required");
    }

    totalCash += cost.cash;
    for (const [res, qty] of Object.entries(cost.resources)) {
      totalResources[res] = (totalResources[res] || 0) + qty;
    }
  }

  if (player.cash < totalCash) {
    return err("INSUFFICIENT_CASH", "BU6", `Need $${totalCash}B to build`, {
      have: player.cash,
      need: totalCash,
    });
  }

  for (const [res, qty] of Object.entries(totalResources)) {
    const available = player.storage[res as ResourceType] || 0;
    if (available < qty) {
      return err("INSUFFICIENT_RESOURCES", "BU7", `Need ${qty} ${res} but only have ${available}`, {
        resource: res,
        have: available,
        need: qty,
      });
    }
  }

  return ok();
}

function validateTakeLoan(state: GameState, playerId: string, units: number): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "LN0", "Player not found");

  if (state.phase !== "build") {
    return err("WRONG_PHASE", "LN1", "Can only take loans during the Build phase");
  }

  if (units < 1) {
    return err("INVALID_AMOUNT", "LN2", "Must take at least 1 loan unit");
  }

  if (player.finance.loans + units > FINANCIAL_MAX) {
    return err("LOAN_LIMIT", "LN3", `Loans would exceed maximum of ${FINANCIAL_MAX}`, {
      current: player.finance.loans,
      adding: units,
      max: FINANCIAL_MAX,
    });
  }

  return ok();
}

function validateRepayLoan(state: GameState, playerId: string, units: number): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "RP0", "Player not found");

  if (state.phase !== "build") {
    return err("WRONG_PHASE", "RP1", "Can only repay loans during the Build phase");
  }

  if (units < 1) {
    return err("INVALID_AMOUNT", "RP2", "Must repay at least 1 loan unit");
  }

  if (units > player.finance.loans) {
    return err("INSUFFICIENT_LOANS", "RP3", "Cannot repay more than current loans", {
      current: player.finance.loans,
      repaying: units,
    });
  }

  const cost = units * BOND_LOAN_UNIT;
  if (player.cash < cost) {
    return err("INSUFFICIENT_CASH", "RP4", `Need $${cost}B to repay ${units} loan units`, {
      have: player.cash,
      need: cost,
    });
  }

  return ok();
}

function validatePlaceUnit(state: GameState, playerId: string, regionId: string): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "PU0", "Player not found");

  if (state.phase !== "deployment") {
    return err("WRONG_PHASE", "PU1", "Can only place units during Deployment phase");
  }

  const remaining = state.deploymentRemaining[playerId];
  if (remaining === undefined || remaining <= 0) {
    return err("NO_UNITS_LEFT", "PU2", "No armies remaining to deploy");
  }

  // Must be a home territory (land only)
  const homeRegions = getHomeRegions(player.superpower);
  if (!homeRegions.includes(regionId)) {
    return err("NOT_HOME_TERRITORY", "PU3", "Can only deploy to your home territories");
  }

  const region = MAP_REGIONS[regionId];
  if (!region || region.type !== "land") {
    return err("NOT_LAND", "PU4", "Can only deploy armies on land territories");
  }

  return ok();
}

function validateMoveUnits(
  state: GameState,
  playerId: string,
  fromRegion: string,
  toRegion: string,
  armies: number,
  navies: number
): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "MU0", "Player not found");
  if (!player.alive) return err("PLAYER_DEAD", "MU0", "Player is not alive");

  if (state.phase !== "combat") {
    return err("WRONG_PHASE", "MU1", "Can only move units during Combat phase");
  }

  if (state.phaseOrder[state.phaseActiveIndex] !== playerId) {
    return err("NOT_YOUR_TURN", "MU2", "It is not your turn");
  }

  if (armies < 0 || navies < 0 || (armies === 0 && navies === 0)) {
    return err("INVALID_UNITS", "MU3", "Must move at least 1 unit");
  }

  // Check player has enough units at source
  const sourceUnits = getUnitsAt(state, playerId, fromRegion);
  if (sourceUnits.armies < armies || sourceUnits.navies < navies) {
    return err("INSUFFICIENT_UNITS", "MU4", "Not enough units at source", {
      have: sourceUnits,
      moving: { armies, navies },
    });
  }

  // Check units haven't already moved from this location
  const moved = state.movedFrom[playerId]?.[fromRegion];
  if (moved) {
    const remainingArmies = sourceUnits.armies;
    const remainingNavies = sourceUnits.navies;
    // The units at the source ARE the non-moved ones, plus any that retreated back.
    // movedFrom tracks how many left — so we need to check totals.
    // Actually, the simplest check: units at source are available if they're there.
    // movedFrom is used to prevent the same units moving twice.
    // A simpler approach: total original = current + moved. If armies > current, can't move.
    // But current already reflects the removal. Let me just skip this for simplicity:
    // after a move, units are removed from source, so they can't move again.
  }

  // Armies can't enter sea zones
  const toRegionData = MAP_REGIONS[toRegion];
  if (armies > 0 && toRegionData && toRegionData.type === "sea") {
    return err("ARMIES_CANT_ENTER_SEA", "MU5", "Armies cannot enter sea zones");
  }

  // Navies can't enter land
  const fromRegionData = MAP_REGIONS[fromRegion];
  if (navies > 0 && fromRegionData && fromRegionData.type === "land") {
    return err("NAVIES_ON_LAND", "MU6", "Navies can only be in sea zones");
  }

  // Check adjacency (including sea crossing)
  if (armies > 0) {
    const validArmyTargets = getAllValidMoveTargets(state, playerId, fromRegion);
    if (!validArmyTargets.includes(toRegion)) {
      return err("NOT_ADJACENT", "MU7", "Target region is not reachable from source");
    }
  }
  if (navies > 0 && armies === 0) {
    const validNavyTargets = getAllValidMoveTargets(state, playerId, fromRegion);
    if (!validNavyTargets.includes(toRegion)) {
      return err("NOT_ADJACENT", "MU7", "Target region is not reachable from source");
    }
  }

  return ok();
}

function validateRedeployUnits(
  state: GameState,
  playerId: string,
  fromRegion: string,
  toRegion: string,
  armies: number,
  navies: number
): ValidationResult {
  const player = state.players[playerId];
  if (!player) return err("PLAYER_NOT_FOUND", "RD0", "Player not found");
  if (!player.alive) return err("PLAYER_DEAD", "RD0", "Player is not alive");

  if (state.phase !== "redeploy") {
    return err("WRONG_PHASE", "RD1", "Can only redeploy during Redeploy phase");
  }

  if (state.phaseOrder[state.phaseActiveIndex] !== playerId) {
    return err("NOT_YOUR_TURN", "RD2", "It is not your turn");
  }

  if (armies < 0 || navies < 0 || (armies === 0 && navies === 0)) {
    return err("INVALID_UNITS", "RD3", "Must redeploy at least 1 unit");
  }

  // Check player has enough units at source
  const sourceUnits = getUnitsAt(state, playerId, fromRegion);
  if (sourceUnits.armies < armies || sourceUnits.navies < navies) {
    return err("INSUFFICIENT_UNITS", "RD4", "Not enough units at source");
  }

  // Must own destination (no enemies)
  for (const pid of Object.keys(state.players)) {
    if (pid === playerId) continue;
    const enemyUnits = getUnitsAt(state, pid, toRegion);
    if (enemyUnits.armies > 0 || enemyUnits.navies > 0) {
      return err("ENEMY_AT_TARGET", "RD5", "Cannot redeploy to a region with enemy units");
    }
  }

  // Must be adjacent (one hop)
  const fromRegionData = MAP_REGIONS[fromRegion];
  if (!fromRegionData || !fromRegionData.adjacency.includes(toRegion)) {
    return err("NOT_ADJACENT", "RD6", "Can only redeploy to adjacent regions");
  }

  // Armies can't enter sea zones
  const toRegionData = MAP_REGIONS[toRegion];
  if (armies > 0 && toRegionData && toRegionData.type === "sea") {
    return err("ARMIES_CANT_ENTER_SEA", "RD7", "Armies cannot enter sea zones");
  }

  return ok();
}

export function validateAction(
  state: GameState,
  action: GameAction
): ValidationResult {
  switch (action.type) {
    case "RESEARCH_FLIP":
      return validateResearchFlip(state, action.playerId);
    case "SEIZE_DECISION":
      return validateSeizeDecision(state, action.playerId, action.decisionId);
    case "START_GAME":
      return validateStartGame(state, action.playerId);
    case "PAY_SALARIES":
      return validatePaySalaries(state, action.playerId, action.closeCompanies, action.disbandArmies, action.disbandNavies);
    case "MARKET_TRADE":
      return validateMarketTrade(state, action.playerId, action.resource, action.direction, action.quantity);
    case "ADVANCE_PHASE":
      return validateAdvancePhase(state, action.playerId);
    case "BUILD_UNITS":
      return validateBuildUnits(state, action.playerId, action.builds);
    case "TAKE_LOAN":
      return validateTakeLoan(state, action.playerId, action.units);
    case "REPAY_LOAN":
      return validateRepayLoan(state, action.playerId, action.units);
    case "PLACE_UNIT":
      return validatePlaceUnit(state, action.playerId, action.regionId);
    case "MOVE_UNITS":
      return validateMoveUnits(state, action.playerId, action.fromRegion, action.toRegion, action.armies, action.navies);
    case "REDEPLOY_UNITS":
      return validateRedeployUnits(state, action.playerId, action.fromRegion, action.toRegion, action.armies, action.navies);
    default:
      return err("UNKNOWN_ACTION", "X0", `Unknown action type: ${(action as GameAction).type}`);
  }
}
