import { NextResponse } from "next/server";
import { addPlayerToGame } from "@/engine";
import { getGame, setGame, setSession, getInviteToken } from "@/lib/store";
import { generateId, generateToken } from "@/lib/tokens";

export async function POST(req: Request) {
  const body = await req.json();
  const { gameId, inviteToken, displayName } = body as {
    gameId?: string;
    inviteToken?: string;
    displayName?: string;
  };

  if (!gameId || !inviteToken || !displayName) {
    return NextResponse.json({ error: "gameId, inviteToken, and displayName are required" }, { status: 400 });
  }

  const state = getGame(gameId);
  if (!state) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  if (getInviteToken(gameId) !== inviteToken) {
    return NextResponse.json({ error: "Invalid invite token" }, { status: 403 });
  }

  if (state.phase !== "lobby") {
    return NextResponse.json({ error: "Game already started" }, { status: 400 });
  }

  if (Object.keys(state.players).length >= state.maxPlayers) {
    return NextResponse.json({ error: "Game is full" }, { status: 400 });
  }

  const playerId = generateId();
  const playerToken = generateToken();

  const newState = addPlayerToGame(state, playerId, displayName.trim());
  setGame(gameId, newState);
  setSession(playerToken, { gameId, playerId, displayName: displayName.trim() });

  return NextResponse.json({
    gameId,
    playerId,
    playerToken,
  });
}
