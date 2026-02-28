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
  ResourceType,
  BuildOrder,
  TradeRecord,
  CommodityMarket,
} from "./types";
import { SUPERPOWER_IDS, PHASE_ORDER } from "./types";
import {
  RESEARCH_COST_PER_FLIP,
  STARTING_CASH,
  STARTING_ARMIES_NAVIES,
  STARTING_COMPANIES_STANDARD,
  STARTING_COMPANIES_FAST,
  SALARIES,
  INTEREST_TABLE,
  BOND_LOAN_UNIT,
  BUILD_COSTS,
  STORAGE_MAX,
  COMMODITY_PRICE_STEP,
  COMMODITY_PRICE_MIN,
  COMMODITY_PRICE_MAX,
  COMMODITY_START_PRICE,
} from "./constants";
import { deterministicShuffle } from "./prng";
import { resolveCombat } from "./combat";
import {
  getHomeRegions,
  getTerritoryController,
  getUnitsAt,
  setUnitsAt,
  recomputeUnitTotals,
  getAllValidMoveTargets,
} from "./territory";
import { MAP_REGIONS, getRegionByCardTerritory } from "./mapData";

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
 * Uses spatial territory control if territories are populated,
 * falls back to superpower affiliation.
 */
function findTerritoryController(state: GameState, company: CompanyCard): string | null {
  // Try to find the region for this company's territory
  const region = getRegionByCardTerritory(company.territory);

  if (region && Object.keys(state.territories).length > 0) {
    return getTerritoryController(state, region.id);
  }

  // Fallback: superpower affiliation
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

  // Set to deployment phase (turn 0 — deployment is pre-game)
  s.turn = 0;
  s.phase = "deployment";

  // Initialize market
  s.market = {
    prices: {
      mineral: COMMODITY_START_PRICE,
      oil: COMMODITY_START_PRICE,
      grain: COMMODITY_START_PRICE,
    },
  };
  s.phaseActed = [];
  s.phaseOrder = [...s.turnOrder];
  s.phaseActiveIndex = 0;
  s.tradesThisPhase = {};

  // Initialize territory and deployment state
  s.territories = {};
  s.deploymentRemaining = {};
  s.movedFrom = {};
  for (const pid of playerIds) {
    s.territories[pid] = {};
    s.deploymentRemaining[pid] = STARTING_ARMIES_NAVIES;
    // Set armies to 0 — they'll be recomputed after deployment
    s.players[pid].armies = 0;
  }

  // Fast game: everyone gets ICBM tech
  if (s.variant === "fast") {
    for (const pid of playerIds) {
      s.players[pid].hasIcbmTech = true;
    }
  }

  events.push(
    makeEvent(s, "GAME_STARTED", `Game started! Deploy your armies. Turn order: ${s.turnOrder.map((id) => s.players[id].displayName).join(", ")}`)
  );

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── PAY_SALARIES ─────────────────────────────────────────
function applyPaySalaries(
  state: GameState,
  playerId: string,
  closeCompanies?: string[],
  disbandArmies?: number,
  disbandNavies?: number
): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  // Close companies first (move from open to closed)
  if (closeCompanies && closeCompanies.length > 0) {
    for (const cid of closeCompanies) {
      const idx = player.companies.indexOf(cid);
      if (idx >= 0) {
        player.companies.splice(idx, 1);
        player.closedCompanies.push(cid);
      }
    }
    events.push(
      makeEvent(s, "COMPANY_CLOSED", `${player.displayName} closed ${closeCompanies.length} companies`, playerId)
    );
  }

  // Disband units
  const armiesDisbanded = disbandArmies || 0;
  const naviesDisbanded = disbandNavies || 0;
  player.armies -= armiesDisbanded;
  player.navies -= naviesDisbanded;
  if (armiesDisbanded > 0 || naviesDisbanded > 0) {
    events.push(
      makeEvent(s, "UNITS_DISBANDED", `${player.displayName} disbanded ${armiesDisbanded} armies, ${naviesDisbanded} navies`, playerId)
    );
  }

  // Calculate salary costs
  const companySalary = player.companies.length * SALARIES.perCompany;
  const armySalary = player.armies * SALARIES.perArmy;
  const navySalary = player.navies * SALARIES.perNavy;

  // Loan interest (pay based on current loan position)
  const loanInterest = player.finance.loans > 0 ? INTEREST_TABLE[player.finance.loans - 1] : 0;

  // Bond interest (receive based on current bond position)
  const bondInterest = player.finance.bonds > 0 ? INTEREST_TABLE[player.finance.bonds - 1] : 0;

  const totalCost = companySalary + armySalary + navySalary + loanInterest;
  const netCost = totalCost - bondInterest;

  // Check if player can pay loan interest — if not, bankruptcy
  if (player.cash + bondInterest < loanInterest) {
    // Bankruptcy! Player cannot pay loan interest
    player.alive = false;
    player.cash = 0;
    events.push(
      makeEvent(
        s,
        "BANKRUPTCY",
        `${player.displayName} went BANKRUPT! Cannot pay loan interest of $${loanInterest}B`,
        playerId,
        { loanInterest, cash: state.players[playerId].cash }
      )
    );
  } else {
    // Apply salary costs
    player.cash = player.cash - totalCost + bondInterest;

    events.push(
      makeEvent(
        s,
        "SALARIES_PAID",
        `${player.displayName} paid salaries: $${totalCost}B costs, $${bondInterest}B bond income = net $${netCost}B`,
        playerId,
        { companySalary, armySalary, navySalary, loanInterest, bondInterest, netCost }
      )
    );

    // Record production for each open company (cap at STORAGE_MAX = 12)
    let produced = false;
    for (const cid of player.companies) {
      const card = s.cards[cid];
      if (card && card.type === "company") {
        const company = card as CompanyCard;
        for (const [res, qty] of Object.entries(company.production)) {
          const resource = res as ResourceType;
          const amount = qty as number;
          const before = player.storage[resource];
          player.storage[resource] = Math.min(player.storage[resource] + amount, STORAGE_MAX);
          if (player.storage[resource] > before) produced = true;
        }
      }
    }

    if (produced) {
      events.push(
        makeEvent(s, "PRODUCTION", `${player.displayName}'s companies produced resources`, playerId, {
          mineral: player.storage.mineral,
          oil: player.storage.oil,
          grain: player.storage.grain,
        })
      );
    }
  }

  // Mark as acted
  s.phaseActed.push(playerId);

  // Auto-advance when all alive players have acted
  const alivePlayers = Object.values(s.players).filter((p) => p.alive);
  const allActed = alivePlayers.every((p) => s.phaseActed.includes(p.playerId));

  if (allActed) {
    const advanceResult = advanceToNextPhase(s);
    events.push(...advanceResult.events);
    Object.assign(s, advanceResult.newState);
    // We need to copy events from s since advanceToNextPhase may have added some
  }

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── MARKET_TRADE ─────────────────────────────────────────
function applyMarketTrade(
  state: GameState,
  playerId: string,
  resource: ResourceType,
  direction: "buy" | "sell",
  quantity: number
): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  const pricePerUnit = s.market.prices[resource];

  if (direction === "buy") {
    const totalCost = pricePerUnit * quantity;
    player.cash -= totalCost;
    player.storage[resource] += quantity;
    // Price goes up when buying
    s.market.prices[resource] = Math.min(
      s.market.prices[resource] + quantity * COMMODITY_PRICE_STEP,
      COMMODITY_PRICE_MAX
    );
    events.push(
      makeEvent(
        s,
        "MARKET_BUY",
        `${player.displayName} bought ${quantity} ${resource} at $${pricePerUnit}B each ($${totalCost}B total)`,
        playerId,
        { resource, quantity, pricePerUnit, totalCost }
      )
    );
  } else {
    const totalRevenue = pricePerUnit * quantity;
    player.cash += totalRevenue;
    player.storage[resource] -= quantity;
    // Price goes down when selling
    s.market.prices[resource] = Math.max(
      s.market.prices[resource] - quantity * COMMODITY_PRICE_STEP,
      COMMODITY_PRICE_MIN
    );
    events.push(
      makeEvent(
        s,
        "MARKET_SELL",
        `${player.displayName} sold ${quantity} ${resource} at $${pricePerUnit}B each ($${totalRevenue}B total)`,
        playerId,
        { resource, quantity, pricePerUnit, totalRevenue }
      )
    );
  }

  // Record trade
  const trade: TradeRecord = { resource, direction, quantity, pricePerUnit };
  if (!s.tradesThisPhase[playerId]) s.tradesThisPhase[playerId] = [];
  s.tradesThisPhase[playerId].push(trade);

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── ADVANCE_PHASE ────────────────────────────────────────
function applyAdvancePhase(state: GameState, playerId: string): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  s.phaseActed.push(playerId);

  events.push(
    makeEvent(s, "PLAYER_DONE", `${player.displayName} finished ${s.phase}`, playerId)
  );

  // Advance to next player in phase order (skip dead players)
  let nextIdx = s.phaseActiveIndex + 1;
  while (nextIdx < s.phaseOrder.length) {
    const nextPid = s.phaseOrder[nextIdx];
    if (s.players[nextPid]?.alive) break;
    nextIdx++;
  }

  if (nextIdx >= s.phaseOrder.length) {
    // All players done — advance to next phase
    const advanceResult = advanceToNextPhase(s);
    events.push(...advanceResult.events);
    Object.assign(s, advanceResult.newState);
  } else {
    s.phaseActiveIndex = nextIdx;
  }

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── BUILD_UNITS ──────────────────────────────────────────
function applyBuildUnits(
  state: GameState,
  playerId: string,
  builds: BuildOrder[]
): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  for (const build of builds) {
    const cost = BUILD_COSTS[build.type];

    // Deduct cash
    player.cash -= cost.cash;

    // Deduct resources
    for (const [res, qty] of Object.entries(cost.resources)) {
      player.storage[res as ResourceType] -= qty;
    }

    if (build.type === "conventional") {
      const armies = build.armies || 0;
      const navies = build.navies || 0;

      // Place armies on territory if target specified
      if (armies > 0 && build.armyTarget) {
        const current = getUnitsAt(s, playerId, build.armyTarget);
        setUnitsAt(s, playerId, build.armyTarget, current.armies + armies, current.navies);
      }
      // Place navies on sea zone if target specified
      if (navies > 0 && build.navyTarget) {
        const current = getUnitsAt(s, playerId, build.navyTarget);
        setUnitsAt(s, playerId, build.navyTarget, current.armies, current.navies + navies);
      }

      // Update totals (recompute from territories if targets specified, otherwise add directly)
      if (build.armyTarget || build.navyTarget) {
        recomputeUnitTotals(s);
      } else {
        player.armies += armies;
        player.navies += navies;
      }

      events.push(
        makeEvent(
          s,
          "BUILD_CONVENTIONAL",
          `${player.displayName} built ${armies} armies and ${navies} navies`,
          playerId,
          { armies, navies, cost: cost.cash, armyTarget: build.armyTarget, navyTarget: build.navyTarget }
        )
      );
    } else if (build.type === "icbm") {
      player.storage.icbm += 1;
      events.push(
        makeEvent(s, "BUILD_ICBM", `${player.displayName} built 1 ICBM`, playerId, { cost: cost.cash })
      );
    } else if (build.type === "abm") {
      player.storage.abm += 1;
      events.push(
        makeEvent(s, "BUILD_ABM", `${player.displayName} built 1 ABM`, playerId, { cost: cost.cash })
      );
    }
  }

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── TAKE_LOAN ────────────────────────────────────────────
function applyTakeLoan(state: GameState, playerId: string, units: number): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  player.finance.loans += units;
  player.cash += units * BOND_LOAN_UNIT;

  events.push(
    makeEvent(
      s,
      "LOAN_TAKEN",
      `${player.displayName} took ${units} loan units ($${units * BOND_LOAN_UNIT}B)`,
      playerId,
      { units, cashReceived: units * BOND_LOAN_UNIT, totalLoans: player.finance.loans }
    )
  );

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── REPAY_LOAN ───────────────────────────────────────────
function applyRepayLoan(state: GameState, playerId: string, units: number): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  const cost = units * BOND_LOAN_UNIT;
  player.finance.loans -= units;
  player.cash -= cost;

  events.push(
    makeEvent(
      s,
      "LOAN_REPAID",
      `${player.displayName} repaid ${units} loan units ($${cost}B)`,
      playerId,
      { units, cashPaid: cost, totalLoans: player.finance.loans }
    )
  );

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── PLACE_UNIT ──────────────────────────────────────────
function applyPlaceUnit(state: GameState, playerId: string, regionId: string): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  // Place 1 army on the region
  const current = getUnitsAt(s, playerId, regionId);
  setUnitsAt(s, playerId, regionId, current.armies + 1, current.navies);
  s.deploymentRemaining[playerId] -= 1;

  events.push(
    makeEvent(s, "UNIT_PLACED", `${player.displayName} deployed 1 army to ${MAP_REGIONS[regionId]?.displayName || regionId}`, playerId, {
      regionId,
      remaining: s.deploymentRemaining[playerId],
    })
  );

  // Check if all players have finished deploying
  const allDone = Object.values(s.deploymentRemaining).every((r) => r <= 0);
  if (allDone) {
    // Recompute unit totals and transition to turn 1 salaries
    recomputeUnitTotals(s);
    s.turn = 1;
    s.phase = "salaries";
    s.phaseActed = [];

    // Randomize phase order for salaries
    const alivePlayers = Object.keys(s.players).filter((pid) => s.players[pid].alive);
    const shuffled = deterministicShuffle(alivePlayers, s.rngSeed, s.rngCounter);
    s.rngCounter = shuffled.counter;
    s.phaseOrder = shuffled.result;
    s.phaseActiveIndex = 0;

    events.push(
      makeEvent(s, "DEPLOYMENT_COMPLETE", "All armies deployed! Turn 1 begins.")
    );
    events.push(
      makeEvent(s, "PHASE_STARTED", "SALARIES phase started")
    );
  }

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── MOVE_UNITS ──────────────────────────────────────────
function applyMoveUnits(
  state: GameState,
  playerId: string,
  fromRegion: string,
  toRegion: string,
  armies: number,
  navies: number
): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  // Remove units from source
  const sourceUnits = getUnitsAt(s, playerId, fromRegion);
  setUnitsAt(s, playerId, fromRegion, sourceUnits.armies - armies, sourceUnits.navies - navies);

  // Track moved units
  if (!s.movedFrom[playerId]) s.movedFrom[playerId] = {};
  if (!s.movedFrom[playerId][fromRegion]) s.movedFrom[playerId][fromRegion] = { armies: 0, navies: 0 };
  s.movedFrom[playerId][fromRegion].armies += armies;
  s.movedFrom[playerId][fromRegion].navies += navies;

  // Check for enemy at destination
  let defenderId: string | null = null;
  let defUnits = { armies: 0, navies: 0 };
  for (const pid of Object.keys(s.players)) {
    if (pid === playerId) continue;
    const enemyUnits = getUnitsAt(s, pid, toRegion);
    if (enemyUnits.armies > 0 || enemyUnits.navies > 0) {
      defenderId = pid;
      defUnits = enemyUnits;
      break;
    }
  }

  if (defenderId && (defUnits.armies > 0 || defUnits.navies > 0)) {
    // Combat!
    const { result: combatResult, counter: newCounter } = resolveCombat(
      s.rngSeed,
      s.rngCounter,
      playerId,
      defenderId,
      toRegion,
      armies,
      navies,
      defUnits.armies,
      defUnits.navies
    );
    s.rngCounter = newCounter;

    // Apply losses to defender
    const defRemArmies = defUnits.armies - combatResult.defenderLosses.armies;
    const defRemNavies = defUnits.navies - combatResult.defenderLosses.navies;
    setUnitsAt(s, defenderId, toRegion, defRemArmies, defRemNavies);

    // Apply losses to attacker's moving units
    const atkRemArmies = armies - combatResult.attackerLosses.armies;
    const atkRemNavies = navies - combatResult.attackerLosses.navies;

    if (combatResult.attackerWins) {
      // Attacker occupies the region
      const existingAtDest = getUnitsAt(s, playerId, toRegion);
      setUnitsAt(s, playerId, toRegion, existingAtDest.armies + atkRemArmies, existingAtDest.navies + atkRemNavies);
      events.push(
        makeEvent(s, "COMBAT_RESOLVED",
          `${player.displayName} attacked ${s.players[defenderId].displayName} at ${MAP_REGIONS[toRegion]?.displayName || toRegion} and WON! ` +
          `(Lost ${combatResult.attackerLosses.armies}A/${combatResult.attackerLosses.navies}N, enemy lost ${combatResult.defenderLosses.armies}A/${combatResult.defenderLosses.navies}N)`,
          playerId,
          { combatResult }
        )
      );
    } else {
      // Attacker retreats back to origin
      const sourceNow = getUnitsAt(s, playerId, fromRegion);
      setUnitsAt(s, playerId, fromRegion, sourceNow.armies + atkRemArmies, sourceNow.navies + atkRemNavies);
      events.push(
        makeEvent(s, "COMBAT_RESOLVED",
          `${player.displayName} attacked ${s.players[defenderId].displayName} at ${MAP_REGIONS[toRegion]?.displayName || toRegion} and RETREATED! ` +
          `(Lost ${combatResult.attackerLosses.armies}A/${combatResult.attackerLosses.navies}N, enemy lost ${combatResult.defenderLosses.armies}A/${combatResult.defenderLosses.navies}N)`,
          playerId,
          { combatResult }
        )
      );
    }
  } else {
    // No enemy — just move
    const existingAtDest = getUnitsAt(s, playerId, toRegion);
    setUnitsAt(s, playerId, toRegion, existingAtDest.armies + armies, existingAtDest.navies + navies);
    events.push(
      makeEvent(s, "UNITS_MOVED",
        `${player.displayName} moved ${armies > 0 ? armies + "A" : ""}${armies > 0 && navies > 0 ? "/" : ""}${navies > 0 ? navies + "N" : ""} from ${MAP_REGIONS[fromRegion]?.displayName || fromRegion} to ${MAP_REGIONS[toRegion]?.displayName || toRegion}`,
        playerId,
        { fromRegion, toRegion, armies, navies }
      )
    );
  }

  // Recompute totals
  recomputeUnitTotals(s);

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── REDEPLOY_UNITS ──────────────────────────────────────
function applyRedeployUnits(
  state: GameState,
  playerId: string,
  fromRegion: string,
  toRegion: string,
  armies: number,
  navies: number
): ApplyResult {
  const s = clone(state);
  const events: GameEvent[] = [];
  const player = s.players[playerId];

  // Move units
  const sourceUnits = getUnitsAt(s, playerId, fromRegion);
  setUnitsAt(s, playerId, fromRegion, sourceUnits.armies - armies, sourceUnits.navies - navies);
  const destUnits = getUnitsAt(s, playerId, toRegion);
  setUnitsAt(s, playerId, toRegion, destUnits.armies + armies, destUnits.navies + navies);

  events.push(
    makeEvent(s, "UNITS_REDEPLOYED",
      `${player.displayName} redeployed ${armies > 0 ? armies + "A" : ""}${armies > 0 && navies > 0 ? "/" : ""}${navies > 0 ? navies + "N" : ""} from ${MAP_REGIONS[fromRegion]?.displayName || fromRegion} to ${MAP_REGIONS[toRegion]?.displayName || toRegion}`,
      playerId,
      { fromRegion, toRegion, armies, navies }
    )
  );

  recomputeUnitTotals(s);

  s.events.push(...events);
  eventCounter = 0;
  return { newState: s, events };
}

// ─── Phase advancement helper ─────────────────────────────
function advanceToNextPhase(state: GameState): ApplyResult {
  const s = state; // already cloned by caller
  const events: GameEvent[] = [];

  const currentPhaseIdx = PHASE_ORDER.indexOf(s.phase as Phase);
  let nextPhaseIdx = currentPhaseIdx + 1;

  // If we've gone past build, increment turn and go back to salaries
  if (nextPhaseIdx >= PHASE_ORDER.length) {
    s.turn += 1;
    nextPhaseIdx = 0;
    events.push(
      makeEvent(s, "NEW_TURN", `Turn ${s.turn} begins!`)
    );
  }

  const nextPhase = PHASE_ORDER[nextPhaseIdx];

  // Set up new phase
  s.phase = nextPhase;
  s.phaseActed = [];
  s.tradesThisPhase = {};

  // Reset movedFrom at combat phase start
  if (nextPhase === "combat") {
    s.movedFrom = {};
  }

  // Randomize phase order
  const alivePlayers = Object.keys(s.players).filter((pid) => s.players[pid].alive);
  const shuffled = deterministicShuffle(alivePlayers, s.rngSeed, s.rngCounter);
  s.rngCounter = shuffled.counter;
  s.phaseOrder = shuffled.result;
  s.phaseActiveIndex = 0;

  events.push(
    makeEvent(s, "PHASE_STARTED", `${nextPhase.toUpperCase()} phase started`)
  );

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
    case "PAY_SALARIES":
      return applyPaySalaries(state, action.playerId, action.closeCompanies, action.disbandArmies, action.disbandNavies);
    case "MARKET_TRADE":
      return applyMarketTrade(state, action.playerId, action.resource, action.direction, action.quantity);
    case "ADVANCE_PHASE":
      return applyAdvancePhase(state, action.playerId);
    case "BUILD_UNITS":
      return applyBuildUnits(state, action.playerId, action.builds);
    case "TAKE_LOAN":
      return applyTakeLoan(state, action.playerId, action.units);
    case "REPAY_LOAN":
      return applyRepayLoan(state, action.playerId, action.units);
    case "PLACE_UNIT":
      return applyPlaceUnit(state, action.playerId, action.regionId);
    case "MOVE_UNITS":
      return applyMoveUnits(state, action.playerId, action.fromRegion, action.toRegion, action.armies, action.navies);
    case "REDEPLOY_UNITS":
      return applyRedeployUnits(state, action.playerId, action.fromRegion, action.toRegion, action.armies, action.navies);
    default:
      throw new Error(`Unknown action type: ${(action as GameAction).type}`);
  }
}
