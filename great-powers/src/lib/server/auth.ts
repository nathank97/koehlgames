/**
 * Who is asking. No email or password: a device gets a long random token in a cookie that page scripts can't read, and
 * only a fingerprint of it is stored. A player can add devices with a 10-minute one-time code, or a recovery code they keep.
 * Nothing here is tied to this game's tables beyond players, devices and links, so another game could use it later.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { q } from "./db";

const COOKIE = "gp_device", YEAR = 60 * 60 * 24 * 365;
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const code = (n: number) => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const newId = (n = 12) => randomBytes(n).toString("base64url");
export const fingerprint = (s: string) => createHash("sha256").update(s).digest("hex");
export const tidyCode = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0").slice(0, 40);
const dashed = (s: string) => s.match(/.{1,5}/g)!.join("-");

export interface Player { id: string; name: string; device: string; prefs: Record<string, unknown> }
export class Refused extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status; } }

export const cleanName = (s: unknown) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);

export async function playerByToken(token: string | undefined): Promise<Player | null> {
  if (!token) return null;
  const [r] = await q(`select d.id as device, d.seen_at < now() - interval '6 hours' as stale, p.id, p.name, p.prefs from $S.devices d join $S.players p on p.id = d.player_id where d.token = $1`, [fingerprint(token)]);
  if (!r) return null;
  if (r.stale) await q(`update $S.devices set seen_at = now() where token = $1`, [fingerprint(token)]);
  return { id: r.id as string, name: r.name as string, device: r.device as string, prefs: (r.prefs ?? {}) as Record<string, unknown> };
}
export async function me(): Promise<Player | null> { return playerByToken((await cookies()).get(COOKIE)?.value); }
export async function mustBeMe(): Promise<Player> { const p = await me(); if (!p) throw new Refused("Tell us your name first.", 401); return p; }

/** Path matters: the cookie only ever goes to this game, not to the rest of the site. */
async function setCookie(token: string) { (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.GP_INSECURE_COOKIE, path: "/great-powers", maxAge: YEAR }); }
export async function clearCookie() { (await cookies()).set(COOKIE, "", { httpOnly: true, path: "/great-powers", maxAge: 0 }); }

export async function createPlayer(name: unknown, label: string): Promise<{ player: Player; token: string }> {
  const n = cleanName(name); if (!n) throw new Refused("Type a name.");
  const id = newId(), token = randomBytes(32).toString("base64url"), device = newId(8);
  await q(`with p as (insert into $S.players (id, name) values ($1, $2) returning id) insert into $S.devices (token, id, player_id, label) select $3, $4, id, $5 from p`, [id, n, fingerprint(token), device, label]);
  return { player: { id, name: n, device, prefs: {} }, token };
}
export async function signUp(name: unknown, label: string): Promise<Player> { const { player, token } = await createPlayer(name, label); await setCookie(token); return player; }

async function addDevice(playerId: string, label: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await q(`insert into $S.devices (token, id, player_id, label) values ($1, $2, $3, $4)`, [fingerprint(token), newId(8), playerId, label]);
  return token;
}

/** A short code for adding another device: works once, for 10 minutes. */
export async function makeLink(playerId: string): Promise<{ code: string; expires: number }> {
  const c = code(10);
  await q(`with gone as (delete from $S.links where player_id = $2 or expires_at < now()) insert into $S.links (code, player_id, expires_at) values ($1, $2, now() + interval '10 minutes')`, [fingerprint("link:" + c), playerId]);
  return { code: dashed(c), expires: Date.now() + 600000 };
}
/** A long code to write down. Making a new one cancels the old one. */
export async function makeRecovery(playerId: string): Promise<string> {
  const c = code(25);
  await q(`update $S.players set recovery = $2 where id = $1`, [playerId, fingerprint("recovery:" + c)]);
  return dashed(c);
}
/** Turns either kind of code into access for this device. Returns the token, or null. */
export async function redeem(raw: unknown, label: string): Promise<string | null> {
  const c = tidyCode(raw);
  if (c.length === 10) {
    const [r] = await q(`delete from $S.links where code = $1 returning player_id, expires_at > now() as ok`, [fingerprint("link:" + c)]);
    return r?.ok ? addDevice(r.player_id as string, label) : null;
  }
  if (c.length === 25) {
    const [r] = await q(`select id from $S.players where recovery = $1`, [fingerprint("recovery:" + c)]);
    return r ? addDevice(r.id as string, label) : null;
  }
  return null;
}
export async function signInWith(raw: unknown, label: string): Promise<Player> {
  const token = await redeem(raw, label);
  if (!token) throw new Refused("That code isn't right, was already used, or has run out.", 403);
  await setCookie(token);
  return (await playerByToken(token))!;
}
export async function devices(p: Player) {
  const rows = await q(`select id, label, created_at, seen_at, push is not null as push from $S.devices where player_id = $1 order by seen_at desc`, [p.id]);
  return rows.map((r) => ({ id: r.id as string, label: r.label as string, seen: new Date(r.seen_at as string).getTime(), me: r.id === p.device, push: !!r.push }));
}
export async function revoke(p: Player, device: unknown) { await q(`delete from $S.devices where player_id = $1 and id = $2`, [p.id, String(device)]); }

export function deviceLabel(ua: string | null): string {
  const u = ua ?? "", os = /android/i.test(u) ? "Android" : /iphone|ipad/i.test(u) ? "iPhone or iPad" : /windows/i.test(u) ? "Windows" : /mac os/i.test(u) ? "Mac" : /cros/i.test(u) ? "Chromebook" : /linux/i.test(u) ? "Linux" : "Device";
  const b = /edg\//i.test(u) ? "Edge" : /firefox/i.test(u) ? "Firefox" : /chrome|crios/i.test(u) ? "Chrome" : /safari/i.test(u) ? "Safari" : "";
  return b ? `${os}, ${b}` : os;
}
