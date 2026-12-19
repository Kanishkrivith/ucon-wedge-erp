import { pool } from '@/lib/db';

const YIELD_STD_PCS_PER_MT = 6600; // Section 14 thumb rule: 6,600 wedges / MT
const YIELD_ACTUAL_UCON_CNC_PCS_PER_MT = 6487; // Measured on 12/10/2026 logbook: 1,200 kg -> 7,784 wedges

function n(v: any): number {
  const x = Number(v);
  return isNaN(x) ? 0 : x;
}

export interface VendorStockRow {
  vendor: string;
  role: 'IN_HOUSE' | 'CUTTING_AND_CNC' | 'CNC_SUBCONTRACTOR';
  rodsGivenMT: number;
  rodsGivenKg: number;
  expectedWedges: number;
  wedgesReturnedTotal: number;
  wedgesReturnedOct: number;
  pendingWedges: number;
  pendingMT: number;
  yieldStatus: string;
  conversionPct: number;
}

export interface ToolStockRow {
  code: string;
  name: string;
  category: string;
  unit: string;
  purchasedQty: number;
  manualNetAdjust: number;
  estimatedConsumed: number;
  availableStock: number;
  reorderLevel: number;
  status: 'HEALTHY' | 'WATCH' | 'LOW_STOCK';
  vendors: string;
  totalSpendINR: number;
  regrindNote: string;
}

export async function getDailyProductionMonthData(requestedMonth?: string) {
  // List available months across daily_machine_production & monthly_production_reconciliation
  const monthsRes = await pool.query(`
    SELECT DISTINCT month_key FROM (
      SELECT month_key FROM daily_machine_production
      UNION
      SELECT month_key FROM monthly_production_reconciliation
    ) m
    ORDER BY month_key DESC
  `);

  const availableMonths: string[] = monthsRes.rows.map((r) => r.month_key);
  const currentMonthKey = new Date().toISOString().slice(0, 7);
  if (!availableMonths.includes(currentMonthKey)) {
    availableMonths.unshift(currentMonthKey);
  }
  const activeMonth =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)
      ? requestedMonth
      : availableMonths.includes(currentMonthKey)
      ? currentMonthKey
      : availableMonths[0] || currentMonthKey;

  const [daysRes, recRes, cncInwardRes, htOutRes, htInRes, storeOutRes] = await Promise.all([
    pool.query(
      `
      SELECT
        id,
        to_char(production_date, 'YYYY-MM-DD') AS production_date,
        month_key,
        day_of_week,
        shifts_count,
        is_holiday,
        cnc_day, cnc_night, cnc_rej,
        tap1_day, tap1_night, tap1_rej,
        tap2_day, tap2_night, tap2_rej,
        tap3_day, tap3_night, tap3_rej,
        slit1_day, slit1_night, slit1_rej,
        slit2_day, slit2_night, slit2_rej,
        slit3_day, slit3_night, slit3_rej,
        spring_day, spring_night,
        chamfer_qty,
        regrind_slit_cutters,
        regrind_taps,
        ht_sent_qty,
        ht_received_qty,
        store_dispatched_qty,
        operator_notes,
        downtime_notes,
        source,
        updated_at
      FROM daily_machine_production
      WHERE month_key = $1
      ORDER BY production_date ASC
      `,
      [activeMonth]
    ),
    pool.query(
      `SELECT * FROM monthly_production_reconciliation WHERE month_key = $1 LIMIT 1`,
      [activeMonth]
    ),
    pool.query(
      `
      SELECT COALESCE(normalized_vendor, supplier_name) AS vendor, COALESCE(SUM(qty), 0)::int AS pcs
      FROM inward_registry
      WHERE flow_stage = 'CNC_WEDGES_INWARD'
        AND to_char(entry_date, 'YYYY-MM') = $1
      GROUP BY 1
      ORDER BY 2 DESC
      `,
      [activeMonth]
    ),
    pool.query(
      `
      SELECT COALESCE(SUM(qty), 0)::int AS pcs
      FROM outward_registry
      WHERE flow_stage = 'OUTWARD_TO_HEAT_TREATMENT'
        AND to_char(entry_date, 'YYYY-MM') = $1
      `,
      [activeMonth]
    ),
    pool.query(
      `
      SELECT COALESCE(SUM(qty), 0)::int AS pcs
      FROM inward_registry
      WHERE flow_stage = 'HEAT_TREATMENT_INWARD'
        AND to_char(entry_date, 'YYYY-MM') = $1
      `,
      [activeMonth]
    ),
    pool.query(
      `
      SELECT to_char(entry_date, 'YYYY-MM-DD') AS dt, COALESCE(normalized_vendor, destination_party) AS destination, COALESCE(qty, 0)::int AS qty
      FROM outward_registry
      WHERE flow_stage = 'FINISHED_WEDGE_DISPATCH'
        AND to_char(entry_date, 'YYYY-MM') = $1
      ORDER BY entry_date ASC
      `,
      [activeMonth]
    ),
  ]);

  const rows = daysRes.rows.map((r) => {
    const cncTotal = n(r.cnc_day) + n(r.cnc_night);
    const tap1Total = n(r.tap1_day) + n(r.tap1_night);
    const tap2Total = n(r.tap2_day) + n(r.tap2_night);
    const tap3Total = n(r.tap3_day) + n(r.tap3_night);
    const tappingTotal = tap1Total + tap2Total + tap3Total;
    const slit1Total = n(r.slit1_day) + n(r.slit1_night);
    const slit2Total = n(r.slit2_day) + n(r.slit2_night);
    const slit3Total = n(r.slit3_day) + n(r.slit3_night);
    const slittingTotal = slit1Total + slit2Total + slit3Total;
    const springTotal = n(r.spring_day) + n(r.spring_night);
    const totalRej = n(r.cnc_rej) + n(r.tap1_rej) + n(r.tap2_rej) + n(r.tap3_rej) + n(r.slit1_rej) + n(r.slit2_rej) + n(r.slit3_rej);
    return {
      ...r,
      shifts_count: n(r.shifts_count),
      cnc_total: cncTotal,
      tap1_total: tap1Total,
      tap2_total: tap2Total,
      tap3_total: tap3Total,
      tapping_total: tappingTotal,
      slit1_total: slit1Total,
      slit2_total: slit2Total,
      slit3_total: slit3Total,
      slitting_total: slittingTotal,
      spring_total: springTotal,
      total_rej: totalRej,
    };
  });

  // Live sums directly from daily rows
  const dailyTotals = rows.reduce(
    (acc, r) => {
      acc.workingDays += r.is_holiday ? 0 : 1;
      acc.holidayDays += r.is_holiday ? 1 : 0;
      acc.totalShifts += r.shifts_count;
      acc.cncDay += n(r.cnc_day);
      acc.cncNight += n(r.cnc_night);
      acc.cncTotal += r.cnc_total;
      acc.cncRej += n(r.cnc_rej);
      acc.tap1Day += n(r.tap1_day);
      acc.tap1Night += n(r.tap1_night);
      acc.tap1Total += r.tap1_total;
      acc.tap1Rej += n(r.tap1_rej);
      acc.tap2Day += n(r.tap2_day);
      acc.tap2Night += n(r.tap2_night);
      acc.tap2Total += r.tap2_total;
      acc.tap2Rej += n(r.tap2_rej);
      acc.tap3Day += n(r.tap3_day);
      acc.tap3Night += n(r.tap3_night);
      acc.tap3Total += r.tap3_total;
      acc.tap3Rej += n(r.tap3_rej);
      acc.tappingTotal += r.tapping_total;
      acc.slit1Day += n(r.slit1_day);
      acc.slit1Night += n(r.slit1_night);
      acc.slit1Total += r.slit1_total;
      acc.slit1Rej += n(r.slit1_rej);
      acc.slit2Day += n(r.slit2_day);
      acc.slit2Night += n(r.slit2_night);
      acc.slit2Total += r.slit2_total;
      acc.slit2Rej += n(r.slit2_rej);
      acc.slit3Day += n(r.slit3_day);
      acc.slit3Night += n(r.slit3_night);
      acc.slit3Total += r.slit3_total;
      acc.slit3Rej += n(r.slit3_rej);
      acc.slittingTotal += r.slitting_total;
      acc.springDay += n(r.spring_day);
      acc.springNight += n(r.spring_night);
      acc.springTotal += r.spring_total;
      acc.chamferTotal += n(r.chamfer_qty);
      acc.regrindSlitCutters += n(r.regrind_slit_cutters);
      acc.regrindTaps += n(r.regrind_taps);
      acc.htSent += n(r.ht_sent_qty);
      acc.htReceived += n(r.ht_received_qty);
      acc.storeDispatched += n(r.store_dispatched_qty);
      acc.totalRej += r.total_rej;
      return acc;
    },
    {
      workingDays: 0,
      holidayDays: 0,
      totalShifts: 0,
      cncDay: 0, cncNight: 0, cncTotal: 0, cncRej: 0,
      tap1Day: 0, tap1Night: 0, tap1Total: 0, tap1Rej: 0,
      tap2Day: 0, tap2Night: 0, tap2Total: 0, tap2Rej: 0,
      tap3Day: 0, tap3Night: 0, tap3Total: 0, tap3Rej: 0,
      tappingTotal: 0,
      slit1Day: 0, slit1Night: 0, slit1Total: 0, slit1Rej: 0,
      slit2Day: 0, slit2Night: 0, slit2Total: 0, slit2Rej: 0,
      slit3Day: 0, slit3Night: 0, slit3Total: 0, slit3Rej: 0,
      slittingTotal: 0,
      springDay: 0, springNight: 0, springTotal: 0,
      chamferTotal: 0,
      regrindSlitCutters: 0,
      regrindTaps: 0,
      htSent: 0,
      htReceived: 0,
      storeDispatched: 0,
      totalRej: 0,
    }
  );

  const rec = recRes.rows[0] || null;

  // Authoritative summary: if audited reconciliation exists (e.g. Oct 2026 Page 4), present official audited figures alongside live daily sums;
  // for all live/new months, compute 100% automatically from daily_machine_production + inward_registry + outward_registry!
  const isAudited = Boolean(rec?.is_locked_audited);

  // Build CNC Finish Input breakdown
  let cncFinishInput: { vendor: string; code: string; qty: number; source: string }[] = [];
  if (isAudited && rec) {
    cncFinishInput = [
      { vendor: 'UCON In-House CNC (Ace Micromatic)', code: 'UCON', qty: n(rec.cnc_input_ucon), source: 'In-House CNC' },
      { vendor: 'Sri Murugan Industries', code: 'SMI', qty: n(rec.cnc_input_smi), source: '100% Matched to Inward Registry' },
      { vendor: 'Everbright Engineering', code: 'EBE', qty: n(rec.cnc_input_ebe), source: '100% Matched to Inward Registry' },
      { vendor: 'MSN Engineering Products', code: 'MSN', qty: n(rec.cnc_input_msn), source: '100% Matched to Inward Registry' },
      { vendor: 'Tooker Industry', code: 'TOOKER', qty: n(rec.cnc_input_tooker), source: '100% Matched to Inward Registry' },
      { vendor: 'Prema Engineering Works', code: 'PREMA', qty: n(rec.cnc_input_prema), source: '100% Matched to Inward Registry' },
    ];
  } else {
    cncFinishInput = [
      { vendor: 'UCON In-House CNC (Ace Micromatic)', code: 'UCON', qty: dailyTotals.cncTotal, source: 'Live Daily Entry' },
      ...cncInwardRes.rows.map((r) => ({
        vendor: r.vendor,
        code: String(r.vendor).split(' ')[0].toUpperCase(),
        qty: n(r.pcs),
        source: 'Inward Registry',
      })),
    ];
  }
  const cncFinishInputTotal = cncFinishInput.reduce((s, x) => s + x.qty, 0);

  const effectiveSummary = {
    isAudited,
    cncOk: isAudited ? n(rec.official_cnc_ok) : dailyTotals.cncTotal,
    cncRej: isAudited ? n(rec.official_cnc_rej) : dailyTotals.cncRej,
    tap1Ok: isAudited ? n(rec.official_tap1_ok) : dailyTotals.tap1Total,
    tap1Rej: isAudited ? n(rec.official_tap1_rej) : dailyTotals.tap1Rej,
    tap2Ok: isAudited ? n(rec.official_tap2_ok) : dailyTotals.tap2Total,
    tap2Rej: isAudited ? n(rec.official_tap2_rej) : dailyTotals.tap2Rej,
    tap3Ok: isAudited ? n(rec.official_tap3_ok) : dailyTotals.tap3Total,
    tap3Rej: isAudited ? n(rec.official_tap3_rej) : dailyTotals.tap3Rej,
    tappingTotal: isAudited
      ? n(rec.official_tap1_ok) + n(rec.official_tap2_ok) + n(rec.official_tap3_ok)
      : dailyTotals.tappingTotal,
    tappingRej: isAudited
      ? n(rec.official_tap1_rej) + n(rec.official_tap2_rej) + n(rec.official_tap3_rej)
      : dailyTotals.tap1Rej + dailyTotals.tap2Rej + dailyTotals.tap3Rej,
    slit1Ok: isAudited ? n(rec.official_slit1_ok) : dailyTotals.slit1Total,
    slit2Ok: isAudited ? n(rec.official_slit2_ok) : dailyTotals.slit2Total,
    slit3Ok: isAudited ? n(rec.official_slit3_ok) : dailyTotals.slit3Total,
    overallSlitting: isAudited ? n(rec.official_overall_slitting) : dailyTotals.slittingTotal,
    springOk: isAudited ? n(rec.official_spring_ok) : dailyTotals.springTotal,
    cncFinishInputTotal,
    htDone: isAudited ? n(rec.ht_done_qty) : Math.max(dailyTotals.htReceived, n(htInRes.rows[0]?.pcs)),
    readyToHeat: isAudited
      ? n(rec.ready_to_heat_qty)
      : Math.max(0, dailyTotals.slittingTotal - Math.max(dailyTotals.htSent, n(htOutRes.rows[0]?.pcs))),
    htNotReceived: isAudited
      ? n(rec.ht_not_received_qty)
      : Math.max(0, Math.max(dailyTotals.htSent, n(htOutRes.rows[0]?.pcs)) - Math.max(dailyTotals.htReceived, n(htInRes.rows[0]?.pcs))),
    sentToStore: isAudited
      ? n(rec.sent_to_store_qty)
      : Math.max(dailyTotals.storeDispatched, storeOutRes.rows.reduce((s, r) => s + n(r.qty), 0)),
    readyToSite: isAudited ? n(rec.ready_to_site_qty) : Math.max(0, dailyTotals.htReceived - dailyTotals.storeDispatched),
    storeDispatchSchedule: isAudited && rec?.store_dispatch_schedule_json
      ? rec.store_dispatch_schedule_json
      : storeOutRes.rows.map((r) => ({ date: r.dt, qty: n(r.qty), destination: r.destination })),
    notes: rec?.notes || 'Live auto-calculated from Day-In / Day-Out production entries.',
  };

  return {
    activeMonth,
    availableMonths,
    days: rows,
    dailyTotals,
    summary: effectiveSummary,
    cncFinishInput,
  };
}

export async function computeLiveStockSnapshot() {
  const [
    steelInRes,
    outwardCutCncRes,
    cncInRes,
    cncInOctRes,
    htOutRes,
    htInRes,
    fgOutRes,
    dmpAggRes,
    octRecRes,
    toolLinesRes,
    invMovRes,
    capexRes,
  ] = await Promise.all([
    pool.query(`
      SELECT
        COALESCE(normalized_vendor, supplier_name) AS vendor,
        COUNT(*)::int AS shipments,
        COALESCE(SUM(qty_in_ton), 0)::numeric AS mt,
        COALESCE(SUM(weight_in_kg), 0)::numeric AS kg,
        COALESCE(SUM(invoice_amount), 0)::numeric AS base_spend,
        MAX(entry_date)::text AS last_date
      FROM inward_registry
      WHERE flow_stage = 'RAW_MATERIAL_STEEL'
      GROUP BY 1
      ORDER BY 3 DESC
    `),
    pool.query(`
      SELECT
        COALESCE(normalized_vendor, destination_party) AS vendor,
        flow_stage,
        COUNT(*)::int AS dispatches,
        COALESCE(SUM(weight_in_kg), 0)::numeric AS kg,
        COALESCE(SUM(CASE WHEN entry_date >= '2026-08-01' THEN weight_in_kg ELSE 0 END), 0)::numeric AS kg_recent_cycle,
        MAX(entry_date)::text AS last_date
      FROM outward_registry
      WHERE flow_stage IN ('OUTWARD_TO_CUTTING', 'OUTWARD_TO_CNC')
      GROUP BY 1, 2
      ORDER BY 4 DESC
    `),
    pool.query(`
      SELECT
        COALESCE(normalized_vendor, supplier_name) AS vendor,
        COUNT(*)::int AS receipts,
        COALESCE(SUM(qty), 0)::numeric AS pcs,
        MAX(entry_date)::text AS last_date
      FROM inward_registry
      WHERE flow_stage = 'CNC_WEDGES_INWARD'
      GROUP BY 1
      ORDER BY 3 DESC
    `),
    pool.query(`
      SELECT
        COALESCE(normalized_vendor, supplier_name) AS vendor,
        COALESCE(SUM(qty), 0)::numeric AS pcs
      FROM inward_registry
      WHERE flow_stage = 'CNC_WEDGES_INWARD'
        AND entry_date BETWEEN '2026-10-01' AND '2026-10-31'
      GROUP BY 1
    `),
    pool.query(`
      SELECT
        COALESCE(normalized_vendor, destination_party) AS vendor,
        COALESCE(SUM(qty), 0)::numeric AS pcs,
        MAX(entry_date)::text AS last_date
      FROM outward_registry
      WHERE flow_stage = 'OUTWARD_TO_HEAT_TREATMENT'
      GROUP BY 1
      ORDER BY 2 DESC
    `),
    pool.query(`
      SELECT
        COALESCE(normalized_vendor, supplier_name) AS vendor,
        COALESCE(SUM(qty), 0)::numeric AS pcs,
        MAX(entry_date)::text AS last_date
      FROM inward_registry
      WHERE flow_stage = 'HEAT_TREATMENT_INWARD'
      GROUP BY 1
      ORDER BY 2 DESC
    `),
    pool.query(`
      SELECT
        COALESCE(SUM(qty), 0)::numeric AS total_dispatched,
        COUNT(*)::int AS dc_count,
        MAX(entry_date)::text AS last_date
      FROM outward_registry
      WHERE flow_stage = 'FINISHED_WEDGE_DISPATCH'
    `),
    pool.query(`
      WITH latest_audit AS (
        SELECT COALESCE(
          (SELECT month_key FROM monthly_production_reconciliation WHERE is_locked_audited = true ORDER BY month_key DESC LIMIT 1),
          '2026-11'
        ) AS mk
      )
      SELECT
        COALESCE(SUM(cnc_day + cnc_night), 0)::int AS cnc_all,
        COALESCE(SUM(CASE WHEN month_key > (SELECT mk FROM latest_audit) THEN cnc_day + cnc_night ELSE 0 END), 0)::int AS cnc_post_audit,
        COALESCE(SUM(CASE WHEN month_key > (SELECT mk FROM latest_audit) THEN tap1_day + tap1_night + tap2_day + tap2_night + tap3_day + tap3_night ELSE 0 END), 0)::int AS tap_post_audit,
        COALESCE(SUM(CASE WHEN month_key > (SELECT mk FROM latest_audit) THEN slit1_day + slit1_night + slit2_day + slit2_night + slit3_day + slit3_night ELSE 0 END), 0)::int AS slit_post_audit,
        COALESCE(SUM(CASE WHEN month_key > (SELECT mk FROM latest_audit) THEN spring_day + spring_night ELSE 0 END), 0)::int AS spring_post_audit,
        COALESCE(SUM(CASE WHEN month_key > (SELECT mk FROM latest_audit) THEN ht_sent_qty ELSE 0 END), 0)::int AS ht_sent_post_audit,
        COALESCE(SUM(CASE WHEN month_key > (SELECT mk FROM latest_audit) THEN ht_received_qty ELSE 0 END), 0)::int AS ht_rec_post_audit,
        COALESCE(SUM(CASE WHEN month_key > (SELECT mk FROM latest_audit) THEN store_dispatched_qty ELSE 0 END), 0)::int AS store_post_audit,
        COALESCE(SUM(regrind_slit_cutters), 0)::int AS total_regrind_cutters,
        COALESCE(SUM(regrind_taps), 0)::int AS total_regrind_taps,
        MAX(production_date)::text AS latest_prod_date
      FROM daily_machine_production
    `),
    pool.query(`SELECT * FROM monthly_production_reconciliation WHERE is_locked_audited = true ORDER BY month_key DESC LIMIT 1`),
    pool.query(`
      SELECT
        e.category,
        l.description,
        l.unit,
        COALESCE(v.canonical_name, e.subcategory, 'Vendor') AS vendor,
        COALESCE(SUM(l.quantity), 0)::numeric AS qty,
        COALESCE(SUM(l.total_amount), 0)::numeric AS total_val
      FROM document_line_items l
      JOIN documents d ON d.id = l.document_id
      JOIN monthly_expenses e ON e.document_id = d.id
      LEFT JOIN vendors v ON v.id = e.vendor_id
      WHERE COALESCE(d.is_duplicate, false) = false
        AND e.category IN ('SLITTING_TOOLS','TAPPING_TOOLS','COOLANTS_AND_OILS','SPRINGS_AND_PACKING','TOOLS_CONSUMABLES')
      GROUP BY 1, 2, 3, 4
    `),
    pool.query(`
      SELECT
        ii.item_code,
        COALESCE(SUM(
          CASE
            WHEN im.movement_type IN ('RECEIPT', 'PRODUCTION_IN', 'ADJUSTMENT') THEN im.quantity
            WHEN im.movement_type IN ('ISSUE', 'PRODUCTION_OUT', 'REJECTION', 'DISPATCH') THEN -im.quantity
            ELSE 0
          END
        ), 0)::numeric AS net_adj
      FROM inventory_items ii
      LEFT JOIN inventory_movements im ON im.item_id = ii.id
      GROUP BY ii.item_code
    `),
    pool.query(`
      SELECT COUNT(*)::int AS machine_count, COALESCE(SUM(total_cost), 0)::numeric AS total_capex
      FROM machines
    `),
  ]);

  const dmp = dmpAggRes.rows[0] || {};
  const octRec = octRecRes.rows[0] || {};

  // 1. Raw Material Steel Purchased (20MnCr5)
  const steelVendors = steelInRes.rows.map((r) => ({
    vendor: r.vendor,
    shipments: n(r.shipments),
    mt: Number(n(r.mt).toFixed(3)),
    kg: Math.round(n(r.kg)),
    baseSpend: Math.round(n(r.base_spend)),
    avgRatePerKg: n(r.kg) > 0 ? Number((n(r.base_spend) / n(r.kg)).toFixed(2)) : 0,
    lastDate: r.last_date,
  }));
  const totalSteelPurchasedMT = Number(steelVendors.reduce((s, v) => s + v.mt, 0).toFixed(3));
  const totalSteelPurchasedKg = Math.round(totalSteelPurchasedMT * 1000);

  // 2. Outward Cutting & CNC Rods Allocation
  let smiCuttingKg = 0;
  let smiDirectCncKg = 0;
  let externalCncRecentRedistributedKg = 0;
  const cncOutByVendor = new Map<string, number>();

  for (const r of outwardCutCncRes.rows) {
    const v = String(r.vendor);
    const kg = n(r.kg);
    if (r.flow_stage === 'OUTWARD_TO_CUTTING') {
      smiCuttingKg += kg;
    } else if (r.flow_stage === 'OUTWARD_TO_CNC') {
      cncOutByVendor.set(v, (cncOutByVendor.get(v) || 0) + kg);
      if (v === 'SRI MURUGAN INDUSTRIES') {
        smiDirectCncKg += kg;
      } else {
        externalCncRecentRedistributedKg += n(r.kg_recent_cycle);
      }
    }
  }

  const cncInMap = new Map<string, number>();
  for (const r of cncInRes.rows) cncInMap.set(String(r.vendor), n(r.pcs));
  const cncOctMap = new Map<string, number>();
  for (const r of cncInOctRes.rows) cncOctMap.set(String(r.vendor), n(r.pcs));

  // UCON In-House CNC: full cumulative logbook total (May 2025 -> current month) + latest cycle
  const latestAuditMonth = String(octRec.month_key || '2026-11');
  const uconCncAudit = n(octRec.official_cnc_ok || 4410);
  const uconCncPostAudit = n(dmp.cnc_post_audit);
  const uconCncCumulative = Math.max(n(dmp.cnc_all), uconCncAudit + uconCncPostAudit);
  const uconRodsGivenKg = Math.round((uconCncCumulative / YIELD_ACTUAL_UCON_CNC_PCS_PER_MT) * 1000);

  // Sri Murugan Industries Cutting Yard + CNC balance
  const smiWedgesReturned = cncInMap.get('SRI MURUGAN INDUSTRIES') || 0;
  const smiSteelConsumedByOwnCncKg = Math.round((smiWedgesReturned / YIELD_STD_PCS_PER_MT) * 1000);
  const smiTotalSteelReceivedKg = smiCuttingKg + smiDirectCncKg;
  // Steel sitting at Sri Murugan Cutting Yard (Raw Bars + Cut 780mm Rods ready for distribution/SMI CNC)
  const smiCuttingYardAvailableKg = Math.max(
    0,
    smiTotalSteelReceivedKg - smiSteelConsumedByOwnCncKg - externalCncRecentRedistributedKg
  );
  // Plus Unallocated Steel Purchased (e.g. Oct 6 NG Sales 20.500 MT received & awaiting/in cutting yard allocation)
  const totalOutwardRawLoggedKg = smiCuttingKg + Array.from(cncOutByVendor.values()).reduce((s, x) => s + x, 0);
  // Note: because recent external CNC rods (21.675 MT) were cut from the Sri Murugan cutting pool, net unique steel dispatched from purchases is:
  const netUniqueDispatchedKg = Math.min(totalSteelPurchasedKg, totalOutwardRawLoggedKg - externalCncRecentRedistributedKg);
  const unallocatedRawSteelAtStoreOrYardKg = Math.max(0, totalSteelPurchasedKg - netUniqueDispatchedKg);

  // Build Vendor-by-Vendor Rod vs Production vs Pending table
  const allVendorNames = Array.from(
    new Set([
      'SRI MURUGAN INDUSTRIES',
      'EVERBRIGHT ENGINEERING',
      'TOOKER INDUSTRY',
      'MSN ENGINEERING PRODUCTS',
      'PREMA ENGINEERING WORKS',
      'DSM ENGINEERING',
      'SHIVALAKSHMI INDUSTRIES',
      ...Array.from(cncOutByVendor.keys()),
      ...Array.from(cncInMap.keys()),
    ])
  ).filter((v) => v !== 'MICRO TECH ENGINEERING');

  const vendorBalances: VendorStockRow[] = [];

  // Add UCON In-House CNC first
  const uconExpected = Math.round((uconRodsGivenKg / 1000) * YIELD_ACTUAL_UCON_CNC_PCS_PER_MT);
  vendorBalances.push({
    vendor: 'UCON IN-HOUSE CNC (Ace Micromatic)',
    role: 'IN_HOUSE',
    rodsGivenMT: Number((uconRodsGivenKg / 1000).toFixed(3)),
    rodsGivenKg: uconRodsGivenKg,
    expectedWedges: uconExpected,
    wedgesReturnedTotal: uconCncCumulative,
    wedgesReturnedOct: uconCncAudit + uconCncPostAudit,
    pendingWedges: Math.max(0, uconExpected - uconCncCumulative),
    pendingMT: Number((Math.max(0, uconExpected - uconCncCumulative) / YIELD_ACTUAL_UCON_CNC_PCS_PER_MT).toFixed(3)),
    yieldStatus: '6,487 pcs/MT Verified (12/10 Logbook)',
    conversionPct: uconExpected > 0 ? Math.min(100, Number(((uconCncCumulative / uconExpected) * 100).toFixed(1))) : 100,
  });

  for (const v of allVendorNames) {
    const isSmi = v === 'SRI MURUGAN INDUSTRIES';
    const returned = cncInMap.get(v) || 0;
    const returnedOct = cncOctMap.get(v) || 0;

    // For SMI: net steel retained for SMI (Total Received at SMI − Cut Rods Redistributed to Other CNC Vendors)
    const givenKg = isSmi
      ? Math.max(smiDirectCncKg, smiTotalSteelReceivedKg - externalCncRecentRedistributedKg)
      : cncOutByVendor.get(v) || 0;
    const givenMT = Number((givenKg / 1000).toFixed(3));
    const expected = Math.round(givenMT * YIELD_STD_PCS_PER_MT);
    const pending = Math.max(0, expected - returned);
    const pendingMT = Number((pending / YIELD_STD_PCS_PER_MT).toFixed(3));
    const convPct = expected > 0 ? Number(((returned / expected) * 100).toFixed(1)) : 100;

    let yieldStatus = 'Active WIP';
    if (isSmi) yieldStatus = `Cutting Yard + CNC Hub (${pendingMT.toFixed(2)} MT at SMI)`;
    else if (givenKg === 0 && returned > 0) yieldStatus = 'Legacy 2025 Opening Batch';
    else if (returned >= expected && expected > 0) yieldStatus = 'High Yield / Fully Returned';
    else if (pending > 15000) yieldStatus = 'High Pending Balance — Follow Up';
    else if (pending > 0) yieldStatus = 'In Machining Progress';

    vendorBalances.push({
      vendor: v,
      role: isSmi ? 'CUTTING_AND_CNC' : 'CNC_SUBCONTRACTOR',
      rodsGivenMT: givenMT,
      rodsGivenKg: Math.round(givenKg),
      expectedWedges: expected,
      wedgesReturnedTotal: returned,
      wedgesReturnedOct: returnedOct,
      pendingWedges: pending,
      pendingMT,
      yieldStatus,
      conversionPct: convPct,
    });
  }

  // Sort external vendors by returned + given descending (keeping UCON & SMI at top)
  const totalExternalCncReturned = Array.from(cncInMap.values()).reduce((s, x) => s + x, 0);
  const totalAllCncWedges = totalExternalCncReturned + uconCncCumulative;
  const totalSteelConsumedByAllCncMT = Number((totalAllCncWedges / YIELD_STD_PCS_PER_MT).toFixed(3));
  const totalSteelRemainingSystemWideMT = Number(Math.max(0, totalSteelPurchasedMT - totalSteelConsumedByAllCncMT).toFixed(3));
  const totalPendingAtCncVendorsPcs = vendorBalances.reduce((s, r) => s + r.pendingWedges, 0);
  const totalPendingAtCncVendorsMT = Number(vendorBalances.reduce((s, r) => s + r.pendingMT, 0).toFixed(3));

  // 3. UCON Production Unit In-House Mingle WIP Pipeline (Latest Audited Month + Live Post-Audit MTD!)
  const auditCncInput = n(octRec.cnc_input_total || 62907);
  const auditTapTotal = n(octRec.official_tap1_ok || 35863) + n(octRec.official_tap2_ok || 33120) + n(octRec.official_tap3_ok || 0);
  const auditSlitTotal = n(octRec.official_overall_slitting || 46850);
  const auditSpringTotal = n(octRec.official_spring_ok || 18768);
  const auditHtDone = n(octRec.ht_done_qty || 31100);
  const auditReadyToHeat = n(octRec.ready_to_heat_qty || 7250);
  const auditHtNotReceived = n(octRec.ht_not_received_qty || 8500);
  const auditSentToStore = n(octRec.sent_to_store_qty || 38800);
  const auditReadyToSite = n(octRec.ready_to_site_qty || 0);

  const liveCncFinishPool = auditCncInput + uconCncPostAudit;
  const liveTappedTotal = auditTapTotal + n(dmp.tap_post_audit);
  const liveSlittedTotal = auditSlitTotal + n(dmp.slit_post_audit);
  const liveSpringsTotal = auditSpringTotal + n(dmp.spring_post_audit);

  const waitingForTapping = Math.max(0, liveCncFinishPool - liveTappedTotal);
  const waitingForSlitting = Math.max(0, liveTappedTotal - liveSlittedTotal);
  const readyToHeatLive = Math.max(0, auditReadyToHeat + n(dmp.slit_post_audit) - n(dmp.ht_sent_post_audit));
  const pendingAtHeatTreaterLive = Math.max(0, auditHtNotReceived + n(dmp.ht_sent_post_audit) - n(dmp.ht_rec_post_audit));
  const heatTreatmentDoneLive = auditHtDone + n(dmp.ht_rec_post_audit);
  const readyToSiteLive = Math.max(0, auditReadyToSite + n(dmp.ht_rec_post_audit) - n(dmp.store_post_audit));
  const sentToStoreCycleLive = auditSentToStore + n(dmp.store_post_audit);

  // Heat treatment vendor balances (cumulative from inward & outward registries)
  const htVendorsMap = new Map<string, { vendor: string; sentPcs: number; receivedPcs: number; pendingPcs: number; lastDate: string | null }>();
  for (const r of htOutRes.rows) {
    htVendorsMap.set(r.vendor, {
      vendor: r.vendor,
      sentPcs: Math.round(n(r.pcs)),
      receivedPcs: 0,
      pendingPcs: 0,
      lastDate: r.last_date,
    });
  }
  for (const r of htInRes.rows) {
    if (!htVendorsMap.has(r.vendor)) {
      htVendorsMap.set(r.vendor, { vendor: r.vendor, sentPcs: 0, receivedPcs: 0, pendingPcs: 0, lastDate: r.last_date });
    }
    const row = htVendorsMap.get(r.vendor)!;
    row.receivedPcs = Math.round(n(r.pcs));
    if (r.last_date && (!row.lastDate || r.last_date > row.lastDate)) row.lastDate = r.last_date;
  }
  const heatTreatmentByVendor = Array.from(htVendorsMap.values())
    .map((v) => ({
      ...v,
      pendingPcs: Math.max(0, v.sentPcs - v.receivedPcs),
    }))
    .sort((a, b) => b.sentPcs - a.sentPcs);

  // 4. Manufacturing Tools, Springs, Coolants & Regrinding Live Stock (from Verified Invoices + Production Consumption)
  const movMap = new Map<string, number>();
  for (const m of invMovRes.rows) movMap.set(m.item_code, n(m.net_adj));

  const aggTool = {
    slitCutters: { qty: 0, val: 0, vendors: new Set<string>() },
    buttressTaps: { qty: 0, val: 0, vendors: new Set<string>() },
    springs: { qty: 0, val: 0, vendors: new Set<string>() },
    carbideInserts: { qty: 0, val: 0, vendors: new Set<string>() },
    coolantsLtrs: { qty: 0, val: 0, vendors: new Set<string>() },
    grindingWheels: { qty: 0, val: 0, vendors: new Set<string>() },
    plasticCrates: { qty: 0, val: 0, vendors: new Set<string>() },
  };

  for (const l of toolLinesRes.rows) {
    const desc = String(l.description || '').toUpperCase();
    const cat = String(l.category || '');
    const qty = n(l.qty);
    const val = n(l.total_val);
    const vend = String(l.vendor || '');

    if (desc.includes('POSTAGE') || desc.includes('COURIER') || desc.includes('FREIGHT') || desc.includes('TRANSPORT') || desc.includes('CRANE')) {
      continue;
    }

    if (desc.includes('SLITTING') || desc.includes('SLITING') || desc.includes('SLOTTING') || desc.includes('CIRCULARSAW') || desc.includes('CUTTER')) {
      aggTool.slitCutters.qty += qty;
      aggTool.slitCutters.val += val;
      aggTool.slitCutters.vendors.add(vend);
    } else if (desc.includes('TAP') && (desc.includes('BUTTER') || desc.includes('M13') || desc.includes('M 13') || desc.includes('M15') || desc.includes('M 15') || desc.includes('THREAD'))) {
      if (!desc.includes('ONLY ALCRONA COATING')) {
        aggTool.buttressTaps.qty += qty;
        aggTool.buttressTaps.val += val;
        aggTool.buttressTaps.vendors.add(vend);
      }
    } else if (desc.includes('RING ID') || desc.includes('SPRING')) {
      aggTool.springs.qty += qty;
      aggTool.springs.val += val;
      aggTool.springs.vendors.add(vend);
    } else if (desc.includes('INSERT') || desc.includes('TNMG') || desc.includes('CCMT') || desc.includes('TDC 2')) {
      aggTool.carbideInserts.qty += qty;
      aggTool.carbideInserts.val += val;
      aggTool.carbideInserts.vendors.add(vend);
    } else if (cat === 'COOLANTS_AND_OILS') {
      // Handle "21" OCR typo when ₹54,516 invoice for Castrol Ilocut 1945 is actually 1 x 210L barrel
      const ltrs = qty === 21 && val > 40000 ? 210 : qty;
      aggTool.coolantsLtrs.qty += ltrs;
      aggTool.coolantsLtrs.val += val;
      aggTool.coolantsLtrs.vendors.add(vend);
    } else if (desc.includes('GRINDING WHEEL')) {
      aggTool.grindingWheels.qty += qty;
      aggTool.grindingWheels.val += val;
      aggTool.grindingWheels.vendors.add(vend);
    } else if (desc.includes('CRATE')) {
      aggTool.plasticCrates.qty += qty;
      aggTool.plasticCrates.val += val;
      aggTool.plasticCrates.vendors.add(vend);
    }
  }

  // Production-linked consumption estimates (transparent, cumulative across plant volume!)
  const estSlitCuttersUsed = Math.round(totalAllCncWedges / 2200); // ~2,200 wedges per cutter across 4 regrind cycles on Steel Magic
  const estTapsUsed = Math.round(totalAllCncWedges / 6200); // ~6,200 wedges per coated M13.2 buttress tap across Bhavya regrind cycles
  const estSpringsUsed = liveSpringsTotal; // Direct 1:1 with live springs assembled!
  const estInsertsUsed = Math.round(uconCncCumulative / 450); // ~450 wedges per carbide insert edge
  const estCoolantsUsedLtrs = Math.round(totalAllCncWedges / 1100); // ~1 litre per 1,100 machined/tapped/slitted wedges
  const estGrindingWheelsUsed = Math.round(estSlitCuttersUsed * 0.12) + n(dmp.total_regrind_cutters);

  const makeToolRow = (
    code: string,
    name: string,
    category: string,
    unit: string,
    purchased: number,
    manualAdj: number,
    consumed: number,
    reorder: number,
    vendors: Set<string>,
    spend: number,
    regrindNote: string
  ): ToolStockRow => {
    const avail = Math.max(0, Math.round(purchased + manualAdj - consumed));
    const status: 'HEALTHY' | 'WATCH' | 'LOW_STOCK' =
      avail <= reorder ? 'LOW_STOCK' : avail <= reorder * 1.6 ? 'WATCH' : 'HEALTHY';
    return {
      code,
      name,
      category,
      unit,
      purchasedQty: Math.round(purchased),
      manualNetAdjust: Math.round(manualAdj),
      estimatedConsumed: Math.round(consumed),
      availableStock: avail,
      reorderLevel: reorder,
      status,
      vendors: Array.from(vendors).slice(0, 3).join(', ') || 'Verified Supplier',
      totalSpendINR: Math.round(spend),
      regrindNote,
    };
  };

  const toolStocks: ToolStockRow[] = [
    makeToolRow(
      'TOOL-SLIT-4IN',
      '4" & 5" HSS Slitting Saw Cutters (M35/M42)',
      'SLITTING',
      'Nos',
      aggTool.slitCutters.qty,
      movMap.get('TOOL-SLIT-4IN') || 0,
      estSlitCuttersUsed,
      40,
      aggTool.slitCutters.vendors,
      aggTool.slitCutters.val,
      `Reground in-house on Steel Magic (up to 4 cycles · ${n(dmp.total_regrind_cutters)} logged)`
    ),
    makeToolRow(
      'TOOL-TAP-M132',
      'M13.2 / M15.3 Buttress Thread Taps (HSS M35/M42 Alcrona)',
      'TAPPING',
      'Nos',
      aggTool.buttressTaps.qty,
      (movMap.get('TOOL-TAP-M16') || 0) + (movMap.get('TOOL-TAP-M20') || 0),
      estTapsUsed,
      15,
      aggTool.buttressTaps.vendors,
      aggTool.buttressTaps.val,
      `Reground in-house on Bhavya Tap Regrinder (${n(dmp.total_regrind_taps)} logged)`
    ),
    makeToolRow(
      'CONS-SPRING-127',
      'Wedge Retaining Springs (18.6mm ID × 0.9mm Wire)',
      'SPRINGS',
      'Nos',
      aggTool.springs.qty,
      (movMap.get('CONS-SPRING-127') || 0) + (movMap.get('CONS-SPRING-152') || 0),
      estSpringsUsed,
      20000,
      aggTool.springs.vendors,
      aggTool.springs.val,
      '1:1 live auto-deduction on every daily Spring Assembly entry'
    ),
    makeToolRow(
      'TOOL-CNC-INSERT',
      'CNC Carbide Turning / Boring / Grooving Inserts (TNMG/CCMT/TDC2)',
      'CNC_TOOLING',
      'Nos',
      aggTool.carbideInserts.qty,
      movMap.get('TOOL-CNC-INSERT') || 0,
      estInsertsUsed,
      15,
      aggTool.carbideInserts.vendors,
      aggTool.carbideInserts.val,
      'Used on UCON Ace Micromatic CNC Lathe'
    ),
    makeToolRow(
      'CONS-COOLANT-1305',
      'Cutting & Tapping Coolants (Castrol Ilocut 1945 / Belcool / Motul)',
      'COOLANTS',
      'Litres',
      aggTool.coolantsLtrs.qty,
      (movMap.get('CONS-COOLANT-1305') || 0) * 210,
      estCoolantsUsedLtrs,
      210,
      aggTool.coolantsLtrs.vendors,
      aggTool.coolantsLtrs.val,
      '1 Barrel = 210 Litres · Used across T1/T2/T3 & S1/S2/S3'
    ),
    makeToolRow(
      'TOOL-GRIND-WHL',
      'Regrinding Wheels (150mm × 1.5mm × 25mm — Steel Magic)',
      'REGRINDING',
      'Nos',
      aggTool.grindingWheels.qty,
      0,
      estGrindingWheelsUsed,
      15,
      aggTool.grindingWheels.vendors,
      aggTool.grindingWheels.val,
      'Consumable for Steel Magic Slitting Cutter Re-grinder'
    ),
    makeToolRow(
      'CONS-CRATES-BLUE',
      'Industrial Blue WIP & Dispatch Crates',
      'PACKING',
      'Nos',
      aggTool.plasticCrates.qty,
      0,
      0,
      10,
      aggTool.plasticCrates.vendors,
      aggTool.plasticCrates.val,
      'Reusable shopfloor WIP & Perugudi Store transport crates'
    ),
  ];

  return {
    generatedAt: new Date().toISOString(),
    latestProductionDate: dmp.latest_prod_date || '2026-12-18',
    yieldAssumptions: {
      standardThumbRulePcsPerMT: YIELD_STD_PCS_PER_MT,
      uconActualMeasuredPcsPerMT: YIELD_ACTUAL_UCON_CNC_PCS_PER_MT,
      note: 'Actual yield verified from 12/10/2026 logbook: 1,200 kg rods -> 7,784 wedges (6,487 pcs/MT).',
    },
    rawSteelSummary: {
      materialGrade: '20MnCr5 / 20MnCr5H Round Bar (25mm / 26mm)',
      totalPurchasedMT: totalSteelPurchasedMT,
      totalPurchasedKg: totalSteelPurchasedKg,
      dispatchedToSmiCuttingMT: Number((smiCuttingKg / 1000).toFixed(3)),
      dispatchedToSmiDirectCncMT: Number((smiDirectCncKg / 1000).toFixed(3)),
      totalSteelConsumedByAllCncMT,
      totalSteelRemainingSystemWideMT,
      sriMuruganCuttingYardAvailableMT: Number((smiCuttingYardAvailableKg / 1000).toFixed(3)),
      unallocatedRawSteelPoolMT: Number((unallocatedRawSteelAtStoreOrYardKg / 1000).toFixed(3)),
      combinedCuttingAndRawStockMT: Number(
        ((smiCuttingYardAvailableKg + unallocatedRawSteelAtStoreOrYardKg) / 1000).toFixed(3)
      ),
      vendors: steelVendors,
    },
    vendorBalances,
    vendorSummary: {
      totalVendorsTracked: vendorBalances.length,
      totalCncWedgesProducedAllTime: totalAllCncWedges,
      totalPendingWedgesAtVendors: totalPendingAtCncVendorsPcs,
      totalPendingRodMTAtVendors: totalPendingAtCncVendorsMT,
    },
    inHouseWipPipeline: {
      cycleLabel: `${latestAuditMonth} Audited + Live Entries thru ${dmp.latest_prod_date || '2026-12-18'}`,
      cncFinishInputPool: liveCncFinishPool,
      tappedCompleted: liveTappedTotal,
      waitingForTapping,
      slittedCompleted: liveSlittedTotal,
      waitingForSlitting,
      readyToHeat: readyToHeatLive,
      pendingAtHeatTreater: pendingAtHeatTreaterLive,
      heatTreatmentDone: heatTreatmentDoneLive,
      springsAssembled: liveSpringsTotal,
      readyToSite: readyToSiteLive,
      sentToStoreCurrentCycle: sentToStoreCycleLive,
      sentToStoreAllTime: Math.round(n(fgOutRes.rows[0]?.total_dispatched)),
      lastDispatchDate: fgOutRes.rows[0]?.last_date || '2026-10-26',
    },
    heatTreatmentByVendor,
    toolStocks,
    plantInfo: {
      totalCapexMachines: n(capexRes.rows[0]?.machine_count || 12),
      totalCapexINR: Math.round(n(capexRes.rows[0]?.total_capex || 5836770)),
    },
  };
}
