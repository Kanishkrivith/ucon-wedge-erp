import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { getSessionUser, hasAnyRole, ROLE_GROUPS } from '@/lib/auth';
import { computeLiveStockSnapshot } from '@/lib/stock-engine';

export const dynamic = 'force-dynamic';

function n(v: any): number {
  const x = Number(v);
  return isNaN(x) ? 0 : x;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES[parseInt(m, 10) - 1] || m} ${y}`;
}

function getMonthShort(ym: string): string {
  const [, m] = ym.split('-');
  return MONTH_NAMES[parseInt(m, 10) - 1] || m;
}

function getFinancialYear(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (m >= 4) return `FY ${y}-${String(y + 1).slice(2)}`;
  return `FY ${y - 1}-${String(y).slice(2)}`;
}

function normalizePartnerName(raw?: string | null): string {
  const u = String(raw || '').toUpperCase();
  if (u.includes('UCON')) return 'UCON In-House';
  if (u.includes('MURUGAN')) return 'Sri Murugan';
  if (u.includes('EVERBRIGHT') || u.includes('EVERBRITE')) return 'Everbright';
  if (u.includes('PREMA')) return 'Prema Engg.';
  if (u.includes('TOOKER') || u.includes('THUKKAR') || u.includes('TUKKAR')) return 'Tooker Ind.';
  if (u.includes('MSN') || u.includes('MSM')) return 'MSN Engg.';
  if (u.includes('DSM')) return 'DSM Engg.';
  return String(raw || 'Other').trim();
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyRole(user, ROLE_GROUPS.EXECUTIVE_VIEW)) {
      return NextResponse.json(
        { error: 'Forbidden: Executive Command Center is restricted to authorized management roles.' },
        { status: 403 }
      );
    }

    // Ensure overheads table exists safely
    await pool.query(`
      CREATE TABLE IF NOT EXISTS monthly_fixed_overheads (
        month_key TEXT PRIMARY KEY,
        labor_wages NUMERIC(14,2) DEFAULT 0,
        factory_rent NUMERIC(14,2) DEFAULT 0,
        electricity_power NUMERIC(14,2) DEFAULT 0,
        admin_misc NUMERIC(14,2) DEFAULT 0,
        headcount INT DEFAULT 0,
        notes TEXT DEFAULT '',
        updated_by UUID NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    const [
      stockSnapshot,
      inwRes,
      outRes,
      expRes,
      recRes,
      dmpMonthlyRes,
      dmpDailyRes,
      ovhRes,
      machinesRes,
      docStatsRes,
      vendorSpendRes,
      cncVendorMonthlyRes,
      categoryDistRes,
      vendorCountRes,
      rodsCutMonthlyRes,
      processLaborMonthlyRes,
    ] = await Promise.all([
      computeLiveStockSnapshot(),
      pool.query(`
        SELECT
          to_char(entry_date, 'YYYY-MM') AS ym,
          flow_stage,
          invoice_number,
          COALESCE(normalized_vendor, supplier_name) AS vendor_name,
          COALESCE(qty_in_ton, 0)::numeric AS mt,
          COALESCE(weight_in_kg, 0)::numeric AS kg,
          COALESCE(qty, 0)::numeric AS pcs,
          COALESCE(invoice_amount, 0)::numeric AS base_amt,
          COALESCE(gst_amount, 0)::numeric AS gst_amt
        FROM inward_registry
        WHERE entry_date IS NOT NULL
      `),
      pool.query(`
        SELECT
          to_char(entry_date, 'YYYY-MM') AS ym,
          flow_stage,
          COALESCE(weight_in_kg, 0)::numeric AS kg,
          COALESCE(qty, 0)::numeric AS pcs
        FROM outward_registry
        WHERE entry_date IS NOT NULL
      `),
      pool.query(`
        SELECT
          to_char(e.expense_month, 'YYYY-MM') AS ym,
          e.category,
          d.document_number,
          COALESCE(v.canonical_name, 'General') AS vendor_name,
          COALESCE(e.amount, 0)::numeric AS base_amt,
          COALESCE(e.gst_amount, 0)::numeric AS gst_amt
        FROM monthly_expenses e
        LEFT JOIN documents d ON d.id = e.document_id
        LEFT JOIN vendors v ON v.id = e.vendor_id
        WHERE COALESCE(d.is_duplicate, false) = false
          AND e.expense_month IS NOT NULL
      `),
      pool.query(`SELECT * FROM monthly_production_reconciliation ORDER BY month_key ASC`),
      pool.query(`
        SELECT
          month_key AS ym,
          COUNT(*)::int AS logged_days,
          COUNT(*) FILTER (WHERE COALESCE(is_holiday, false) = true)::int AS holiday_days,
          COALESCE(SUM(shifts_count), 0)::numeric AS shifts,
          COALESCE(SUM(cnc_day), 0)::int AS cnc_day,
          COALESCE(SUM(cnc_night), 0)::int AS cnc_night,
          COALESCE(SUM(cnc_rej), 0)::int AS cnc_rej,
          COALESCE(SUM(tap1_day), 0)::int AS tap1_day,
          COALESCE(SUM(tap1_night), 0)::int AS tap1_night,
          COALESCE(SUM(tap1_rej), 0)::int AS tap1_rej,
          COALESCE(SUM(tap2_day), 0)::int AS tap2_day,
          COALESCE(SUM(tap2_night), 0)::int AS tap2_night,
          COALESCE(SUM(tap2_rej), 0)::int AS tap2_rej,
          COALESCE(SUM(tap3_day), 0)::int AS tap3_day,
          COALESCE(SUM(tap3_night), 0)::int AS tap3_night,
          COALESCE(SUM(tap3_rej), 0)::int AS tap3_rej,
          COALESCE(SUM(slit1_day), 0)::int AS slit1_day,
          COALESCE(SUM(slit1_night), 0)::int AS slit1_night,
          COALESCE(SUM(slit1_rej), 0)::int AS slit1_rej,
          COALESCE(SUM(slit2_day), 0)::int AS slit2_day,
          COALESCE(SUM(slit2_night), 0)::int AS slit2_night,
          COALESCE(SUM(slit2_rej), 0)::int AS slit2_rej,
          COALESCE(SUM(slit3_day), 0)::int AS slit3_day,
          COALESCE(SUM(slit3_night), 0)::int AS slit3_night,
          COALESCE(SUM(slit3_rej), 0)::int AS slit3_rej,
          COALESCE(SUM(spring_day), 0)::int AS spring_day,
          COALESCE(SUM(spring_night), 0)::int AS spring_night,
          COALESCE(SUM(regrind_slit_cutters), 0)::int AS regrind_slit,
          COALESCE(SUM(regrind_taps), 0)::int AS regrind_taps,
          COALESCE(SUM(store_dispatched_qty), 0)::int AS store_sent
        FROM daily_machine_production
        GROUP BY month_key
        ORDER BY month_key ASC
      `),
      pool.query(`
        SELECT
          to_char(production_date, 'YYYY-MM-DD') AS date,
          month_key AS ym,
          COALESCE(is_holiday, false) AS is_holiday,
          COALESCE(shifts_count, 0)::numeric AS shifts,
          (cnc_day + cnc_night)::int AS cnc_ok,
          (tap1_day + tap1_night + tap2_day + tap2_night + tap3_day + tap3_night)::int AS tap_ok,
          (slit1_day + slit1_night + slit2_day + slit2_night + slit3_day + slit3_night)::int AS slit_ok,
          (spring_day + spring_night)::int AS spring_ok,
          (cnc_rej + tap1_rej + tap2_rej + tap3_rej + slit1_rej + slit2_rej + slit3_rej)::int AS total_rej,
          downtime_notes
        FROM daily_machine_production
        ORDER BY production_date ASC
      `),
      pool.query(`SELECT * FROM monthly_fixed_overheads ORDER BY month_key ASC`),
      pool.query(`
        SELECT
          m.machine_code,
          m.machine_name,
          m.machine_type,
          m.manufacturer,
          m.status,
          m.po_date::text AS po_date,
          m.invoice_date::text AS invoice_date,
          COALESCE(m.base_cost, 0)::numeric AS base_cost,
          COALESCE(m.gst_amount, 0)::numeric AS gst_amount,
          COALESCE(m.total_cost, 0)::numeric AS total_cost,
          COALESCE(m.billed_invoice_total, m.total_cost, 0)::numeric AS billed_total,
          COALESCE(v.canonical_name, m.manufacturer, 'OEM Supplier') AS vendor_name
        FROM machines m
        LEFT JOIN vendors v ON v.id = m.vendor_id
        ORDER BY COALESCE(m.display_order, 100), m.machine_code
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'VERIFIED')::int AS verified,
          COUNT(*) FILTER (WHERE status = 'PENDING_REVIEW')::int AS pending,
          COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected
        FROM documents
        WHERE COALESCE(is_duplicate, false) = false
      `),
      pool.query(`
        SELECT
          COALESCE(v.canonical_name, 'General Supplier') AS vendor_name,
          COALESCE(v.vendor_type, v.category, 'VENDOR') AS vendor_type,
          to_char(d.document_date, 'YYYY-MM') AS ym,
          COALESCE(SUM(dli.taxable_amount), 0)::numeric AS spend_base,
          COALESCE(SUM(dli.total_amount), 0)::numeric AS spend_total,
          COUNT(DISTINCT d.id)::int AS doc_count
        FROM document_line_items dli
        JOIN documents d ON d.id = dli.document_id
        LEFT JOIN vendors v ON v.id = d.vendor_id
        WHERE COALESCE(d.is_duplicate, false) = false
          AND COALESCE(dli.capex_or_opex, 'OPEX') <> 'CAPEX'
          AND d.document_type NOT IN ('DC', 'QUOTATION', 'PO')
          AND d.document_date IS NOT NULL
        GROUP BY 1, 2, 3
      `),
      pool.query(`
        SELECT
          to_char(entry_date, 'YYYY-MM') AS ym,
          COALESCE(normalized_vendor, supplier_name) AS vendor_name,
          COALESCE(SUM(qty), 0)::int AS pcs
        FROM inward_registry
        WHERE flow_stage = 'CNC_WEDGES_INWARD'
          AND entry_date IS NOT NULL
        GROUP BY 1, 2
      `),
      pool.query(`
        SELECT
          COALESCE(category_code, 'Unclassified') AS category_code,
          COALESCE(capex_or_opex, 'OPEX') AS capex_or_opex,
          COUNT(*)::int AS line_count,
          COALESCE(SUM(taxable_amount), 0)::numeric AS taxable_sum
        FROM document_line_items dli
        JOIN documents d ON d.id = dli.document_id
        WHERE COALESCE(d.is_duplicate, false) = false
        GROUP BY 1, 2
        ORDER BY line_count DESC
      `),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM vendors WHERE active = true`),
      // 20MnCr5 Rod Cutting volume (rods cut for CNC vendors) per month
      pool.query(`
        SELECT to_char(d.document_date, 'YYYY-MM') AS ym,
               COALESCE(SUM(dli.quantity), 0)::numeric AS rods_cut
        FROM document_line_items dli
        JOIN documents d ON d.id = dli.document_id
        WHERE COALESCE(d.is_duplicate, false) = false
          AND d.document_date IS NOT NULL
          AND (
            UPPER(COALESCE(dli.sub_category, '')) LIKE '%ROD CUTTING%'
            OR UPPER(COALESCE(dli.sub_category, '')) LIKE '%BANDSAW%'
          )
        GROUP BY 1
      `),
      // Process-wise labor hours & labor cost per month (if table exists)
      pool.query(`
        SELECT month_key AS ym, process_code,
               COALESCE(SUM(operators_count), 0)::numeric AS operators,
               COALESCE(SUM(total_labor_hours), 0)::numeric AS hours,
               COALESCE(SUM(labor_cost_inr), 0)::numeric AS cost_inr
        FROM process_labor_logs
        GROUP BY 1, 2
      `).catch(() => ({ rows: [] })),
    ]);

    // Build chronological monthly dataset (exact parity with /api/management-summary)
    interface ExecMonth {
      month: string;
      label: string;
      monthShort: string;
      fy: string;
      steelMT: number;
      rodsCutQty: number;
      steelSpend: number;
      cuttingSpend: number;
      cncSpend: number;
      htSpend: number;
      springSpend: number;
      sawRegrindSpend: number;
      tapRegrindSpend: number;
      packingSpend: number;
      toolsSpend: number;
      fixedOverheads: number;
      laborWages: number;
      factoryRent: number;
      electricityPower: number;
      directGst: number;
      processLabor: Record<string, { operators: number; hours: number; costInr: number }>;
      cncInwardPcs: number;
      inHouseCncPcs: number;
      tappingPcs: number;
      slittingPcs: number;
      springPcs: number;
      htInwardPcs: number;
      htOutwardPcs: number;
      storeDispatchedPcs: number;
      rejectionsPcs: number;
      cncRej: number;
      tapRej: number;
      slitRej: number;
      shiftsLogged: number;
      loggedDays: number;
      holidayDays: number;
      regrindSlit: number;
      regrindTaps: number;
      hasAuditedRecon: boolean;
      hasDailyLogbook: boolean;
      machines: {
        cnc: { day: number; night: number; rej: number };
        tap1: { day: number; night: number; rej: number };
        tap2: { day: number; night: number; rej: number };
        tap3: { day: number; night: number; rej: number };
        slit1: { day: number; night: number; rej: number };
        slit2: { day: number; night: number; rej: number };
        slit3: { day: number; night: number; rej: number };
        spring: { day: number; night: number };
      };
      cncByPartner: Record<string, number>;
    }

    const monthMap = new Map<string, ExecMonth>();
    const ensureM = (ym: string | null): ExecMonth | null => {
      if (!ym || !/^\d{4}-\d{2}$/.test(ym) || ym < '2023-04' || ym > '2028-03') return null;
      if (!monthMap.has(ym)) {
        monthMap.set(ym, {
          month: ym,
          label: formatMonthLabel(ym),
          monthShort: getMonthShort(ym),
          fy: getFinancialYear(ym),
          steelMT: 0,
          rodsCutQty: 0,
          steelSpend: 0,
          cuttingSpend: 0,
          cncSpend: 0,
          htSpend: 0,
          springSpend: 0,
          sawRegrindSpend: 0,
          tapRegrindSpend: 0,
          packingSpend: 0,
          toolsSpend: 0,
          fixedOverheads: 0,
          laborWages: 0,
          factoryRent: 0,
          electricityPower: 0,
          directGst: 0,
          processLabor: {},
          cncInwardPcs: 0,
          inHouseCncPcs: 0,
          tappingPcs: 0,
          slittingPcs: 0,
          springPcs: 0,
          htInwardPcs: 0,
          htOutwardPcs: 0,
          storeDispatchedPcs: 0,
          rejectionsPcs: 0,
          cncRej: 0,
          tapRej: 0,
          slitRej: 0,
          shiftsLogged: 0,
          loggedDays: 0,
          holidayDays: 0,
          regrindSlit: 0,
          regrindTaps: 0,
          hasAuditedRecon: false,
          hasDailyLogbook: false,
          machines: {
            cnc: { day: 0, night: 0, rej: 0 },
            tap1: { day: 0, night: 0, rej: 0 },
            tap2: { day: 0, night: 0, rej: 0 },
            tap3: { day: 0, night: 0, rej: 0 },
            slit1: { day: 0, night: 0, rej: 0 },
            slit2: { day: 0, night: 0, rej: 0 },
            slit3: { day: 0, night: 0, rej: 0 },
            spring: { day: 0, night: 0 },
          },
          cncByPartner: {},
        });
      }
      return monthMap.get(ym)!;
    };

    const steelInvoicesInInward = new Set<string>();
    for (const r of inwRes.rows) {
      const m = ensureM(r.ym);
      if (!m) continue;
      if (r.flow_stage === 'RAW_MATERIAL_STEEL') {
        const kg = n(r.kg);
        m.steelMT += n(r.mt) || kg / 1000;
        m.steelSpend += n(r.base_amt);
        m.directGst += n(r.gst_amt);
        if (r.invoice_number) {
          steelInvoicesInInward.add(String(r.invoice_number).replace(/[^A-Z0-9]/gi, '').toUpperCase());
        }
      } else if (r.flow_stage === 'CNC_WEDGES_INWARD') {
        m.cncInwardPcs += n(r.pcs);
      } else if (r.flow_stage === 'HEAT_TREATMENT_INWARD') {
        m.htInwardPcs += n(r.pcs);
      }
    }

    for (const r of cncVendorMonthlyRes.rows) {
      const m = ensureM(r.ym);
      if (!m) continue;
      const partner = normalizePartnerName(r.vendor_name);
      m.cncByPartner[partner] = (m.cncByPartner[partner] || 0) + n(r.pcs);
    }

    for (const o of outRes.rows) {
      const m = ensureM(o.ym);
      if (!m) continue;
      if (o.flow_stage === 'FINISHED_WEDGE_DISPATCH') m.storeDispatchedPcs += n(o.pcs);
      else if (o.flow_stage === 'OUTWARD_TO_HEAT_TREATMENT') m.htOutwardPcs += n(o.pcs);
    }

    for (const e of expRes.rows) {
      const m = ensureM(e.ym);
      if (!m) continue;
      const base = n(e.base_amt);
      const gst = n(e.gst_amt);
      const cat = String(e.category || 'TOOLS_CONSUMABLES');
      if (cat === 'RAW_MATERIAL_STEEL') {
        const cleanNo = String(e.document_number || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
        const dup =
          cleanNo &&
          (steelInvoicesInInward.has(cleanNo) ||
            Array.from(steelInvoicesInInward).some((x) => x.length >= 3 && (cleanNo.endsWith(x) || x.endsWith(cleanNo))));
        if (!dup) {
          m.steelSpend += base;
          m.directGst += gst;
        }
      } else if (cat === 'ROD_CUTTING') {
        m.cuttingSpend += base;
        m.directGst += gst;
      } else if (cat === 'CNC_MACHINING') {
        m.cncSpend += base;
        m.directGst += gst;
      } else if (cat === 'HEAT_TREATMENT') {
        m.htSpend += base;
        m.directGst += gst;
      } else if (cat === 'SPRING') {
        m.springSpend += base;
        m.directGst += gst;
      } else if (cat === 'SAW_BLADE_REGRINDING') {
        m.sawRegrindSpend += base;
        m.directGst += gst;
      } else if (cat === 'TAPPING_REGRINDING') {
        m.tapRegrindSpend += base;
        m.directGst += gst;
      } else if (cat === 'PACKING') {
        m.packingSpend += base;
        m.directGst += gst;
      } else {
        m.toolsSpend += base;
        m.directGst += gst;
      }
    }

    for (const rc of rodsCutMonthlyRes.rows) {
      const m = ensureM(rc.ym);
      if (m) m.rodsCutQty += Math.round(n(rc.rods_cut));
    }

    for (const pl of processLaborMonthlyRes.rows) {
      const m = ensureM(pl.ym);
      if (!m) continue;
      m.processLabor[pl.process_code] = {
        operators: n(pl.operators),
        hours: n(pl.hours),
        costInr: Math.round(n(pl.cost_inr)),
      };
    }

    for (const d of dmpMonthlyRes.rows) {
      const m = ensureM(d.ym);
      if (!m) continue;
      m.hasDailyLogbook = true;
      m.loggedDays = n(d.logged_days);
      m.holidayDays = n(d.holiday_days);
      m.shiftsLogged = n(d.shifts);
      m.machines = {
        cnc: { day: n(d.cnc_day), night: n(d.cnc_night), rej: n(d.cnc_rej) },
        tap1: { day: n(d.tap1_day), night: n(d.tap1_night), rej: n(d.tap1_rej) },
        tap2: { day: n(d.tap2_day), night: n(d.tap2_night), rej: n(d.tap2_rej) },
        tap3: { day: n(d.tap3_day), night: n(d.tap3_night), rej: n(d.tap3_rej) },
        slit1: { day: n(d.slit1_day), night: n(d.slit1_night), rej: n(d.slit1_rej) },
        slit2: { day: n(d.slit2_day), night: n(d.slit2_night), rej: n(d.slit2_rej) },
        slit3: { day: n(d.slit3_day), night: n(d.slit3_night), rej: n(d.slit3_rej) },
        spring: { day: n(d.spring_day), night: n(d.spring_night) },
      };
      m.inHouseCncPcs = Math.max(m.inHouseCncPcs, n(d.cnc_day) + n(d.cnc_night));
      m.tappingPcs = Math.max(m.tappingPcs, n(d.tap1_day) + n(d.tap1_night) + n(d.tap2_day) + n(d.tap2_night) + n(d.tap3_day) + n(d.tap3_night));
      m.slittingPcs = Math.max(m.slittingPcs, n(d.slit1_day) + n(d.slit1_night) + n(d.slit2_day) + n(d.slit2_night) + n(d.slit3_day) + n(d.slit3_night));
      m.springPcs = Math.max(m.springPcs, n(d.spring_day) + n(d.spring_night));
      m.cncRej = n(d.cnc_rej);
      m.tapRej = n(d.tap1_rej) + n(d.tap2_rej) + n(d.tap3_rej);
      m.slitRej = n(d.slit1_rej) + n(d.slit2_rej) + n(d.slit3_rej);
      m.rejectionsPcs = m.cncRej + m.tapRej + m.slitRej;
      m.regrindSlit = n(d.regrind_slit);
      m.regrindTaps = n(d.regrind_taps);
      m.storeDispatchedPcs = Math.max(m.storeDispatchedPcs, n(d.store_sent));
    }

    for (const r of recRes.rows) {
      const m = ensureM(r.month_key);
      if (!m) continue;
      m.hasAuditedRecon = Boolean(r.is_locked_audited);
      m.inHouseCncPcs = Math.max(m.inHouseCncPcs, n(r.official_cnc_ok));
      m.tappingPcs = Math.max(m.tappingPcs, n(r.official_tap1_ok) + n(r.official_tap2_ok) + n(r.official_tap3_ok));
      m.slittingPcs = Math.max(m.slittingPcs, n(r.official_overall_slitting));
      m.springPcs = Math.max(m.springPcs, n(r.official_spring_ok));
      m.storeDispatchedPcs = Math.max(m.storeDispatchedPcs, n(r.sent_to_store_qty));
      const auditedCncRej = n(r.official_cnc_rej);
      const auditedTapRej = n(r.official_tap1_rej) + n(r.official_tap2_rej) + n(r.official_tap3_rej);
      m.cncRej = Math.max(m.cncRej, auditedCncRej);
      m.tapRej = Math.max(m.tapRej, auditedTapRej);
      m.rejectionsPcs = Math.max(m.rejectionsPcs, m.cncRej + m.tapRej + m.slitRej);
      if (n(r.cnc_input_total) > 0) {
        m.cncInwardPcs = Math.max(m.cncInwardPcs, n(r.cnc_input_total));
      }
      // Audited October CNC partner splits (from signed logbook page 4)
      if (n(r.cnc_input_ucon) > 0) m.cncByPartner['UCON In-House'] = Math.max(m.cncByPartner['UCON In-House'] || 0, n(r.cnc_input_ucon));
      if (n(r.cnc_input_smi) > 0) m.cncByPartner['Sri Murugan'] = Math.max(m.cncByPartner['Sri Murugan'] || 0, n(r.cnc_input_smi));
      if (n(r.cnc_input_ebe) > 0) m.cncByPartner['Everbright'] = Math.max(m.cncByPartner['Everbright'] || 0, n(r.cnc_input_ebe));
      if (n(r.cnc_input_msn) > 0) m.cncByPartner['MSN Engg.'] = Math.max(m.cncByPartner['MSN Engg.'] || 0, n(r.cnc_input_msn));
      if (n(r.cnc_input_tooker) > 0) m.cncByPartner['Tooker Ind.'] = Math.max(m.cncByPartner['Tooker Ind.'] || 0, n(r.cnc_input_tooker));
      if (n(r.cnc_input_prema) > 0) m.cncByPartner['Prema Engg.'] = Math.max(m.cncByPartner['Prema Engg.'] || 0, n(r.cnc_input_prema));
    }

    for (const o of ovhRes.rows) {
      const m = ensureM(o.month_key);
      if (!m) continue;
      m.laborWages = n(o.labor_wages);
      m.factoryRent = n(o.factory_rent);
      m.electricityPower = n(o.electricity_power);
      m.fixedOverheads = m.laborWages + m.factoryRent + m.electricityPower + n(o.admin_misc);
    }

    const months = Array.from(monthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => {
        const directOpex =
          m.steelSpend +
          m.cuttingSpend +
          m.cncSpend +
          m.htSpend +
          m.springSpend +
          m.sawRegrindSpend +
          m.tapRegrindSpend +
          m.packingSpend +
          m.toolsSpend;
        const totalOpex = directOpex + m.fixedOverheads;
        const productionCompletedPcs = m.hasAuditedRecon
          ? Math.max(m.slittingPcs, m.tappingPcs)
          : Math.max(m.slittingPcs, m.htInwardPcs, m.cncInwardPcs);
        const unitCost = productionCompletedPcs > 0 ? Number((totalOpex / productionCompletedPcs).toFixed(2)) : 0;
        const totalAttempted = productionCompletedPcs + m.rejectionsPcs;
        const qualityYieldPct = totalAttempted > 0 ? Number(((productionCompletedPcs / totalAttempted) * 100).toFixed(2)) : 100;

        return {
          ...m,
          steelMT: Number(m.steelMT.toFixed(2)),
          directOpex: Math.round(directOpex),
          totalOpex: Math.round(totalOpex),
          productionCompletedPcs: Math.round(productionCompletedPcs),
          unitCost,
          qualityYieldPct,
        };
      })
      .filter((m) => m.totalOpex > 0 || m.productionCompletedPcs > 0 || m.steelMT > 0 || m.hasDailyLogbook);

    const machines = machinesRes.rows.map((m: any) => ({
      code: m.machine_code,
      name: m.machine_name,
      type: m.machine_type,
      vendor: m.vendor_name,
      status: m.status || 'ACTIVE',
      poDate: m.po_date,
      baseCost: Math.round(n(m.base_cost)),
      gstAmount: Math.round(n(m.gst_amount)),
      totalCost: Math.round(n(m.total_cost)),
      billedTotal: Math.round(n(m.billed_total)),
    }));

    const capexSummary = {
      machineCount: machines.length,
      baseCost: machines.reduce((s, m) => s + m.baseCost, 0),
      gstAmount: machines.reduce((s, m) => s + m.gstAmount, 0),
      totalCost: machines.reduce((s, m) => s + m.totalCost, 0),
      billedTotal: machines.reduce((s, m) => s + m.billedTotal, 0),
      machines,
    };

    const vendorSpendRows = vendorSpendRes.rows.map((r: any) => ({
      vendorName: r.vendor_name,
      vendorType: r.vendor_type,
      month: r.ym,
      fy: getFinancialYear(r.ym),
      spendBase: Math.round(n(r.spend_base)),
      spendTotal: Math.round(n(r.spend_total)),
      docCount: n(r.doc_count),
    }));

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      userRole: user.role,
      months,
      dailyLog: dmpDailyRes.rows,
      vendorSpendRows,
      stockSnapshot,
      capexSummary,
      documentHealth: {
        total: n(docStatsRes.rows[0]?.total),
        verified: n(docStatsRes.rows[0]?.verified),
        pending: n(docStatsRes.rows[0]?.pending),
        rejected: n(docStatsRes.rows[0]?.rejected),
        activeVendors: n(vendorCountRes.rows[0]?.cnt),
        categoryBreakdown: categoryDistRes.rows.map((r: any) => ({
          category: r.category_code,
          capexOrOpex: r.capex_or_opex,
          lines: n(r.line_count),
          taxableSum: Math.round(n(r.taxable_sum)),
        })),
      },
    });
  } catch (error: any) {
    console.error('Executive Dashboard API Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to load executive dashboard' }, { status: 500 });
  }
}
