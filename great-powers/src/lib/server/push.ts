/** Notifications to phones and computers. They name the game and what is needed, never what a message says. */
import { generateVAPIDKeys, sendNotification } from "web-push";
import { q, J } from "./db";

let keys: { publicKey: string; privateKey: string } | null = null;
/** The signing keys make themselves once and stay in the database. */
export async function pushKeys() {
  if (keys) return keys;
  const made = generateVAPIDKeys();
  await q(`insert into $S.settings (key, value) values ('push', $1::json) on conflict (key) do nothing`, [J(made)]);
  const [r] = await q(`select value from $S.settings where key = 'push'`);
  return (keys = r.value as typeof made);
}
export interface Notify { messages?: boolean; turns?: boolean; deadlines?: boolean; quietFrom?: number | null; quietTo?: number | null; tz?: string; mutedGames?: string[] }
function quiet(n: Notify): boolean {
  if (n.quietFrom == null || n.quietTo == null || n.quietFrom === n.quietTo) return false;
  let h = new Date().getUTCHours();
  try { h = Number(new Intl.DateTimeFormat("en-US", { timeZone: n.tz || "America/Chicago", hour: "numeric", hourCycle: "h23" }).format(new Date())); } catch { /* keep UTC */ }
  return n.quietFrom < n.quietTo ? h >= n.quietFrom && h < n.quietTo : h >= n.quietFrom || h < n.quietTo;
}
export async function notify(players: string[], kind: "messages" | "turns" | "deadlines", gameId: string, title: string, body: string) {
  const ids = [...new Set(players)]; if (!ids.length || !process.env.VERCEL) return;
  try {
    const rows = await q(`select d.token, d.push, p.prefs from $S.devices d join $S.players p on p.id = d.player_id where d.player_id = any($1) and d.push is not null`, [ids]);
    if (!rows.length) return;
    const k = await pushKeys(), vapidDetails = { subject: "https://koehlgames.vercel.app/great-powers", publicKey: k.publicKey, privateKey: k.privateKey };
    await Promise.allSettled(rows.map(async (r) => {
      const n = ((r.prefs as { notify?: Notify })?.notify ?? {}) as Notify;
      if (n[kind] === false || n.mutedGames?.includes(gameId) || quiet(n)) return;
      try { await sendNotification(r.push as never, J({ title, body, tag: `${gameId}-${kind}`, url: `/great-powers/play#${gameId}` }), { vapidDetails, TTL: 3600 * 12, urgency: kind === "messages" ? "normal" : "high" }); }
      catch (e) { if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) await q(`update $S.devices set push = null where token = $1`, [r.token]); }
    }));
  } catch (e) { console.error("notify failed", (e as Error).message); }
}
