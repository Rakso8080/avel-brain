import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './config';

export type Row = Record<string, any>;
export interface QueryResult<T = Row> {
  rows: T[];
  rowCount: number;
}
export interface Db {
  readonly dialect: 'pg' | 'pglite';
  query<T = Row>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  /** Run one or more SQL statements without parameters (used for migrations). */
  exec(sql: string): Promise<void>;
}

interface Driver {
  db: Db;
  tx<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const g = globalThis as unknown as {
  __avelDriver?: Promise<Driver>;
  __avelMigrated?: Promise<void>;
};

function wrapPg(pool: import('pg').Pool): Db {
  return {
    dialect: 'pg',
    async query<T = Row>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pool.query(sql, params as any[]);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
  };
}

async function createDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: url, max: 8, idleTimeoutMillis: 30_000 });
    const db = wrapPg(pool);
    return {
      db,
      async tx<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        const tx: Db = {
          dialect: 'pg',
          async query<R = Row>(sql: string, params: unknown[] = []) {
            const res = await client.query(sql, params as any[]);
            return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
          },
          async exec(sql: string) {
            await client.query(sql);
          },
        };
        try {
          await client.query('BEGIN');
          const out = await fn(tx);
          await client.query('COMMIT');
          return out;
        } catch (err) {
          try {
            await client.query('ROLLBACK');
          } catch {
            /* ignore rollback failure */
          }
          throw err;
        } finally {
          client.release();
        }
      },
      async close() {
        await pool.end();
      },
    };
  }

  // Embedded PostgreSQL (PGlite) for zero-config local installations.
  const dir = path.join(dataDir(), 'pgdata');
  fs.mkdirSync(dir, { recursive: true });
  const { PGlite } = await import('@electric-sql/pglite');
  const { vector } = await import('@electric-sql/pglite-pgvector');
  const pg = new PGlite({ dataDir: dir, extensions: { vector } });
  await pg.waitReady;
  const db: Db = {
    dialect: 'pglite',
    async query<T = Row>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pg.query<T>(sql, params as any[]);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pg.exec(sql);
    },
  };
  return {
    db,
    async tx<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
      const out = await pg.transaction(async (t) => {
        const tx: Db = {
          dialect: 'pglite',
          async query<R = Row>(sql: string, params: unknown[] = []) {
            const res = await t.query<R>(sql, params as any[]);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
          async exec(sql: string) {
            await t.exec(sql);
          },
        };
        return fn(tx);
      });
      return out as T;
    },
    async close() {
      await pg.close();
    },
  };
}

function getDriver(): Promise<Driver> {
  if (!g.__avelDriver) {
    g.__avelDriver = createDriver().catch((err) => {
      g.__avelDriver = undefined;
      throw err;
    });
  }
  return g.__avelDriver;
}

async function runMigrations(db: Db): Promise<void> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const dir = path.join(process.cwd(), 'migrations');
  if (!fs.existsSync(dir)) return;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    const { rows } = await db.query(`SELECT 1 FROM schema_migrations WHERE name = $1`, [file]);
    if (rows.length > 0) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await db.exec(sql);
    await db.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
  }
}

export async function migrate(): Promise<void> {
  if (!g.__avelMigrated) {
    g.__avelMigrated = (async () => {
      const driver = await getDriver();
      await runMigrations(driver.db);
    })().catch((err) => {
      g.__avelMigrated = undefined;
      throw err;
    });
  }
  return g.__avelMigrated;
}

/** Get the database handle. Runs pending migrations once per process. */
export async function db(): Promise<Db> {
  await migrate();
  const driver = await getDriver();
  return driver.db;
}

/** Run a callback inside a database transaction. */
export async function tx<T>(fn: (t: Db) => Promise<T>): Promise<T> {
  await migrate();
  const driver = await getDriver();
  return driver.tx(fn);
}

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const d = await db();
  const res = await d.query<T>(sql, params);
  return res.rows;
}

export async function queryOne<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

export async function dialect(): Promise<'pg' | 'pglite'> {
  await migrate();
  return (await getDriver()).db.dialect;
}

export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string } | null;
  return !!e && e.code === '23505';
}
