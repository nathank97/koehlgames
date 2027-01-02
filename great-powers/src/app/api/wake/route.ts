import { handleCallback } from "@vercel/queue";
import { reconcile, loadGame, remind } from "@/lib/server/match";
import { wakeAt, type Wake } from "@/lib/server/wake";

export const maxDuration = 60;
/** The clock. Only Vercel's queue can call this. It is always safe to run twice, early or late. */
export const POST = handleCallback<Wake>(async (w) => {
  if (w.kind === "remind") return remind(w.gameId, w.phaseNo);
  const g = await loadGame(w.gameId); if (!g || g.status !== "active") return;
  const next = g.paused ? g.paused.until : g.deadline;
  // a wait longer than the queue allows is passed along until it's time
  if (next && next > Date.now() + 2000 && g.phaseNo === w.phaseNo) { await wakeAt(w, next); return; }
  await reconcile(w.gameId);
});
