/**
 * Dev-mode bot runner. Processes all pending bot actions until the game
 * is waiting on a human player. Bots are passive: they never attack,
 * trade, or build — they just advance through phases automatically.
 */
import { validateAction, applyAction } from "@/engine";
import type { GameState, GameAction } from "@/engine/types";
import { getHomeRegions } from "@/engine/territory";

function getBotIds(state: GameState): string[] {
  return Object.keys(state.players).filter((pid) => state.players[pid].isBot);
}

function getNextBotAction(state: GameState): GameAction | null {
  const botIds = getBotIds(state);
  if (botIds.length === 0 || state.phase === "lobby") return null;

  // Seize decisions: always decline
  const pending = state.pendingDecisions?.filter(
    (d) => !d.resolved && botIds.includes(d.controllerPlayerId)
  ) ?? [];
  if (pending.length > 0) {
    return { type: "SEIZE_DECISION", playerId: pending[0].controllerPlayerId, decisionId: pending[0].id, seize: false };
  }

  // Deployment: place armies on home territories one at a time
  if (state.phase === "deployment") {
    for (const botId of botIds) {
      const remaining = state.deploymentRemaining?.[botId] ?? 0;
      if (remaining <= 0) continue;
      const bot = state.players[botId];
      const homeRegions = getHomeRegions(bot.superpower);
      // Distribute evenly — find home region with fewest armies
      let bestRegion = homeRegions[0];
      let bestCount = Infinity;
      for (const rid of homeRegions) {
        const units = state.territories?.[botId]?.[rid];
        const count = units?.armies ?? 0;
        if (count < bestCount) {
          bestCount = count;
          bestRegion = rid;
        }
      }
      if (bestRegion) {
        return { type: "PLACE_UNIT", playerId: botId, regionId: bestRegion };
      }
    }
  }

  // Salaries: pay with no disbands
  if (state.phase === "salaries") {
    for (const botId of botIds) {
      if (!state.phaseActed?.includes(botId)) {
        return { type: "PAY_SALARIES", playerId: botId };
      }
    }
  }

  // Sequential phases: advance if it's the bot's turn
  const sequential = ["trade", "combat", "redeploy", "build"];
  if (sequential.includes(state.phase)) {
    const activeId = state.phaseOrder?.[state.phaseActiveIndex];
    if (activeId && botIds.includes(activeId)) {
      return { type: "ADVANCE_PHASE", playerId: activeId };
    }
  }

  return null;
}

export function runBotActions(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 500; i++) {
    const action = getNextBotAction(s);
    if (!action) break;
    const validation = validateAction(s, action);
    if (!validation.ok) break;
    const result = applyAction(s, action);
    s = result.newState;
  }
  return s;
}
