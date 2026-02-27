import type {
  GameState,
  GameAction,
  ApplyResult,
  GameEvent,
  CompanyCard,
  PlayerState,
  SeizeDecision,
  Phase,
  SuperpowerId,
} from "./types";
import { SUPERPOWER_IDS } from "./types";
import {
  RESEARCH_COST_PER_FLIP,
  STARTING_CASH,
  STARTING_ARMIES_NAVIES,
  STARTING_COMPANIES_STANDARD,
  STARTING_COMPANIES_FAST,
} from "./constants";
import { deterministicShuffle } from "./prng";

// Deep clone helper
function clone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

let eventCounter = 0;

function makeEvent(
  state: GameState,
  type: string,
  message: string,
  actorId?: string,
  data?: Record<string, unknown>
): GameEvent {
  return {
    id: state.events.length + eventCounter++,
    turn: state.turn,
    phase: state.phase,
    type,
    actorId,
    message,
    data,
    timestamp: Date.now(),
  };
}

function applyResearchFlip(state: GameState, playerId: string): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  // Deduct cost
  player.cash -= RESEARCH_COST_PER_FLIP;

  // Draw top card
  const cardId = s.deck.drawPile.shift()!;
  const card = s.cards[cardId];

  if (card.type === "tech") {
    // Tech card: unlock and log
    if (card.techType === "ABM") {
      player.hasAbmTech = true;
      events.push(
        makeEvent(s, "RESEARCH_TECH", `${player.displayName} researched ABM technology!`, playerId, {
          cardId,
          techType: "ABM",
        })
      );
    } else {
      player.hasIcbmTech = true;
      events.push(
        makeEvent(s, "RESEARCH_TECH", `${player.displayName} researched ICBM technology!`, playerId, {
          cardId,
          techType: "ICBM",
        })
      );
    }
    // Return tech card to deck and reshuffle
    s.deck.drawPile.push(cardId);
    const shuffled = deterministicShuffle(s.deck.drawPile, s.rngSeed, s.rngCounter);
    s.deck.drawPile = shuffled.result;
    s.rngCounter = shuffled.counter;
  } else {
    // Company card
    const company = card as CompanyCard;
    events.push(
      makeEvent(
        s,
        "RESEARCH_COMPANY",
        `${player.displayName} discovered ${company.name} (${company.resourceType}, ${company.territory})`,
        playerId,
        { cardId, companyName: company.name, territory: company.territory, superpower: company.superpower }
      )
    );

    // Determine territory controller
    const controllerId = findTerritoryController(s, company);

    if (controllerId && controllerId !== playerId) {
      // Territory is controlled by another player — create seize decision
      const decision: SeizeDecision = {
        id: `seize_${cardId}_${Date.now()}`,
        cardId,
        controllerPlayerId: controllerId,
        resolved: false,
      };
      s.pendingDecisions.push(decision);
      events.push(
        makeEvent(
          s,
          "SEIZE_PENDING",
          `${s.players[controllerId].displayName} may seize ${company.name}`,
          controllerId,
          { decisionId: decision.id, cardId }
        )
      );
    } else if (controllerId === playerId) {
      // Researcher controls the territory — they get it automatically
      player.companies.push(cardId);
      events.push(
        makeEvent(s, "COMPANY_ACQUIRED", `${player.displayName} acquired ${company.name} (own territory)`, playerId, {
          cardId,
        })
      );
    } else {
      // Neutral territory or no controller — researcher gets it
      player.companies.push(cardId);
      events.push(
        makeEvent(
          s,
          "COMPANY_ACQUIRED",
          `${player.displayName} acquired ${company.name} (neutral territory)`,
          playerId,
          { cardId }
        )
      );
    }
  }

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

/**
 * Find who controls the territory a company is in.
 * For MVP (no map yet): if the company's superpower matches a player's superpower,
 * that player is the controller (home territory).
 * Neutral superpower = no controller.
 */
function findTerritoryController(state: GameState, company: CompanyCard): string | null {
  if (company.superpower === "neutral") return null;
  for (const pid of Object.keys(state.players)) {
    if (state.players[pid].superpower === company.superpower) {
      return pid;
    }
  }
  return null;
}

function applySeizeDecision(
  state: GameState,
  playerId: string,
  decisionId: string,
  seize: boolean
): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const decision = s.pendingDecisions.find((d) => d.id === decisionId)!;
  const card = s.cards[decision.cardId] as CompanyCard;
  const controller = s.players[playerId];

  decision.resolved = true;
  decision.seized = seize;

  if (seize) {
    controller.companies.push(decision.cardId);
    events.push(
      makeEvent(s, "COMPANY_SEIZED", `${controller.displayName} seized ${card.name}!`, playerId, {
        cardId: decision.cardId,
      })
    );
  } else {
    // Declined — card remains unowned for now.
    // The researching player gets it since controller declined.
    // Find who did the research (the active player at time of flip)
    const activePlayerId = s.turnOrder[s.activePlayerIndex];
    if (activePlayerId && s.players[activePlayerId]) {
      s.players[activePlayerId].companies.push(decision.cardId);
      events.push(
        makeEvent(
          s,
          "SEIZE_DECLINED",
          `${controller.displayName} declined to seize ${card.name}. ${s.players[activePlayerId].displayName} keeps it.`,
          playerId,
          { cardId: decision.cardId, newOwnerId: activePlayerId }
        )
      );
    } else {
      events.push(
        makeEvent(s, "SEIZE_DECLINED", `${controller.displayName} declined to seize ${card.name}. It remains unowned.`, playerId, {
          cardId: decision.cardId,
        })
      );
    }
  }

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

function applyStartGame(state: GameState, playerId: string): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];

  const playerIds = Object.keys(s.players);

  // Assign superpowers to players that don't have one
  const availableSuperpowers = [...SUPERPOWER_IDS];
  for (const pid of playerIds) {
    const sp = s.players[pid].superpower;
    if (sp) {
      const idx = availableSuperpowers.indexOf(sp);
      if (idx >= 0) availableSuperpowers.splice(idx, 1);
    }
  }
  for (const pid of playerIds) {
    if (!s.players[pid].superpower && availableSuperpowers.length > 0) {
      s.players[pid].superpower = availableSuperpowers.shift()!;
    }
  }

  // Build the card lookup
  // cards should already be populated from game creation

  // Build the full deck (all card IDs)
  const allCardIds = Object.keys(s.cards);
  const companyCardIds = allCardIds.filter((id) => s.cards[id].type === "company");
  const techCardIds = allCardIds.filter((id) => s.cards[id].type === "tech");

  // Deal starting companies to each player
  const numToDeal = s.variant === "fast" ? STARTING_COMPANIES_FAST : STARTING_COMPANIES_STANDARD;

  // Shuffle company cards for dealing
  let shuffled = deterministicShuffle(companyCardIds, s.rngSeed, s.rngCounter);
  s.rngCounter = shuffled.counter;
  const shuffledCompanies = shuffled.result;

  for (const pid of playerIds) {
    const dealt = shuffledCompanies.splice(0, numToDeal);
    s.players[pid].companies = dealt;
    s.players[pid].cash = STARTING_CASH;
    s.players[pid].armies = STARTING_ARMIES_NAVIES;
    s.players[pid].navies = 0;
    s.deck.dealt.push(...dealt);
    events.push(
      makeEvent(s, "CARDS_DEALT", `${s.players[pid].displayName} received ${dealt.length} company cards`, pid)
    );
  }

  // Remaining companies + all tech cards form the draw pile, shuffle
  const remainingDeck = [...shuffledCompanies, ...techCardIds];
  shuffled = deterministicShuffle(remainingDeck, s.rngSeed, s.rngCounter);
  s.rngCounter = shuffled.counter;
  s.deck.drawPile = shuffled.result;

  // Shuffle turn order
  const turnShuffle = deterministicShuffle(playerIds, s.rngSeed, s.rngCounter);
  s.rngCounter = turnShuffle.counter;
  s.turnOrder = turnShuffle.result;
  s.activePlayerIndex = 0;

  // Set to first phase
  s.turn = 1;
  s.phase = "salaries";

  // Fast game: everyone gets ICBM tech
  if (s.variant === "fast") {
    for (const pid of playerIds) {
      s.players[pid].hasIcbmTech = true;
    }
  }

  events.push(
    makeEvent(s, "GAME_STARTED", `Game started! Turn 1 begins. Turn order: ${s.turnOrder.map((id) => s.players[id].displayName).join(", ")}`)
  );

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

export function applyAction(state: GameState, action: GameAction): ApplyResult {
  switch (action.type) {
    case "RESEARCH_FLIP":
      return applyResearchFlip(state, action.playerId);
    case "SEIZE_DECISION":
      return applySeizeDecision(state, action.playerId, action.decisionId, action.seize);
    case "START_GAME":
      return applyStartGame(state, action.playerId);
    default:
      throw new Error(`Unknown action type: ${(action as GameAction).type}`);
  }
}
