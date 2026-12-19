import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { getSessionUser, hasAnyRole, ROLE_GROUPS } from '@/lib/auth';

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

function getFinancialYear(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (m >= 4) return `FY ${y}-${String(y + 1).slice(2)}`;
  return `FY ${y - 1}-${String(y).slice(2)}`;
}

async function ensureOverheadsTable() {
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
}

export async function GET(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyRole(user, ROLE_GROUPS.EXECUTIVE_VIEW)) {
      return NextResponse.json(
        { error: 'Forbidden: FY Output & Investment financials are restricted to management and accounts roles.' },
        { status: 403 }
      );
    }

    await ensureOverheadsTable();

    const url = new URL(req.url);
    const period = url.searchParams.get('period') || 'FROM_FIRST_MACHINE';

    const [inwRes, outRes, expRes, recRes, dmpRes, ovhRes, capexRes] = await Promise.all([
      pool.query(`
        SELECT
          to_char(entry_date, 'YYYY-MM') AS ym,
          flow_stage,
          invoice_number,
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
          COALESCE(e.amount, 0)::numeric AS base_amt,
          COALESCE(e.gst_amount, 0)::numeric AS gst_amt
        FROM monthly_expenses e
        LEFT JOIN documents d ON d.id = e.document_id
        WHERE COALESCE(d.is_duplicate, false) = false
          AND e.expense_month IS NOT NULL
      `),
      pool.query(`
        SELECT * FROM monthly_production_reconciliation
      `),
      pool.query(`
        SELECT
          month_key AS ym,
          COUNT(*)::int AS logged_days,
          COALESCE(SUM(shifts_count), 0)::numeric AS shifts,
          COALESCE(SUM(cnc_day + cnc_night), 0)::int AS cnc_ok,
          COALESCE(SUM(tap1_day + tap1_night + tap2_day + tap2_night + tap3_day + tap3_night), 0)::int AS tap_ok,
          COALESCE(SUM(slit1_day + slit1_night + slit2_day + slit2_night + slit3_day + slit3_night), 0)::int AS slit_ok,
          COALESCE(SUM(spring_day + spring_night), 0)::int AS spring_ok,
          COALESCE(SUM(store_dispatched_qty), 0)::int AS store_sent
        FROM daily_machine_production
        GROUP BY month_key
      `),
      pool.query(`SELECT * FROM monthly_fixed_overheads ORDER BY month_key ASC`),
      pool.query(`
        SELECT
          COUNT(*)::int AS cnt,
          COALESCE(SUM(total_cost), 0)::numeric AS total_capex,
          MIN(po_date)::text AS first_machine_po_date,
          MIN(invoice_date)::text AS first_machine_invoice_date
        FROM machines
      `),
    ]);

    interface MonthRow {
      month: string;
      label: string;
      fy: string;
      steelMT: number;
      steelKg: number;
      steelSpend: number;
      steelGst: number;
      cuttingSpend: number;
      cncSpend: number;
      htSpend: number;
      toolsSpend: number;
      directGst: number;
      laborWages: number;
      factoryRent: number;
      electricityPower: number;
      adminMisc: number;
      headcount: number;
      overheadNotes: string;
      cncInwardPcs: number;
      inHouseCncPcs: number;
      tappingPcs: number;
      slittingPcs: number;
      springPcs: number;
      htInwardPcs: number;
      htOutwardPcs: number;
      storeDispatchedPcs: number;
      shiftsLogged: number;
      hasDailyLogbook: boolean;
      hasAuditedRecon: boolean;
      hasOverheads: boolean;
    }

    const map = new Map<string, MonthRow>();
    const ensureM = (ym: string | null): MonthRow | null => {
      if (!ym || !/^\d{4}-\d{2}$/.test(ym) || ym < '2023-04' || ym > '2028-03') return null;
      if (!map.has(ym)) {
        map.set(ym, {
          month: ym,
          label: formatMonthLabel(ym),
          fy: getFinancialYear(ym),
          steelMT: 0,
          steelKg: 0,
          steelSpend: 0,
          steelGst: 0,
          cuttingSpend: 0,
          cncSpend: 0,
          htSpend: 0,
          toolsSpend: 0,
          directGst: 0,
          laborWages: 0,
          factoryRent: 0,
          electricityPower: 0,
          adminMisc: 0,
          headcount: 0,
          overheadNotes: '',
          cncInwardPcs: 0,
          inHouseCncPcs: 0,
          tappingPcs: 0,
          slittingPcs: 0,
          springPcs: 0,
          htInwardPcs: 0,
          htOutwardPcs: 0,
          storeDispatchedPcs: 0,
          shiftsLogged: 0,
          hasDailyLogbook: false,
          hasAuditedRecon: false,
          hasOverheads: false,
        });
      }
      return map.get(ym)!;
    };

    // Pre-populate continuous monthly calendar from Apr 2023 through latest active month (e.g. Dec 2026)
    // so every Financial Year (FY 2023-24, FY 2024-25, FY 2025-26, FY 2026-27) has complete rows ready for Labor/Rent entry!
    const nowYm = new Date().toISOString().slice(0, 7);
    const endYm = nowYm > '2026-11' ? nowYm : '2026-11';
    {
      let y = 2023;
      let m = 4;
      while (`${y}-${String(m).padStart(2, '0')}` <= endYm) {
        ensureM(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
    }

    // Track steel invoice numbers already recorded in inward_registry to guarantee ZERO double counting
    const steelInvoicesInInward = new Set<string>();

    for (const r of inwRes.rows) {
      const m = ensureM(r.ym);
      if (!m) continue;
      if (r.flow_stage === 'RAW_MATERIAL_STEEL') {
        const kg = n(r.kg);
        const mt = n(r.mt) || kg / 1000;
        m.steelKg += kg;
        m.steelMT += mt;
        m.steelSpend += n(r.base_amt);
        m.steelGst += n(r.gst_amt);
        if (r.invoice_number) {
          steelInvoicesInInward.add(String(r.invoice_number).replace(/[^A-Z0-9]/gi, '').toUpperCase());
        }
      } else if (r.flow_stage === 'CNC_WEDGES_INWARD') {
        m.cncInwardPcs += n(r.pcs);
      } else if (r.flow_stage === 'HEAT_TREATMENT_INWARD') {
        m.htInwardPcs += n(r.pcs);
      }
    }

    for (const o of outRes.rows) {
      const m = ensureM(o.ym);
      if (!m) continue;
      if (o.flow_stage === 'FINISHED_WEDGE_DISPATCH') {
        m.storeDispatchedPcs += n(o.pcs);
      } else if (o.flow_stage === 'OUTWARD_TO_HEAT_TREATMENT') {
        m.htOutwardPcs += n(o.pcs);
      }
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
          m.steelGst += gst;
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
      } else {
        m.toolsSpend += base;
        m.directGst += gst;
      }
    }

    // Merge live daily machine production logbook
    for (const d of dmpRes.rows) {
      const m = ensureM(d.ym);
      if (!m) continue;
      m.hasDailyLogbook = true;
      m.shiftsLogged = n(d.shifts);
      m.inHouseCncPcs = Math.max(m.inHouseCncPcs, n(d.cnc_ok));
      m.tappingPcs = Math.max(m.tappingPcs, n(d.tap_ok));
      m.slittingPcs = Math.max(m.slittingPcs, n(d.slit_ok));
      m.springPcs = Math.max(m.springPcs, n(d.spring_ok));
      m.storeDispatchedPcs = Math.max(m.storeDispatchedPcs, n(d.store_sent));
    }

    // Merge audited monthly reconciliation (e.g. October 2026 Page 4 signed logbook totals)
    for (const r of recRes.rows) {
      const m = ensureM(r.month_key);
      if (!m) continue;
      m.hasAuditedRecon = Boolean(r.is_locked_audited);
      m.inHouseCncPcs = Math.max(m.inHouseCncPcs, n(r.official_cnc_ok));
      m.tappingPcs = Math.max(m.tappingPcs, n(r.official_tap1_ok) + n(r.official_tap2_ok) + n(r.official_tap3_ok));
      m.slittingPcs = Math.max(m.slittingPcs, n(r.official_overall_slitting));
      m.springPcs = Math.max(m.springPcs, n(r.official_spring_ok));
      m.storeDispatchedPcs = Math.max(m.storeDispatchedPcs, n(r.sent_to_store_qty));
      if (n(r.cnc_input_total) > 0) {
        // Use authoritative signed October CNC Finish Input (86,541) vs raw DC inflow
        m.cncInwardPcs = Math.max(m.cncInwardPcs, n(r.cnc_input_total));
      }
    }

    // Merge monthly fixed overheads (Labor, Factory Rent, Electricity/EB, Admin/Misc)
    for (const o of ovhRes.rows) {
      const m = ensureM(o.month_key);
      if (!m) continue;
      m.laborWages = n(o.labor_wages);
      m.factoryRent = n(o.factory_rent);
      m.electricityPower = n(o.electricity_power);
      m.adminMisc = n(o.admin_misc);
      m.headcount = n(o.headcount);
      m.overheadNotes = o.notes || '';
      m.hasOverheads = m.laborWages + m.factoryRent + m.electricityPower + m.adminMisc > 0;
    }

    // Compute finalized monthly objects chronologically
    const allFinalized = Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => {
        const directOpexBase = m.steelSpend + m.cuttingSpend + m.cncSpend + m.htSpend + m.toolsSpend;
        const fixedOverheads = m.laborWages + m.factoryRent + m.electricityPower + m.adminMisc;
        const totalOperatingInvestment = directOpexBase + fixedOverheads;
        const totalGst = m.steelGst + m.directGst;
        const totalWithGst = totalOperatingInvestment + totalGst;

        // PRODUCTION COMPLETED (Overall manufacturing volume — NOT restricted to Store Dispatch!)
        // When shopfloor logbook exists (e.g. Oct 2026: 86,489 tapped / 78,845 slitted / 86,541 CNC input),
        // reflect actual completed manufacturing output (max of Slitting, Tapping, CNC Finish, HT Inward).
        const productionCompletedPcs = m.hasAuditedRecon
          ? Math.max(m.slittingPcs, m.tappingPcs) // Oct 2026: 86,489 Tapped / 78,845 Slitted completed
          : Math.max(m.slittingPcs, m.htInwardPcs, m.cncInwardPcs);

        const actualCashCostPerWedge =
          productionCompletedPcs > 0
            ? Number((totalOperatingInvestment / productionCompletedPcs).toFixed(2))
            : 0;

        // Normalized true unit manufacturing cost (eliminates 20-ton bulk steel buying month distortion!)
        const avgSteelRate = m.steelKg > 0 && m.steelSpend > 0 ? m.steelSpend / m.steelKg : 71.5;
        const steelUnit = Number((avgSteelRate / 6.6).toFixed(2));
        const cuttingUnit = m.cuttingSpend > 0 && productionCompletedPcs > 0 ? Number(Math.min(1.5, m.cuttingSpend / productionCompletedPcs).toFixed(2)) : 0.25;
        const cncUnit = m.cncSpend > 0 && m.cncInwardPcs > 0 ? Number(Math.min(16, m.cncSpend / m.cncInwardPcs).toFixed(2)) : 10.2;
        const htUnit = m.htSpend > 0 && m.htInwardPcs > 0 ? Number(Math.min(4.5, m.htSpend / m.htInwardPcs).toFixed(2)) : 1.95;
        const toolsUnit = m.toolsSpend > 0 && productionCompletedPcs > 0 ? Number(Math.min(6, m.toolsSpend / productionCompletedPcs).toFixed(2)) : 0.95;
        const overheadUnit = fixedOverheads > 0 && productionCompletedPcs > 0 ? Number((fixedOverheads / productionCompletedPcs).toFixed(2)) : 0;
        const normalizedCostPerWedge =
          productionCompletedPcs > 0
            ? Number((steelUnit + cuttingUnit + cncUnit + htUnit + toolsUnit + overheadUnit).toFixed(2))
            : 0;

        const jobWorkSpend = m.cuttingSpend + m.cncSpend + m.htSpend;
        const pendingFlags: string[] = [];
        if (!m.hasOverheads && productionCompletedPcs > 0) pendingFlags.push('Labor/Rent Pending');
        if (m.month >= '2026-09' && m.cncSpend === 0 && productionCompletedPcs > 0) pendingFlags.push('CNC/HT Bills Pending');

        return {
          month: m.month,
          label: m.label,
          fy: m.fy,
          steelMT: Number(m.steelMT.toFixed(3)),
          steelSpend: Math.round(m.steelSpend),
          cuttingSpend: Math.round(m.cuttingSpend),
          cncSpend: Math.round(m.cncSpend),
          htSpend: Math.round(m.htSpend),
          jobWorkSpend: Math.round(jobWorkSpend),
          toolsSpend: Math.round(m.toolsSpend),
          directOpexBase: Math.round(directOpexBase),
          laborWages: Math.round(m.laborWages),
          factoryRent: Math.round(m.factoryRent),
          electricityPower: Math.round(m.electricityPower),
          adminMisc: Math.round(m.adminMisc),
          fixedOverheads: Math.round(fixedOverheads),
          headcount: m.headcount,
          overheadNotes: m.overheadNotes,
          totalOperatingInvestment: Math.round(totalOperatingInvestment),
          totalGst: Math.round(totalGst),
          totalWithGst: Math.round(totalWithGst),
          productionCompletedPcs: Math.round(productionCompletedPcs),
          cncInwardPcs: Math.round(m.cncInwardPcs),
          inHouseCncPcs: Math.round(m.inHouseCncPcs),
          tappingPcs: Math.round(m.tappingPcs),
          slittingPcs: Math.round(m.slittingPcs),
          springPcs: Math.round(m.springPcs),
          htInwardPcs: Math.round(m.htInwardPcs),
          storeDispatchedPcs: Math.round(m.storeDispatchedPcs),
          wipRetentionDelta: Math.round(productionCompletedPcs - m.storeDispatchedPcs),
          shiftsLogged: m.shiftsLogged,
          actualCashCostPerWedge,
          normalizedCostPerWedge,
          overheadCostPerWedge: overheadUnit,
          wedgesPerWorker: m.headcount > 0 ? Math.round(productionCompletedPcs / m.headcount) : 0,
          hasDailyLogbook: m.hasDailyLogbook,
          hasAuditedRecon: m.hasAuditedRecon,
          hasOverheads: m.hasOverheads,
          statusFlags: pendingFlags,
        };
      });

    // First machine milestone anchors from PostgreSQL `machines`
    const firstMachinePoDate = capexRes.rows[0]?.first_machine_po_date || '2024-04-01';
    const firstMachineInvDate = capexRes.rows[0]?.first_machine_invoice_date || '2024-07-06';
    const firstMachineMonth = firstMachinePoDate.slice(0, 7); // '2024-04'

    // Compute +6 months commissioning start ('2024-10') and -6 months pre-setup ('2023-10')
    const addMonths = (ym: string, delta: number) => {
      const [yy, mm] = ym.split('-').map(Number);
      const dt = new Date(Date.UTC(yy, mm - 1 + delta, 1));
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    };
    const sixMonthsAfterFirstMachine = addMonths(firstMachineMonth, 6); // '2024-10'
    const sixMonthsBeforeFirstMachine = addMonths(firstMachineMonth, -6); // '2023-10'

    // Period filtering — starts from FY 2023-24 with machine-milestone presets + individual Financial Years
    const filterByPeriod = (rows: typeof allFinalized, p: string) => {
      if (p === 'FY2023_24') return rows.filter((r) => r.month >= '2023-04' && r.month <= '2024-03');
      if (p === 'FY2024_25') return rows.filter((r) => r.month >= '2024-04' && r.month <= '2025-03');
      if (p === 'FY2025_26') return rows.filter((r) => r.month >= '2025-04' && r.month <= '2026-03');
      if (p === 'FY2026_27') return rows.filter((r) => r.month >= '2026-04' && r.month <= '2027-03');
      if (p === 'PLUS_6M_FIRST_MACHINE') return rows.filter((r) => r.month >= sixMonthsAfterFirstMachine);
      if (p === 'MINUS_6M_FIRST_MACHINE') return rows.filter((r) => r.month >= sixMonthsBeforeFirstMachine);
      if (p === 'SINCE_APR_2025') return rows.filter((r) => r.month >= '2025-04');
      if (p === 'ALL_SINCE_2023') return rows.filter((r) => r.month >= '2023-04');
      // Default: FROM_FIRST_MACHINE (April 2024 — 1st machine purchase date to Present)
      return rows.filter((r) => r.month >= firstMachineMonth);
    };

    const aggregate = (rows: typeof allFinalized) => {
      const steelMT = Number(rows.reduce((s, r) => s + r.steelMT, 0).toFixed(3));
      const steelSpend = rows.reduce((s, r) => s + r.steelSpend, 0);
      const cuttingSpend = rows.reduce((s, r) => s + r.cuttingSpend, 0);
      const cncSpend = rows.reduce((s, r) => s + r.cncSpend, 0);
      const htSpend = rows.reduce((s, r) => s + r.htSpend, 0);
      const jobWorkSpend = rows.reduce((s, r) => s + r.jobWorkSpend, 0);
      const toolsSpend = rows.reduce((s, r) => s + r.toolsSpend, 0);
      const directOpexBase = rows.reduce((s, r) => s + r.directOpexBase, 0);
      const laborWages = rows.reduce((s, r) => s + r.laborWages, 0);
      const factoryRent = rows.reduce((s, r) => s + r.factoryRent, 0);
      const electricityPower = rows.reduce((s, r) => s + r.electricityPower, 0);
      const adminMisc = rows.reduce((s, r) => s + r.adminMisc, 0);
      const fixedOverheads = rows.reduce((s, r) => s + r.fixedOverheads, 0);
      const totalOperatingInvestment = rows.reduce((s, r) => s + r.totalOperatingInvestment, 0);
      const totalGst = rows.reduce((s, r) => s + r.totalGst, 0);
      const totalWithGst = rows.reduce((s, r) => s + r.totalWithGst, 0);
      const productionCompletedPcs = rows.reduce((s, r) => s + r.productionCompletedPcs, 0);
      const storeDispatchedPcs = rows.reduce((s, r) => s + r.storeDispatchedPcs, 0);
      const cncInwardPcs = rows.reduce((s, r) => s + r.cncInwardPcs, 0);
      const htInwardPcs = rows.reduce((s, r) => s + r.htInwardPcs, 0);
      const activeMonths = rows.filter((r) => r.productionCompletedPcs > 0).length;

      const avgCostPerWedgeCash =
        productionCompletedPcs > 0
          ? Number((totalOperatingInvestment / productionCompletedPcs).toFixed(2))
          : 0;

      const weightedNormalized =
        productionCompletedPcs > 0
          ? Number(
              (
                rows.reduce((s, r) => s + r.normalizedCostPerWedge * r.productionCompletedPcs, 0) /
                productionCompletedPcs
              ).toFixed(2)
            )
          : 0;

      const peakMonth =
        rows.length > 0
          ? [...rows].sort((a, b) => b.productionCompletedPcs - a.productionCompletedPcs)[0]
          : null;

      return {
        monthsCount: rows.length,
        activeMonths,
        steelMT,
        steelSpend,
        cuttingSpend,
        cncSpend,
        htSpend,
        jobWorkSpend,
        toolsSpend,
        directOpexBase,
        laborWages,
        factoryRent,
        electricityPower,
        adminMisc,
        fixedOverheads,
        totalOperatingInvestment,
        totalGst,
        totalWithGst,
        productionCompletedPcs,
        storeDispatchedPcs,
        cncInwardPcs,
        htInwardPcs,
        avgMonthlyProduction: activeMonths > 0 ? Math.round(productionCompletedPcs / activeMonths) : 0,
        avgCostPerWedgeCash,
        weightedNormalizedCostPerWedge: weightedNormalized,
        peakMonth: peakMonth
          ? { month: peakMonth.month, label: peakMonth.label, pcs: peakMonth.productionCompletedPcs }
          : null,
      };
    };

    const filteredMonths = filterByPeriod(allFinalized, period);
    const fy2324Summary = aggregate(filterByPeriod(allFinalized, 'FY2023_24'));
    const fy2425Summary = aggregate(filterByPeriod(allFinalized, 'FY2024_25'));
    const fy2526Summary = aggregate(filterByPeriod(allFinalized, 'FY2025_26'));
    const fy2627Summary = aggregate(filterByPeriod(allFinalized, 'FY2026_27'));
    const selectedTotals = aggregate(filteredMonths);

    return NextResponse.json({
      ok: true,
      period,
      months: filteredMonths,
      totals: selectedTotals,
      milestones: {
        firstMachinePoDate,
        firstMachineInvoiceDate: firstMachineInvDate,
        firstMachineMonth,
        sixMonthsAfterFirstMachine,
        sixMonthsBeforeFirstMachine,
        firstMachineName: 'Slitting #1 (Accurate) & Tapping #1 (ReForm)',
      },
      fyComparison: {
        fy2324: fy2324Summary,
        fy2425: fy2425Summary,
        fy2526: fy2526Summary,
        fy2627: fy2627Summary,
      },
      excludedCapexReference: {
        machineCount: n(capexRes.rows[0]?.cnt || 12),
        totalCapexINR: Math.round(n(capexRes.rows[0]?.total_capex || 5836770)),
        note: 'Plant machinery CAPEX is strictly excluded from all operating investments and wedge cost figures (Section 34).',
      },
    });
  } catch (err: any) {
    console.error('GET /api/management-summary error:', err);
    return NextResponse.json({ error: err.message || 'Failed to compute management report' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyRole(user, ROLE_GROUPS.FINANCE_AND_TALLY)) {
      return NextResponse.json(
        { error: 'Forbidden: Only Super Admin, Executive, Plant Manager, or Accounts Admin can update monthly overheads.' },
        { status: 403 }
      );
    }

    await ensureOverheadsTable();

    const body = await req.json();
    const monthKey = String(body.month_key || body.month || '').trim();
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return NextResponse.json({ error: 'Valid month (YYYY-MM) is required.' }, { status: 400 });
    }

    const laborWages = Math.max(0, n(body.labor_wages));
    const factoryRent = Math.max(0, n(body.factory_rent));
    const electricityPower = Math.max(0, n(body.electricity_power));
    const adminMisc = Math.max(0, n(body.admin_misc));
    const headcount = Math.max(0, parseInt(String(body.headcount || '0'), 10) || 0);
    const notes = String(body.notes || '').trim();

    await pool.query(
      `
      INSERT INTO monthly_fixed_overheads (
        month_key, labor_wages, factory_rent, electricity_power, admin_misc, headcount, notes, updated_by, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
      ON CONFLICT (month_key) DO UPDATE SET
        labor_wages = EXCLUDED.labor_wages,
        factory_rent = EXCLUDED.factory_rent,
        electricity_power = EXCLUDED.electricity_power,
        admin_misc = EXCLUDED.admin_misc,
        headcount = EXCLUDED.headcount,
        notes = EXCLUDED.notes,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW()
      `,
      [monthKey, laborWages, factoryRent, electricityPower, adminMisc, headcount, notes, user.id]
    );

    return NextResponse.json({
      ok: true,
      message: `Saved Labor, Rent & Overheads for ${formatMonthLabel(monthKey)} — Management Dashboard & Cost/Wedge updated live.`,
    });
  } catch (err: any) {
    console.error('POST /api/management-summary error:', err);
    return NextResponse.json({ error: err.message || 'Failed to save monthly overheads' }, { status: 500 });
  }
}
