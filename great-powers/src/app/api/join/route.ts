import type { NextRequest } from "next/server";
import { mustBeMe } from "@/lib/server/auth";
import { joinMatch } from "@/lib/server/actions";
import { body, reply } from "@/lib/server/http";

export const POST = (req: NextRequest) => reply(async () => { const b = await body(req); return { id: await joinMatch(await mustBeMe(), b.code) }; });
