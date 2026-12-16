import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { getDailyProductionMonthData, computeLiveStockSnapshot } from '@/lib/stock-engine';

export const dynamic = 'force-dynamic';

function intVal(v: any): number {
  const x = parseInt(String(v ?? '0'), 10);
  return isNaN(x) || x < 0 ? 0 : x;
}

function numVal(v: any): number {
  const x = parseFloat(String(v ?? '0'));
  return isNaN(x) || x < 0 ? 0 : x;
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function GET(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const url = new URL(req.url);
    const month = url.searchParams.get('month') || undefined;
    const [prodData, stockSnap] = await Promise.all([
      getDailyProductionMonthData(month),
      computeLiveStockSnapshot(),
    ]);

    return NextResponse.json({
      ok: true,
      ...prodData,
      liveWip: stockSnap.inHouseWipPipeline,
      rawSteelAvailableMT: stockSnap.rawSteelSummary.combinedCuttingAndRawStockMT,
      pendingAtVendorsPcs: stockSnap.vendorSummary.totalPendingWedgesAtVendors,
    });
  } catch (err: any) {
    console.error('GET /api/daily-production error:', err);
    return NextResponse.json({ error: err.message || 'Failed to load daily production' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const productionDate = String(body.production_date || body.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate)) {
      return NextResponse.json({ error: 'Valid production_date (YYYY-MM-DD) is required.' }, { status: 400 });
    }

    const monthKey = productionDate.slice(0, 7);
    const dtObj = new Date(`${productionDate}T00:00:00Z`);
    const dayOfWeek = DOW[dtObj.getUTCDay()] || 'Mon';
    const isHoliday = Boolean(body.is_holiday);
    const shiftsCount = isHoliday ? 0 : numVal(body.shifts_count ?? 2);

    const cncDay = intVal(body.cnc_day);
    const cncNight = intVal(body.cnc_night);
    const cncRej = intVal(body.cnc_rej);
    const tap1Day = intVal(body.tap1_day);
    const tap1Night = intVal(body.tap1_night);
    const tap1Rej = intVal(body.tap1_rej);
    const tap2Day = intVal(body.tap2_day);
    const tap2Night = intVal(body.tap2_night);
    const tap2Rej = intVal(body.tap2_rej);
    const tap3Day = intVal(body.tap3_day);
    const tap3Night = intVal(body.tap3_night);
    const tap3Rej = intVal(body.tap3_rej);
    const slit1Day = intVal(body.slit1_day);
    const slit1Night = intVal(body.slit1_night);
    const slit1Rej = intVal(body.slit1_rej);
    const slit2Day = intVal(body.slit2_day);
    const slit2Night = intVal(body.slit2_night);
    const slit2Rej = intVal(body.slit2_rej);
    const slit3Day = intVal(body.slit3_day);
    const slit3Night = intVal(body.slit3_night);
    const slit3Rej = intVal(body.slit3_rej);
    const springDay = intVal(body.spring_day);
    const springNight = intVal(body.spring_night);
    const chamferQty = intVal(body.chamfer_qty);
    const regrindSlitCutters = intVal(body.regrind_slit_cutters);
    const regrindTaps = intVal(body.regrind_taps);
    const htSentQty = intVal(body.ht_sent_qty);
    const htReceivedQty = intVal(body.ht_received_qty);
    const storeDispatchedQty = intVal(body.store_dispatched_qty);
    const operatorNotes = String(body.operator_notes || '').trim();
    const downtimeNotes = String(body.downtime_notes || '').trim();

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Upsert daily_machine_production (single source of truth for day-in/day-out production)
      await client.query(
        `
        INSERT INTO daily_machine_production (
          production_date, month_key, day_of_week, shifts_count, is_holiday,
          cnc_day, cnc_night, cnc_rej,
          tap1_day, tap1_night, tap1_rej,
          tap2_day, tap2_night, tap2_rej,
          tap3_day, tap3_night, tap3_rej,
          slit1_day, slit1_night, slit1_rej,
          slit2_day, slit2_night, slit2_rej,
          slit3_day, slit3_night, slit3_rej,
          spring_day, spring_night, chamfer_qty,
          regrind_slit_cutters, regrind_taps,
          ht_sent_qty, ht_received_qty, store_dispatched_qty,
          operator_notes, downtime_notes, source, entered_by, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8,
          $9, $10, $11,
          $12, $13, $14,
          $15, $16, $17,
          $18, $19, $20,
          $21, $22, $23,
          $24, $25, $26,
          $27, $28, $29,
          $30, $31,
          $32, $33, $34,
          $35, $36, 'LIVE_SHOPFLOOR_ENTRY', $37, NOW()
        )
        ON CONFLICT (production_date) DO UPDATE SET
          day_of_week = EXCLUDED.day_of_week,
          shifts_count = EXCLUDED.shifts_count,
          is_holiday = EXCLUDED.is_holiday,
          cnc_day = EXCLUDED.cnc_day,
          cnc_night = EXCLUDED.cnc_night,
          cnc_rej = EXCLUDED.cnc_rej,
          tap1_day = EXCLUDED.tap1_day,
          tap1_night = EXCLUDED.tap1_night,
          tap1_rej = EXCLUDED.tap1_rej,
          tap2_day = EXCLUDED.tap2_day,
          tap2_night = EXCLUDED.tap2_night,
          tap2_rej = EXCLUDED.tap2_rej,
          tap3_day = EXCLUDED.tap3_day,
          tap3_night = EXCLUDED.tap3_night,
          tap3_rej = EXCLUDED.tap3_rej,
          slit1_day = EXCLUDED.slit1_day,
          slit1_night = EXCLUDED.slit1_night,
          slit1_rej = EXCLUDED.slit1_rej,
          slit2_day = EXCLUDED.slit2_day,
          slit2_night = EXCLUDED.slit2_night,
          slit2_rej = EXCLUDED.slit2_rej,
          slit3_day = EXCLUDED.slit3_day,
          slit3_night = EXCLUDED.slit3_night,
          slit3_rej = EXCLUDED.slit3_rej,
          spring_day = EXCLUDED.spring_day,
          spring_night = EXCLUDED.spring_night,
          chamfer_qty = EXCLUDED.chamfer_qty,
          regrind_slit_cutters = EXCLUDED.regrind_slit_cutters,
          regrind_taps = EXCLUDED.regrind_taps,
          ht_sent_qty = EXCLUDED.ht_sent_qty,
          ht_received_qty = EXCLUDED.ht_received_qty,
          store_dispatched_qty = EXCLUDED.store_dispatched_qty,
          operator_notes = EXCLUDED.operator_notes,
          downtime_notes = EXCLUDED.downtime_notes,
          source = 'LIVE_SHOPFLOOR_ENTRY',
          entered_by = EXCLUDED.entered_by,
          updated_at = NOW()
        `,
        [
          productionDate, monthKey, dayOfWeek, shiftsCount, isHoliday,
          cncDay, cncNight, cncRej,
          tap1Day, tap1Night, tap1Rej,
          tap2Day, tap2Night, tap2Rej,
          tap3Day, tap3Night, tap3Rej,
          slit1Day, slit1Night, slit1Rej,
          slit2Day, slit2Night, slit2Rej,
          slit3Day, slit3Night, slit3Rej,
          springDay, springNight, chamferQty,
          regrindSlitCutters, regrindTaps,
          htSentQty, htReceivedQty, storeDispatchedQty,
          operatorNotes, downtimeNotes, user.id,
        ]
      );

      // 2. Auto-sync non-locked monthly_production_reconciliation for that month so the whole ERP stays synchronized!
      await client.query(
        `
        WITH agg AS (
          SELECT
            COALESCE(SUM(cnc_day + cnc_night), 0)::int AS cnc_ok,
            COALESCE(SUM(cnc_rej), 0)::int AS cnc_rej,
            COALESCE(SUM(tap1_day + tap1_night), 0)::int AS tap1_ok,
            COALESCE(SUM(tap1_rej), 0)::int AS tap1_rej,
            COALESCE(SUM(tap2_day + tap2_night), 0)::int AS tap2_ok,
            COALESCE(SUM(tap2_rej), 0)::int AS tap2_rej,
            COALESCE(SUM(tap3_day + tap3_night), 0)::int AS tap3_ok,
            COALESCE(SUM(tap3_rej), 0)::int AS tap3_rej,
            COALESCE(SUM(slit1_day + slit1_night), 0)::int AS slit1_ok,
            COALESCE(SUM(slit2_day + slit2_night), 0)::int AS slit2_ok,
            COALESCE(SUM(slit3_day + slit3_night), 0)::int AS slit3_ok,
            COALESCE(SUM(spring_day + spring_night), 0)::int AS spring_ok,
            COALESCE(SUM(ht_sent_qty), 0)::int AS ht_sent,
            COALESCE(SUM(ht_received_qty), 0)::int AS ht_rec,
            COALESCE(SUM(store_dispatched_qty), 0)::int AS store_sent
          FROM daily_machine_production
          WHERE month_key = $1
        )
        INSERT INTO monthly_production_reconciliation (
          month_key,
          official_cnc_ok, official_cnc_rej,
          official_tap1_ok, official_tap1_rej,
          official_tap2_ok, official_tap2_rej,
          official_tap3_ok, official_tap3_rej,
          official_slit1_ok, official_slit2_ok, official_slit3_ok,
          official_overall_slitting, official_spring_ok,
          cnc_input_ucon, cnc_input_total,
          ht_done_qty, ready_to_heat_qty, ht_not_received_qty,
          sent_to_store_qty, ready_to_site_qty,
          is_locked_audited, updated_at
        )
        SELECT
          $1,
          cnc_ok, cnc_rej,
          tap1_ok, tap1_rej,
          tap2_ok, tap2_rej,
          tap3_ok, tap3_rej,
          slit1_ok, slit2_ok, slit3_ok,
          (slit1_ok + slit2_ok + slit3_ok), spring_ok,
          cnc_ok, cnc_ok,
          ht_rec, GREATEST(0, (slit1_ok + slit2_ok + slit3_ok) - ht_sent), GREATEST(0, ht_sent - ht_rec),
          store_sent, GREATEST(0, ht_rec - store_sent),
          FALSE, NOW()
        FROM agg
        ON CONFLICT (month_key) DO UPDATE SET
          official_cnc_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_cnc_ok ELSE EXCLUDED.official_cnc_ok END,
          official_cnc_rej = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_cnc_rej ELSE EXCLUDED.official_cnc_rej END,
          official_tap1_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_tap1_ok ELSE EXCLUDED.official_tap1_ok END,
          official_tap1_rej = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_tap1_rej ELSE EXCLUDED.official_tap1_rej END,
          official_tap2_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_tap2_ok ELSE EXCLUDED.official_tap2_ok END,
          official_tap2_rej = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_tap2_rej ELSE EXCLUDED.official_tap2_rej END,
          official_tap3_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_tap3_ok ELSE EXCLUDED.official_tap3_ok END,
          official_tap3_rej = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_tap3_rej ELSE EXCLUDED.official_tap3_rej END,
          official_slit1_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_slit1_ok ELSE EXCLUDED.official_slit1_ok END,
          official_slit2_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_slit2_ok ELSE EXCLUDED.official_slit2_ok END,
          official_slit3_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_slit3_ok ELSE EXCLUDED.official_slit3_ok END,
          official_overall_slitting = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_overall_slitting ELSE EXCLUDED.official_overall_slitting END,
          official_spring_ok = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.official_spring_ok ELSE EXCLUDED.official_spring_ok END,
          ht_done_qty = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.ht_done_qty ELSE EXCLUDED.ht_done_qty END,
          ready_to_heat_qty = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.ready_to_heat_qty ELSE EXCLUDED.ready_to_heat_qty END,
          ht_not_received_qty = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.ht_not_received_qty ELSE EXCLUDED.ht_not_received_qty END,
          sent_to_store_qty = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.sent_to_store_qty ELSE EXCLUDED.sent_to_store_qty END,
          ready_to_site_qty = CASE WHEN monthly_production_reconciliation.is_locked_audited THEN monthly_production_reconciliation.ready_to_site_qty ELSE EXCLUDED.ready_to_site_qty END,
          updated_at = NOW()
        `,
        [monthKey]
      );

      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    const [prodData, stockSnap] = await Promise.all([
      getDailyProductionMonthData(monthKey),
      computeLiveStockSnapshot(),
    ]);

    return NextResponse.json({
      ok: true,
      message: `Saved daily production for ${productionDate} & auto-synced WIP, Stock, Costing, and MD AI.`,
      ...prodData,
      liveWip: stockSnap.inHouseWipPipeline,
    });
  } catch (err: any) {
    console.error('POST /api/daily-production error:', err);
    return NextResponse.json({ error: err.message || 'Failed to save daily production' }, { status: 500 });
  }
}
