/**
 * Deadlines with nobody connected. Each clock window puts one delayed message in a Vercel queue, which calls the game back
 * at the right moment (see app/api/wake). Nothing polls, so the free database can sleep in between.
 * If a message is lost, the next visit or the daily sweep does the same work: resolving is safe to ask for at any time.
 */
const MAX = 6 * 24 * 3600; // the queue holds a message for at most 7 days; longer waits are chained
export const TOPIC = "great-powers-wake";
export interface Wake { gameId: string; phaseNo: number; kind: "deadline" | "remind" }

export async function wakeAt(w: Wake, at: number): Promise<boolean> {
  const delay = Math.min(MAX, Math.max(1, Math.ceil((at - Date.now()) / 1000) + 1));
  if (!process.env.VERCEL) return false;
  try {
    const { send } = await import("@vercel/queue");
    await send(TOPIC, w, { delaySeconds: delay, retentionSeconds: Math.min(604800, delay + 86400), idempotencyKey: `${w.gameId}:${w.phaseNo}:${w.kind}:${Math.round(at / 1000)}` });
    return true;
  } catch (e) { console.error("wake not scheduled", (e as Error).message); return false; }
}
