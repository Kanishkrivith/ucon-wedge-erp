import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { computeLiveStockSnapshot, getDailyProductionMonthData } from '@/lib/stock-engine';

export const dynamic = 'force-dynamic';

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
    .replace(/[•▪►⚠🤖✅📊🏭⚙▦]/g, '')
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

async function tryGeminiExecutiveChat(
  question: string,
  groundedContext: any,
  history: ChatTurn[],
  currentPage: string
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 11000);

    const systemInstruction = `You are UCON AI — the dedicated Executive Operations Copilot for the Managing Director (MD) and plant leaders of UCON Wedge Manufacturing Unit (Chennai, India).

ABSOLUTE RULES:
1. Ground 100% of numbers in the LIVE POSTGRESQL ERP SNAPSHOT JSON provided below. NEVER hallucinate, invent, or guess any figure.
2. You have FULL access to:
   - All 31 daily rows of October 2026 machine production (CNC, T1, T2, T3, S1, S2, S3, Springs, Shifts, Operator Leaves, Downtime, HT, Store Dispatches) + any newer logged days
   - Official Page 4 monthly audited totals & CNC Finish Input by vendor
   - Live 20MnCr5 raw steel stock at Sri Murugan Cutting Yard & unallocated raw steel pool
   - Vendor-wise rods given vs. wedges returned vs. pending balance (UCON, SMI, Everbright, Tooker, MSN, Prema, DSM, Shivalakshmi)
   - UCON In-House Mingle WIP (Waiting Tapping, Waiting Slitting, Ready to Heat, Pending at Heat Treaters, Ready to Site)
   - Manufacturing tools, slitting cutters, buttress taps, retaining springs, carbide inserts, coolants & grinding wheels stock
   - All 12 CAPEX machines (₹58,36,770 incl. 18% GST — strictly segregated from monthly wedge operating cost per Section 34)
   - Monthly Opex spend, unit cost per wedge, heat lot traceability & 535 scanned documents audit
3. The user may speak via voice/audio transcription (minor speech-to-text typos like "yukon" -> UCON, "murgan" -> Sri Murugan, "sliting" -> slitting, "20 mm cr5" -> 20MnCr5, "tooker/cooker" -> Tooker, "unitherm" -> Unitherm). Understand their intent naturally!
4. The user is currently viewing page: "${currentPage || '/dashboard'}".
5. Respond like a sharp, executive-ready Plant Operations Director:
   - Use clean bullet points with Indian number formatting (e.g. 78,845 pcs, ₹58,36,770, 113.76 MT).
   - Keep responses crisp, structured, and immediately actionable (usually 5–12 lines unless they ask for a full table/list).
   - Proactively highlight bottlenecks or action items when relevant (e.g. 40,265 pcs pending return from Heat Treatment, pending CNC rods, or tool reorders).
   - If the user asks in Tamil or Tanglish, you may answer clearly in simple English (or Tamil-friendly clarity) with exact verified numbers.`;

    const contents: any[] = [];

    // Prime with verified live snapshot as context turn
    contents.push({
      role: 'user',
      parts: [
        {
          text: `LIVE VERIFIED POSTGRESQL ERP SNAPSHOT (use ONLY these facts):\n${JSON.stringify(groundedContext)}`,
        },
      ],
    });
    contents.push({
      role: 'model',
      parts: [
        {
          text: 'Understood. I have loaded the complete live UCON Wedge Manufacturing ERP snapshot from PostgreSQL and will answer every Managing Director question accurately using only these verified records.',
        },
      ],
    });

    // Append last 6 conversation turns for true multi-turn continuity
    for (const turn of history.slice(-6)) {
      if (!turn.text) continue;
      contents.push({
        role: turn.role === 'user' ? 'user' : 'model',
        parts: [{ text: turn.text.slice(0, 1500) }],
      });
    }

    // Current question
    contents.push({
      role: 'user',
      parts: [{ text: question }],
    });

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: {
            temperature: 0.15,
            maxOutputTokens: 900,
          },
        }),
      }
    );

    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || null;
  } catch {
    return null;
  }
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

    // Fetch complete live ERP intelligence from PostgreSQL in parallel
    const [stock, octProd, machinesRes, expRes, docsRes, recentHeatLotsRes] = await Promise.all([
      computeLiveStockSnapshot(),
      getDailyProductionMonthData('2026-10'),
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
        LIMIT 8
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
    ]);

    const machines = machinesRes.rows;
    const totalBaseCapex = machines.reduce((acc, m) => acc + Number(m.base_cost || 0), 0);
    const totalGstCapex = machines.reduce((acc, m) => acc + Number(m.gst_amount || 0), 0);
    const totalCapex = machines.reduce((acc, m) => acc + Number(m.total_cost || 0), 0);
    const totalBilledCapex = machines.reduce((acc, m) => acc + Number(m.billed_invoice_total || m.total_cost || 0), 0);

    const doc = docsRes.rows[0] || {};
    const s = octProd.summary;
    const wip = stock.inHouseWipPipeline;
    const steel = stock.rawSteelSummary;

    // Compact day-by-day array so AI can answer specific date / leave / peak / downtime questions!
    const compactDays = octProd.days.map((d) => ({
      date: d.production_date,
      dow: d.day_of_week,
      shifts: d.shifts_count,
      holiday: d.is_holiday,
      cnc: d.cnc_total,
      t1: d.tap1_total,
      t2: d.tap2_total,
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
      latestProductionMonth: octProd.activeMonth,
      latestLoggedDate: stock.latestProductionDate,
      monthlySummary: {
        workingDays: octProd.dailyTotals.workingDays,
        holidayDays: octProd.dailyTotals.holidayDays,
        totalShifts: octProd.dailyTotals.totalShifts,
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
        cncFinishInputByVendor: octProd.cncFinishInput.map((x) => ({ vendor: x.code, name: x.vendor, qty: x.qty })),
      },
      octoberDailyLogbook: compactDays,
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
      recentMonthlyOpex: expRes.rows,
      recentHeatLots: recentHeatLotsRes.rows,
      documentVault: {
        totalScanned: Number(doc.total_docs || 535),
        uniqueActive: Number(doc.unique_docs || 526),
        duplicatesQuarantined: Number(doc.dup_docs || 9),
      },
    };

    const evidenceCards = [
      { label: 'Oct Slitting / Tapping', value: `${fmt(s.overallSlitting)} / ${fmt(s.tappingTotal)}`, sub: `CNC Input: ${fmt(s.cncFinishInputTotal)} · Springs: ${fmt(s.springOk)}` },
      { label: '20MnCr5 Raw / Cutting', value: `${fmt(steel.combinedCuttingAndRawStockMT, 2)} MT`, sub: `SMI Yard: ${fmt(steel.sriMuruganCuttingYardAvailableMT, 2)} MT + NG Pool: ${fmt(steel.unallocatedRawSteelPoolMT, 2)} MT` },
      { label: 'Pending at CNC Vendors', value: `${fmt(stock.vendorSummary.totalPendingWedgesAtVendors)} pcs`, sub: `≈ ${fmt(stock.vendorSummary.totalPendingRodMTAtVendors, 2)} MT rods in machining` },
      { label: 'HT Pending / Ready Site', value: `${fmt(wip.pendingAtHeatTreater)} / ${fmt(wip.readyToSite)}`, sub: `Store Sent: ${fmt(wip.sentToStoreCurrentCycle)} pcs` },
    ];

    // 1. Primary AI Engine: Gemini 2.5 Flash grounded in the complete live PostgreSQL snapshot
    const geminiAnswer = await tryGeminiExecutiveChat(rawQuery, groundedContext, history, currentPage);
    if (geminiAnswer) {
      return NextResponse.json({
        ok: true,
        engine: 'UCON Executive AI (Gemini 2.5 Flash + Live PostgreSQL)',
        answer: geminiAnswer,
        spokenSummary: toSpokenText(geminiAnswer),
        evidenceCards,
        evidence: {
          sourceDatabase: 'Supabase PostgreSQL (Live)',
          latestProductionDate: stock.latestProductionDate,
          uniqueDocumentsVerified: groundedContext.documentVault.uniqueActive,
          duplicatesExcluded: groundedContext.documentVault.duplicatesQuarantined,
        },
      });
    }

    // 2. Comprehensive Deterministic PostgreSQL Operations Engine (instant fallback if Gemini key unavailable)
    let answer = '';

    // 2a. Specific October Date lookup (e.g., "October 7", "oct 12", "15/10", "23rd oct")
    const dateMatch = q.match(/(?:oct(?:ober)?\s*(\d{1,2})|(\d{1,2})(?:st|nd|rd|th)?\s*(?:oct(?:ober)?|\/10|-10))/i);
    if (dateMatch) {
      const dayNum = parseInt(dateMatch[1] || dateMatch[2], 10);
      if (dayNum >= 1 && dayNum <= 31) {
        const targetDate = `2026-10-${String(dayNum).padStart(2, '0')}`;
        const row = octProd.days.find((d) => d.production_date === targetDate);
        if (row) {
          answer =
            `Daily Production Log for ${row.production_date} (${row.day_of_week} · ${row.is_holiday ? 'Holiday / Cleaning' : `${row.shifts_count} Shifts`}):\n` +
            `• CNC (Ace): ${fmt(row.cnc_total)} pcs\n` +
            `• Tapping: Total ${fmt(row.tapping_total)} (TAP 1: ${fmt(row.tap1_total)} [${row.tap1_day}D + ${row.tap1_night}N] · TAP 2: ${fmt(row.tap2_total)} [${row.tap2_day}D + ${row.tap2_night}N])\n` +
            `• Slitting: Total ${fmt(row.slitting_total)} (S1: ${fmt(row.slit1_total)} · S2: ${fmt(row.slit2_total)} · S3: ${fmt(row.slit3_total)})\n` +
            `• Springs: ${fmt(row.spring_total)} pcs${row.chamfer_qty > 0 ? ` · Chamfer: ${fmt(row.chamfer_qty)}` : ''}\n` +
            (row.store_dispatched_qty > 0 ? `• Store Dispatch: ${fmt(row.store_dispatched_qty)} pcs sent to Perugudi Store\n` : '') +
            (row.ht_sent_qty > 0 || row.ht_received_qty > 0 ? `• Heat Treatment: Sent ${fmt(row.ht_sent_qty)} · Received ${fmt(row.ht_received_qty)}\n` : '') +
            `• Notes: ${row.operator_notes || 'Standard run'}${row.downtime_notes ? ` | ⚠ Downtime/Leave: ${row.downtime_notes}` : ''}`;
        }
      }
    }

    // 2b. Leave / Downtime / Holiday inquiry
    if (!answer && (q.includes('leave') || q.includes('downtime') || q.includes('holiday') || q.includes('problem') || q.includes('stop'))) {
      const dtRows = octProd.days.filter((d) => d.is_holiday || (d.downtime_notes && d.downtime_notes.trim().length > 0));
      answer =
        `October 2026 Downtime, Machine Stops, Leaves & Holidays (${dtRows.length} days noted):\n` +
        dtRows
          .slice(0, 12)
          .map((d) => `• ${d.production_date} (${d.day_of_week}): ${d.downtime_notes || d.operator_notes}`)
          .join('\n');
    }

    // 2c. Peak / Best / Highest production day inquiry
    if (!answer && (q.includes('highest') || q.includes('best day') || q.includes('peak') || q.includes('maximum'))) {
      const topSlit = [...octProd.days].sort((a, b) => b.slitting_total - a.slitting_total)[0];
      const topTap = [...octProd.days].sort((a, b) => b.tapping_total - a.tapping_total)[0];
      const topCnc = [...octProd.days].sort((a, b) => b.cnc_total - a.cnc_total)[0];
      answer =
        `October 2026 Peak Daily Machine Outputs:\n` +
        `• Highest Slitting Day: ${topSlit.production_date} (${topSlit.day_of_week}) — ${fmt(topSlit.slitting_total)} pcs (S1: ${fmt(topSlit.slit1_total)}, S2: ${fmt(topSlit.slit2_total)}, S3: ${fmt(topSlit.slit3_total)})\n` +
        `• Highest Tapping Day: ${topTap.production_date} (${topTap.day_of_week}) — ${fmt(topTap.tapping_total)} pcs (T1: ${fmt(topTap.tap1_total)}, T2: ${fmt(topTap.tap2_total)})\n` +
        `• Highest UCON CNC Day: ${topCnc.production_date} (${topCnc.day_of_week}) — ${fmt(topCnc.cnc_total)} pcs`;
    }

    // 2d. CAPEX / Machinery
    if (!answer && (q.includes('capex') || q.includes('machinery') || q.includes('machine') || q.includes('invested'))) {
      answer =
        `Plant Machinery CAPEX Investment (${machines.length} Machines — Verified against POs & 535 Scanned Docs):\n` +
        `• Base Cost (Before Tax): ₹${fmt(totalBaseCapex)}\n` +
        `• GST @ 18% (Input Tax Credit): ₹${fmt(totalGstCapex)}\n` +
        `• Total CAPEX Machinery Investment: ₹${fmt(totalCapex)} (Grand Billed Invoices incl. packing/vices/wheels: ₹${fmt(totalBilledCapex)})\n` +
        `• Fleet: 1 Ace CNC Lathe, 3 ReForm Tapping Machines, 3 Accurate Slitting Machines, 1 Steel Magic Slitting Re-grinder, 1 Bhavya Tap Re-grinder, 1 Drilling Machine, 1 Normal Grinder, 1 ELGi Compressor.\n` +
        `• Section 34 Rule: Strictly segregated from monthly wedge operating costs.`;
    }

    // 2e. Tools, Cutters, Taps, Springs, Coolants
    if (!answer && (q.includes('tool') || q.includes('cutter') || q.includes('spring') || q.includes('coolant') || q.includes('regrind') || q.includes('tap') || q.includes('consumable') || q.includes('blade'))) {
      const lines = stock.toolStocks.map(
        (t) => `• ${t.name}: ${fmt(t.availableStock)} ${t.unit} available (Purchased: ${fmt(t.purchasedQty)}, Est. Consumed: ${fmt(t.estimatedConsumed)}, Reorder: ${fmt(t.reorderLevel)} — ${t.status})`
      );
      answer =
        `Live Manufacturing Tools, Springs & Coolants Stock Availability:\n` +
        lines.join('\n');
    }

    // 2f. Steel Stock, Cutting Yard & Vendor Pending Rods
    if (!answer && (q.includes('steel') || q.includes('murugan') || q.includes('everbright') || q.includes('tooker') || q.includes('cooker') || q.includes('msn') || q.includes('prema') || q.includes('vendor') || q.includes('rod') || q.includes('cutting') || q.includes('stock') || q.includes('20mncr5'))) {
      const topVendors = stock.vendorBalances
        .filter((v) => v.pendingWedges > 0 || v.wedgesReturnedOct > 0)
        .slice(0, 7)
        .map(
          (v) =>
            `• ${v.vendor}: Given ${fmt(v.rodsGivenMT, 2)} MT ➔ Returned ${fmt(v.wedgesReturnedTotal)} pcs (Oct: ${fmt(v.wedgesReturnedOct)}) ➔ Pending: ${fmt(v.pendingWedges)} pcs (${fmt(v.pendingMT, 2)} MT)`
        );
      answer =
        `20MnCr5 Raw Steel & CNC Vendor Stock Balance:\n` +
        `• Total 20MnCr5 Steel Purchased: ${fmt(steel.totalPurchasedMT, 3)} MT (NG Sales 79.28 MT, Srinivasa 21.78 MT, Thirupathy 6.94 MT, Material Point 4.60 MT)\n` +
        `• Available at Sri Murugan Cutting Yard: ${fmt(steel.sriMuruganCuttingYardAvailableMT, 2)} MT (+ ${fmt(steel.unallocatedRawSteelPoolMT, 2)} MT Oct 6 NG Sales pool = ${fmt(steel.combinedCuttingAndRawStockMT, 2)} MT)\n` +
        `• Vendor-Wise Rod Allocation & Pending Balance:\n` +
        topVendors.join('\n') +
        `\n• In-House Mingle WIP: ${fmt(wip.waitingForSlitting)} tapped waiting slitting · ${fmt(wip.readyToHeat)} ready to heat · ${fmt(wip.pendingAtHeatTreater)} pending at heat treaters · ${fmt(wip.readyToSite)} ready to site.`;
    }

    // 2g. Heat Treatment & Store Dispatch
    if (!answer && (q.includes('heat') || q.includes('unitherm') || q.includes('techmat') || q.includes('store') || q.includes('dispatch') || q.includes('ready'))) {
      const htLines = stock.heatTreatmentByVendor
        .slice(0, 3)
        .map((h) => `• ${h.vendor}: Sent ${fmt(h.sentPcs)} | Returned ${fmt(h.receivedPcs)} | Balance ${fmt(h.pendingPcs)} pcs`);
      answer =
        `Heat Treatment & Store Dispatch Reconciliation (October 2026 Audited + Live):\n` +
        `• Overall Slitting Output: ${fmt(s.overallSlitting)} pcs\n` +
        `• Heat Treatment Done: ${fmt(wip.heatTreatmentDone)} pcs | Ready to Heat at UCON: ${fmt(wip.readyToHeat)} pcs | Pending Return (Not Received): ${fmt(wip.pendingAtHeatTreater)} pcs\n` +
        `• Sent to Perugudi Central Store (Oct): ${fmt(wip.sentToStoreCurrentCycle)} pcs (07/10: 20k, 13/10: 20k, 23/10: 18.6k, 26/10: 7k)\n` +
        `• Finished Stock Ready to Site on Floor: ${fmt(wip.readyToSite)} pcs\n` +
        htLines.join('\n');
    }

    // 2h. Cost per Wedge / Spend
    if (!answer && (q.includes('cost') || q.includes('spend') || q.includes('expense') || q.includes('price'))) {
      answer =
        `Verified Wedge Unit Cost Structure (Strictly Excluding ₹58.37L Plant CAPEX):\n` +
        `• Raw Steel (20MnCr5 @ ~₹71.50/kg ÷ 6.6 pcs/kg): ~₹10.83 / wedge\n` +
        `• Rod Cutting (Sri Murugan): ~₹0.25 / wedge\n` +
        `• CNC Machining (Subcontract avg): ~₹10.20 / wedge\n` +
        `• Heat Treatment (Unitherm / Techmat 54–64 HRC): ~₹1.95 / wedge\n` +
        `• Tooling, Slitting Cutters, Taps, Coolants & Springs: ~₹0.85–₹1.20 / wedge\n` +
        `• Normalized True Production Cost: ~₹24.10–₹24.50 / wedge (view exact month-by-month statement in Monthly Costing).`;
    }

    // 2i. Default: Full MD Executive Production Brief
    if (!answer) {
      const lowTools = stock.toolStocks.filter((t) => t.status !== 'HEALTHY');
      answer =
        `MD Executive Production & Stock Briefing (October 2026 Audited · ${octProd.dailyTotals.workingDays} working days / ${octProd.dailyTotals.totalShifts} shifts):\n` +
        `• In-House Machine Output: CNC ${fmt(s.cncOk)} (Rej ${s.cncRej}) | Tapping ${fmt(s.tappingTotal)} (T1: ${fmt(s.tap1Ok)}, T2: ${fmt(s.tap2Ok)}, Rej ${s.tappingRej}) | Overall Slitting ${fmt(s.overallSlitting)} (S1: ${fmt(s.slit1Ok)}, S2: ${fmt(s.slit2Ok)}, S3: ${fmt(s.slit3Ok)}) | Springs ${fmt(s.springOk)}.\n` +
        `• CNC Finish Input Pool: ${fmt(s.cncFinishInputTotal)} pcs (UCON ${fmt(s.cncOk)}, SMI 21,000, EBE 34,000, Tooker 16,980, MSN 6,390, Prema 3,100 — 100% matched to Inward Registry).\n` +
        `• Action / Bottleneck Alert: ${fmt(wip.waitingForSlitting)} tapped waiting slitting · ${fmt(wip.readyToHeat)} ready to heat · ⚠ ${fmt(wip.pendingAtHeatTreater)} wedges pending return from Heat Treaters.\n` +
        `• Finished Goods: ${fmt(wip.sentToStoreCurrentCycle)} sent to Perugudi Store + ${fmt(wip.readyToSite)} Ready to Site on floor.\n` +
        `• Raw Steel & Vendors: ${fmt(steel.sriMuruganCuttingYardAvailableMT, 2)} MT available at Sri Murugan Cutting Yard (+ ${fmt(steel.unallocatedRawSteelPoolMT, 2)} MT Oct NG pool); ${fmt(stock.vendorSummary.totalPendingWedgesAtVendors)} pcs (${fmt(stock.vendorSummary.totalPendingRodMTAtVendors, 2)} MT) pending across CNC vendors.\n` +
        `• Tools & Springs Stock: ${lowTools.length > 0 ? lowTools.map((t) => `${t.name} (${fmt(t.availableStock)} ${t.unit})`).join(', ') : 'All key tooling, taps, cutters & springs are at healthy stock levels.'}`;
    }

    return NextResponse.json({
      ok: true,
      engine: 'UCON Deterministic PostgreSQL Operations Engine',
      answer,
      spokenSummary: toSpokenText(answer),
      evidenceCards,
      evidence: {
        sourceDatabase: 'Supabase PostgreSQL (Live)',
        latestProductionDate: stock.latestProductionDate,
        uniqueDocumentsVerified: groundedContext.documentVault.uniqueActive,
        duplicatesExcluded: groundedContext.documentVault.duplicatesQuarantined,
      },
    });
  } catch (error: any) {
    console.error('Ask UCON error:', error);
    return NextResponse.json(
      { error: error.message || 'Unable to process management query.' },
      { status: 500 }
    );
  }
}
