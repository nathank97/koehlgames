/**
 * Where games are kept: the Neon database the Koehl Games scoreboard uses, in this game's own tables.
 * The live site and test versions have separate tables, so testing never touches real games.
 * With no database (a developer's own machine) games stay in memory.
 *
 * Every game has a version number that goes up by one with each save. saveGame() only writes when nobody else saved
 * first, so two moves at the same instant can't erase each other. Use playMove() in play.ts, which tries again.
 */
import { neon } from "@neondatabase/serverless";
import type { GameState } from "@/engine/types";

type Row = Record<string, unknown>;
export type Query = (text: string, params: unknown[]) => Promise<Row[]>;
export interface SavedGame { state: GameState; version: number; inviteToken: string }
export interface Seat { token: string; playerId: string }

export function databaseStore(query: Query, schema: string) {
  const G = `${schema}.games`, S = `${schema}.seats`;
  // state is json and not jsonb: jsonb sorts the names inside it, and the order of the players decides who is host.
  const SETUP = [
    `create schema if not exists ${schema}`,
    `create table if not exists ${G} (id text primary key, invite text not null, version int not null default 1, state json not null,
      created_at timestamptz not null default now(), saved_at timestamptz not null default now())`,
    `create table if not exists ${S} (token text primary key, game_id text not null references ${G}(id) on delete cascade, player_id text not null)`,
  ];
  // The tables make themselves the first time they are missing.
  async function db(text: string, params: unknown[]): Promise<Row[]> {
    try {
      return await query(text, params);
    } catch (e) {
      if (!["42P01", "3F000"].includes(codeOf(e))) throw e;
      for (const s of SETUP) {
        try { await query(s, []); } catch (x) { if (!["23505", "42P06", "42P07"].includes(codeOf(x))) throw x; } // two visitors at once
      }
      return query(text, params);
    }
  }

  return {
    async createGame(state: GameState, inviteToken: string, seat: Seat): Promise<void> {
      await db(`with g as (insert into ${G} (id, invite, state) values ($1, $2, $3::json) returning id)
        insert into ${S} (token, game_id, player_id) select $4, id, $5 from g`,
        [state.gameId, inviteToken, JSON.stringify(state), seat.token, seat.playerId]);
    },
    async getGame(gameId: string): Promise<SavedGame | null> {
      const [r] = await db(`select state, version, invite from ${G} where id = $1`, [gameId]);
      return r ? { state: r.state as GameState, version: r.version as number, inviteToken: r.invite as string } : null;
    },
    /** The game a seat belongs to. state is null when the caller already has this version, which saves sending it again. */
    async getSeat(token: string, knownVersion = 0): Promise<{ gameId: string; playerId: string; version: number; state: GameState | null } | null> {
      const [r] = await db(`select g.id, s.player_id, g.version, case when g.version <> $2::int then g.state end as state
        from ${S} s join ${G} g on g.id = s.game_id where s.token = $1`, [token, knownVersion]);
      return r ? { gameId: r.id as string, playerId: r.player_id as string, version: r.version as number, state: r.state as GameState | null } : null;
    },
    /** false = somebody saved this game after it was read, so nothing was written. newSeat adds a player in the same step. */
    async saveGame(state: GameState, version: number, newSeat?: Seat): Promise<boolean> {
      const update = `update ${G} set state = $3::json, version = version + 1, saved_at = now() where id = $1 and version = $2::int returning id`;
      const params = [state.gameId, version, JSON.stringify(state)];
      const saved = newSeat
        ? await db(`with g as (${update}) insert into ${S} (token, game_id, player_id) select $4, id, $5 from g returning game_id`, [...params, newSeat.token, newSeat.playerId])
        : await db(update, params);
      return saved.length > 0;
    },
  };
}
export type Store = ReturnType<typeof databaseStore>;

const codeOf = (e: unknown) => String((e as { code?: unknown })?.code ?? "");

export function memoryStore(): Store {
  const games = new Map<string, { json: string; version: number; inviteToken: string }>();
  const seats = new Map<string, { gameId: string; playerId: string }>();
  return {
    async createGame(state, inviteToken, seat) {
      games.set(state.gameId, { json: JSON.stringify(state), version: 1, inviteToken });
      seats.set(seat.token, { gameId: state.gameId, playerId: seat.playerId });
    },
    async getGame(gameId) {
      const g = games.get(gameId);
      return g ? { state: JSON.parse(g.json), version: g.version, inviteToken: g.inviteToken } : null;
    },
    async getSeat(token, knownVersion = 0) {
      const s = seats.get(token), g = s && games.get(s.gameId);
      return s && g ? { ...s, version: g.version, state: g.version === knownVersion ? null : JSON.parse(g.json) } : null;
    },
    async saveGame(state, version, newSeat) {
      const g = games.get(state.gameId);
      if (!g || g.version !== version) return false;
      games.set(state.gameId, { ...g, json: JSON.stringify(state), version: version + 1 });
      if (newSeat) seats.set(newSeat.token, { gameId: state.gameId, playerId: newSeat.playerId });
      return true;
    },
  };
}

let store: Store | undefined;
export function getStore(): Store {
  if (store) return store;
  const url = process.env.DATABASE_URL;
  // On Vercel a missing database is an error, never a quiet switch to games that vanish.
  if (!url && process.env.VERCEL) throw new Error("DATABASE_URL is missing, so games can't be saved");
  if (!url) return (store = memoryStore());
  const sql = neon(url);
  return (store = databaseStore((text, params) => sql.query(text, params) as Promise<Row[]>, process.env.VERCEL_ENV === "production" ? "live_2050" : "test_2050"));
}
