import { describe, it, expect } from "vitest";
import { validateAction } from "../validate";
import { applyAction } from "../apply";
import { createGameState, addPlayerToGame } from "../factory";
import type { GameState, ResearchFlipAction, SeizeDecisionAction, StartGameAction } from "../types";
import { RESEARCH_COST_PER_FLIP, STARTING_CASH } from "../constants";

/** Helper: create a started game with 2 players */
function makeStartedGame(seed = 42): GameState {
  let state = createGameState("test-game", "standard", 8);
  state.rngSeed = seed; // deterministic
  state = addPlayerToGame(state, "p1", "Alice");
  state = addPlayerToGame(state, "p2", "Bob");

  // Assign superpowers before starting
  state.players["p1"].superpower = "usa";
  state.players["p2"].superpower = "russia";

  const startAction: StartGameAction = { type: "START_GAME", playerId: "p1" };
  const result = applyAction(state, startAction);
  // Move to build phase for research
  result.newState.phase = "build";
  return result.newState;
}

/** Helper: find the active player ID */
function activePlayer(state: GameState): string {
  return state.turnOrder[state.activePlayerIndex];
}

// ─── PRNG Determinism ────────────────────────────────────
describe("PRNG determinism", () => {
  it("same seed produces same game start", () => {
    const g1 = makeStartedGame(100);
    const g2 = makeStartedGame(100);
    expect(g1.turnOrder).toEqual(g2.turnOrder);
    expect(g1.deck.drawPile).toEqual(g2.deck.drawPile);
    expect(g1.players["p1"].companies).toEqual(g2.players["p1"].companies);
  });

  it("different seeds produce different results", () => {
    const g1 = makeStartedGame(100);
    const g2 = makeStartedGame(999);
    // Very unlikely to be the same
    const same =
      g1.turnOrder.join(",") === g2.turnOrder.join(",") &&
      g1.deck.drawPile.join(",") === g2.deck.drawPile.join(",");
    expect(same).toBe(false);
  });
});

// ─── START_GAME ──────────────────────────────────────────
describe("START_GAME", () => {
  it("transitions from lobby to salaries", () => {
    let state = createGameState("g1");
    state.rngSeed = 1;
    state = addPlayerToGame(state, "p1", "Alice");
    state = addPlayerToGame(state, "p2", "Bob");
    state.players["p1"].superpower = "usa";
    state.players["p2"].superpower = "russia";

    const action: StartGameAction = { type: "START_GAME", playerId: "p1" };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.phase).toBe("salaries");
    expect(result.newState.turn).toBe(1);
    expect(result.newState.turnOrder).toHaveLength(2);
    // Each player should have 3 starting companies
    expect(result.newState.players["p1"].companies).toHaveLength(3);
    expect(result.newState.players["p2"].companies).toHaveLength(3);
    // Each player should have starting cash
    expect(result.newState.players["p1"].cash).toBe(STARTING_CASH);
    expect(result.newState.players["p2"].cash).toBe(STARTING_CASH);
  });

  it("rejects start with < 2 players", () => {
    let state = createGameState("g1");
    state = addPlayerToGame(state, "p1", "Alice");
    const action: StartGameAction = { type: "START_GAME", playerId: "p1" };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("NOT_ENOUGH_PLAYERS");
  });

  it("rejects start from non-host", () => {
    let state = createGameState("g1");
    state = addPlayerToGame(state, "p1", "Alice");
    state = addPlayerToGame(state, "p2", "Bob");
    const action: StartGameAction = { type: "START_GAME", playerId: "p2" };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("NOT_HOST");
  });
});

// ─── RESEARCH_FLIP ───────────────────────────────────────
describe("RESEARCH_FLIP", () => {
  it("deducts $200B and draws a card", () => {
    const state = makeStartedGame();
    const pid = activePlayer(state);
    const cashBefore = state.players[pid].cash;
    const deckBefore = state.deck.drawPile.length;

    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].cash).toBe(cashBefore - RESEARCH_COST_PER_FLIP);
    // Card either went to player's companies or back in deck (if tech)
    const card = state.cards[state.deck.drawPile[0]];
    if (card.type === "tech") {
      // Tech card goes back to deck, but deck is reshuffled so length stays same
      expect(result.newState.deck.drawPile.length).toBe(deckBefore);
    } else {
      // Company card removed from deck
      expect(result.newState.deck.drawPile.length).toBe(deckBefore - 1);
    }
  });

  it("rejects research in wrong phase", () => {
    const state = makeStartedGame();
    state.phase = "salaries";
    const pid = activePlayer(state);
    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("WRONG_PHASE");
  });

  it("rejects research when not your turn", () => {
    const state = makeStartedGame();
    // Find a player who is NOT the active player
    const inactivePid = state.turnOrder.find((_, i) => i !== state.activePlayerIndex)!;
    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: inactivePid };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("NOT_YOUR_TURN");
  });

  it("rejects research when insufficient cash", () => {
    const state = makeStartedGame();
    const pid = activePlayer(state);
    state.players[pid].cash = 100; // less than 200
    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("INSUFFICIENT_CASH");
  });

  it("rejects research when deck is empty", () => {
    const state = makeStartedGame();
    const pid = activePlayer(state);
    state.deck.drawPile = [];
    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("DECK_EMPTY");
  });

  it("unlocks tech when tech card is drawn", () => {
    const state = makeStartedGame();
    const pid = activePlayer(state);

    // Put an ABM tech card on top of the deck
    const abmCardId = Object.keys(state.cards).find(
      (id) => state.cards[id].type === "tech" && state.cards[id].type === "tech" && (state.cards[id] as { techType: string }).techType === "ABM"
    )!;
    state.deck.drawPile = [abmCardId, ...state.deck.drawPile.filter((id) => id !== abmCardId)];

    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const result = applyAction(state, action);

    expect(result.newState.players[pid].hasAbmTech).toBe(true);
    expect(result.events.some((e) => e.type === "RESEARCH_TECH")).toBe(true);
    // Tech card should still be in deck (returned and reshuffled)
    expect(result.newState.deck.drawPile).toContain(abmCardId);
  });

  it("acquires company card when drawn from neutral territory", () => {
    const state = makeStartedGame();
    const pid = activePlayer(state);

    // Find a neutral company card
    const neutralCompanyId = Object.keys(state.cards).find(
      (id) => state.cards[id].type === "company" && (state.cards[id] as { superpower: string }).superpower === "neutral"
    )!;
    state.deck.drawPile = [neutralCompanyId, ...state.deck.drawPile.filter((id) => id !== neutralCompanyId)];

    const companiesBefore = state.players[pid].companies.length;
    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const result = applyAction(state, action);

    expect(result.newState.players[pid].companies.length).toBe(companiesBefore + 1);
    expect(result.newState.players[pid].companies).toContain(neutralCompanyId);
  });

  it("creates seize decision when company is in another player's territory", () => {
    const state = makeStartedGame();
    const pid = activePlayer(state);

    // Find a company card belonging to the OTHER player's superpower
    const otherPlayer = state.turnOrder.find((_, i) => i !== state.activePlayerIndex)!;
    const otherSuperpower = state.players[otherPlayer].superpower;

    const foreignCompanyId = Object.keys(state.cards).find(
      (id) =>
        state.cards[id].type === "company" &&
        (state.cards[id] as { superpower: string }).superpower === otherSuperpower &&
        !state.players[pid].companies.includes(id) &&
        !state.players[otherPlayer].companies.includes(id)
    )!;

    if (!foreignCompanyId) {
      // Skip if no suitable card exists (shouldn't happen with real data)
      return;
    }

    state.deck.drawPile = [foreignCompanyId, ...state.deck.drawPile.filter((id) => id !== foreignCompanyId)];

    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const result = applyAction(state, action);

    expect(result.newState.pendingDecisions.length).toBeGreaterThan(0);
    const lastDecision = result.newState.pendingDecisions[result.newState.pendingDecisions.length - 1];
    expect(lastDecision.controllerPlayerId).toBe(otherPlayer);
    expect(lastDecision.cardId).toBe(foreignCompanyId);
    expect(lastDecision.resolved).toBe(false);
  });

  it("blocks further research while seize decision is pending", () => {
    const state = makeStartedGame();
    const pid = activePlayer(state);

    // Manually add a pending decision
    state.pendingDecisions.push({
      id: "test_decision",
      cardId: "some_card",
      controllerPlayerId: "p2",
      resolved: false,
    });

    const action: ResearchFlipAction = { type: "RESEARCH_FLIP", playerId: pid };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("PENDING_DECISION");
  });
});

// ─── SEIZE_DECISION ──────────────────────────────────────
describe("SEIZE_DECISION", () => {
  function makeGameWithPendingSeize(): { state: GameState; decisionId: string; cardId: string } {
    const state = makeStartedGame();
    const pid = activePlayer(state);
    const otherPlayer = state.turnOrder.find((_, i) => i !== state.activePlayerIndex)!;
    const otherSuperpower = state.players[otherPlayer].superpower;

    // Find a company in the other player's territory
    const foreignCompanyId = Object.keys(state.cards).find(
      (id) =>
        state.cards[id].type === "company" &&
        (state.cards[id] as { superpower: string }).superpower === otherSuperpower &&
        !state.players[pid].companies.includes(id) &&
        !state.players[otherPlayer].companies.includes(id)
    )!;

    // Put it on top and flip
    state.deck.drawPile = [foreignCompanyId, ...state.deck.drawPile.filter((id) => id !== foreignCompanyId)];

    const flipResult = applyAction(state, { type: "RESEARCH_FLIP", playerId: pid });
    const decision = flipResult.newState.pendingDecisions[flipResult.newState.pendingDecisions.length - 1];

    return { state: flipResult.newState, decisionId: decision.id, cardId: foreignCompanyId };
  }

  it("allows controller to seize a company", () => {
    const { state, decisionId, cardId } = makeGameWithPendingSeize();
    const decision = state.pendingDecisions.find((d) => d.id === decisionId)!;
    const controllerId = decision.controllerPlayerId;

    const action: SeizeDecisionAction = {
      type: "SEIZE_DECISION",
      playerId: controllerId,
      decisionId,
      seize: true,
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[controllerId].companies).toContain(cardId);
    const resolved = result.newState.pendingDecisions.find((d) => d.id === decisionId)!;
    expect(resolved.resolved).toBe(true);
    expect(resolved.seized).toBe(true);
  });

  it("allows controller to decline seizure", () => {
    const { state, decisionId, cardId } = makeGameWithPendingSeize();
    const decision = state.pendingDecisions.find((d) => d.id === decisionId)!;
    const controllerId = decision.controllerPlayerId;

    const action: SeizeDecisionAction = {
      type: "SEIZE_DECISION",
      playerId: controllerId,
      decisionId,
      seize: false,
    };

    const result = applyAction(state, action);
    // Controller should NOT have the card
    expect(result.newState.players[controllerId].companies).not.toContain(cardId);
    // Active player should get it
    const activeId = state.turnOrder[state.activePlayerIndex];
    expect(result.newState.players[activeId].companies).toContain(cardId);
  });

  it("rejects seize from non-controller", () => {
    const { state, decisionId } = makeGameWithPendingSeize();
    const decision = state.pendingDecisions.find((d) => d.id === decisionId)!;
    // Find someone who is NOT the controller
    const wrongPlayer = Object.keys(state.players).find((id) => id !== decision.controllerPlayerId)!;

    const action: SeizeDecisionAction = {
      type: "SEIZE_DECISION",
      playerId: wrongPlayer,
      decisionId,
      seize: true,
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("NOT_CONTROLLER");
  });

  it("rejects resolving an already-resolved decision", () => {
    const { state, decisionId } = makeGameWithPendingSeize();
    const decision = state.pendingDecisions.find((d) => d.id === decisionId)!;

    // Resolve it first
    const firstResult = applyAction(state, {
      type: "SEIZE_DECISION",
      playerId: decision.controllerPlayerId,
      decisionId,
      seize: true,
    });

    // Try to resolve again
    const action: SeizeDecisionAction = {
      type: "SEIZE_DECISION",
      playerId: decision.controllerPlayerId,
      decisionId,
      seize: false,
    };

    const vr = validateAction(firstResult.newState, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("DECISION_RESOLVED");
  });
});

// ─── Sanitize ────────────────────────────────────────────
describe("sanitizeState", () => {
  it("hides other players cash", async () => {
    const { sanitizeState } = await import("../sanitize");
    const state = makeStartedGame();

    const forP1 = sanitizeState(state, "p1");
    expect(forP1.players["p1"].cash).toBeDefined();
    expect(forP1.players["p2"].cash).toBeUndefined();

    const forP2 = sanitizeState(state, "p2");
    expect(forP2.players["p2"].cash).toBeDefined();
    expect(forP2.players["p1"].cash).toBeUndefined();
  });

  it("shows deck count but not contents", async () => {
    const { sanitizeState } = await import("../sanitize");
    const state = makeStartedGame();

    const sanitized = sanitizeState(state, "p1");
    expect(sanitized.deckRemaining).toBe(state.deck.drawPile.length);
    expect((sanitized as unknown as Record<string, unknown>).deck).toBeUndefined();
  });
});
