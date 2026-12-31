import { NextRequest, NextResponse } from "next/server";
import { sanitizeState } from "@/engine";
import { getStore } from "@/lib/store";
import { seatToken } from "@/lib/play";

export async function GET(req: NextRequest) {
  const token = seatToken(req);
  if (!token) {
    return NextResponse.json({ error: "Missing authorization token" }, { status: 401 });
  }

  // ?v= is the version the page already shows. When nothing has changed since, there is nothing to send.
  const seat = await getStore().getSeat(token, Number.parseInt(req.nextUrl.searchParams.get("v") ?? "", 10) || 0);
  if (!seat) {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }
  const { state, playerId, version } = seat;
  if (!state) {
    return NextResponse.json({ unchanged: true });
  }

  const sanitized = sanitizeState(state, playerId);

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
    version,
    yourPlayerId: playerId,
  });
}
