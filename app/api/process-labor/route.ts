import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { getSessionUser, hasAnyRole, ROLE_GROUPS } from '@/lib/auth';

export const dynamic = 'force-dynamic';

function n(v: any): number {
  const x = Number(v);
  return isNaN(x) ? 0 : x;
}

export interface ProcessCatalogDef {
  code: string;
  seq: number;
  name: string;
  shortName: string;
  category: 'MATERIAL_PREP' | 'MACHINING' | 'ASSEMBLY' | 'TOOL_ROOM' | 'FINISHING';
  workMode: string;
  outputUnit: string;
  isHighLabor: boolean;
  stdPcsPerOperatorHour: number; // Benchmark used strictly for forward manpower planning simulator
  color: string;
}

export const PROCESS_LABOR_CATALOG: ProcessCatalogDef[] = [
  {
    code: 'ROD_CUTTING',
    seq: 1,
    name: '20MnCr5 Rod Cutting for CNC Vendor',
    shortName: '20MnCr5 Rod Cutting',
    category: 'MATERIAL_PREP',
    workMode: 'Bandsaw Cutting Yard (Sri Murugan / Prep)',
    outputUnit: 'rods',
    isHighLabor: false,
    stdPcsPerOperatorHour: 85,
    color: '#0f2747',
  },
  {
    code: 'CNC_TURNING',
    seq: 2,
    name: 'In-House CNC Turning (ACE Lathe)',
    shortName: 'CNC Turning',
    category: 'MACHINING',
    workMode: '1× ACE CNC Lathe (Day + Night)',
    outputUnit: 'pcs',
    isHighLabor: false,
    stdPcsPerOperatorHour: 22,
    color: '#1d4ed8',
  },
  {
    code: 'TAPPING',
    seq: 3,
    name: 'In-House Tapping (T1 / T2 / T3)',
    shortName: 'Tapping (T1–T3)',
    category: 'MACHINING',
    workMode: '3× ReForm Tapping Machines',
    outputUnit: 'pcs',
    isHighLabor: false,
    stdPcsPerOperatorHour: 155,
    color: '#0d9488',
  },
  {
    code: 'SLITTING',
    seq: 4,
    name: 'In-House Slitting (S1 / S2 / S3)',
    shortName: 'Slitting (S1–S3)',
    category: 'MACHINING',
    workMode: '3× Accurate Slitting Machines',
    outputUnit: 'pcs',
    isHighLabor: false,
    stdPcsPerOperatorHour: 145,
    color: '#059669',
  },
  {
    code: 'SPRING_ASSEMBLY',
    seq: 5,
    name: 'Spring Assembly',
    shortName: 'Spring Assembly',
    category: 'ASSEMBLY',
    workMode: 'Manual High-Labor Assembly Bench',
    outputUnit: 'pcs',
    isHighLabor: true,
    stdPcsPerOperatorHour: 55,
    color: '#c89b3c',
  },
  {
    code: 'SAW_BLADE_REGRINDING',
    seq: 6,
    name: 'Regrinding of Saw Blade',
    shortName: 'Saw Blade Regrinding',
    category: 'TOOL_ROOM',
    workMode: 'Tool Room · Steel Magic Re-Grinder',
    outputUnit: 'blades',
    isHighLabor: false,
    stdPcsPerOperatorHour: 3,
    color: '#7c3aed',
  },
  {
    code: 'TAPPING_REGRINDING',
    seq: 7,
    name: 'Tapping Regrinding',
    shortName: 'Tapping Regrinding',
    category: 'TOOL_ROOM',
    workMode: 'Tool Room · Bhavya Tap Re-Grinder',
    outputUnit: 'taps',
    isHighLabor: false,
    stdPcsPerOperatorHour: 4,
    color: '#db2777',
  },
  {
    code: 'HEAT_TREATMENT_COORD',
    seq: 8,
    name: 'Heat Treatment Handling & QC',
    shortName: 'Heat Treatment & QC',
    category: 'FINISHING',
    workMode: 'HT Lot Dispatch, Receiving & Hardness QC',
    outputUnit: 'pcs',
    isHighLabor: false,
    stdPcsPerOperatorHour: 220,
    color: '#ea580c',
  },
  {
    code: 'PACKING_DISPATCH',
    seq: 9,
    name: 'Packing & Store Dispatch',
    shortName: 'Packing & Dispatch',
    category: 'FINISHING',
    workMode: 'Weighing, Crating & Store Dispatch',
    outputUnit: 'pcs',
    isHighLabor: false,
    stdPcsPerOperatorHour: 180,
    color: '#475569',
  },
];

async function ensureLaborTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS process_labor_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      month_key TEXT NOT NULL,
      process_code TEXT NOT NULL,
      process_name TEXT NOT NULL,
      operators_count NUMERIC(8,2) DEFAULT 0,
      working_days NUMERIC(6,2) DEFAULT 0,
      hours_per_day NUMERIC(6,2) DEFAULT 8,
      regular_hours NUMERIC(10,2) DEFAULT 0,
      overtime_hours NUMERIC(10,2) DEFAULT 0,
      total_labor_hours NUMERIC(10,2) DEFAULT 0,
      hourly_wage_rate NUMERIC(10,2) DEFAULT 0,
      labor_cost_inr NUMERIC(14,2) DEFAULT 0,
      machine_hours NUMERIC(10,2) DEFAULT 0,
      output_qty NUMERIC(14,2) DEFAULT 0,
      output_unit TEXT DEFAULT 'pcs',
      notes TEXT DEFAULT '',
      updated_by UUID NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (month_key, process_code)
    );
  `);
}

function getFyRange(fy: string): { start: string; end: string } | null {
  const m = fy.match(/^FY\s*(\d{4})-(\d{2})$/i);
  if (!m) return null;
  const startYear = Number(m[1]);
  return { start: `${startYear}-04`, end: `${startYear + 1}-03` };
}

export async function GET(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    await ensureLaborTables();

    const url = new URL(req.url);
    const mode = url.searchParams.get('mode') || 'MONTH'; // MONTH | FY | ALL
    const requestedMonth = url.searchParams.get('month') || '2026-10';
    const requestedFy = url.searchParams.get('fy') || 'FY 2026-27';

    // Determine active SQL month filter
    let monthWhereLogs = '';
    let monthWhereDate = '';
    let monthWhereExp = '';
    let params: any[] = [];

    if (mode === 'MONTH' && /^\d{4}-\d{2}$/.test(requestedMonth)) {
      monthWhereLogs = 'WHERE month_key = $1';
      monthWhereDate = `WHERE to_char(entry_date, 'YYYY-MM') = $1`;
      monthWhereExp = `WHERE to_char(e.expense_month, 'YYYY-MM') = $1`;
      params = [requestedMonth];
    } else if (mode === 'FY') {
      const range = getFyRange(requestedFy);
      if (range) {
        monthWhereLogs = 'WHERE month_key >= $1 AND month_key <= $2';
        monthWhereDate = `WHERE to_char(entry_date, 'YYYY-MM') >= $1 AND to_char(entry_date, 'YYYY-MM') <= $2`;
        monthWhereExp = `WHERE to_char(e.expense_month, 'YYYY-MM') >= $1 AND to_char(e.expense_month, 'YYYY-MM') <= $2`;
        params = [range.start, range.end];
      }
    }

    const [
      logsRes,
      allMonthsRes,
      dmpRes,
      recRes,
      inwRes,
      outRes,
      expRes,
      rodsRes,
      monthlyTrendRes,
    ] = await Promise.all([
      pool.query(`SELECT * FROM process_labor_logs ${monthWhereLogs} ORDER BY month_key DESC, process_code ASC`, params),
      pool.query(`
        SELECT DISTINCT m FROM (
          SELECT month_key AS m FROM process_labor_logs
          UNION SELECT month_key AS m FROM daily_machine_production
          UNION SELECT month_key AS m FROM monthly_production_reconciliation
          UNION SELECT to_char(expense_month, 'YYYY-MM') AS m FROM monthly_expenses WHERE expense_month IS NOT NULL
        ) x
        WHERE m ~ '^\\d{4}-\\d{2}$' AND m >= '2024-04'
        ORDER BY m DESC
      `),
      pool.query(
        `
        SELECT
          COUNT(*)::int AS logged_days,
          COALESCE(SUM(shifts_count), 0)::numeric AS shifts,
          COALESCE(SUM(cnc_day + cnc_night), 0)::int AS cnc_ok,
          COALESCE(SUM(tap1_day + tap1_night + tap2_day + tap2_night + tap3_day + tap3_night), 0)::int AS tap_ok,
          COALESCE(SUM(slit1_day + slit1_night + slit2_day + slit2_night + slit3_day + slit3_night), 0)::int AS slit_ok,
          COALESCE(SUM(spring_day + spring_night), 0)::int AS spring_ok,
          COALESCE(SUM(regrind_slit_cutters), 0)::int AS regrind_saw,
          COALESCE(SUM(regrind_taps), 0)::int AS regrind_tap,
          COALESCE(SUM(store_dispatched_qty), 0)::int AS store_sent
        FROM daily_machine_production
        ${monthWhereLogs}
        `,
        params
      ),
      pool.query(`SELECT * FROM monthly_production_reconciliation ${monthWhereLogs}`, params),
      pool.query(
        `
        SELECT flow_stage, COALESCE(SUM(qty), 0)::numeric AS pcs, COALESCE(SUM(weight_in_kg), 0)::numeric AS kg
        FROM inward_registry
        ${monthWhereDate}
        GROUP BY flow_stage
        `,
        params
      ),
      pool.query(
        `
        SELECT flow_stage, COALESCE(SUM(qty), 0)::numeric AS pcs
        FROM outward_registry
        ${monthWhereDate}
        GROUP BY flow_stage
        `,
        params
      ),
      pool.query(
        `
        SELECT e.category, COALESCE(SUM(e.amount), 0)::numeric AS base_amt
        FROM monthly_expenses e
        LEFT JOIN documents d ON d.id = e.document_id
        ${monthWhereExp ? `${monthWhereExp} AND` : 'WHERE'} COALESCE(d.is_duplicate, false) = false
        GROUP BY e.category
        `,
        params
      ),
      // Pull actual bandsaw cut rod quantities from document_line_items
      pool.query(
        `
        SELECT COALESCE(SUM(dli.quantity), 0)::numeric AS rods_cut,
               COALESCE(SUM(dli.taxable_amount), 0)::numeric AS cutting_val
        FROM document_line_items dli
        JOIN documents d ON d.id = dli.document_id
        WHERE COALESCE(d.is_duplicate, false) = false
          AND (
            UPPER(COALESCE(dli.sub_category, '')) LIKE '%ROD CUTTING%'
            OR UPPER(COALESCE(dli.sub_category, '')) LIKE '%BANDSAW%'
          )
          ${mode === 'MONTH' ? `AND to_char(d.document_date, 'YYYY-MM') = $1` : mode === 'FY' && params.length === 2 ? `AND to_char(d.document_date, 'YYYY-MM') >= $1 AND to_char(d.document_date, 'YYYY-MM') <= $2` : ''}
        `,
        params
      ),
      pool.query(`
        SELECT
          month_key,
          COALESCE(SUM(total_labor_hours), 0)::numeric AS total_hours,
          COALESCE(SUM(labor_cost_inr), 0)::numeric AS total_cost,
          COALESCE(SUM(operators_count), 0)::numeric AS total_operators,
          COALESCE(SUM(CASE WHEN process_code = 'SPRING_ASSEMBLY' THEN total_labor_hours ELSE 0 END), 0)::numeric AS spring_hours
        FROM process_labor_logs
        GROUP BY month_key
        ORDER BY month_key ASC
      `),
    ]);

    // Aggregate saved labor logs by process_code
    const logByCode = new Map<string, any>();
    for (const row of logsRes.rows) {
      const existing = logByCode.get(row.process_code);
      if (!existing) {
        logByCode.set(row.process_code, {
          operatorsCount: n(row.operators_count),
          workingDays: n(row.working_days),
          hoursPerDay: n(row.hours_per_day) || 8,
          regularHours: n(row.regular_hours),
          overtimeHours: n(row.overtime_hours),
          totalLaborHours: n(row.total_labor_hours),
          hourlyWageRate: n(row.hourly_wage_rate),
          laborCostInr: n(row.labor_cost_inr),
          machineHours: n(row.machine_hours),
          manualOutputQty: n(row.output_qty),
          notes: row.notes || '',
          hasEntry: true,
        });
      } else {
        // Multi-month aggregation (FY / ALL)
        existing.operatorsCount = Math.max(existing.operatorsCount, n(row.operators_count));
        existing.workingDays += n(row.working_days);
        existing.regularHours += n(row.regular_hours);
        existing.overtimeHours += n(row.overtime_hours);
        existing.totalLaborHours += n(row.total_labor_hours);
        existing.laborCostInr += n(row.labor_cost_inr);
        existing.machineHours += n(row.machine_hours);
        existing.manualOutputQty += n(row.output_qty);
        existing.hourlyWageRate = existing.totalLaborHours > 0 ? existing.laborCostInr / existing.totalLaborHours : existing.hourlyWageRate;
      }
    }

    // Aggregate live output & direct spend from ERP tables
    const dmp = dmpRes.rows[0] || {};
    let recCnc = 0, recTap = 0, recSlit = 0, recSpring = 0, recHt = 0, recStore = 0;
    for (const r of recRes.rows) {
      recCnc += n(r.official_cnc_ok);
      recTap += n(r.official_tap1_ok) + n(r.official_tap2_ok) + n(r.official_tap3_ok);
      recSlit += n(r.official_overall_slitting);
      recSpring += n(r.official_spring_ok);
      recHt += n(r.ht_done_qty);
      recStore += n(r.sent_to_store_qty);
    }

    const inwMap = new Map<string, number>();
    for (const r of inwRes.rows) inwMap.set(r.flow_stage, n(r.pcs));
    const outMap = new Map<string, number>();
    for (const r of outRes.rows) outMap.set(r.flow_stage, n(r.pcs));
    const expMap = new Map<string, number>();
    for (const r of expRes.rows) expMap.set(r.category, n(r.base_amt));

    const liveOutputByCode: Record<string, number> = {
      ROD_CUTTING: Math.round(n(rodsRes.rows[0]?.rods_cut)),
      CNC_TURNING: Math.max(n(dmp.cnc_ok), recCnc),
      TAPPING: Math.max(n(dmp.tap_ok), recTap),
      SLITTING: Math.max(n(dmp.slit_ok), recSlit),
      SPRING_ASSEMBLY: Math.max(n(dmp.spring_ok), recSpring),
      SAW_BLADE_REGRINDING: n(dmp.regrind_saw),
      TAPPING_REGRINDING: n(dmp.regrind_tap),
      HEAT_TREATMENT_COORD: Math.max(inwMap.get('HEAT_TREATMENT_INWARD') || 0, recHt),
      PACKING_DISPATCH: Math.max(outMap.get('FINISHED_WEDGE_DISPATCH') || 0, n(dmp.store_sent), recStore),
    };

    const directSpendByCode: Record<string, number> = {
      ROD_CUTTING: Math.round(expMap.get('ROD_CUTTING') || n(rodsRes.rows[0]?.cutting_val) || 0),
      CNC_TURNING: Math.round(expMap.get('CNC_MACHINING') || 0),
      TAPPING: Math.round(expMap.get('TAPPING_TOOLS') || 0),
      SLITTING: Math.round(expMap.get('SLITTING_TOOLS') || 0),
      SPRING_ASSEMBLY: Math.round(expMap.get('SPRING') || 0),
      SAW_BLADE_REGRINDING: Math.round(expMap.get('SAW_BLADE_REGRINDING') || 0),
      TAPPING_REGRINDING: Math.round(expMap.get('TAPPING_REGRINDING') || 0),
      HEAT_TREATMENT_COORD: Math.round(expMap.get('HEAT_TREATMENT') || 0),
      PACKING_DISPATCH: Math.round(expMap.get('PACKING') || 0),
    };

    const rawRows = PROCESS_LABOR_CATALOG.map((def) => {
      const saved = logByCode.get(def.code);
      const liveOutput = liveOutputByCode[def.code] || 0;
      const effectiveOutput = saved?.manualOutputQty > 0 ? saved.manualOutputQty : liveOutput;
      const totalLaborHours = saved?.totalLaborHours || 0;
      const laborCostInr = saved?.laborCostInr || 0;
      const directSpendInr = directSpendByCode[def.code] || 0;

      // Estimated hours needed at benchmark if no manual labor logged yet (clearly flagged as benchmark estimate vs logged actual)
      const estBenchmarkHours =
        effectiveOutput > 0 && def.stdPcsPerOperatorHour > 0
          ? Number((effectiveOutput / def.stdPcsPerOperatorHour).toFixed(1))
          : 0;

      return {
        ...def,
        operatorsCount: saved?.operatorsCount || 0,
        workingDays: saved?.workingDays || n(dmp.logged_days) || 26,
        hoursPerDay: saved?.hoursPerDay || 8,
        regularHours: saved?.regularHours || 0,
        overtimeHours: saved?.overtimeHours || 0,
        totalLaborHours,
        hourlyWageRate: saved?.hourlyWageRate || 0,
        laborCostInr: Math.round(laborCostInr),
        machineHours: saved?.machineHours || 0,
        liveOutputQty: Math.round(liveOutput),
        outputQty: Math.round(effectiveOutput),
        directSpendInr,
        totalProcessCostInr: Math.round(directSpendInr + laborCostInr),
        laborCostPerUnit: effectiveOutput > 0 && laborCostInr > 0 ? Number((laborCostInr / effectiveOutput).toFixed(2)) : 0,
        outputPerLaborHour: totalLaborHours > 0 && effectiveOutput > 0 ? Number((effectiveOutput / totalLaborHours).toFixed(1)) : 0,
        estBenchmarkHours,
        notes: saved?.notes || '',
        hasLoggedLabor: Boolean(saved?.hasEntry && totalLaborHours > 0),
      };
    });

    const totalLaborHours = rawRows.reduce((s, r) => s + r.totalLaborHours, 0);
    const totalLaborCostInr = rawRows.reduce((s, r) => s + r.laborCostInr, 0);
    const totalDirectSpendInr = rawRows.reduce((s, r) => s + r.directSpendInr, 0);
    const totalOperators = rawRows.reduce((s, r) => s + r.operatorsCount, 0);
    const totalOvertimeHours = rawRows.reduce((s, r) => s + r.overtimeHours, 0);

    const processes = rawRows.map((r) => ({
      ...r,
      shareOfHoursPct: totalLaborHours > 0 ? Number(((r.totalLaborHours / totalLaborHours) * 100).toFixed(1)) : 0,
      shareOfLaborCostPct: totalLaborCostInr > 0 ? Number(((r.laborCostInr / totalLaborCostInr) * 100).toFixed(1)) : 0,
    }));

    const availableMonths: string[] = allMonthsRes.rows.map((r: any) => r.m);
    const curYm = new Date().toISOString().slice(0, 7);
    if (!availableMonths.includes(curYm)) availableMonths.unshift(curYm);
    if (!availableMonths.includes('2026-10')) availableMonths.push('2026-10');
    availableMonths.sort().reverse();

    const highestLaborProcess = [...processes].sort((a, b) => b.totalLaborHours - a.totalLaborHours)[0] || null;
    const springProcess = processes.find((p) => p.code === 'SPRING_ASSEMBLY') || null;

    return NextResponse.json({
      mode,
      month: requestedMonth,
      fy: requestedFy,
      availableMonths,
      summary: {
        totalLaborHours: Number(totalLaborHours.toFixed(1)),
        totalOvertimeHours: Number(totalOvertimeHours.toFixed(1)),
        totalLaborCostInr: Math.round(totalLaborCostInr),
        totalDirectSpendInr: Math.round(totalDirectSpendInr),
        combinedProcessCostInr: Math.round(totalLaborCostInr + totalDirectSpendInr),
        totalOperators: Number(totalOperators.toFixed(1)),
        avgHourlyWage: totalLaborHours > 0 ? Number((totalLaborCostInr / totalLaborHours).toFixed(2)) : 0,
        springLaborHours: springProcess?.totalLaborHours || 0,
        springLaborSharePct: springProcess?.shareOfHoursPct || 0,
        highestLaborProcessName: highestLaborProcess && highestLaborProcess.totalLaborHours > 0 ? highestLaborProcess.name : 'Spring Assembly (Benchmark Highest)',
        hasAnyLoggedLabor: totalLaborHours > 0,
      },
      processes,
      monthlyTrend: monthlyTrendRes.rows.map((r: any) => ({
        month: r.month_key,
        totalHours: Number(n(r.total_hours).toFixed(1)),
        totalCost: Math.round(n(r.total_cost)),
        totalOperators: Number(n(r.total_operators).toFixed(1)),
        springHours: Number(n(r.spring_hours).toFixed(1)),
      })),
    });
  } catch (error: any) {
    console.error('Process Labor GET error:', error);
    return NextResponse.json({ error: error.message || 'Failed to load process labor data' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyRole(user, ROLE_GROUPS.FINANCE_AND_TALLY)) {
      return NextResponse.json(
        { error: 'Forbidden: Only Super Admin, Executive, Plant Manager, or Accounts Admin can save process labor wages & plans.' },
        { status: 403 }
      );
    }

    await ensureLaborTables();

    const body = await req.json();
    const monthKey = String(body.month || body.monthKey || '').trim();
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return NextResponse.json({ error: 'Valid month (YYYY-MM) is required' }, { status: 400 });
    }

    const items: any[] = Array.isArray(body.processes) ? body.processes : body.process ? [body.process] : [];
    if (items.length === 0) {
      return NextResponse.json({ error: 'At least one process entry is required' }, { status: 400 });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const item of items) {
        const def = PROCESS_LABOR_CATALOG.find((c) => c.code === item.code || c.code === item.processCode);
        if (!def) continue;

        const operators = Math.max(0, n(item.operatorsCount));
        const workingDays = Math.max(0, n(item.workingDays));
        const hoursPerDay = Math.max(0, n(item.hoursPerDay) || 8);
        const regularHours =
          item.regularHours !== undefined && item.regularHours !== '' && n(item.regularHours) > 0
            ? n(item.regularHours)
            : Number((operators * workingDays * hoursPerDay).toFixed(2));
        const overtimeHours = Math.max(0, n(item.overtimeHours));
        const totalLaborHours = Number((regularHours + overtimeHours).toFixed(2));
        const hourlyWageRate = Math.max(0, n(item.hourlyWageRate));
        const laborCostInr =
          item.laborCostInr !== undefined && item.laborCostInr !== '' && n(item.laborCostInr) > 0 && hourlyWageRate === 0
            ? n(item.laborCostInr)
            : Number((totalLaborHours * hourlyWageRate).toFixed(2));
        const effectiveHourlyRate =
          hourlyWageRate > 0 ? hourlyWageRate : totalLaborHours > 0 ? Number((laborCostInr / totalLaborHours).toFixed(2)) : 0;
        const machineHours = Math.max(0, n(item.machineHours));
        const outputQty = Math.max(0, n(item.outputQty));
        const notes = String(item.notes || '').trim();

        await client.query(
          `INSERT INTO process_labor_logs (
            month_key, process_code, process_name, operators_count, working_days, hours_per_day,
            regular_hours, overtime_hours, total_labor_hours, hourly_wage_rate, labor_cost_inr,
            machine_hours, output_qty, output_unit, notes, updated_by, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
          ON CONFLICT (month_key, process_code) DO UPDATE SET
            process_name = EXCLUDED.process_name,
            operators_count = EXCLUDED.operators_count,
            working_days = EXCLUDED.working_days,
            hours_per_day = EXCLUDED.hours_per_day,
            regular_hours = EXCLUDED.regular_hours,
            overtime_hours = EXCLUDED.overtime_hours,
            total_labor_hours = EXCLUDED.total_labor_hours,
            hourly_wage_rate = EXCLUDED.hourly_wage_rate,
            labor_cost_inr = EXCLUDED.labor_cost_inr,
            machine_hours = EXCLUDED.machine_hours,
            output_qty = EXCLUDED.output_qty,
            notes = EXCLUDED.notes,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()`,
          [
            monthKey,
            def.code,
            def.name,
            operators,
            workingDays,
            hoursPerDay,
            regularHours,
            overtimeHours,
            totalLaborHours,
            effectiveHourlyRate,
            laborCostInr,
            machineHours,
            outputQty,
            def.outputUnit,
            notes,
            user.id,
          ]
        );
      }

      // Auto-sync monthly total process labor cost & headcount into monthly_fixed_overheads so FY Output & Investment + Command Center stay 100% synced!
      const totRes = await client.query(
        `SELECT COALESCE(SUM(labor_cost_inr), 0)::numeric AS total_labor,
                COALESCE(SUM(operators_count), 0)::int AS total_headcount
         FROM process_labor_logs
         WHERE month_key = $1`,
        [monthKey]
      );
      const syncedLabor = Math.round(n(totRes.rows[0]?.total_labor));
      const syncedHeadcount = Math.round(n(totRes.rows[0]?.total_headcount));
      if (syncedLabor > 0 || syncedHeadcount > 0) {
        await client.query(`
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
        await client.query(
          `INSERT INTO monthly_fixed_overheads (month_key, labor_wages, headcount, notes, updated_by, updated_at)
           VALUES ($1, $2, $3, 'Auto-synced from Process Labor & Hours Dashboard', $4, NOW())
           ON CONFLICT (month_key) DO UPDATE SET
             labor_wages = EXCLUDED.labor_wages,
             headcount = GREATEST(EXCLUDED.headcount, monthly_fixed_overheads.headcount),
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [monthKey, syncedLabor, syncedHeadcount, user.id]
        );
      }

      await client.query('COMMIT');
      return NextResponse.json({
        ok: true,
        month: monthKey,
        syncedLaborInr: syncedLabor,
        syncedHeadcount,
        message: `Saved process labor hours & costs for ${monthKey} (auto-synced ₹${syncedLabor.toLocaleString('en-IN')} across ${syncedHeadcount} operators to FY Costing).`,
      });
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error('Process Labor POST error:', error);
    return NextResponse.json({ error: error.message || 'Failed to save process labor logs' }, { status: 500 });
  }
}
