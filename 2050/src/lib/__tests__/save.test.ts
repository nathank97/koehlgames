import { describe, it, expect } from "vitest";
import { addPlayerToGame, createGameState, getHomeRegions } from "@/engine";
import type { GameState } from "@/engine/types";
import { playMove } from "@/lib/play";
import { memoryStore } from "@/lib/store";

// "b" would sort before "z", so a store that sorts names makes the wrong player host.
async function startedGame() {
  const store = memoryStore();
  await store.createGame(addPlayerToGame(createGameState("g1"), "z", "Host"), "invite", { token: "tz", playerId: "z" });
  const lobby = (await store.getGame("g1"))!;
  await store.saveGame(addPlayerToGame(lobby.state, "b", "Friend"), lobby.version, { token: "tb", playerId: "b" });
  const started = await playMove(store, "tz", (state, playerId) => {
    state.players.z.superpower = "usa";
    state.players.b.superpower = "russia";
    return { type: "START_GAME", playerId };
  });
  expect(started.status).toBe(200);
  return store;
}
const placed = (s: GameState, p: string) => Object.values(s.territories[p] ?? {}).reduce((n, u) => n + u.armies, 0);

describe("saved games", () => {
  it("keeps the player who made the game as host", async () => {
    const { state } = (await (await startedGame()).getGame("g1"))!;
    expect(Object.keys(state.players)).toEqual(["z", "b"]);
  });

  it("keeps both moves when two players move at the same moment", async () => {
    const store = await startedGame();
    const before = (await store.getGame("g1"))!.state;
    const place = (token: string, regionId: string) => playMove(store, token, (_, playerId) => ({ type: "PLACE_UNIT", playerId, regionId }));
    const home = (p: string) => getHomeRegions(before.players[p].superpower)[0];
    const results = await Promise.all([place("tz", home("z")), place("tb", home("b")), place("tz", home("z")), place("tb", home("b"))]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const after = (await store.getGame("g1"))!.state;
    for (const p of ["z", "b"]) expect(placed(after, p)).toBe(placed(before, p) + 2);
  });

  it("refuses a save made from an old copy", async () => {
    const store = await startedGame();
    const { state, version } = (await store.getGame("g1"))!;
    expect(await store.saveGame(state, version)).toBe(true);
    expect(await store.saveGame(state, version)).toBe(false);
  });

  it("sends the game only when it changed", async () => {
    const store = await startedGame();
    const seat = (await store.getSeat("tb"))!;
    expect(seat.state).not.toBeNull();
    expect((await store.getSeat("tb", seat.version))!.state).toBeNull();
    expect(await store.getSeat("nobody")).toBeNull();
  });
});
