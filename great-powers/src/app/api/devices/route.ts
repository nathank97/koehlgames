import type { NextRequest } from "next/server";
import { clearCookie, deviceLabel, devices, makeLink, makeRecovery, mustBeMe, Refused, revoke, signInWith } from "@/lib/server/auth";
import { body, reply } from "@/lib/server/http";

const tries = new Map<string, number[]>();
export const GET = () => reply(async () => ({ devices: await devices(await mustBeMe()) }));
export const POST = (req: NextRequest) => reply(async () => {
  const b = await body(req);
  if (b.type === "redeem") {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "", t = Date.now(), list = (tries.get(ip) ?? []).filter((x) => t - x < 600000);
    if (list.length >= 12) throw new Refused("Too many tries. Wait ten minutes.", 429);
    list.push(t); tries.set(ip, list); if (tries.size > 5000) tries.clear();
    const p = await signInWith(b.code, deviceLabel(req.headers.get("user-agent")));
    return { me: { id: p.id, name: p.name, prefs: p.prefs } };
  }
  const p = await mustBeMe();
  switch (b.type) {
    case "link": return makeLink(p.id);
    case "recovery": return { code: await makeRecovery(p.id) };
    case "revoke": await revoke(p, b.id); if (b.id === p.device) await clearCookie(); return { devices: b.id === p.device ? [] : await devices(p) };
    default: throw new Refused("Unknown request.");
  }
});
