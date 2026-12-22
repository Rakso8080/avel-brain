import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { workerEnabled } from '@/server/config';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const d = await db();
    await d.query('SELECT 1');
    return NextResponse.json({
      status: 'ok',
      db: d.dialect === 'pg' ? 'postgresql' : 'embedded-postgres',
      worker: workerEnabled(),
      version: '1.0.0',
      time: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'error', error: err instanceof Error ? err.message.slice(0, 200) : 'Database unavailable' },
      { status: 503 }
    );
  }
}
