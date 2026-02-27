import type { GameState, PlayerState, StorageTracks, FinancialTracks } from "./types";
import { MAX_PLAYERS } from "./constants";
import { ALL_CARDS } from "./data";

function emptyStorage(): StorageTracks {
  return { mineral: 0, oil: 0, grain: 0, abm: 0, icbm: 0 };
}

function emptyFinance(): FinancialTracks {
  return { bonds: 0, loans: 0 };
}

export function createPlayerState(playerId: string, displayName: string): PlayerState {
  return {
    playerId,
    displayName,
    superpower: undefined as never, // assigned at game start
    cash: 0,
    storage: emptyStorage(),
    finance: emptyFinance(),
    companies: [],
    closedCompanies: [],
    hasAbmTech: false,
    hasIcbmTech: false,
    armies: 0,
    navies: 0,
    alive: true,
  };
}

export function createGameState(
  gameId: string,
  variant: "standard" | "fast" = "standard",
  maxPlayers: number = MAX_PLAYERS
): GameState {
  const seed = Math.floor(Math.random() * 2 ** 31);

  return {
    gameId,
    turn: 0,
    phase: "lobby",
    activePlayerIndex: 0,
    turnOrder: [],
    players: {},
    deck: { drawPile: [], dealt: [] },
    cards: { ...ALL_CARDS },
    pendingDecisions: [],
    events: [],
    rngSeed: seed,
    rngCounter: 0,
    createdAt: Date.now(),
    variant,
    maxPlayers,
  };
}

export function addPlayerToGame(state: GameState, playerId: string, displayName: string): GameState {
  if (Object.keys(state.players).length >= state.maxPlayers) {
    throw new Error("Game is full");
  }
  if (state.phase !== "lobby") {
    throw new Error("Game already started");
  }
  if (state.players[playerId]) {
    throw new Error("Player already in game");
  }
  const newState = JSON.parse(JSON.stringify(state)) as GameState;
  newState.players[playerId] = createPlayerState(playerId, displayName);
  return newState;
}
