import { validateAction, applyAction } from "@/engine";
import type { GameAction, GameEvent, GameState } from "@/engine/types";
import { runBotActions } from "@/lib/bot";
import type { Store } from "@/lib/store";

const TRIES = 12;

export type MoveResult = { status: 200; events: GameEvent[] } | { status: number; error: unknown };

/** One player's move, saved. When somebody else saves first, the move is checked and played again on top of theirs. */
export async function playMove(store: Store, token: string, makeAction: (state: GameState, playerId: string) => GameAction): Promise<MoveResult> {
  for (let i = 0; i < TRIES; i++) {
    const seat = await store.getSeat(token);
    if (!seat?.state) return { status: 401, error: "Invalid session" };

    const action = makeAction(seat.state, seat.playerId);
    const validation = validateAction(seat.state, action);
    if (!validation.ok) return { status: 400, error: validation.error };

    const result = applyAction(seat.state, action);
    if (await store.saveGame(runBotActions(result.newState), seat.version)) return { status: 200, events: result.events };
    await new Promise((r) => setTimeout(r, Math.random() * 50 * (i + 1)));
  }
  return { status: 409, error: "The game is busy. Try that again." };
}

export const seatToken = (req: Request) => req.headers.get("authorization")?.replace("Bearer ", "") || null;
