import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const res = await pool.query(`
      SELECT
        NOW() AS server_time,
        (SELECT COUNT(*) FROM machines) AS machines_count,
        (SELECT COUNT(*) FROM documents) AS documents_count
    `);

    const row = res.rows[0];
    return NextResponse.json({
      ok: true,
      status: 'alive',
      database: 'connected',
      serverTime: row.server_time,
      machinesCount: Number(row.machines_count),
      documentsCount: Number(row.documents_count),
    });
  } catch (error: any) {
    console.error('Supabase keepalive ping failed:', error?.message || error);
    return NextResponse.json(
      {
        ok: false,
        status: 'paused_or_unreachable',
        error: error?.message || 'Database connection failed',
      },
      { status: 503 }
    );
  }
}
