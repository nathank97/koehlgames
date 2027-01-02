import type { NextRequest } from "next/server";
import { mustBeMe } from "@/lib/server/auth";
import { act } from "@/lib/server/actions";
import { body, reply } from "@/lib/server/http";
import { history, older, revealed, sync } from "@/lib/server/sync";

export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };
const have = (s: URLSearchParams | Record<string, unknown>) => { const g = (k: string) => (s instanceof URLSearchParams ? s.get(k) : s[k]); return { version: Number(g("v")) || 0, rev: Number(g("r")) || 0, mine: String(g("m") ?? "") }; };

export const GET = (req: NextRequest, { params }: Ctx) => reply(async () => {
  const { id } = await params, s = req.nextUrl.searchParams, p = await mustBeMe();
  switch (s.get("get")) {
    case "history": return { turns: await history(p, id, Number(s.get("after")) || 0) };
    case "older": return { msgs: await older(p, id, s.get("conv") ?? "", Number(s.get("before")) || 0) };
    case "reveal": return revealed(p, id);
    default: return sync(p, id, have(s));
  }
});
/** Every action answers with what changed, so the page never has to ask twice. */
export const POST = (req: NextRequest, { params }: Ctx) => reply(async () => {
  const { id } = await params, b = await body(req), p = await mustBeMe(), result = await act(p, id, b);
  return { result, sync: result.left || result.game ? null : await sync(p, id, have((b.have ?? {}) as Record<string, unknown>)) };
});
