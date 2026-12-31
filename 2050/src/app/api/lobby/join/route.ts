import { NextResponse } from "next/server";
import { addPlayerToGame } from "@/engine";
import { getStore } from "@/lib/store";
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

  // Two people can join at the same moment. The one who saves second reads the game again and tries again.
  for (let i = 0; i < 12; i++) {
    const game = await getStore().getGame(gameId);
    if (!game) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }
    const { state, version } = game;

    if (game.inviteToken !== inviteToken) {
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
    if (await getStore().saveGame(newState, version, { token: playerToken, playerId })) {
      return NextResponse.json({ gameId, playerId, playerToken });
    }
  }
  return NextResponse.json({ error: "The game is busy. Try that again." }, { status: 409 });
}
