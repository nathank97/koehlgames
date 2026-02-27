import type { GameState, GameAction, ValidationResult } from "./types";
import { RESEARCH_COST_PER_FLIP } from "./constants";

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
    default:
      return err("UNKNOWN_ACTION", "X0", `Unknown action type: ${(action as GameAction).type}`);
  }
}
