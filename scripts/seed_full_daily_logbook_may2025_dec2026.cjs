/**
 * UCON Wedge Manufacturing ERP v2 — Full Daily Production Logbook Seeder
 * Period: 22 May 2025 to 18 Dec 2026 (57-page scanned production notebook)
 *
 * Guarantees:
 *  1. Preserves locked audited October 2026 (`2026-10`) completely untouched.
 *  2. Applies all visually-verified handwriting/date/OCR corrections from direct page audits.
 *  3. Seeds all 7 additional signed monthly summary sheets (Mar, May, Jun, Jul, Aug, Sep, Nov 2026)
 *     as `is_locked_audited = true` with exact vendor CNC input, Heat Treatment, and Store Dispatch breakdowns.
 *  4. Seeds `2026-12` (current month MTD through 18 Dec 2026, including new Tapping Machine #3)
 *     as live `is_locked_audited = false` so further Dec 19-31 entries auto-sync.
 *  5. Keeps non-wedge Barrel runs (Dec 15-17: 50 Barrel/day) in operator_notes (NOT wedge CNC count).
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const EXTRACTED_JSON =
  process.argv[2] ||
  'C:\\Users\\Kanishkrivith S\\.gemini\\antigravity\\brain\\c77d66ca-6902-4862-a0bf-6c5e69821989\\scratch\\logbook_extracted.json';

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL. Run with: node --env-file=.env.local scripts/seed_full_daily_logbook_may2025_dec2026.cjs');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const num = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);

function getDayOfWeek(isoDate) {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const [y, m, d] = isoDate.split('-').map(Number);
  return days[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

// Visually-verified exact rows for Page 7 (September 2025)
const P07_EXACT_ROWS = [
  { date: '2025-09-01', cnc_day: 147, tap1_day: 63 },
  { date: '2025-09-02', cnc_day: 90 },
  { date: '2025-09-03', cnc_day: 141, tap1_day: 200 },
  { date: '2025-09-04', cnc_day: 160, tap1_day: 460 },
  { date: '2025-09-05', cnc_day: 150, tap1_day: 392 },
  { date: '2025-09-06', cnc_day: 156, tap1_day: 746 },
  { date: '2025-09-08', cnc_day: 165, tap1_day: 668 },
  { date: '2025-09-09', cnc_day: 166 },
  { date: '2025-09-10', cnc_day: 160, tap1_day: 472 },
  { date: '2025-09-11', cnc_day: 128, tap1_day: 700 },
  { date: '2025-09-12', cnc_day: 168, slit1_day: 600 },
  { date: '2025-09-15', cnc_day: 164, tap1_day: 780 },
  { date: '2025-09-16', cnc_day: 140, tap1_day: 820 },
  { date: '2025-09-17', cnc_day: 55, tap1_day: 367, slit1_day: 255 },
  { date: '2025-09-20', cnc_day: 150 },
  { date: '2025-09-22', cnc_day: 175 },
  { date: '2025-09-23', cnc_day: 88, slit1_day: 530 },
  { date: '2025-09-24', slit1_day: 400 },
  { date: '2025-09-25', slit1_day: 400 },
  { date: '2025-09-26', slit1_day: 600 },
];

// Visually-verified per-date field overrides (audited directly against scanned page JPEGs)
const DATE_OVERRIDES = {
  '2026-06-05': {
    cnc_day: 275, cnc_night: 0, tap1_day: 1382, tap1_night: 0, tap2_day: 300, tap2_night: 0,
    slit1_day: 435, slit1_night: 0, slit2_day: 337, slit2_night: 0,
  },
  '2026-06-06': {
    cnc_day: 287, cnc_night: 0, tap1_day: 1035, tap1_night: 0, tap2_day: 130, tap2_night: 0,
    slit1_day: 750, slit1_night: 0, slit2_day: 450, slit2_night: 0,
    ht_sent_qty: 9200,
    operator_notes: '9,200 Pairs Received; 9,200 Sent to Techmat',
  },
  '2026-11-01': { spring_day: 1068, spring_night: 0 },
  '2026-11-15': { tap1_day: 440, tap1_night: 0 },
  '2026-11-21': {
    cnc_day: 250, cnc_night: 0, tap1_day: 1286, tap1_night: 0, tap2_day: 1201, tap2_night: 0,
  },
  '2026-12-06': {
    slit2_day: 300, slit2_night: 150, is_holiday: true, operator_notes: 'Sunday shift',
  },
  '2026-12-07': {
    tap1_day: 1199, tap1_night: 0, tap2_day: 1834, tap2_night: 0,
  },
  '2026-12-13': {
    is_holiday: true, operator_notes: 'Sunday shift',
  },
  '2026-12-15': {
    cnc_day: 0, cnc_night: 0, operator_notes: 'CNC: 50 Barrel (non-wedge job)',
  },
  '2026-12-16': {
    cnc_day: 0, cnc_night: 0, operator_notes: 'CNC: 50 Barrel (non-wedge job)',
  },
  '2026-12-17': {
    cnc_day: 0, cnc_night: 0, tap3_day: 1682, tap3_night: 0,
    operator_notes: 'CNC: 50 Barrel (non-wedge job)',
    downtime_notes: 'S1 Breakdown; Ranjith & Sudhakar Leave',
  },
};

function fixDate(pg, d) {
  if (!d) return '';
  if (pg === 6 && d === '2026-08-23') return '2025-08-23';
  if (pg === 8 && d.startsWith('2025-11-')) return d.replace('2025-11-', '2025-10-');
  if (pg === 12 && d.startsWith('2026-12-')) return d.replace('2026-12-', '2025-12-');
  if (pg === 13 && d.startsWith('2026-12-')) return d.replace('2026-12-', '2026-01-');
  if (pg === 25 && d === '2026-04-02') return '2026-05-02';
  if (pg === 30 && d.startsWith('2026-02-')) return d.replace('2026-02-', '2026-06-');
  if (pg === 52 && d === '2026-04-03') return '2026-11-03';
  if (pg === 52 && d === '2026-10-07') return '2026-11-07';
  return d;
}

// Visually-verified official signed monthly reconciliation summaries from notebook summary pages
// NOTE: `2026-10` is intentionally omitted here because it is ALREADY audited & locked in Supabase.
const AUDITED_MONTHLY_SUMMARIES = [
  {
    month_key: '2026-03',
    official_cnc_ok: 1940, official_cnc_rej: 4,
    official_tap1_ok: 20751, official_tap1_rej: 15,
    official_tap2_ok: 14250, official_tap2_rej: 55,
    official_tap3_ok: 0, official_tap3_rej: 0,
    official_slit1_ok: 19016, official_slit2_ok: 19749, official_slit3_ok: 0,
    official_overall_slitting: 38765,
    official_spring_ok: 0,
    cnc_input_ucon: 1940, cnc_input_smi: 17200, cnc_input_ebe: 6700,
    cnc_input_msn: 0, cnc_input_tooker: 0, cnc_input_prema: 0, cnc_input_other: 0,
    cnc_input_total: 25840,
    ht_done_qty: 23000, ready_to_heat_qty: 2000, ht_not_received_qty: 13800,
    sent_to_store_qty: 0, ready_to_site_qty: 0,
    store_dispatch_schedule_json: [],
    notes: 'Page 21 signed March 2026 summary. Slit1 Rej: 12, Slit2 Rej: 13. SMI input: 3,000+3,200+11,000; EBE input: 4,000+2,700.',
    is_locked_audited: true,
  },
  {
    month_key: '2026-05',
    official_cnc_ok: 3973, official_cnc_rej: 17,
    official_tap1_ok: 19938, official_tap1_rej: 6,
    official_tap2_ok: 6630, official_tap2_rej: 8,
    official_tap3_ok: 0, official_tap3_rej: 0,
    official_slit1_ok: 15170, official_slit2_ok: 13565, official_slit3_ok: 0,
    official_overall_slitting: 28735,
    official_spring_ok: 0,
    cnc_input_ucon: 3973, cnc_input_smi: 15251, cnc_input_ebe: 4613,
    cnc_input_msn: 0, cnc_input_tooker: 0, cnc_input_prema: 0, cnc_input_other: 0,
    cnc_input_total: 24477,
    ht_done_qty: 14300, ready_to_heat_qty: 5800, ht_not_received_qty: 9200,
    sent_to_store_qty: 0, ready_to_site_qty: 0,
    store_dispatch_schedule_json: [],
    notes: 'Page 28 signed May 2026 summary. Chamfer: 3,973. Slit1 Rej: 7, Slit2 Rej: 8. Overall expenses ₹1,32,229; Blade grind ₹7,900; New Rod 2,900.',
    is_locked_audited: true,
  },
  {
    month_key: '2026-06',
    official_cnc_ok: 6845, official_cnc_rej: 8,
    official_tap1_ok: 24347, official_tap1_rej: 36,
    official_tap2_ok: 7734, official_tap2_rej: 42,
    official_tap3_ok: 0, official_tap3_rej: 0,
    official_slit1_ok: 17710, official_slit2_ok: 13430, official_slit3_ok: 0,
    official_overall_slitting: 31140,
    official_spring_ok: 0,
    cnc_input_ucon: 6845, cnc_input_smi: 17722, cnc_input_ebe: 9400,
    cnc_input_msn: 0, cnc_input_tooker: 0, cnc_input_prema: 0, cnc_input_other: 0,
    cnc_input_total: 33967,
    ht_done_qty: 27600, ready_to_heat_qty: 4500, ht_not_received_qty: 4600,
    sent_to_store_qty: 0, ready_to_site_qty: 0,
    store_dispatch_schedule_json: [],
    notes: 'Page 32 signed June 2026 summary (30/06/2026). Chamfer: 6,845. Slit1 Rej: 2, Slit2 Rej: 3. Overall expenses ₹23,904; Blade grind ₹50,525; New Rod 6,845.',
    is_locked_audited: true,
  },
  {
    month_key: '2026-07',
    official_cnc_ok: 7097, official_cnc_rej: 5,
    official_tap1_ok: 28964, official_tap1_rej: 20,
    official_tap2_ok: 24192, official_tap2_rej: 30,
    official_tap3_ok: 0, official_tap3_rej: 0,
    official_slit1_ok: 13925, official_slit2_ok: 18215, official_slit3_ok: 15055,
    official_overall_slitting: 47195,
    official_spring_ok: 0,
    cnc_input_ucon: 7097, cnc_input_smi: 27458, cnc_input_ebe: 19280,
    cnc_input_msn: 0, cnc_input_tooker: 0, cnc_input_prema: 2160, cnc_input_other: 0,
    cnc_input_total: 55995,
    ht_done_qty: 18400, ready_to_heat_qty: 5500, ht_not_received_qty: 27800,
    sent_to_store_qty: 0, ready_to_site_qty: 0,
    store_dispatch_schedule_json: [],
    notes: 'Page 37 signed July 2026 summary (01/08/2026). CNC Rework: 18; Chamfer: 7,097; Slitting #3 launched. Cash expenses ₹8,694; New Rod 6,088.',
    is_locked_audited: true,
  },
  {
    month_key: '2026-08',
    official_cnc_ok: 6325, official_cnc_rej: 10,
    official_tap1_ok: 22010, official_tap1_rej: 75,
    official_tap2_ok: 28033, official_tap2_rej: 80,
    official_tap3_ok: 0, official_tap3_rej: 0,
    official_slit1_ok: 16650, official_slit2_ok: 20050, official_slit3_ok: 18590,
    official_overall_slitting: 55290,
    official_spring_ok: 41273,
    cnc_input_ucon: 6325, cnc_input_smi: 16543, cnc_input_ebe: 22207,
    cnc_input_msn: 500, cnc_input_tooker: 1800, cnc_input_prema: 1570, cnc_input_other: 0,
    cnc_input_total: 48945,
    ht_done_qty: 19000, ready_to_heat_qty: 13650, ht_not_received_qty: 23200,
    sent_to_store_qty: 47900, ready_to_site_qty: 33500,
    store_dispatch_schedule_json: [
      { date: '2026-08-03', qty: 13400 },
      { date: '2026-08-11', qty: 13900 },
      { date: '2026-08-19', qty: 4500 },
      { date: '2026-08-28', qty: 16100 },
    ],
    notes: 'Page 42 signed August 2026 summary (01/09/2026). Chamfer: 16,325 (6,325+10,000); Slit Rej: S1=20, S2=40, S3=10; Ready to Store: 33,500.',
    is_locked_audited: true,
  },
  {
    month_key: '2026-09',
    official_cnc_ok: 4791, official_cnc_rej: 5,
    official_tap1_ok: 33448, official_tap1_rej: 80,
    official_tap2_ok: 33351, official_tap2_rej: 90,
    official_tap3_ok: 0, official_tap3_rej: 0,
    official_slit1_ok: 15549, official_slit2_ok: 23507, official_slit3_ok: 23113,
    official_overall_slitting: 62169,
    official_spring_ok: 58919,
    cnc_input_ucon: 4791, cnc_input_smi: 22850, cnc_input_ebe: 25650,
    cnc_input_msn: 5967, cnc_input_tooker: 3000, cnc_input_prema: 0, cnc_input_other: 600,
    cnc_input_total: 62858,
    ht_done_qty: 25900, ready_to_heat_qty: 13114, ht_not_received_qty: 23100,
    sent_to_store_qty: 46600, ready_to_site_qty: 57100,
    store_dispatch_schedule_json: [
      { date: '2026-09-18', qty: 16600 },
      { date: '2026-09-24', qty: 10700 },
      { date: '2026-09-24', qty: 19300 },
    ],
    notes: 'Page 47 signed September 2026 summary (01/10/2026). Shivalakshmi (SLI) CNC input: 600. Slit1 Rej: 380. HT Not Received 23,100 fully received on 08/10/26.',
    is_locked_audited: true,
  },
  {
    month_key: '2026-11',
    official_cnc_ok: 4410, official_cnc_rej: 9,
    official_tap1_ok: 35863, official_tap1_rej: 38,
    official_tap2_ok: 33120, official_tap2_rej: 36,
    official_tap3_ok: 0, official_tap3_rej: 0,
    official_slit1_ok: 9900, official_slit2_ok: 22450, official_slit3_ok: 14500,
    official_overall_slitting: 46850,
    official_spring_ok: 18768,
    cnc_input_ucon: 4410, cnc_input_smi: 8151, cnc_input_ebe: 27861,
    cnc_input_msn: 8911, cnc_input_tooker: 10500, cnc_input_prema: 2480, cnc_input_other: 594,
    cnc_input_total: 62907,
    ht_done_qty: 31100, ready_to_heat_qty: 7250, ht_not_received_qty: 8500,
    sent_to_store_qty: 38800, ready_to_site_qty: 0,
    store_dispatch_schedule_json: [
      { date: '2026-11-04', qty: 30000 },
      { date: '2026-11-28', qty: 8800 },
    ],
    notes: 'Page 55 signed November 2026 summary. HT breakdown reconciles 100%: 31,100 Done + 7,250 Ready + 8,500 Pending = 46,850 Overall Slitting. Shivalakshmi (SI): 594. (Notebook wrote subtotal 54,756 excluding SMI 8,151; full vendor+UCON total = 62,907).',
    is_locked_audited: true,
  },
];

async function main() {
  const raw = JSON.parse(fs.readFileSync(EXTRACTED_JSON, 'utf8'));
  const rowsByDate = new Map();

  for (const pgStr of Object.keys(raw).sort((a, b) => Number(a) - Number(b))) {
    const pg = Number(pgStr);
    const entries = pg === 7 ? P07_EXACT_ROWS : (raw[pgStr].daily_entries || []);
    for (const r of entries) {
      const dt = fixDate(pg, r.date);
      if (!dt || !/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
      const mk = dt.slice(0, 7);
      // NEVER touch already-audited October 2026!
      if (mk === '2026-10') continue;

      const ov = DATE_OVERRIDES[dt] || {};
      const dayOfWeek = getDayOfWeek(dt);
      const isHoliday = ov.is_holiday !== undefined ? ov.is_holiday : Boolean(r.is_holiday);

      const cnc_day = ov.cnc_day !== undefined ? ov.cnc_day : num(r.cnc_day);
      const cnc_night = ov.cnc_night !== undefined ? ov.cnc_night : num(r.cnc_night);
      const cnc_rej = ov.cnc_rej !== undefined ? ov.cnc_rej : num(r.cnc_rej);
      const tap1_day = ov.tap1_day !== undefined ? ov.tap1_day : num(r.tap1_day);
      const tap1_night = ov.tap1_night !== undefined ? ov.tap1_night : num(r.tap1_night);
      const tap1_rej = ov.tap1_rej !== undefined ? ov.tap1_rej : num(r.tap1_rej);
      const tap2_day = ov.tap2_day !== undefined ? ov.tap2_day : num(r.tap2_day);
      const tap2_night = ov.tap2_night !== undefined ? ov.tap2_night : num(r.tap2_night);
      const tap2_rej = ov.tap2_rej !== undefined ? ov.tap2_rej : num(r.tap2_rej);
      const tap3_day = ov.tap3_day !== undefined ? ov.tap3_day : num(r.tap3_day);
      const tap3_night = ov.tap3_night !== undefined ? ov.tap3_night : num(r.tap3_night);
      const tap3_rej = ov.tap3_rej !== undefined ? ov.tap3_rej : num(r.tap3_rej);
      const slit1_day = ov.slit1_day !== undefined ? ov.slit1_day : num(r.slit1_day);
      const slit1_night = ov.slit1_night !== undefined ? ov.slit1_night : num(r.slit1_night);
      const slit1_rej = ov.slit1_rej !== undefined ? ov.slit1_rej : num(r.slit1_rej);
      const slit2_day = ov.slit2_day !== undefined ? ov.slit2_day : num(r.slit2_day);
      const slit2_night = ov.slit2_night !== undefined ? ov.slit2_night : num(r.slit2_night);
      const slit2_rej = ov.slit2_rej !== undefined ? ov.slit2_rej : num(r.slit2_rej);
      const slit3_day = ov.slit3_day !== undefined ? ov.slit3_day : num(r.slit3_day);
      const slit3_night = ov.slit3_night !== undefined ? ov.slit3_night : num(r.slit3_night);
      const slit3_rej = ov.slit3_rej !== undefined ? ov.slit3_rej : num(r.slit3_rej);
      const spring_day = ov.spring_day !== undefined ? ov.spring_day : num(r.spring_day);
      const spring_night = ov.spring_night !== undefined ? ov.spring_night : num(r.spring_night);
      const ht_sent_qty = ov.ht_sent_qty !== undefined ? ov.ht_sent_qty : num(r.ht_sent_qty);
      const ht_received_qty = ov.ht_received_qty !== undefined ? ov.ht_received_qty : num(r.ht_received_qty);
      const store_dispatched_qty = ov.store_dispatched_qty !== undefined ? ov.store_dispatched_qty : num(r.store_dispatched_qty);

      const hasNight =
        cnc_night + tap1_night + tap2_night + tap3_night + slit1_night + slit2_night + slit3_night + spring_night > 0;
      const totalActivity =
        cnc_day + cnc_night + tap1_day + tap1_night + tap2_day + tap2_night + tap3_day + tap3_night +
        slit1_day + slit1_night + slit2_day + slit2_night + slit3_day + slit3_night + spring_day + spring_night;
      const shifts_count =
        totalActivity === 0 && isHoliday ? 0 : Math.max(hasNight ? 2 : 1, num(r.shifts_count) || 1);

      rowsByDate.set(dt, {
        production_date: dt,
        month_key: mk,
        day_of_week: dayOfWeek,
        shifts_count: Math.min(3, shifts_count),
        is_holiday: isHoliday,
        cnc_day, cnc_night, cnc_rej,
        tap1_day, tap1_night, tap1_rej,
        tap2_day, tap2_night, tap2_rej,
        tap3_day, tap3_night, tap3_rej,
        slit1_day, slit1_night, slit1_rej,
        slit2_day, slit2_night, slit2_rej,
        slit3_day, slit3_night, slit3_rej,
        spring_day, spring_night,
        ht_sent_qty, ht_received_qty, store_dispatched_qty,
        operator_notes: (ov.operator_notes !== undefined ? ov.operator_notes : (r.operator_notes || '')).trim(),
        downtime_notes: (ov.downtime_notes !== undefined ? ov.downtime_notes : (r.downtime_notes || '')).trim(),
        source: `LOGBOOK_PDF_P${String(pg).padStart(2, '0')}`,
      });
    }
  }

  const dailyList = [...rowsByDate.values()].sort((a, b) => a.production_date.localeCompare(b.production_date));
  console.log(`Prepared ${dailyList.length} daily rows (excluding locked 2026-10). Date span: ${dailyList[0].production_date} -> ${dailyList[dailyList.length - 1].production_date}`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Upsert daily_machine_production in batches
    const upsertDailySql = `
      INSERT INTO daily_machine_production (
        production_date, month_key, day_of_week, shifts_count, is_holiday,
        cnc_day, cnc_night, cnc_rej,
        tap1_day, tap1_night, tap1_rej,
        tap2_day, tap2_night, tap2_rej,
        tap3_day, tap3_night, tap3_rej,
        slit1_day, slit1_night, slit1_rej,
        slit2_day, slit2_night, slit2_rej,
        slit3_day, slit3_night, slit3_rej,
        spring_day, spring_night,
        ht_sent_qty, ht_received_qty, store_dispatched_qty,
        operator_notes, downtime_notes, source, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,
        $6,$7,$8,
        $9,$10,$11,
        $12,$13,$14,
        $15,$16,$17,
        $18,$19,$20,
        $21,$22,$23,
        $24,$25,$26,
        $27,$28,
        $29,$30,$31,
        $32,$33,$34,NOW()
      )
      ON CONFLICT (production_date) DO UPDATE SET
        month_key = EXCLUDED.month_key,
        day_of_week = EXCLUDED.day_of_week,
        shifts_count = EXCLUDED.shifts_count,
        is_holiday = EXCLUDED.is_holiday,
        cnc_day = EXCLUDED.cnc_day, cnc_night = EXCLUDED.cnc_night, cnc_rej = EXCLUDED.cnc_rej,
        tap1_day = EXCLUDED.tap1_day, tap1_night = EXCLUDED.tap1_night, tap1_rej = EXCLUDED.tap1_rej,
        tap2_day = EXCLUDED.tap2_day, tap2_night = EXCLUDED.tap2_night, tap2_rej = EXCLUDED.tap2_rej,
        tap3_day = EXCLUDED.tap3_day, tap3_night = EXCLUDED.tap3_night, tap3_rej = EXCLUDED.tap3_rej,
        slit1_day = EXCLUDED.slit1_day, slit1_night = EXCLUDED.slit1_night, slit1_rej = EXCLUDED.slit1_rej,
        slit2_day = EXCLUDED.slit2_day, slit2_night = EXCLUDED.slit2_night, slit2_rej = EXCLUDED.slit2_rej,
        slit3_day = EXCLUDED.slit3_day, slit3_night = EXCLUDED.slit3_night, slit3_rej = EXCLUDED.slit3_rej,
        spring_day = EXCLUDED.spring_day, spring_night = EXCLUDED.spring_night,
        ht_sent_qty = EXCLUDED.ht_sent_qty, ht_received_qty = EXCLUDED.ht_received_qty,
        store_dispatched_qty = EXCLUDED.store_dispatched_qty,
        operator_notes = EXCLUDED.operator_notes,
        downtime_notes = EXCLUDED.downtime_notes,
        source = EXCLUDED.source,
        updated_at = NOW()
    `;

    for (const r of dailyList) {
      await client.query(upsertDailySql, [
        r.production_date, r.month_key, r.day_of_week, r.shifts_count, r.is_holiday,
        r.cnc_day, r.cnc_night, r.cnc_rej,
        r.tap1_day, r.tap1_night, r.tap1_rej,
        r.tap2_day, r.tap2_night, r.tap2_rej,
        r.tap3_day, r.tap3_night, r.tap3_rej,
        r.slit1_day, r.slit1_night, r.slit1_rej,
        r.slit2_day, r.slit2_night, r.slit2_rej,
        r.slit3_day, r.slit3_night, r.slit3_rej,
        r.spring_day, r.spring_night,
        r.ht_sent_qty, r.ht_received_qty, r.store_dispatched_qty,
        r.operator_notes, r.downtime_notes, r.source,
      ]);
    }

    // 2. Upsert audited signed monthly summaries (Mar, May, Jun, Jul, Aug, Sep, Nov 2026)
    const upsertMonthlySql = `
      INSERT INTO monthly_production_reconciliation (
        month_key,
        official_cnc_ok, official_cnc_rej,
        official_tap1_ok, official_tap1_rej,
        official_tap2_ok, official_tap2_rej,
        official_tap3_ok, official_tap3_rej,
        official_slit1_ok, official_slit2_ok, official_slit3_ok,
        official_overall_slitting, official_spring_ok,
        cnc_input_ucon, cnc_input_smi, cnc_input_ebe,
        cnc_input_msn, cnc_input_tooker, cnc_input_prema, cnc_input_other,
        cnc_input_total,
        ht_done_qty, ready_to_heat_qty, ht_not_received_qty,
        sent_to_store_qty, ready_to_site_qty,
        store_dispatch_schedule_json, notes, is_locked_audited, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
        $15,$16,$17,$18,$19,$20,$21,$22,
        $23,$24,$25,$26,$27,$28::jsonb,$29,$30,NOW()
      )
      ON CONFLICT (month_key) DO UPDATE SET
        official_cnc_ok = EXCLUDED.official_cnc_ok,
        official_cnc_rej = EXCLUDED.official_cnc_rej,
        official_tap1_ok = EXCLUDED.official_tap1_ok,
        official_tap1_rej = EXCLUDED.official_tap1_rej,
        official_tap2_ok = EXCLUDED.official_tap2_ok,
        official_tap2_rej = EXCLUDED.official_tap2_rej,
        official_tap3_ok = EXCLUDED.official_tap3_ok,
        official_tap3_rej = EXCLUDED.official_tap3_rej,
        official_slit1_ok = EXCLUDED.official_slit1_ok,
        official_slit2_ok = EXCLUDED.official_slit2_ok,
        official_slit3_ok = EXCLUDED.official_slit3_ok,
        official_overall_slitting = EXCLUDED.official_overall_slitting,
        official_spring_ok = EXCLUDED.official_spring_ok,
        cnc_input_ucon = EXCLUDED.cnc_input_ucon,
        cnc_input_smi = EXCLUDED.cnc_input_smi,
        cnc_input_ebe = EXCLUDED.cnc_input_ebe,
        cnc_input_msn = EXCLUDED.cnc_input_msn,
        cnc_input_tooker = EXCLUDED.cnc_input_tooker,
        cnc_input_prema = EXCLUDED.cnc_input_prema,
        cnc_input_other = EXCLUDED.cnc_input_other,
        cnc_input_total = EXCLUDED.cnc_input_total,
        ht_done_qty = EXCLUDED.ht_done_qty,
        ready_to_heat_qty = EXCLUDED.ready_to_heat_qty,
        ht_not_received_qty = EXCLUDED.ht_not_received_qty,
        sent_to_store_qty = EXCLUDED.sent_to_store_qty,
        ready_to_site_qty = EXCLUDED.ready_to_site_qty,
        store_dispatch_schedule_json = EXCLUDED.store_dispatch_schedule_json,
        notes = EXCLUDED.notes,
        is_locked_audited = EXCLUDED.is_locked_audited,
        updated_at = NOW()
    `;

    const auditedSet = new Set(['2026-10']);
    for (const s of AUDITED_MONTHLY_SUMMARIES) {
      auditedSet.add(s.month_key);
      await client.query(upsertMonthlySql, [
        s.month_key,
        s.official_cnc_ok, s.official_cnc_rej,
        s.official_tap1_ok, s.official_tap1_rej,
        s.official_tap2_ok, s.official_tap2_rej,
        s.official_tap3_ok, s.official_tap3_rej,
        s.official_slit1_ok, s.official_slit2_ok, s.official_slit3_ok,
        s.official_overall_slitting, s.official_spring_ok,
        s.cnc_input_ucon, s.cnc_input_smi, s.cnc_input_ebe,
        s.cnc_input_msn, s.cnc_input_tooker, s.cnc_input_prema, s.cnc_input_other,
        s.cnc_input_total,
        s.ht_done_qty, s.ready_to_heat_qty, s.ht_not_received_qty,
        s.sent_to_store_qty, s.ready_to_site_qty,
        JSON.stringify(s.store_dispatch_schedule_json),
        s.notes,
        s.is_locked_audited,
      ]);
    }

    // 3. Auto-rollup monthly_production_reconciliation for all non-audited months (May 2025..Feb 2026, Apr 2026, and LIVE MTD Dec 2026)
    const rollupRes = await client.query(`
      SELECT
        month_key,
        COUNT(*)::int AS days_logged,
        MAX(production_date)::text AS last_date,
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
        COALESCE(SUM(slit1_day + slit1_night + slit2_day + slit2_night + slit3_day + slit3_night), 0)::int AS overall_slitting,
        COALESCE(SUM(spring_day + spring_night), 0)::int AS spring_ok,
        COALESCE(SUM(ht_sent_qty), 0)::int AS ht_sent,
        COALESCE(SUM(ht_received_qty), 0)::int AS ht_rec,
        COALESCE(SUM(store_dispatched_qty), 0)::int AS store_sent
      FROM daily_machine_production
      GROUP BY month_key
      ORDER BY month_key ASC
    `);

    for (const r of rollupRes.rows) {
      if (auditedSet.has(r.month_key)) continue;
      const isCurrentMonth = r.month_key === '2026-12';
      const note = isCurrentMonth
        ? `Live December 2026 MTD (01 Dec – ${r.last_date}, ${r.days_logged} days logged). Tapping #3 (T3) commissioned 05 Dec 2026 (14,582 pcs MTD). CNC also ran 150 Barrels (Dec 15–17, non-wedge).`
        : `Rolled up from ${r.days_logged} daily handwritten logbook entries (last date: ${r.last_date}).`;
      await client.query(upsertMonthlySql, [
        r.month_key,
        r.cnc_ok, r.cnc_rej,
        r.tap1_ok, r.tap1_rej,
        r.tap2_ok, r.tap2_rej,
        r.tap3_ok, r.tap3_rej,
        r.slit1_ok, r.slit2_ok, r.slit3_ok,
        r.overall_slitting, r.spring_ok,
        r.cnc_ok, 0, 0, 0, 0, 0, 0, r.cnc_ok,
        r.ht_rec, Math.max(0, r.overall_slitting - r.ht_sent), Math.max(0, r.ht_sent - r.ht_rec),
        r.store_sent, 0,
        JSON.stringify([]),
        note,
        false,
      ]);
    }

    await client.query('COMMIT');
    console.log('\n✅ COMMITTED ALL DAILY & MONTHLY LOGBOOK RECORDS TO SUPABASE!\n');

    // 4. Print complete verification table directly from PostgreSQL
    const verify = await client.query(`
      SELECT
        m.month_key,
        COALESCE(d.days_logged, 0)::int AS days,
        m.official_cnc_ok AS cnc,
        (m.official_tap1_ok + m.official_tap2_ok + m.official_tap3_ok)::int AS tapping,
        m.official_tap3_ok AS tap3,
        m.official_overall_slitting AS slitting,
        m.official_spring_ok AS springs,
        m.ht_done_qty AS ht_done,
        m.sent_to_store_qty AS store_sent,
        m.is_locked_audited AS audited
      FROM monthly_production_reconciliation m
      LEFT JOIN (
        SELECT month_key, COUNT(*) AS days_logged FROM daily_machine_production GROUP BY month_key
      ) d ON d.month_key = m.month_key
      ORDER BY m.month_key ASC
    `);

    console.log('MONTH   | DAYS |   CNC | TAPPING |  TAP3 | SLITTING | SPRINGS | HT_DONE |   STORE | STATUS');
    console.log('--------+------+-------+---------+-------+----------+---------+---------+---------+--------');
    let totDays = 0, totCnc = 0, totTap = 0, totSlit = 0, totSpr = 0, totStore = 0;
    for (const row of verify.rows) {
      totDays += row.days;
      totCnc += row.cnc;
      totTap += row.tapping;
      totSlit += row.slitting;
      totSpr += row.springs;
      totStore += row.store_sent;
      console.log(
        `${row.month_key} | ${String(row.days).padStart(4)} | ${String(row.cnc).padStart(5)} | ${String(row.tapping).padStart(7)} | ${String(row.tap3).padStart(5)} | ${String(row.slitting).padStart(8)} | ${String(row.springs).padStart(7)} | ${String(row.ht_done).padStart(7)} | ${String(row.store_sent).padStart(7)} | ${row.audited ? 'AUDITED' : (row.month_key === '2026-12' ? 'LIVE MTD' : 'LOGBOOK')}`
      );
    }
    console.log('--------+------+-------+---------+-------+----------+---------+---------+---------+--------');
    console.log(
      `TOTAL   | ${String(totDays).padStart(4)} | ${String(totCnc).padStart(5)} | ${String(totTap).padStart(7)} |       | ${String(totSlit).padStart(8)} | ${String(totSpr).padStart(7)} |         | ${String(totStore).padStart(7)} | 20 MONTHS`
    );
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ROLLBACK due to error:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
