import { NextResponse } from "next/server";
import { createGameState, addPlayerToGame } from "@/engine";
import { setGame, setSession, setInviteToken } from "@/lib/store";
import { generateId, generateToken } from "@/lib/tokens";

export async function POST(req: Request) {
  const body = await req.json();
  const { displayName, variant = "standard", maxPlayers = 8 } = body as {
    displayName?: string;
    variant?: "standard" | "fast";
    maxPlayers?: number;
  };

  if (!displayName || typeof displayName !== "string" || displayName.trim().length === 0) {
    return NextResponse.json({ error: "displayName is required" }, { status: 400 });
  }

  const gameId = generateId();
  const playerId = generateId();
  const playerToken = generateToken();
  const inviteToken = generateToken();

  let state = createGameState(gameId, variant, Math.min(maxPlayers, 8));
  state = addPlayerToGame(state, playerId, displayName.trim());

  setGame(gameId, state);
  setInviteToken(gameId, inviteToken);
  setSession(playerToken, { gameId, playerId, displayName: displayName.trim() });

  return NextResponse.json({
    gameId,
    playerId,
    playerToken,
    inviteToken,
  });
}
