import { NextRequest, NextResponse } from "next/server";
import { validateAction, applyAction } from "@/engine";
import type { GameAction } from "@/engine";
import { getGame, setGame, getSession } from "@/lib/store";
import { runBotActions } from "@/lib/bot";

export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) {
    return NextResponse.json({ error: "Missing authorization token" }, { status: 401 });
  }

  const session = getSession(token);
  if (!session) {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }

  const state = getGame(session.gameId);
  if (!state) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  const body = await req.json();
  const action = { ...body, playerId: session.playerId } as GameAction;

  const validation = validateAction(state, action);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const result = applyAction(state, action);
  const finalState = runBotActions(result.newState);
  setGame(session.gameId, finalState);

  return NextResponse.json({
    ok: true,
    events: result.events,
  });
}
