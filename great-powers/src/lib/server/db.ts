/**
 * The database: the same Neon database Koehl Games and 2050 use, in this game's own schema. The live site and test
 * versions have separate schemas, and nothing here ever names another game's tables.
 */
import { neon } from "@neondatabase/serverless";

export type Row = Record<string, unknown>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

export const SCHEMA = process.env.VERCEL_ENV === "production" ? "live_great_powers" : "test_great_powers";

const SETUP = (s: string) => `
create schema if not exists ${s};
create sequence if not exists ${s}.msg_rev;
create table if not exists ${s}.settings (key text primary key, value json not null);
create table if not exists ${s}.players (id text primary key, name text not null, recovery text unique, prefs json not null default '{}', created_at timestamptz not null default now());
create table if not exists ${s}.devices (token text primary key, id text not null unique, player_id text not null references ${s}.players(id) on delete cascade, label text not null, push json, created_at timestamptz not null default now(), seen_at timestamptz not null default now());
create index if not exists devices_player on ${s}.devices (player_id);
create table if not exists ${s}.links (code text primary key, player_id text not null references ${s}.players(id) on delete cascade, expires_at timestamptz not null);
create table if not exists ${s}.games (id text primary key, code text not null unique, name text not null, status text not null default 'lobby', config json not null, board json, version int not null default 1,
  phase_no int not null default 0, stage text, phase_start timestamptz, deadline timestamptz, ends_at timestamptz, paused json, host text not null, seed int not null, ending json, next_game text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists ${s}.members (game_id text not null references ${s}.games(id) on delete cascade, player_id text not null references ${s}.players(id), want int, ready boolean not null default false, hidden boolean not null default false, joined_at timestamptz not null default now(), primary key (game_id, player_id));
create index if not exists members_player on ${s}.members (player_id);
create table if not exists ${s}.seats (game_id text not null references ${s}.games(id) on delete cascade, power text not null, player_id text references ${s}.players(id), level text, missed int not null default 0, takeover boolean not null default false, first_msg bigint not null default 0, invite text, primary key (game_id, power));
create index if not exists seats_player on ${s}.seats (player_id);
create table if not exists ${s}.orders (game_id text not null references ${s}.games(id) on delete cascade, phase_no int not null, power text not null, draft json, submitted json, final boolean not null default false, rev int not null default 1, primary key (game_id, phase_no, power));
create table if not exists ${s}.history (game_id text not null references ${s}.games(id) on delete cascade, phase_no int not null, report json not null, at timestamptz not null default now(), primary key (game_id, phase_no));
create table if not exists ${s}.memory (game_id text not null references ${s}.games(id) on delete cascade, power text not null, data json not null, v int not null default 1, primary key (game_id, power));
create table if not exists ${s}.convs (id text primary key, game_id text not null references ${s}.games(id) on delete cascade, kind text not null, name text, members text[] not null, created_at timestamptz not null default now());
create index if not exists convs_game on ${s}.convs (game_id);
create table if not exists ${s}.msgs (id bigserial primary key, rev bigint not null default nextval('${s}.msg_rev'), game_id text not null references ${s}.games(id) on delete cascade, conv_id text not null references ${s}.convs(id) on delete cascade, sender text, body text not null,
  reply_to bigint, season text not null, proposal json, status text, answers json, plan json, at timestamptz not null default now(), changed_at timestamptz not null default now());
create index if not exists msgs_game on ${s}.msgs (game_id, rev);
create index if not exists msgs_conv on ${s}.msgs (conv_id, id);
create table if not exists ${s}.reads (conv_id text not null references ${s}.convs(id) on delete cascade, power text not null, last_id bigint not null default 0, muted boolean not null default false, primary key (conv_id, power));
create table if not exists ${s}.votes (game_id text not null references ${s}.games(id) on delete cascade, kind text not null, voter text not null, value boolean not null, primary key (game_id, kind, voter));
create table if not exists ${s}.plans (id text primary key, game_id text not null references ${s}.games(id) on delete cascade, player_id text not null, name text not null, marks json not null, at timestamptz not null default now());
`;
const codeOf = (e: unknown) => String((e as { code?: unknown })?.code ?? "");

/** Wraps a raw connection so the tables make themselves the first time they are missing. `$S` in a query is the schema. */
export function withTables(raw: Query, schema = SCHEMA): Query {
  let making: Promise<void> | null = null;
  const make = async () => {
    for (const q of SETUP(schema).split(";\n").map((x) => x.trim()).filter(Boolean)) {
      try { await raw(q); } catch (x) { if (!["23505", "42P06", "42P07", "42710"].includes(codeOf(x))) throw x; } // two visitors at once
    }
  };
  return async (text, params = []) => {
    const sql = text.replaceAll("$S", schema);
    try { return await raw(sql, params); } catch (e) {
      if (!["42P01", "3F000"].includes(codeOf(e))) throw e;
      making ??= make().finally(() => { making = null; });
      await making;
      return raw(sql, params);
    }
  };
}

export class NoDatabase extends Error { constructor() { super("The database isn't connected yet, so games can't be saved."); } }
let conn: Query | undefined;
/** Tests put their own connection here. */
export function useConnection(q: Query | undefined) { conn = q; }

export function db(): Query {
  if (conn) return conn;
  const url = process.env.DATABASE_URL;
  if (!url) throw new NoDatabase();
  if (/neon\.tech/.test(url)) { const sql = neon(url); conn = withTables((t, p) => sql.query(t, p) as Promise<Row[]>); return conn; }
  // a developer's own Postgres
  const pool = import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "pg").then((m) => new (m.default ?? m).Pool({ connectionString: url, max: 12 }));
  conn = withTables(async (t, p) => (await (await pool).query(t, p as unknown[])).rows as Row[]);
  return conn;
}
/** Runs one statement. Anything that must happen together is written as one statement, so it can't half-happen. */
export const q = <T = Row>(text: string, params: unknown[] = []) => db()(text, params) as Promise<T[]>;
export const J = (x: unknown) => JSON.stringify(x);
