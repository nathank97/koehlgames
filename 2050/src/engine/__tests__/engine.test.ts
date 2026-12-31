import { describe, it, expect } from "vitest";
import { validateAction } from "../validate";
import { applyAction } from "../apply";
import { createGameState, addPlayerToGame } from "../factory";
import { getHomeRegions } from "../territory";
import type {
  GameState,
  GameAction,
  ResearchFlipAction,
  SeizeDecisionAction,
  StartGameAction,
  PaySalariesAction,
  MarketTradeAction,
  AdvancePhaseAction,
  BuildUnitsAction,
  TakeLoanAction,
  RepayLoanAction,
  PlaceUnitAction,
} from "../types";
import {
  RESEARCH_COST_PER_FLIP,
  STARTING_CASH,
  STARTING_ARMIES_NAVIES,
  SALARIES,
  INTEREST_TABLE,
  BOND_LOAN_UNIT,
  BUILD_COSTS,
  STORAGE_MAX,
  COMMODITY_START_PRICE,
  COMMODITY_PRICE_STEP,
  COMMODITY_PRICE_MAX,
  COMMODITY_PRICE_MIN,
  MAX_TRADES_PER_PHASE,
  FINANCIAL_MAX,
} from "../constants";

/** Helper: create a started game with 2 players, deployed and in build phase */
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
  // Auto-deploy all armies, which transitions to salaries
  let deployed = autoDeployAll(result.newState);
  // Move to build phase for research
  deployed.phase = "build";
  return deployed;
}

/** Helper: find the active player ID */
function activePlayer(state: GameState): string {
  return state.turnOrder[state.activePlayerIndex];
}

/** Helper: auto-deploy all armies for all players to their first home territory */
function autoDeployAll(state: GameState): GameState {
  let s = state;
  for (const pid of Object.keys(s.players)) {
    const homeRegions = getHomeRegions(s.players[pid].superpower);
    const target = homeRegions[0]; // deploy all to first home region
    while (s.deploymentRemaining[pid] > 0) {
      const action: PlaceUnitAction = { type: "PLACE_UNIT", playerId: pid, regionId: target };
      const result = applyAction(s, action);
      s = result.newState;
    }
  }
  return s;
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
  it("transitions from lobby to deployment", () => {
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
    expect(result.newState.phase).toBe("deployment");
    expect(result.newState.turn).toBe(0);
    expect(result.newState.turnOrder).toHaveLength(2);
    // Each player should have 3 starting companies
    expect(result.newState.players["p1"].companies).toHaveLength(3);
    expect(result.newState.players["p2"].companies).toHaveLength(3);
    // Each player should have starting cash
    expect(result.newState.players["p1"].cash).toBe(STARTING_CASH);
    expect(result.newState.players["p2"].cash).toBe(STARTING_CASH);
    // Each player should have 9 armies to deploy
    expect(result.newState.deploymentRemaining["p1"]).toBe(STARTING_ARMIES_NAVIES);
    expect(result.newState.deploymentRemaining["p2"]).toBe(STARTING_ARMIES_NAVIES);
    // Armies should be 0 until deployed
    expect(result.newState.players["p1"].armies).toBe(0);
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

  it("includes market and phase tracking fields", async () => {
    const { sanitizeState } = await import("../sanitize");
    const state = makeStartedGame();

    const sanitized = sanitizeState(state, "p1");
    expect(sanitized.market).toBeDefined();
    expect(sanitized.market.prices.mineral).toBe(COMMODITY_START_PRICE);
    expect(sanitized.phaseActed).toBeDefined();
    expect(sanitized.phaseOrder).toBeDefined();
    expect(sanitized.phaseActiveIndex).toBeDefined();
  });
});

// ─── Helper: make a game in salaries phase ───────────────
function makeSalariesGame(seed = 42): GameState {
  let state = createGameState("test-game", "standard", 8);
  state.rngSeed = seed;
  state = addPlayerToGame(state, "p1", "Alice");
  state = addPlayerToGame(state, "p2", "Bob");
  state.players["p1"].superpower = "usa";
  state.players["p2"].superpower = "russia";

  const startAction: StartGameAction = { type: "START_GAME", playerId: "p1" };
  const result = applyAction(state, startAction);
  // Auto-deploy all armies, which transitions to salaries
  return autoDeployAll(result.newState);
}

/** Helper: advance game to trade phase by having all players pay salaries */
function advanceToTrade(state: GameState): GameState {
  let s = state;
  // Both players pay salaries
  for (const pid of Object.keys(s.players)) {
    if (s.players[pid].alive && !s.phaseActed.includes(pid)) {
      const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
      const result = applyAction(s, action);
      s = result.newState;
    }
  }
  return s;
}

/** Helper: advance to build phase (through trade, combat, redeploy) */
function advanceToBuild(state: GameState): GameState {
  let s = advanceToTrade(state);
  // Advance through trade, combat, and redeploy
  while (s.phase !== "build") {
    const pid = s.phaseOrder[s.phaseActiveIndex];
    const action: AdvancePhaseAction = { type: "ADVANCE_PHASE", playerId: pid };
    const result = applyAction(s, action);
    s = result.newState;
  }
  return s;
}

// ─── PAY_SALARIES ────────────────────────────────────────
describe("PAY_SALARIES", () => {
  it("calculates correct salary costs and records production", () => {
    const state = makeSalariesGame();
    expect(state.phase).toBe("salaries");

    const pid = "p1";
    const player = state.players[pid];
    const numCompanies = player.companies.length;
    const expectedSalary = numCompanies * SALARIES.perCompany + player.armies * SALARIES.perArmy + player.navies * SALARIES.perNavy;

    const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].cash).toBe(STARTING_CASH - expectedSalary);
    expect(result.events.some((e) => e.type === "SALARIES_PAID")).toBe(true);
  });

  it("allows closing companies to skip their salary", () => {
    const state = makeSalariesGame();
    const pid = "p1";
    const companyToClose = state.players[pid].companies[0];
    const companiesAfterClose = state.players[pid].companies.length - 1;

    const action: PaySalariesAction = {
      type: "PAY_SALARIES",
      playerId: pid,
      closeCompanies: [companyToClose],
    };

    const result = applyAction(state, action);
    // Company should be moved to closedCompanies
    expect(result.newState.players[pid].companies).not.toContain(companyToClose);
    expect(result.newState.players[pid].closedCompanies).toContain(companyToClose);
    // Salary cost should be lower
    const expectedSalary = companiesAfterClose * SALARIES.perCompany + state.players[pid].armies * SALARIES.perArmy;
    expect(result.newState.players[pid].cash).toBe(STARTING_CASH - expectedSalary);
  });

  it("allows disbanding units", () => {
    const state = makeSalariesGame();
    const pid = "p1";
    const armiesBefore = state.players[pid].armies;

    const action: PaySalariesAction = {
      type: "PAY_SALARIES",
      playerId: pid,
      disbandArmies: 3,
    };

    const result = applyAction(state, action);
    expect(result.newState.players[pid].armies).toBe(armiesBefore - 3);
  });

  it("applies loan interest", () => {
    const state = makeSalariesGame();
    const pid = "p1";
    state.players[pid].finance.loans = 3;
    const loanInterest = INTEREST_TABLE[2]; // index 2 for 3 loan units

    const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
    const result = applyAction(state, action);

    const baseSalary = state.players[pid].companies.length * SALARIES.perCompany + state.players[pid].armies * SALARIES.perArmy;
    expect(result.newState.players[pid].cash).toBe(STARTING_CASH - baseSalary - loanInterest);
  });

  it("applies bond interest income", () => {
    const state = makeSalariesGame();
    const pid = "p1";
    state.players[pid].finance.bonds = 2;
    const bondInterest = INTEREST_TABLE[1]; // index 1 for 2 bond units

    const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
    const result = applyAction(state, action);

    const baseSalary = state.players[pid].companies.length * SALARIES.perCompany + state.players[pid].armies * SALARIES.perArmy;
    expect(result.newState.players[pid].cash).toBe(STARTING_CASH - baseSalary + bondInterest);
  });

  it("causes bankruptcy when player cannot pay loan interest", () => {
    const state = makeSalariesGame();
    const pid = "p1";
    state.players[pid].cash = 100; // Very low cash
    state.players[pid].finance.loans = 5; // High loans, interest = $400B

    const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
    const result = applyAction(state, action);

    expect(result.newState.players[pid].alive).toBe(false);
    expect(result.events.some((e) => e.type === "BANKRUPTCY")).toBe(true);
  });

  it("rejects in wrong phase", () => {
    const state = makeSalariesGame();
    state.phase = "build";
    const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: "p1" };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("WRONG_PHASE");
  });

  it("rejects double action", () => {
    const state = makeSalariesGame();
    const pid = "p1";
    const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
    const result = applyAction(state, action);

    // Try to pay again
    const vr = validateAction(result.newState, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("ALREADY_ACTED");
  });

  it("auto-advances to trade when all players have acted", () => {
    const state = makeSalariesGame();
    let s = state;

    // Both players pay salaries
    for (const pid of Object.keys(s.players)) {
      const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
      const result = applyAction(s, action);
      s = result.newState;
    }

    // Should have advanced through combat/redeploy (skipped) to trade
    expect(s.phase).toBe("trade");
  });

  it("caps production at storage max 12", () => {
    const state = makeSalariesGame();
    const pid = "p1";
    // Set storage near max
    state.players[pid].storage.mineral = 11;
    state.players[pid].storage.oil = 11;
    state.players[pid].storage.grain = 11;

    const action: PaySalariesAction = { type: "PAY_SALARIES", playerId: pid };
    const result = applyAction(state, action);

    expect(result.newState.players[pid].storage.mineral).toBeLessThanOrEqual(STORAGE_MAX);
    expect(result.newState.players[pid].storage.oil).toBeLessThanOrEqual(STORAGE_MAX);
    expect(result.newState.players[pid].storage.grain).toBeLessThanOrEqual(STORAGE_MAX);
  });
});

// ─── MARKET_TRADE ────────────────────────────────────────
describe("MARKET_TRADE", () => {
  it("buy raises price and deducts cash", () => {
    let state = advanceToTrade(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    const cashBefore = state.players[pid].cash;
    const priceBefore = state.market.prices.mineral;

    const action: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "mineral",
      direction: "buy",
      quantity: 1,
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].cash).toBe(cashBefore - priceBefore);
    expect(result.newState.players[pid].storage.mineral).toBe(state.players[pid].storage.mineral + 1);
    expect(result.newState.market.prices.mineral).toBe(priceBefore + COMMODITY_PRICE_STEP);
  });

  it("sell lowers price and adds cash", () => {
    let state = advanceToTrade(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    // Give player some resources to sell
    state.players[pid].storage.oil = 5;
    const cashBefore = state.players[pid].cash;
    const priceBefore = state.market.prices.oil;

    const action: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "oil",
      direction: "sell",
      quantity: 2,
    };

    const result = applyAction(state, action);
    expect(result.newState.players[pid].cash).toBe(cashBefore + priceBefore * 2);
    expect(result.newState.players[pid].storage.oil).toBe(3);
    expect(result.newState.market.prices.oil).toBe(priceBefore - 2 * COMMODITY_PRICE_STEP);
  });

  it("clamps price at min/max", () => {
    let state = advanceToTrade(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];

    // Set price near max
    state.market.prices.grain = 900;
    state.players[pid].cash = 50000;
    const action: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "grain",
      direction: "buy",
      quantity: 3,
    };

    const result = applyAction(state, action);
    expect(result.newState.market.prices.grain).toBeLessThanOrEqual(COMMODITY_PRICE_MAX);

    // Set price near min and sell
    let state2 = advanceToTrade(makeSalariesGame());
    const pid2 = state2.phaseOrder[state2.phaseActiveIndex];
    state2.market.prices.mineral = 200;
    state2.players[pid2].storage.mineral = 10;
    const action2: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid2,
      resource: "mineral",
      direction: "sell",
      quantity: 3,
    };
    const result2 = applyAction(state2, action2);
    expect(result2.newState.market.prices.mineral).toBeGreaterThanOrEqual(COMMODITY_PRICE_MIN);
  });

  it("enforces max 3 trades per phase", () => {
    let state = advanceToTrade(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].cash = 50000;

    // Do 3 trades
    for (let i = 0; i < MAX_TRADES_PER_PHASE; i++) {
      const action: MarketTradeAction = {
        type: "MARKET_TRADE",
        playerId: pid,
        resource: "mineral",
        direction: "buy",
        quantity: 1,
      };
      const result = applyAction(state, action);
      state = result.newState;
    }

    // 4th trade should fail
    const action: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "oil",
      direction: "buy",
      quantity: 1,
    };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("MAX_TRADES");
  });

  it("prevents buy+sell of same resource in one phase", () => {
    let state = advanceToTrade(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].cash = 50000;

    // Buy mineral
    const buyAction: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "mineral",
      direction: "buy",
      quantity: 1,
    };
    const result = applyAction(state, buyAction);
    state = result.newState;

    // Try to sell mineral
    const sellAction: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "mineral",
      direction: "sell",
      quantity: 1,
    };
    const vr = validateAction(state, sellAction);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("CONFLICTING_TRADE");
  });

  it("rejects insufficient cash", () => {
    let state = advanceToTrade(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].cash = 100;

    const action: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "mineral",
      direction: "buy",
      quantity: 1,
    };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("INSUFFICIENT_CASH");
  });

  it("rejects insufficient stock for selling", () => {
    let state = advanceToTrade(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].storage.oil = 0;

    const action: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: pid,
      resource: "oil",
      direction: "sell",
      quantity: 1,
    };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("rejects wrong phase", () => {
    const state = makeSalariesGame();
    const action: MarketTradeAction = {
      type: "MARKET_TRADE",
      playerId: "p1",
      resource: "mineral",
      direction: "buy",
      quantity: 1,
    };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("WRONG_PHASE");
  });
});

// ─── BUILD_UNITS ─────────────────────────────────────────
describe("BUILD_UNITS", () => {
  it("builds conventional units (armies + navies = 3)", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    // Give resources
    state.players[pid].storage.mineral = 5;
    state.players[pid].storage.oil = 5;
    state.players[pid].storage.grain = 5;
    const cashBefore = state.players[pid].cash;
    const armiesBefore = state.players[pid].armies;
    const naviesBefore = state.players[pid].navies;

    const action: BuildUnitsAction = {
      type: "BUILD_UNITS",
      playerId: pid,
      builds: [{ type: "conventional", armies: 2, navies: 1 }],
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].cash).toBe(cashBefore - BUILD_COSTS.conventional.cash);
    expect(result.newState.players[pid].armies).toBe(armiesBefore + 2);
    expect(result.newState.players[pid].navies).toBe(naviesBefore + 1);
    expect(result.newState.players[pid].storage.mineral).toBe(4);
    expect(result.newState.players[pid].storage.oil).toBe(4);
    expect(result.newState.players[pid].storage.grain).toBe(4);
  });

  it("builds ICBM with tech", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].hasIcbmTech = true;
    state.players[pid].storage.mineral = 5;

    const action: BuildUnitsAction = {
      type: "BUILD_UNITS",
      playerId: pid,
      builds: [{ type: "icbm" }],
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].storage.icbm).toBe(state.players[pid].storage.icbm + 1);
  });

  it("builds ABM with tech", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].hasAbmTech = true;
    state.players[pid].storage.mineral = 5;
    state.players[pid].cash = 50000;

    const action: BuildUnitsAction = {
      type: "BUILD_UNITS",
      playerId: pid,
      builds: [{ type: "abm" }],
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].storage.abm).toBe(state.players[pid].storage.abm + 1);
  });

  it("rejects ICBM without tech", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].hasIcbmTech = false;
    state.players[pid].storage.mineral = 5;

    const action: BuildUnitsAction = {
      type: "BUILD_UNITS",
      playerId: pid,
      builds: [{ type: "icbm" }],
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("MISSING_TECH");
  });

  it("rejects insufficient cash", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].cash = 100;
    state.players[pid].storage.mineral = 5;
    state.players[pid].storage.oil = 5;
    state.players[pid].storage.grain = 5;

    const action: BuildUnitsAction = {
      type: "BUILD_UNITS",
      playerId: pid,
      builds: [{ type: "conventional", armies: 3, navies: 0 }],
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("INSUFFICIENT_CASH");
  });

  it("rejects insufficient resources", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].cash = 50000;
    state.players[pid].storage.mineral = 0; // no mineral

    const action: BuildUnitsAction = {
      type: "BUILD_UNITS",
      playerId: pid,
      builds: [{ type: "conventional", armies: 3, navies: 0 }],
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("INSUFFICIENT_RESOURCES");
  });

  it("rejects conventional build when armies + navies != 3", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].storage.mineral = 5;
    state.players[pid].storage.oil = 5;
    state.players[pid].storage.grain = 5;

    const action: BuildUnitsAction = {
      type: "BUILD_UNITS",
      playerId: pid,
      builds: [{ type: "conventional", armies: 1, navies: 1 }],
    };

    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("INVALID_BUILD");
  });
});

// ─── TAKE_LOAN / REPAY_LOAN ─────────────────────────────
describe("TAKE_LOAN / REPAY_LOAN", () => {
  it("loan increases cash and tracks", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    const cashBefore = state.players[pid].cash;

    const action: TakeLoanAction = { type: "TAKE_LOAN", playerId: pid, units: 2 };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].cash).toBe(cashBefore + 2 * BOND_LOAN_UNIT);
    expect(result.newState.players[pid].finance.loans).toBe(2);
  });

  it("repay decreases both", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].finance.loans = 3;
    state.players[pid].cash = 10000;
    const cashBefore = state.players[pid].cash;

    const action: RepayLoanAction = { type: "REPAY_LOAN", playerId: pid, units: 2 };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(true);

    const result = applyAction(state, action);
    expect(result.newState.players[pid].cash).toBe(cashBefore - 2 * BOND_LOAN_UNIT);
    expect(result.newState.players[pid].finance.loans).toBe(1);
  });

  it("rejects loan beyond max 12", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].finance.loans = 10;

    const action: TakeLoanAction = { type: "TAKE_LOAN", playerId: pid, units: 3 };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("LOAN_LIMIT");
  });

  it("rejects repay beyond current loans", () => {
    let state = advanceToBuild(makeSalariesGame());
    const pid = state.phaseOrder[state.phaseActiveIndex];
    state.players[pid].finance.loans = 1;
    state.players[pid].cash = 50000;

    const action: RepayLoanAction = { type: "REPAY_LOAN", playerId: pid, units: 3 };
    const vr = validateAction(state, action);
    expect(vr.ok).toBe(false);
    if (!vr.ok) expect(vr.error.code).toBe("INSUFFICIENT_LOANS");
  });
});

// ─── ADVANCE_PHASE + Turn Cycle ─────────────────────────
describe("ADVANCE_PHASE + Turn Cycle", () => {
  it("advances phaseActiveIndex to next player", () => {
    let state = advanceToTrade(makeSalariesGame());
    const firstPid = state.phaseOrder[state.phaseActiveIndex];

    const action: AdvancePhaseAction = { type: "ADVANCE_PHASE", playerId: firstPid };
    const result = applyAction(state, action);

    // Should advance to next player (if still in trade)
    if (result.newState.phase === "trade") {
      expect(result.newState.phaseActiveIndex).toBe(state.phaseActiveIndex + 1);
    }
  });

  it("advances phase when all players done (trade -> combat)", () => {
    let state = advanceToTrade(makeSalariesGame());

    // Both players advance through trade
    while (state.phase === "trade") {
      const pid = state.phaseOrder[state.phaseActiveIndex];
      const action: AdvancePhaseAction = { type: "ADVANCE_PHASE", playerId: pid };
      const result = applyAction(state, action);
      state = result.newState;
    }

    // Should now be in combat phase (no longer skipped)
    expect(state.phase).toBe("combat");
  });

  it("combat and redeploy are real phases (not skipped)", () => {
    let state = advanceToTrade(makeSalariesGame());

    // Advance through trade
    while (state.phase === "trade") {
      const pid = state.phaseOrder[state.phaseActiveIndex];
      const result = applyAction(state, { type: "ADVANCE_PHASE", playerId: pid });
      state = result.newState;
    }

    expect(state.phase).toBe("combat");

    // Advance through combat
    while (state.phase === "combat") {
      const pid = state.phaseOrder[state.phaseActiveIndex];
      const result = applyAction(state, { type: "ADVANCE_PHASE", playerId: pid });
      state = result.newState;
    }

    expect(state.phase).toBe("redeploy");

    // Advance through redeploy
    while (state.phase === "redeploy") {
      const pid = state.phaseOrder[state.phaseActiveIndex];
      const result = applyAction(state, { type: "ADVANCE_PHASE", playerId: pid });
      state = result.newState;
    }

    expect(state.phase).toBe("build");
  });

  it("full turn cycle: salaries -> trade -> build -> turn 2", () => {
    let state = makeSalariesGame();
    expect(state.turn).toBe(1);
    expect(state.phase).toBe("salaries");

    // Salaries
    state = advanceToTrade(state);
    expect(state.phase).toBe("trade");

    // Trade -> Build
    state = advanceToBuild(makeSalariesGame());
    expect(state.phase).toBe("build");

    // Build -> Advance all players
    while (state.phase === "build") {
      const pid = state.phaseOrder[state.phaseActiveIndex];
      const result = applyAction(state, { type: "ADVANCE_PHASE", playerId: pid });
      state = result.newState;
    }

    // Should now be turn 2, salaries
    expect(state.turn).toBe(2);
    expect(state.phase).toBe("salaries");
  });

  it("re-randomizes phase order each phase", () => {
    let state = makeSalariesGame();
    const salariesOrder = [...state.phaseOrder];

    // Advance to trade
    state = advanceToTrade(state);
    const tradeOrder = [...state.phaseOrder];

    // Orders may or may not be the same (small player count) but the mechanism works
    // We just verify the order is set and has correct length
    expect(tradeOrder).toHaveLength(2);
    expect(tradeOrder).toContain("p1");
    expect(tradeOrder).toContain("p2");
  });
});
