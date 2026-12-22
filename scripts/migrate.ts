/**
 * Applies all SQL migrations in ./migrations to the database configured by the environment.
 * Uses DATABASE_URL (PostgreSQL) when set, otherwise the embedded PGlite database in .data/pgdata.
 *
 * Usage: npm run db:migrate
 */
import fs from 'node:fs';
import path from 'node:path';

async function main(): Promise<void> {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    try {
      (process as unknown as { loadEnvFile?: (p: string) => void }).loadEnvFile?.(envPath);
    } catch {
      // Ignore a malformed .env here; variables already in the environment still work.
    }
  }

  const db = await import('../src/server/db');
  await db.migrate();
  const dialect = await db.dialect();
  const rows = await db.query<{ name: string; applied_at: string }>(`SELECT name, applied_at FROM schema_migrations ORDER BY name`);

  console.log(
    `AVEL BRAIN database is up to date (${dialect === 'pg' ? 'PostgreSQL via DATABASE_URL' : 'embedded Postgres in .data/pgdata'}).`
  );
  for (const r of rows) console.log(`  applied: ${r.name}`);

  const uploads = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  console.log(`Upload directory ready: ${uploads}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Database migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
