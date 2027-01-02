import type { NextRequest } from "next/server";
import { Refused } from "@/lib/server/auth";
import { reply } from "@/lib/server/http";
import { sweep } from "@/lib/server/sync";

export const maxDuration = 60;
/** Once a day, in case a clock message was ever lost. */
export const GET = (req: NextRequest) => reply(async () => {
  const secret = process.env.CRON_SECRET;
  if (secret ? req.headers.get("authorization") !== `Bearer ${secret}` : !req.headers.get("user-agent")?.startsWith("vercel-cron")) throw new Refused("No.", 403);
  return { woke: await sweep() };
});
