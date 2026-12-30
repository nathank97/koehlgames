import { NextRequest, NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { playMove, seatToken } from "@/lib/play";

export async function POST(req: NextRequest) {
  const token = seatToken(req);
  if (!token) {
    return NextResponse.json({ error: "Missing authorization token" }, { status: 401 });
  }

  const { status, ...result } = await playMove(getStore(), token, (state, playerId) => {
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
    return { type: "START_GAME", playerId };
  });
  return NextResponse.json({ ok: status === 200, ...result }, { status });
}
