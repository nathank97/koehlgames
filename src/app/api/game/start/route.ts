import { NextRequest, NextResponse } from "next/server";
import { validateAction, applyAction } from "@/engine";
import type { StartGameAction } from "@/engine";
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

  // Assign superpowers to players that don't have them
  const superpowers = ["usa", "commonwealth", "brazil", "eu", "russia", "china", "japan"] as const;
  const usedSuperpowers = new Set(
    Object.values(state.players)
      .map((p) => p.superpower)
      .filter(Boolean)
  );
  const available = superpowers.filter((s) => !usedSuperpowers.has(s));
  let availIdx = 0;
  for (const pid of Object.keys(state.players)) {
    if (!state.players[pid].superpower && availIdx < available.length) {
      state.players[pid].superpower = available[availIdx++];
    }
  }
  setGame(session.gameId, state);

  const action: StartGameAction = { type: "START_GAME", playerId: session.playerId };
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
