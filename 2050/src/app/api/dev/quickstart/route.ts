import { NextResponse } from "next/server";
import { createGameState, addPlayerToGame, validateAction, applyAction } from "@/engine";
import type { StartGameAction } from "@/engine";
import { setGame, setSession, setInviteToken } from "@/lib/store";
import { generateId, generateToken } from "@/lib/tokens";
import { runBotActions } from "@/lib/bot";

export async function POST(req: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Dev only" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const { displayName = "Dev Player" } = body as { displayName?: string };

  const gameId = generateId();
  const playerId = generateId();
  const playerToken = generateToken();
  const botId = generateId();
  const inviteToken = generateToken();

  // Create game, add human + bot
  let state = createGameState(gameId, "standard", 8);
  state = addPlayerToGame(state, playerId, displayName.trim() || "Dev Player");
  state = addPlayerToGame(state, botId, "BOT");
  state.players[botId].isBot = true;

  // Assign superpowers
  state.players[playerId].superpower = "usa";
  state.players[botId].superpower = "russia";

  setGame(gameId, state);
  setInviteToken(gameId, inviteToken);
  setSession(playerToken, { gameId, playerId, displayName: displayName.trim() || "Dev Player" });

  // Start game
  const startAction: StartGameAction = { type: "START_GAME", playerId };
  const validation = validateAction(state, startAction);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const result = applyAction(state, startAction);
  state = result.newState;

  // Run bot deployment + any other immediate bot actions
  state = runBotActions(state);
  setGame(gameId, state);

  return NextResponse.json({ gameId, playerId, playerToken });
}
