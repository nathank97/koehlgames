import type { GameState } from "@/engine/types";

/**
 * In-memory game store. Works for single-instance dev.
 * Swap to Vercel KV by replacing get/set/delete with kv calls.
 */
const games = new Map<string, GameState>();
const inviteTokens = new Map<string, string>(); // gameId -> inviteToken
const playerSessions = new Map<string, { gameId: string; playerId: string; displayName: string }>();

export function getGame(gameId: string): GameState | undefined {
  return games.get(gameId);
}

export function setGame(gameId: string, state: GameState): void {
  games.set(gameId, state);
}

export function deleteGame(gameId: string): void {
  games.delete(gameId);
  inviteTokens.delete(gameId);
}

export function setInviteToken(gameId: string, token: string): void {
  inviteTokens.set(gameId, token);
}

export function getInviteToken(gameId: string): string | undefined {
  return inviteTokens.get(gameId);
}

export function listGames(): { gameId: string; phase: string; playerCount: number }[] {
  return Array.from(games.entries()).map(([gameId, s]) => ({
    gameId,
    phase: s.phase,
    playerCount: Object.keys(s.players).length,
  }));
}

// ── Session management (invite-token based) ──────────────
export function setSession(token: string, session: { gameId: string; playerId: string; displayName: string }): void {
  playerSessions.set(token, session);
}

export function getSession(token: string): { gameId: string; playerId: string; displayName: string } | undefined {
  return playerSessions.get(token);
}

export function deleteSessionsForGame(gameId: string): void {
  for (const [token, session] of playerSessions) {
    if (session.gameId === gameId) playerSessions.delete(token);
  }
}
