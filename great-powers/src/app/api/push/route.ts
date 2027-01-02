import type { NextRequest } from "next/server";
import { mustBeMe, Refused } from "@/lib/server/auth";
import { J, q } from "@/lib/server/db";
import { body, reply } from "@/lib/server/http";
import { pushKeys } from "@/lib/server/push";

export const GET = () => reply(async () => { await mustBeMe(); return { key: (await pushKeys()).publicKey }; });
export const POST = (req: NextRequest) => reply(async () => {
  const b = await body(req), p = await mustBeMe(), s = b.subscription as { endpoint?: string; keys?: Record<string, string> } | null;
  if (s && !(typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.keys?.p256dh && s.keys?.auth && J(s).length < 2000)) throw new Refused("This browser's notifications didn't work.");
  await q(`update $S.devices set push = $3::json where player_id = $1 and id = $2`, [p.id, p.device, s ? J(s) : null]);
  return { on: !!s };
});
