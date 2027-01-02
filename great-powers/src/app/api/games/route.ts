import type { NextRequest } from "next/server";
import { me, mustBeMe } from "@/lib/server/auth";
import { createMatch } from "@/lib/server/actions";
import { body, reply } from "@/lib/server/http";
import { myGames } from "@/lib/server/sync";

export const maxDuration = 60;
export const GET = () => reply(async () => { const p = await me(); return { games: p ? await myGames(p) : [] }; });
export const POST = (req: NextRequest) => reply(async () => { const b = await body(req), p = await mustBeMe(); return { id: await createMatch(p, b) }; });
