import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { computeLiveStockSnapshot } from '@/lib/stock-engine';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const snapshot = await computeLiveStockSnapshot();
    return NextResponse.json({ ok: true, ...snapshot });
  } catch (err: any) {
    console.error('GET /api/stock-balance error:', err);
    return NextResponse.json({ error: err.message || 'Failed to compute stock balance' }, { status: 500 });
  }
}
