import type { GameState, SanitizedGameState, SanitizedPlayerState, TerritoryUnits } from "./types";

/**
 * Produce a client-safe view of game state for a specific player.
 * Hides other players' cash (private info).
 * Hides deck contents (just returns count).
 */
export function sanitizeState(state: GameState, forPlayerId: string): SanitizedGameState {
  const players: Record<string, SanitizedPlayerState> = {};

  for (const [pid, p] of Object.entries(state.players)) {
    players[pid] = {
      playerId: p.playerId,
      displayName: p.displayName,
      superpower: p.superpower,
      cash: pid === forPlayerId ? p.cash : undefined,
      storage: { ...p.storage },
      finance: { ...p.finance },
      companies: [...p.companies],
      closedCompanies: [...p.closedCompanies],
      hasAbmTech: p.hasAbmTech,
      hasIcbmTech: p.hasIcbmTech,
      armies: p.armies,
      navies: p.navies,
      alive: p.alive,
    };
  }

  return {
    gameId: state.gameId,
    turn: state.turn,
    phase: state.phase,
    activePlayerIndex: state.activePlayerIndex,
    turnOrder: [...state.turnOrder],
    players,
    deckRemaining: state.deck.drawPile.length,
    pendingDecisions: state.pendingDecisions.map((d) => ({ ...d })),
    events: state.events.map((e) => ({ ...e })),
    variant: state.variant,
    maxPlayers: state.maxPlayers,
    market: { prices: { ...state.market.prices } },
    phaseActed: [...state.phaseActed],
    phaseOrder: [...state.phaseOrder],
    phaseActiveIndex: state.phaseActiveIndex,
    territories: JSON.parse(JSON.stringify(state.territories || {})),
    ...(state.phase === "deployment" ? { deploymentRemaining: { ...state.deploymentRemaining } } : {}),
  };
}
