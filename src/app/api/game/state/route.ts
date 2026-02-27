import { NextRequest, NextResponse } from "next/server";
import { sanitizeState } from "@/engine";
import { getGame, getSession } from "@/lib/store";

export async function GET(req: NextRequest) {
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

  const sanitized = sanitizeState(state, session.playerId);

  // Also include card definitions for the client to render names
  const cardDefs: Record<string, { name: string; type: string; resourceType?: string; territory?: string; superpower?: string }> = {};
  for (const [id, card] of Object.entries(state.cards)) {
    if (card.type === "company") {
      cardDefs[id] = {
        name: card.name,
        type: "company",
        resourceType: card.resourceType,
        territory: card.territory,
        superpower: card.superpower,
      };
    } else {
      cardDefs[id] = { name: card.name, type: "tech" };
    }
  }

  return NextResponse.json({
    ...sanitized,
    cardDefs,
    yourPlayerId: session.playerId,
  });
}
