import { NextRequest, NextResponse } from "next/server";
import type { GameAction } from "@/engine";
import { getStore } from "@/lib/store";
import { playMove, seatToken } from "@/lib/play";

export async function POST(req: NextRequest) {
  const token = seatToken(req);
  if (!token) {
    return NextResponse.json({ error: "Missing authorization token" }, { status: 401 });
  }

  const body = await req.json();
  const { status, ...result } = await playMove(getStore(), token, (_, playerId) => ({ ...body, playerId }) as GameAction);
  return NextResponse.json({ ok: status === 200, ...result }, { status });
}
