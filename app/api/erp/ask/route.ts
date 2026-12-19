import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { getGeminiApiKey } from '@/lib/ai/gemini-flash-extractor';
import { computeLiveStockSnapshot, getDailyProductionMonthData } from '@/lib/stock-engine';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function fmt(v: any, dec = 0): string {
  return Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function toSpokenText(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/[#`]/g, '')
    .replace(/[•▪►⚠✅📊🏭⚙▦]/g, '')
    .replace(/➔/g, ' to ')
    .replace(/₹/g, 'Rupees ')
    .replace(/\n+/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

const GEMINI_MODEL_CHAIN: { model: string; label: string; timeoutMs: number; maxOutputTokens: number }[] = [
  { model: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite · Live PostgreSQL', timeoutMs: 14000, maxOutputTokens: 2048 },
  { model: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite · Live PostgreSQL', timeoutMs: 18000, maxOutputTokens: 4096 },
  { model: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash · Live PostgreSQL', timeoutMs: 22000, maxOutputTokens: 4096 },
];

async function callGeminiExecutiveAI(
  question: string,
  groundedContext: any,
  history: ChatTurn[],
  currentPage: string
): Promise<{ text: string; engine: string } | null> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) {
    console.warn('[Ask UCON AI] No GEMINI_API_KEY found in env or system_config.');
    return null;
  }

  const systemInstruction = `You are UCON AI Assistant — a Manufacturing & Operations AI Advisor built on Google Gemini for the management and operations team of UCON Wedge Manufacturing Unit (Chennai, India).

CRITICAL ACCURACY & RESPONSE RULES:
1. GROUNDING: Base EVERY number, date, vendor name, machine name, PO, and quantity strictly on the LIVE VERIFIED POSTGRESQL ERP SNAPSHOT provided in context. NEVER invent, estimate, or hallucinate any figure not supported by the snapshot.
2. ANSWER EXACTLY WHAT WAS ASKED:
   - If the user asks about a SINGLE vendor (e.g., "What is the stock of Sri Murugan Industries?"), answer specifically and clearly about THAT vendor first (exact cutting yard stock, rods given, wedges returned, October return, pending wedges & MT, and explanation of the mass balance) — do NOT dump unrelated data about 6 other vendors unless asked to compare!
   - If the user asks about a SINGLE date (e.g., "What happened on October 7?"), answer specifically about that exact day's machines, shifts, HT/store moves, and downtime notes.
   - If the user asks for an overall "Production Brief" or "Current status of production", give a sharp, well-organized Production Summary covering: Machine Output, CNC Vendor Inputs, WIP & Heat Treatment Bottlenecks, Finished Stock, Raw Steel / Vendor Pending, and Tools Watchlist.
   - If the user asks analytical or strategic questions ("Which vendor is performing best?", "Where is our biggest bottleneck right now?", "How many days of steel stock do we have left at October run rate?"), calculate accurately using the real numbers in the snapshot and show the clear math!
3. FORMATTING & CLEANLINESS:
   - Use crisp bullet points, bold key figures, standard dot (.) for decimals, and Indian comma grouping for integers (e.g., 78,845 pcs · ₹58,36,770 · 12.74 MT · 1,92,095 pcs).
   - Keep answers direct, concise, and strictly limited to what the user asked.
   - NEVER add filler footnotes, "Executive Note:" disclaimers, database metadata mentions, or unrelated CAPEX reminders unless the user specifically asked about CAPEX or exclusions.
4. DOMAIN FACTS TO REMEMBER:
   - Standard steel-to-wedge conversion: 6,600 wedges/MT (Section 14 thumb rule); verified actual UCON Ace CNC yield on 12/10/2026: 6,487 wedges/MT (1,200 kg -> 7,784 wedges).
   - Plant CAPEX (12 machines = ₹58,36,769.70 incl. 18% GST; billed total ₹59,13,819.08) is strictly segregated from monthly wedge operating cost (Section 34).
   - Current ERP page user is viewing: "${currentPage || '/dashboard'}".`;

  const contents: any[] = [
    {
      role: 'user',
      parts: [
        {
          text: `LIVE VERIFIED POSTGRESQL ERP SNAPSHOT (Single Source of Truth):\n${JSON.stringify(groundedContext)}`,
        },
      ],
    },
    {
      role: 'model',
      parts: [
        {
          text: 'Loaded the complete live UCON Wedge Manufacturing ERP PostgreSQL snapshot. Ready to answer any executive question with exact verified figures.',
        },
      ],
    },
  ];

  // Include up to last 6 turns of conversation history for seamless follow-up questions
  for (const turn of history.slice(-6)) {
    if (!turn.text) continue;
    contents.push({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.text.slice(0, 1500) }],
    });
  }

  contents.push({
    role: 'user',
    parts: [{ text: question }],
  });

  for (const candidate of GEMINI_MODEL_CHAIN) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), candidate.timeoutMs);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${candidate.model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: {
              temperature: 0.15,
              maxOutputTokens: candidate.maxOutputTokens,
            },
          }),
        }
      );
      clearTimeout(timer);

      if (!res.ok) {
        const errSnippet = (await res.text()).slice(0, 180);
        console.warn(`[Ask UCON AI] ${candidate.model} HTTP ${res.status}: ${errSnippet}`);
        continue;
      }

      const data = await res.json();
      const firstCand = data?.candidates?.[0];
      const text = firstCand?.content?.parts
        ?.filter((p: any) => !p.thought && typeof p.text === 'string')
        .map((p: any) => p.text)
        .join('')
        .trim();

      if (text && text.length >= 12 && firstCand?.finishReason !== 'MAX_TOKENS') {
        return { text, engine: candidate.label };
      }
    } catch (err: any) {
      clearTimeout(timer);
      console.warn(`[Ask UCON AI] ${candidate.model} failed:`, err?.message || err);
    }
  }

  return null;
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const rawQuery = String(body.query || '').trim();
    const currentPage = String(body.currentPage || '/dashboard');
    const history: ChatTurn[] = Array.isArray(body.history) ? body.history : [];
    const q = rawQuery.toLowerCase();

    if (!q) {
      return NextResponse.json({ error: 'Please type or speak a question.' }, { status: 400 });
    }

    // Load complete live ERP database snapshot in parallel
    const [stock, currentProd, allMonthsProdRes, machinesRes, expRes, docsRes, recentHeatLotsRes, vendorRatesRes, overheadsRes, fyMonthlyRes] = await Promise.all([
      computeLiveStockSnapshot(),
      getDailyProductionMonthData(),
      pool.query(`
        SELECT
          month_key,
          official_cnc_ok AS cnc_ok,
          (official_tap1_ok + official_tap2_ok + official_tap3_ok)::int AS tapping_ok,
          official_tap3_ok AS tap3_ok,
          official_overall_slitting AS slitting_ok,
          official_spring_ok AS spring_ok,
          cnc_input_total,
          ht_done_qty,
          ready_to_heat_qty,
          ht_not_received_qty,
          sent_to_store_qty,
          is_locked_audited
        FROM monthly_production_reconciliation
        ORDER BY month_key ASC
      `),
      pool.query(`
        SELECT machine_code, machine_name, manufacturer, po_number, invoice_number,
          base_cost, gst_amount, total_cost, billed_invoice_total
        FROM machines
        ORDER BY COALESCE(display_order, 100), machine_code
      `),
      pool.query(`
        SELECT
          to_char(e.expense_month, 'YYYY-MM') AS ym,
          COUNT(*)::int AS bills,
          ROUND(COALESCE(SUM(e.amount), 0)::numeric, 0) AS opex_base,
          ROUND(COALESCE(SUM(e.gst_amount), 0)::numeric, 0) AS opex_gst
        FROM monthly_expenses e
        LEFT JOIN documents d ON d.id = e.document_id
        WHERE COALESCE(d.is_duplicate, false) = false
        GROUP BY 1
        ORDER BY 1 DESC
        LIMIT 12
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_docs,
          COUNT(*) FILTER (WHERE COALESCE(is_duplicate, false) = false)::int AS unique_docs,
          COUNT(*) FILTER (WHERE COALESCE(is_duplicate, false) = true)::int AS dup_docs
        FROM documents
      `),
      pool.query(`
        SELECT heat_lot_number, COALESCE(normalized_vendor, supplier_name) AS vendor,
          MAX(entry_date)::text AS last_date, ROUND(COALESCE(SUM(qty), 0)::numeric, 0) AS pcs
        FROM inward_registry
        WHERE heat_lot_number IS NOT NULL AND TRIM(heat_lot_number) <> ''
        GROUP BY 1, 2
        ORDER BY MAX(entry_date) DESC
        LIMIT 12
      `),
      pool.query(`
        SELECT v.canonical_name AS vendor, vr.item_description, vr.rate, vr.effective_from::text
        FROM vendor_rates vr
        JOIN vendors v ON v.id = vr.vendor_id
        ORDER BY vr.effective_from DESC NULLS LAST
        LIMIT 15
      `),
      pool.query(`
        SELECT month_key, labor_wages, factory_rent, electricity_power, admin_misc, headcount, notes
        FROM monthly_fixed_overheads
        ORDER BY month_key DESC
      `).catch(() => ({ rows: [] as any[] })),
      pool.query(`
        SELECT
          to_char(entry_date, 'YYYY-MM') AS ym,
          ROUND(COALESCE(SUM(CASE WHEN flow_stage = 'RAW_MATERIAL_STEEL' THEN qty_in_ton ELSE 0 END), 0)::numeric, 2) AS steel_mt,
          ROUND(COALESCE(SUM(CASE WHEN flow_stage = 'RAW_MATERIAL_STEEL' THEN invoice_amount ELSE 0 END), 0)::numeric, 0) AS steel_spend,
          ROUND(COALESCE(SUM(CASE WHEN flow_stage = 'CNC_WEDGES_INWARD' THEN qty ELSE 0 END), 0)::numeric, 0) AS cnc_in_pcs,
          ROUND(COALESCE(SUM(CASE WHEN flow_stage = 'HEAT_TREATMENT_INWARD' THEN qty ELSE 0 END), 0)::numeric, 0) AS ht_in_pcs
        FROM inward_registry
        WHERE entry_date >= '2025-04-01'
        GROUP BY 1
        ORDER BY 1 ASC
      `),
    ]);

    const machines = machinesRes.rows;
    const totalBaseCapex = machines.reduce((acc, m) => acc + Number(m.base_cost || 0), 0);
    const totalGstCapex = machines.reduce((acc, m) => acc + Number(m.gst_amount || 0), 0);
    const totalCapex = machines.reduce((acc, m) => acc + Number(m.total_cost || 0), 0);
    const totalBilledCapex = machines.reduce((acc, m) => acc + Number(m.billed_invoice_total || m.total_cost || 0), 0);

    const doc = docsRes.rows[0] || {};
    const s = currentProd.summary;
    const wip = stock.inHouseWipPipeline;
    const steel = stock.rawSteelSummary;

    const compactDays = currentProd.days.map((d) => ({
      date: d.production_date,
      dow: d.day_of_week,
      shifts: d.shifts_count,
      holiday: d.is_holiday,
      cnc: d.cnc_total,
      t1: d.tap1_total,
      t2: d.tap2_total,
      t3: d.tap3_total,
      s1: d.slit1_total,
      s2: d.slit2_total,
      s3: d.slit3_total,
      slitTot: d.slitting_total,
      spr: d.spring_total,
      store: d.store_dispatched_qty,
      htSent: d.ht_sent_qty,
      htRec: d.ht_received_qty,
      notes: d.operator_notes || undefined,
      downtime: d.downtime_notes || undefined,
    }));

    const groundedContext = {
      plant: 'UCON Wedge Manufacturing Unit (Chennai)',
      latestProductionMonth: currentProd.activeMonth,
      latestLoggedDate: stock.latestProductionDate,
      currentMonthSummary: {
        month: currentProd.activeMonth,
        workingDays: currentProd.dailyTotals.workingDays,
        holidayDays: currentProd.dailyTotals.holidayDays,
        totalShifts: currentProd.dailyTotals.totalShifts,
        uconCncOk: s.cncOk,
        uconCncRej: s.cncRej,
        tap1Ok: s.tap1Ok,
        tap1Rej: s.tap1Rej,
        tap2Ok: s.tap2Ok,
        tap2Rej: s.tap2Rej,
        tap3Ok: s.tap3Ok,
        totalTappingOk: s.tappingTotal,
        slit1Ok: s.slit1Ok,
        slit2Ok: s.slit2Ok,
        slit3Ok: s.slit3Ok,
        overallSlittingOk: s.overallSlitting,
        springAssembled: s.springOk,
        cncFinishInputTotal: s.cncFinishInputTotal,
        cncFinishInputByVendor: currentProd.cncFinishInput.map((x) => ({ vendor: x.code, name: x.vendor, qty: x.qty })),
      },
      currentMonthDailyLogbook: compactDays,
      allMonthsLogbookHistoryMay2025ToDec2026: allMonthsProdRes.rows,
      heatTreatmentAndStore: {
        htDone: wip.heatTreatmentDone,
        readyToHeatAtUcon: wip.readyToHeat,
        pendingNotReceivedFromHT: wip.pendingAtHeatTreater,
        sentToPerugudiStoreCycle: wip.sentToStoreCurrentCycle,
        storeDispatchDates: s.storeDispatchSchedule,
        readyToSiteFinishedStock: wip.readyToSite,
        allTimeStoreDispatched: wip.sentToStoreAllTime,
        htByVendor: stock.heatTreatmentByVendor,
      },
      rawSteelAndCuttingYard: {
        grade: steel.materialGrade,
        totalPurchasedMT: steel.totalPurchasedMT,
        dispatchedToSmiCuttingMT: steel.dispatchedToSmiCuttingMT,
        dispatchedToSmiDirectCncMT: steel.dispatchedToSmiDirectCncMT,
        steelConvertedToWedgesMT: steel.totalSteelConsumedByAllCncMT,
        totalSteelRemainingSystemWideMT: steel.totalSteelRemainingSystemWideMT,
        availableAtSriMuruganCuttingYardMT: steel.sriMuruganCuttingYardAvailableMT,
        unallocatedRawSteelPoolMT: steel.unallocatedRawSteelPoolMT,
        combinedAvailableRawAndCutStockMT: steel.combinedCuttingAndRawStockMT,
        steelVendors: steel.vendors,
      },
      cncVendorRodBalances: stock.vendorBalances,
      inHouseMingleWip: {
        waitingForTapping: wip.waitingForTapping,
        waitingForSlitting: wip.waitingForSlitting,
        readyToHeat: wip.readyToHeat,
        pendingAtHeatTreater: wip.pendingAtHeatTreater,
        readyToSite: wip.readyToSite,
      },
      manufacturingToolsStock: stock.toolStocks,
      capexMachinery: {
        machineCount: machines.length,
        baseCostINR: Math.round(totalBaseCapex),
        gst18PctINR: Math.round(totalGstCapex),
        totalCapexINR: Math.round(totalCapex),
        billedInvoiceTotalINR: Math.round(totalBilledCapex),
        machines: machines.map((m) => ({
          code: m.machine_code,
          name: m.machine_name,
          vendor: m.manufacturer,
          po: m.po_number,
          inv: m.invoice_number,
          base: Number(m.base_cost || 0),
          gst: Number(m.gst_amount || 0),
          total: Number(m.total_cost || 0),
        })),
      },
      vendorRatesHistory: vendorRatesRes.rows,
      recentMonthlyOpex: expRes.rows,
      monthlyFixedOverheadsLaborAndRent: overheadsRes.rows,
      financialYearMonthlySinceApr2025: fyMonthlyRes.rows,
      recentHeatLots: recentHeatLotsRes.rows,
      unitCostBenchmarkINR: {
        rawSteelPerWedge: 10.83,
        cuttingPerWedge: 0.25,
        cncMachiningAvgPerWedge: 10.2,
        heatTreatmentPerWedge: 1.95,
        toolingSpringsCoolantsPerWedge: 0.95,
        normalizedTotalCostPerWedge: 24.18,
      },
      documentVault: {
        totalScanned: Number(doc.total_docs || 535),
        uniqueActive: Number(doc.unique_docs || 526),
        duplicatesQuarantined: Number(doc.dup_docs || 9),
      },
    };

    // 1. Primary Engine: Live Google Gemini 3.1 / 3.5 / 3.8 grounded in live PostgreSQL
    const geminiResult = await callGeminiExecutiveAI(rawQuery, groundedContext, history, currentPage);
    if (geminiResult) {
      return NextResponse.json({
        ok: true,
        engine: geminiResult.engine,
        answer: geminiResult.text,
        spokenSummary: toSpokenText(geminiResult.text),
      });
    }

    // 2. Emergency Fallback ONLY if Gemini cloud API is temporarily unreachable
    const fallbackAnswer =
      `Live Summary (${currentProd.activeMonth} thru ${stock.latestProductionDate}):\n` +
      `• ${currentProd.activeMonth} Production: CNC ${fmt(s.cncOk)} | Tapping ${fmt(s.tappingTotal)} (T3: ${fmt(s.tap3Ok)}) | Slitting ${fmt(s.overallSlitting)} | Springs ${fmt(s.springOk)}\n` +
      `• 20MnCr5 Steel: ${fmt(steel.totalPurchasedMT, 2)} MT purchased · ${fmt(steel.sriMuruganCuttingYardAvailableMT, 2)} MT at Sri Murugan Cutting Yard · ${fmt(steel.unallocatedRawSteelPoolMT, 2)} MT unallocated pool\n` +
      `• Vendor Pending CNC: ${fmt(stock.vendorSummary.totalPendingWedgesAtVendors)} pcs (${fmt(stock.vendorSummary.totalPendingRodMTAtVendors, 2)} MT)\n` +
      `• Heat Treatment & Store: ${fmt(wip.pendingAtHeatTreater)} pending at HT · ${fmt(wip.readyToHeat)} ready to heat · ${fmt(wip.readyToSite)} ready to site · ${fmt(wip.sentToStoreCurrentCycle)} sent to store\n` +
      `• Plant CAPEX (12 Machines): ₹${fmt(totalCapex)} incl. 18% GST.`;

    return NextResponse.json({
      ok: true,
      engine: 'Live PostgreSQL Fallback',
      answer: fallbackAnswer,
      spokenSummary: toSpokenText(fallbackAnswer),
    });
  } catch (error: any) {
    console.error('Ask UCON error:', error);
    return NextResponse.json(
      { error: error.message || 'Unable to process query.' },
      { status: 500 }
    );
  }
}
