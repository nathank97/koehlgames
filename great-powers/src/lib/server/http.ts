import { NextResponse, type NextRequest } from "next/server";
import { Refused } from "./auth";
import { NoDatabase } from "./db";

const json = (x: unknown, status = 200) => NextResponse.json(x, { status, headers: { "Cache-Control": "no-store" } });
/** Runs a handler and turns problems into plain answers. Nothing about the inside of the server leaks out. */
export async function reply(work: () => Promise<unknown>): Promise<NextResponse> {
  try { return json(await work()); } catch (e) {
    if (e instanceof Refused) return json({ error: e.message }, e.status);
    if (e instanceof NoDatabase) return json({ error: e.message, setup: true }, 503);
    console.error("request failed:", (e as Error).message);
    return json({ error: "Something went wrong on our side. Try again in a moment." }, 500);
  }
}
/**
 * Reads a request that changes something. The extra header can't be sent by another website without permission we never
 * give, so nobody else's page can act for a player.
 */
export async function body(req: NextRequest): Promise<Record<string, unknown>> {
  if (req.headers.get("x-gp") !== "1") throw new Refused("That request didn't come from the game.", 403);
  const t = await req.text(); if (t.length > 60000) throw new Refused("That's too much at once.", 413);
  try { const x = JSON.parse(t || "{}"); return x && typeof x === "object" ? x : {}; } catch { throw new Refused("That request couldn't be read."); }
}
