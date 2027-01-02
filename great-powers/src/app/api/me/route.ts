import type { NextRequest } from "next/server";
import { cleanName, deviceLabel, me, mustBeMe, Refused, signUp } from "@/lib/server/auth";
import { J, q } from "@/lib/server/db";
import { body, reply } from "@/lib/server/http";

export const GET = () => reply(async () => { const p = await me(); return { me: p && { id: p.id, name: p.name, prefs: p.prefs } }; });
export const POST = (req: NextRequest) => reply(async () => {
  const b = await body(req), p = await me();
  if (!p) { const n = await signUp(b.name, deviceLabel(req.headers.get("user-agent"))); return { me: { id: n.id, name: n.name, prefs: n.prefs } }; }
  await mustBeMe();
  const name = b.name === undefined ? p.name : cleanName(b.name); if (!name) throw new Refused("Type a name.");
  const prefs = b.prefs && typeof b.prefs === "object" ? { ...p.prefs, ...(b.prefs as object) } : p.prefs;
  if (J(prefs).length > 6000) throw new Refused("Those settings are too long.");
  await q(`update $S.players set name = $2, prefs = $3::json where id = $1`, [p.id, name, J(prefs)]);
  return { me: { id: p.id, name, prefs } };
});
