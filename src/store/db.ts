import "server-only";
import { io } from "next/cache";

/**
 * One small door to Postgres. With DATABASE_URL set (Neon, on Vercel) it uses that. Without
 * it, a Postgres that runs inside Node keeps its files in .data, so the app starts on any
 * laptop with nothing to install.
 */
export interface Db {
  query<Row>(sql: string, params?: unknown[]): Promise<Row[]>;
}

/**
 * Postgres refuses a NUL and half an emoji. Text pasted from a PDF can hold the first, and
 * text that was cut to length the second. Neither is worth losing a run over.
 */
function storable(value: unknown): unknown {
  return typeof value === "string"
    ? value.replaceAll("\0", "").toWellFormed()
    : value;
}

/** For the jsonb columns. */
export function toJson(value: unknown): string {
  return JSON.stringify(value, (_, inner) => storable(inner));
}

const SCHEMA = `
-- Two servers may start at the same moment. The second one waits here for the first.
select pg_advisory_xact_lock(7203);

create table if not exists workspace (
  id text primary key,
  -- The json null until somebody edits it. Until then, the playbook in the code counts.
  playbook jsonb not null,
  created_at timestamptz not null default now()
);
-- Every desk used to get a copy. This takes back the ones that nobody has edited.
update workspace set playbook = 'null'
 where md5(playbook::text) = '1b32461d6fc11848d535ed9609d33b4e';

create table if not exists contact (
  id text primary key,
  workspace_id text not null references workspace(id) on delete cascade,
  name text not null,
  company text not null,
  email text,
  standing text not null,
  owner text,
  last_touch text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists contact_by_workspace on contact (workspace_id);

create table if not exists run (
  id text primary key,
  workspace_id text not null references workspace(id) on delete cascade,
  status text not null,
  prospect jsonb not null,
  state jsonb not null,
  headline text,
  opening text,
  approved_as_written boolean,
  cost_usd double precision not null default 0,
  worked_ms integer not null default 0,
  attempt integer not null default 0,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists run_by_workspace on run (workspace_id, created_at desc);

create table if not exists event (
  run_id text not null references run(id) on delete cascade,
  seq integer not null,
  at timestamptz not null,
  step text not null,
  body jsonb not null,
  primary key (run_id, seq)
);

-- What the runs of each day have cost. The first start counts the runs that are there.
create table if not exists day_cost as
  select to_char(created_at at time zone 'utc', 'YYYY-MM-DD') as day, sum(cost_usd) as usd
    from run group by 1;
create unique index if not exists day_cost_by_day on day_cost (day);
`;

const shared = globalThis as typeof globalThis & { goodReasonDb?: Promise<Db> };

export async function db(): Promise<Db> {
  // Tells Next.js that nothing from here on can be prepared before somebody asks.
  await io();
  shared.goodReasonDb ??= connect().catch((error) => {
    shared.goodReasonDb = undefined;
    throw error;
  });
  return shared.goodReasonDb;
}

/** On Vercel nothing on disk survives, so there a real database has to be connected. */
export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL || !process.env.VERCEL);
}

async function connect(): Promise<Db> {
  if (!hasDatabase()) throw new Error("DATABASE_URL is not set");
  const url = process.env.DATABASE_URL;
  return url ? connectToServer(url) : openLocal();
}

async function connectToServer(url: string): Promise<Db> {
  const [{ Pool }, { attachDatabasePool }] = await Promise.all([
    import("pg"),
    import("@vercel/functions"),
  ]);
  const pool = new Pool({
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 5_000,
  });
  // Vercel freezes a server when nobody needs it. This closes idle connections before that,
  // so the next request doesn't wake up holding a dead one.
  attachDatabasePool(pool);
  pool.on("error", (error) =>
    console.error("Database connection", error.message),
  );
  await pool.query(SCHEMA);
  return {
    query: async <Row>(sql: string, params: unknown[] = []) =>
      (await pool.query(sql, params.map(storable))).rows as Row[],
  };
}

async function openLocal(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdir } = await import("node:fs/promises");
  const dir = process.env.LOCAL_DATABASE_DIR || ".data/postgres";
  if (!dir.startsWith("memory://")) await mkdir(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  await lite.exec(SCHEMA);
  return {
    query: async <Row>(sql: string, params: unknown[] = []) =>
      (await lite.query<Row>(sql, params.map(storable))).rows,
  };
}
