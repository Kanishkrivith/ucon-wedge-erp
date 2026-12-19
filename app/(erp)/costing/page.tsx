'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';

function fmtINR(v: any, decimals = 0): string {
  const n = Number(v || 0);
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtDate(d: any): string {
  if (!d) return '—';
  const s = String(d).slice(0, 10);
  const p = s.split('-');
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : s;
}

export default function CostingPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-08');
  const [payload, setPayload] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [evidenceTab, setEvidenceTab] = useState<
    'steel' | 'outward' | 'cnc' | 'ht' | 'expenses' | 'duplicates'
  >('steel');
  const [showDupAudit, setShowDupAudit] = useState<boolean>(false);

  const loadData = useCallback(async (m: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/monthly-flow?month=${encodeURIComponent(m)}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load monthly statement');
      setPayload(json);
    } catch (err: any) {
      setError(err.message || 'Unable to load monthly statement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(selectedMonth);
  }, [selectedMonth, loadData]);

  const sel = payload?.selectedMonth;
  const allMonths: any[] = payload?.allMonthsSummary || [];
  const cum = payload?.cumulativeTotals;
  const dedup = payload?.deduplicationAudit;

  return (
    <div className="page">
      {/* Header */}
      <div className="section-intro">
        <div>
          <div className="eyebrow">INTERLINKED END-TO-END MANUFACTURING LEDGER · ZERO DUPLICATION</div>
          <h1>Month-on-Month Statement, Material Flow &amp; Cost per Wedge</h1>
          <p>
            Every month reconciled across Steel Vendors (NG Sales, Thirupathi, Srinivasa, Material Point) ➔ Rod Cutting (Sri Murugan) ➔ CNC Vendors ➔ Slitting &amp; Tapping ➔ Heat Treatment (Techmat / Unitherm) ➔ Finished Wedge Cost.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: 12, fontWeight: 750, color: 'var(--navy)' }}>
            Inspect Month:
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              style={{
                marginLeft: 8,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1.5px solid var(--navy)',
                fontWeight: 800,
                background: '#ffffff',
                color: 'var(--navy)',
              }}
            >
              <option value="ALL">📊 ALL MONTHS CUMULATIVE (Grand Total)</option>
              {(payload?.availableMonths || [])
                .filter((m: string) => m !== 'ALL')
                .map((m: string) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
            </select>
          </label>
          <Link href="/stock-flow" className="ghost" style={{ fontSize: 12, fontWeight: 700 }}>
            ⚖ Stock Flow View
          </Link>
          <button className="primary" onClick={() => loadData(selectedMonth)} style={{ fontSize: 12 }}>
            ↻ Refresh Live DB
          </button>
        </div>
      </div>

      {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}

      {/* Deduplication & Cross-Verification Audit Bar */}
      {dedup && (
        <div
          style={{
            background: 'linear-gradient(90deg, #f0fdf4 0%, #eff6ff 100%)',
            border: '1px solid #bbf7d0',
            borderRadius: 12,
            padding: '12px 16px',
            marginBottom: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 12, color: '#14532d', lineHeight: 1.5 }}>
            <b>✓ Cross-Verified &amp; Deduplicated:</b>{' '}
            <b>{dedup.totalScannedDocs}</b> Scanned Docs Audited ·{' '}
            {dedup.duplicatesQuarantined > 0 ? (
              <>
                <b style={{ color: '#b45309' }}>{dedup.duplicatesQuarantined} Exact Duplicate Files Quarantined</b> ·{' '}
              </>
            ) : (
              <>
                <b style={{ color: '#15803d' }}>0 Duplicates (Vault 100% Clean)</b> ·{' '}
              </>
            )}
            <b>{dedup.inwardRowsClean}</b> Clean Inward Rows · <b>{dedup.outwardRowsClean}</b> Clean Outward Rows ·{' '}
            <b>₹58,36,770</b> Machine CAPEX Strictly Segregated (Sec 34)
          </div>
          {dedup.duplicatesQuarantined > 0 && (
            <button
              type="button"
              className="ghost"
              style={{ fontSize: 11, padding: '5px 10px', fontWeight: 700 }}
              onClick={() => setShowDupAudit(!showDupAudit)}
            >
              {showDupAudit ? 'Hide Quarantined Duplicates' : `Inspect ${dedup.duplicatesQuarantined} Quarantined Duplicates`}
            </button>
          )}
        </div>
      )}

      {showDupAudit && dedup?.quarantinedDuplicatesList?.length > 0 && (
        <div className="panel" style={{ marginBottom: 16, border: '1.5px solid #f59e0b', background: '#fffbeb' }}>
          <div className="panel-head" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ fontSize: 15, color: '#92400e' }}>
                Quarantined Duplicate Scanned Documents (Excluded from Double-Counting)
              </h2>
              <small style={{ color: '#78350f' }}>
                Preserved in vault for audit trail, automatically excluded from all monthly steel tonnage, CNC, and financial totals.
              </small>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Vendor</th>
                  <th>Doc No.</th>
                  <th>Quarantined Duplicate File</th>
                  <th>Kept Master File</th>
                </tr>
              </thead>
              <tbody>
                {dedup.quarantinedDuplicatesList.map((d: any) => (
                  <tr key={d.id}>
                    <td><span className="badge amber">{d.document_type}</span></td>
                    <td><b>{d.vendor_name}</b></td>
                    <td><code>{d.document_number}</code></td>
                    <td style={{ color: '#b91c1c' }}>{d.original_filename}</td>
                    <td style={{ color: '#15803d', fontWeight: 700 }}>{d.kept_filename || 'Master Record'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 1: MASTER MONTH-ON-MONTH STATEMENT TABLE (EVERY MONTH INDIVIDUALLY)
          ===================================================================== */}
      <section className="panel" style={{ marginBottom: 20 }}>
        <div className="panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="eyebrow" style={{ color: '#2563eb' }}>MASTER MONTH-ON-MONTH COMPARISON</div>
            <h2>Individual Monthly Statement — Raw Steel, CNC Flow, Output, Spend &amp; Cost / Wedge</h2>
            <small className="muted">
              Click any month row below to inspect its complete 6-stage vendor flow, inward/outward batches, and invoice evidence.
            </small>
          </div>
          <button
            type="button"
            className={selectedMonth === 'ALL' ? 'primary' : 'ghost'}
            style={{ fontSize: 11.5 }}
            onClick={() => setSelectedMonth('ALL')}
          >
            View All-Months Grand Total
          </button>
        </div>

        <div className="table-wrap" style={{ maxHeight: 440, overflowY: 'auto' }}>
          <table style={{ width: '100%', fontSize: 11.5 }}>
            <thead>
              <tr style={{ background: '#f8fafc', position: 'sticky', top: 0, zIndex: 2 }}>
                <th>Month</th>
                <th style={{ textAlign: 'right' }}>Steel In (MT)</th>
                <th style={{ textAlign: 'right' }}>Steel Spend (₹)</th>
                <th style={{ textAlign: 'right' }}>Cut / CNC Sent (MT)</th>
                <th style={{ textAlign: 'right' }}>CNC Wedges In</th>
                <th style={{ textAlign: 'right' }}>CNC + Cut Spend (₹)</th>
                <th style={{ textAlign: 'right' }}>HT Wedges Out/In</th>
                <th style={{ textAlign: 'right' }}>HT Spend (₹)</th>
                <th style={{ textAlign: 'right' }}>Tools &amp; Springs (₹)</th>
                <th style={{ textAlign: 'right' }}>Store Dispatch</th>
                <th style={{ textAlign: 'right' }}>Total OpEx (₹)</th>
                <th style={{ textAlign: 'right' }}>Unit Cost / Wedge</th>
                <th style={{ textAlign: 'right' }}>Cash Cost / Wedge</th>
                <th style={{ textAlign: 'right' }}>CAPEX (Excl.)</th>
              </tr>
            </thead>
            <tbody>
              {loading && !allMonths.length ? (
                <tr>
                  <td colSpan={14} style={{ textAlign: 'center', padding: 24 }}>
                    Reconciling all 535 scanned documents, 194 POs, and inward/outward registers…
                  </td>
                </tr>
              ) : (
                <>
                  {allMonths.map((m) => {
                    const isSel = selectedMonth === m.month;
                    const sentMT = Number((m.cuttingSentMT + m.cncSentMT).toFixed(2));
                    return (
                      <tr
                        key={m.month}
                        onClick={() => setSelectedMonth(m.month)}
                        style={{
                          cursor: 'pointer',
                          background: isSel ? '#eff6ff' : undefined,
                          borderLeft: isSel ? '4px solid #2563eb' : '4px solid transparent',
                          fontWeight: isSel ? 700 : 400,
                        }}
                      >
                        <td>
                          <b style={{ color: isSel ? '#1d4ed8' : 'var(--navy)' }}>{m.label}</b>
                          <div style={{ fontSize: 9.5, color: '#64748b' }}>{m.month}</div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: m.steelMT > 0 ? 800 : 400, color: m.steelMT > 0 ? '#1e40af' : '#94a3b8' }}>
                          {m.steelMT > 0 ? `${m.steelMT.toFixed(2)} MT` : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {m.steelBaseSpend > 0 ? `₹${fmtINR(m.steelBaseSpend)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', color: sentMT > 0 ? '#0f766e' : '#94a3b8', fontWeight: sentMT > 0 ? 700 : 400 }}>
                          {sentMT > 0 ? `${sentMT.toFixed(2)} MT` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: m.cncWedgesInward > 0 ? 800 : 400, color: '#0369a1' }}>
                          {m.cncWedgesInward > 0 ? fmtINR(m.cncWedgesInward) : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {m.cncBaseSpend + m.cuttingBaseSpend > 0 ? `₹${fmtINR(m.cncBaseSpend + m.cuttingBaseSpend)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', color: '#7c3aed', fontWeight: m.htInwardPcs > 0 ? 700 : 400 }}>
                          {m.htInwardPcs > 0 ? fmtINR(m.htInwardPcs) : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {m.htBaseSpend > 0 ? `₹${fmtINR(m.htBaseSpend)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {m.totalSupportSpend > 0 ? `₹${fmtINR(m.totalSupportSpend)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: m.finishedDispatchedPcs > 0 ? 800 : 400, color: '#15803d' }}>
                          {m.finishedDispatchedPcs > 0 ? fmtINR(m.finishedDispatchedPcs) : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--navy)' }}>
                          ₹{fmtINR(m.totalOpexBase)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: '#15803d' }}>
                          {m.normalizedUnitCostPerWedge > 0 ? `₹${m.normalizedUnitCostPerWedge.toFixed(2)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', color: '#475569' }}>
                          {m.cashCostPerWedge > 0 ? `₹${m.cashCostPerWedge.toFixed(2)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', color: m.capexBase > 0 ? '#b45309' : '#cbd5e1', fontWeight: m.capexBase > 0 ? 700 : 400 }}>
                          {m.capexBase > 0 ? `₹${fmtINR(m.capexBase)}` : '—'}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Grand Total Row */}
                  {cum && (
                    <tr
                      onClick={() => setSelectedMonth('ALL')}
                      style={{
                        cursor: 'pointer',
                        background: '#f0fdf4',
                        borderTop: '2px solid #16a34a',
                        fontWeight: 900,
                      }}
                    >
                      <td style={{ color: '#14532d' }}>GRAND TOTAL (ALL MONTHS)</td>
                      <td style={{ textAlign: 'right', color: '#1e3a8a' }}>{cum.steelMT.toFixed(2)} MT</td>
                      <td style={{ textAlign: 'right', color: '#1e3a8a' }}>₹{fmtINR(cum.steelBaseSpend)}</td>
                      <td style={{ textAlign: 'right', color: '#0f766e' }}>
                        {(cum.cuttingSentMT + cum.cncSentMT).toFixed(2)} MT
                      </td>
                      <td style={{ textAlign: 'right', color: '#0369a1' }}>{fmtINR(cum.cncWedgesInward)}</td>
                      <td style={{ textAlign: 'right' }}>₹{fmtINR(cum.cncBaseSpend + cum.cuttingBaseSpend)}</td>
                      <td style={{ textAlign: 'right', color: '#7c3aed' }}>{fmtINR(cum.htInwardPcs)}</td>
                      <td style={{ textAlign: 'right' }}>₹{fmtINR(cum.htBaseSpend)}</td>
                      <td style={{ textAlign: 'right' }}>₹{fmtINR(cum.totalSupportSpend)}</td>
                      <td style={{ textAlign: 'right', color: '#15803d' }}>{fmtINR(cum.finishedDispatchedPcs)}</td>
                      <td style={{ textAlign: 'right', color: 'var(--navy)', fontSize: 12.5 }}>
                        ₹{fmtINR(cum.totalOpexBase)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#15803d', fontSize: 12.5 }}>
                        ₹{cum.normalizedUnitCostPerWedge.toFixed(2)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#334155' }}>
                        ₹{cum.cashCostPerWedge.toFixed(2)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#b45309' }}>₹{fmtINR(cum.capexBase)}</td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2: SELECTED MONTH 6-STAGE INTERLINKED FLOW & COSTING DEEP DIVE
          ===================================================================== */}
      {sel && (
        <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <div>
              <div className="eyebrow" style={{ color: '#0f766e' }}>INDIVIDUAL MONTH END-TO-END FLOW</div>
              <h2 style={{ fontSize: 20, color: 'var(--navy)', marginTop: 2 }}>
                {sel.label} — Complete Cycle: Steel Purchase ➔ Cutting ➔ CNC ➔ Slitting/Tapping ➔ Heat Treatment ➔ Cost / Wedge
              </h2>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <span className="badge green" style={{ fontSize: 12, padding: '6px 12px' }}>
                True Unit Cost: {sel.normalizedUnitCostPerWedge > 0 ? `₹${sel.normalizedUnitCostPerWedge.toFixed(2)} / wedge` : '—'}
              </span>
              <span className="badge" style={{ fontSize: 12, padding: '6px 12px' }}>
                Month Cash Spend: ₹{fmtINR(sel.totalOpexBase)} (Excl. GST)
              </span>
            </div>
          </div>

          {/* 6-Stage Interactive Pipeline Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 12,
              marginBottom: 18,
            }}
          >
            {/* Stage 1: Raw Steel */}
            <div className="stat-card" style={{ borderTop: '4px solid #1d4ed8' }}>
              <div className="stat-label" style={{ color: '#1d4ed8' }}>1. RAW STEEL PURCHASED</div>
              <div className="stat-value" style={{ fontSize: 22, color: '#1e3a8a' }}>
                {sel.steelMT.toFixed(2)} MT
              </div>
              <div className="stat-sub">
                <b>{fmtINR(sel.steelKg)} kg</b> · Base: <b>₹{fmtINR(sel.steelBaseSpend)}</b>
                <br />
                Avg Rate: ₹{sel.avgSteelRatePerKg}/kg · ~{fmtINR(Math.round(sel.steelMT * 6600))} eqv. pcs
              </div>
            </div>

            {/* Stage 2: Rod Cutting */}
            <div className="stat-card" style={{ borderTop: '4px solid #0284c7' }}>
              <div className="stat-label" style={{ color: '#0284c7' }}>2. ROD CUTTING (MURUGAN)</div>
              <div className="stat-value" style={{ fontSize: 22, color: '#0369a1' }}>
                {sel.cuttingSentMT > 0 ? `${sel.cuttingSentMT.toFixed(2)} MT` : `${fmtINR(sel.cuttingRodsBilled)} Rods`}
              </div>
              <div className="stat-sub">
                Cutting Billed: <b>₹{fmtINR(sel.cuttingBaseSpend)}</b>
                <br />
                Rods Cut (780mm): <b>{fmtINR(sel.cuttingRodsBilled)} Nos</b>
              </div>
            </div>

            {/* Stage 3: CNC Vendors */}
            <div className="stat-card" style={{ borderTop: '4px solid #0f766e' }}>
              <div className="stat-label" style={{ color: '#0f766e' }}>3. CNC TURNING VENDORS</div>
              <div className="stat-value" style={{ fontSize: 22, color: '#0f766e' }}>
                {fmtINR(sel.cncWedgesInward)} pcs
              </div>
              <div className="stat-sub">
                Steel Sent to CNC: <b>{sel.cncSentMT.toFixed(2)} MT</b> ({fmtINR(sel.cncSentKg)} kg)
                <br />
                CNC Spend: <b>₹{fmtINR(sel.cncBaseSpend)}</b> ({fmtINR(sel.cncWedgesBilled)} billed)
              </div>
            </div>

            {/* Stage 4: In-House Slitting, Tapping, Tools & Springs */}
            <div className="stat-card" style={{ borderTop: '4px solid #d97706' }}>
              <div className="stat-label" style={{ color: '#b45309' }}>4. SLIT / TAP TOOLS &amp; SPRINGS</div>
              <div className="stat-value" style={{ fontSize: 22, color: '#b45309' }}>
                ₹{fmtINR(sel.totalSupportSpend)}
              </div>
              <div className="stat-sub">
                Slitting/Taps/Tools: ₹{fmtINR(sel.slittingToolsSpend + sel.tappingToolsSpend + sel.otherToolsSpend)}
                <br />
                Coolants: ₹{fmtINR(sel.coolantsOilsSpend)} · Springs/Pkg: ₹{fmtINR(sel.springsPackingSpend)}
              </div>
            </div>

            {/* Stage 5: Heat Treatment */}
            <div className="stat-card" style={{ borderTop: '4px solid #7c3aed' }}>
              <div className="stat-label" style={{ color: '#6d28d9' }}>5. HEAT TREATMENT (SQF)</div>
              <div className="stat-value" style={{ fontSize: 22, color: '#6d28d9' }}>
                {fmtINR(sel.htInwardPcs)} pcs
              </div>
              <div className="stat-sub">
                Sent Out: <b>{fmtINR(sel.htOutwardPcs)} pcs</b> (Techmat/Unitherm)
                <br />
                HT Spend: <b>₹{fmtINR(sel.htBaseSpend)}</b>
              </div>
            </div>

            {/* Stage 6: Outcome & Wedge Cost */}
            <div
              className="stat-card"
              style={{
                borderTop: '4px solid #16a34a',
                background: 'linear-gradient(135deg, #f0fdf4 0%, #ffffff 100%)',
              }}
            >
              <div className="stat-label" style={{ color: '#15803d', fontWeight: 800 }}>6. OUTCOME &amp; WEDGE COST</div>
              <div className="stat-value" style={{ fontSize: 22, color: '#15803d' }}>
                {sel.normalizedUnitCostPerWedge > 0 ? `₹${sel.normalizedUnitCostPerWedge.toFixed(2)}/pc` : '—'}
              </div>
              <div className="stat-sub" style={{ color: '#166534' }}>
                Store Dispatched: <b>{fmtINR(sel.finishedDispatchedPcs)} pcs</b>
                <br />
                Cash-Flow Cost/pc: <b>{sel.cashCostPerWedge > 0 ? `₹${sel.cashCostPerWedge.toFixed(2)}` : '—'}</b>
              </div>
            </div>
          </div>

          {/* True Unit Cost per Wedge Build-Up Bar */}
          {sel.unitCostBreakdown && (
            <div
              className="panel"
              style={{
                marginBottom: 18,
                background: '#f8fafc',
                border: '1.5px solid #cbd5e1',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <div>
                  <div className="eyebrow" style={{ color: '#15803d' }}>COST PER WEDGE BREAKDOWN ({sel.label})</div>
                  <h2 style={{ fontSize: 16 }}>
                    How ₹{sel.normalizedUnitCostPerWedge.toFixed(2)} / Wedge is Built (Material-Consumed Basis vs. Cash Spend Basis)
                  </h2>
                </div>
                <span style={{ fontSize: 11.5, color: '#475569' }}>
                  Total Month OpEx: <b>₹{fmtINR(sel.totalOpexBase)}</b> Base + <b>₹{fmtINR(sel.totalOpexGst)}</b> GST = <b>₹{fmtINR(sel.totalOpexWithGst)}</b> (CAPEX ₹{fmtINR(sel.capexBase)} Excluded)
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
                  gap: 10,
                }}
              >
                <div style={{ background: '#ffffff', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b' }}>RAW STEEL (20MnCr5)</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#1e40af' }}>
                    ₹{sel.unitCostBreakdown.steelCostPerWedge.toFixed(2)}
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>₹{sel.avgSteelRatePerKg}/kg ÷ 6.6 pcs/kg</div>
                </div>
                <div style={{ background: '#ffffff', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b' }}>ROD CUTTING (780mm)</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#0369a1' }}>
                    ₹{sel.unitCostBreakdown.cuttingCostPerWedge.toFixed(2)}
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Bandsaw cutting charge/pc</div>
                </div>
                <div style={{ background: '#ffffff', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b' }}>CNC TURNING</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#0f766e' }}>
                    ₹{sel.unitCostBreakdown.cncCostPerWedge.toFixed(2)}
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Weighted CNC job-work rate</div>
                </div>
                <div style={{ background: '#ffffff', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b' }}>HEAT TREATMENT</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#6d28d9' }}>
                    ₹{sel.unitCostBreakdown.htCostPerWedge.toFixed(2)}
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>SQF Case Hardening (54-64 HRC)</div>
                </div>
                <div style={{ background: '#ffffff', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b' }}>TOOLS, COOLANT &amp; SPRINGS</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#b45309' }}>
                    ₹{sel.unitCostBreakdown.supportCostPerWedge.toFixed(2)}
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Cutters, taps, oil, springs, crates</div>
                </div>
                <div style={{ background: '#dcfce7', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #16a34a' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: '#14532d' }}>TOTAL UNIT COST / WEDGE</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#15803d' }}>
                    ₹{sel.normalizedUnitCostPerWedge.toFixed(2)}
                  </div>
                  <div style={{ fontSize: 10, color: '#166534', fontWeight: 700 }}>
                    Direct Mfg Cost (Excl. CAPEX)
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              SECTION 3: VENDOR-BY-VENDOR STEEL & CNC INTERLINKED BREAKDOWN
              ================================================================= */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))',
              gap: 16,
              marginBottom: 20,
            }}
          >
            {/* Steel Suppliers Table */}
            <section className="panel">
              <div className="panel-head">
                <div>
                  <div className="eyebrow" style={{ color: '#1d4ed8' }}>STAGE 1 · RAW MATERIAL STEEL VENDORS</div>
                  <h2>Steel Purchased by Vendor ({sel.label})</h2>
                </div>
                <span className="badge">{sel.steelMT.toFixed(2)} MT Total</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Steel Vendor</th>
                      <th style={{ textAlign: 'right' }}>Tonnage (MT)</th>
                      <th style={{ textAlign: 'right' }}>Weight (Kg)</th>
                      <th style={{ textAlign: 'right' }}>Avg ₹/Kg</th>
                      <th style={{ textAlign: 'right' }}>Base Spend (₹)</th>
                      <th style={{ textAlign: 'right' }}>With GST (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.steelByVendor?.length ? (
                      sel.steelByVendor.map((v: any) => (
                        <tr key={v.vendor}>
                          <td>
                            <b>{v.vendor}</b>
                            {v.invoices?.length > 0 && (
                              <div style={{ fontSize: 10, color: '#64748b' }}>
                                Inv: {v.invoices.slice(0, 4).join(', ')}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#1e40af' }}>
                            {v.mt.toFixed(3)} MT
                          </td>
                          <td style={{ textAlign: 'right' }}>{fmtINR(v.kg)}</td>
                          <td style={{ textAlign: 'right' }}>₹{v.ratePerKg}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>₹{fmtINR(v.baseSpend)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#15803d' }}>
                            ₹{fmtINR(v.totalSpend)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6}>
                          <div className="empty">No raw steel deliveries recorded in {sel.label} (production ran on prior steel stock).</div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* CNC Subcontractors Table */}
            <section className="panel">
              <div className="panel-head">
                <div>
                  <div className="eyebrow" style={{ color: '#0f766e' }}>STAGE 3 · CNC SUBCONTRACTOR FLOW</div>
                  <h2>CNC Vendor Steel Out ➔ Wedges In ➔ Spend ({sel.label})</h2>
                </div>
                <span className="badge green">{fmtINR(sel.cncWedgesInward)} Wedges In</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>CNC Vendor</th>
                      <th style={{ textAlign: 'right' }}>Rods Sent (MT)</th>
                      <th style={{ textAlign: 'right' }}>Wedges In (Nos)</th>
                      <th style={{ textAlign: 'right' }}>Billed Pcs</th>
                      <th style={{ textAlign: 'right' }}>CNC Spend (₹)</th>
                      <th style={{ textAlign: 'right' }}>Rate ₹/pc</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.cncByVendor?.length ? (
                      sel.cncByVendor.map((v: any) => (
                        <tr key={v.vendor}>
                          <td><b>{v.vendor}</b></td>
                          <td style={{ textAlign: 'right', color: '#0f766e', fontWeight: 700 }}>
                            {v.sentMT > 0 ? `${v.sentMT.toFixed(2)} MT` : '—'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#0369a1' }}>
                            {v.wedgesInward > 0 ? fmtINR(v.wedgesInward) : '—'}
                          </td>
                          <td style={{ textAlign: 'right', color: '#475569' }}>
                            {v.wedgesBilled > 0 ? fmtINR(v.wedgesBilled) : '—'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            {v.baseSpend > 0 ? `₹${fmtINR(v.baseSpend)}` : '—'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: '#15803d' }}>
                            {v.avgRatePerPc > 0 ? `₹${v.avgRatePerPc.toFixed(2)}` : '—'}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6}>
                          <div className="empty">No CNC vendor transactions recorded in {sel.label}.</div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* =================================================================
              SECTION 4: INTERLINKED EVIDENCE DRILL-DOWN (INWARD, OUTWARD, INVOICES)
              ================================================================= */}
          <section className="panel">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                marginBottom: 14,
              }}
            >
              <div>
                <div className="eyebrow">100% TRACEABLE INTERLINKED EVIDENCE ({sel.label})</div>
                <h2>Supporting Inward GRINs, Outward DCs &amp; Verified Scanned Invoices</h2>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[
                  { id: 'steel', label: `Steel Receipts (${sel.evidence?.steelReceipts?.length || 0})` },
                  { id: 'outward', label: `Outward Dispatches (${sel.evidence?.outwardMovements?.length || 0})` },
                  { id: 'cnc', label: `CNC Wedges In (${sel.evidence?.cncReceipts?.length || 0})` },
                  { id: 'ht', label: `Heat Treatment (${sel.evidence?.htReceipts?.length || 0})` },
                  { id: 'expenses', label: `Verified Invoices (${sel.evidence?.expenseInvoices?.length || 0})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setEvidenceTab(t.id as any)}
                    className={evidenceTab === t.id ? 'primary' : 'ghost'}
                    style={{ fontSize: 11.5, padding: '6px 11px' }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab 1: Steel Receipts */}
            {evidenceTab === 'steel' && (
              <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>GRIN</th>
                      <th>Steel Supplier</th>
                      <th>Invoice No.</th>
                      <th style={{ textAlign: 'right' }}>Tonnage (MT)</th>
                      <th style={{ textAlign: 'right' }}>Weight (Kg)</th>
                      <th style={{ textAlign: 'right' }}>Base Amount (₹)</th>
                      <th style={{ textAlign: 'right' }}>Total w/ GST (₹)</th>
                      <th>Verification Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.evidence?.steelReceipts?.length ? (
                      sel.evidence.steelReceipts.map((r: any) => (
                        <tr key={r.id}>
                          <td>{fmtDate(r.entry_date)}</td>
                          <td><code>{r.grin_no}</code></td>
                          <td><b>{r.norm_vendor}</b></td>
                          <td><code>{r.invoice_number || '—'}</code></td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#1e40af' }}>
                            {Number(r.qty_in_ton || 0).toFixed(3)}
                          </td>
                          <td style={{ textAlign: 'right' }}>{fmtINR(r.weight_in_kg)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>₹{fmtINR(r.invoice_amount)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#15803d' }}>
                            ₹{fmtINR(r.total_amount)}
                          </td>
                          <td>
                            <span className={`badge ${r.reconciliation_status === 'SCANNED_INVOICE_VERIFIED' ? 'green' : 'amber'}`}>
                              {r.reconciliation_status}
                            </span>
                            {r.scanned_filename && (
                              <div style={{ fontSize: 10, color: '#64748b' }}>📄 {r.scanned_filename}</div>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={9}><div className="empty">No steel receipts in {sel.label}.</div></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 2: Outward Dispatches */}
            {evidenceTab === 'outward' && (
              <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>DC / S.No</th>
                      <th>Destination Party / Vendor</th>
                      <th>Flow Stage</th>
                      <th>Item / Rod Details</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th style={{ textAlign: 'right' }}>Weight (Kg)</th>
                      <th>Batch / Heat Lot</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.evidence?.outwardMovements?.length ? (
                      sel.evidence.outwardMovements.map((o: any) => (
                        <tr key={o.id}>
                          <td>{fmtDate(o.entry_date)}</td>
                          <td><code>{o.dc_stn_number || o.outward_sno}</code></td>
                          <td><b>{o.norm_vendor}</b></td>
                          <td><span className="badge">{o.flow_stage}</span></td>
                          <td>{o.item_description}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800 }}>
                            {o.unit === 'Tons' ? `${Number(o.qty).toFixed(3)} MT` : `${fmtINR(o.qty)} ${o.unit}`}
                          </td>
                          <td style={{ textAlign: 'right' }}>{fmtINR(o.weight_in_kg)} kg</td>
                          <td><code>{o.heat_lot_number || o.steel_batch_tag || '—'}</code></td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={8}><div className="empty">No outward movements in {sel.label}.</div></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 3: CNC Wedges Inward */}
            {evidenceTab === 'cnc' && (
              <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>GRIN</th>
                      <th>CNC Vendor</th>
                      <th>DC No.</th>
                      <th>Invoice No.</th>
                      <th>Steel Batch</th>
                      <th style={{ textAlign: 'right' }}>Wedges Received (Nos)</th>
                      <th style={{ textAlign: 'right' }}>Est. Weight (Kg)</th>
                      <th>Scan Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.evidence?.cncReceipts?.length ? (
                      sel.evidence.cncReceipts.map((r: any) => (
                        <tr key={r.id}>
                          <td>{fmtDate(r.entry_date)}</td>
                          <td><code>{r.grin_no}</code></td>
                          <td><b>{r.norm_vendor}</b></td>
                          <td><code>{r.dc_number || '—'}</code></td>
                          <td><code>{r.invoice_number || '—'}</code></td>
                          <td><span className="badge">{r.steel_batch_tag || '—'}</span></td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#0369a1' }}>
                            {fmtINR(r.qty)} Nos
                          </td>
                          <td style={{ textAlign: 'right' }}>{fmtINR(r.weight_in_kg, 1)} kg</td>
                          <td>{r.scanned_filename ? `📄 ${r.scanned_filename}` : r.reconciliation_status}</td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={9}><div className="empty">No CNC wedge receipts in {sel.label}.</div></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 4: Heat Treatment Receipts */}
            {evidenceTab === 'ht' && (
              <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>GRIN</th>
                      <th>Heat Treater</th>
                      <th>DC Ref</th>
                      <th>Invoice No.</th>
                      <th>Heat Treatment Lot(s)</th>
                      <th style={{ textAlign: 'right' }}>Wedges Returned (Nos)</th>
                      <th style={{ textAlign: 'right' }}>Weight (Kg)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.evidence?.htReceipts?.length ? (
                      sel.evidence.htReceipts.map((r: any) => (
                        <tr key={r.id}>
                          <td>{fmtDate(r.entry_date)}</td>
                          <td><code>{r.grin_no}</code></td>
                          <td><b>{r.norm_vendor}</b></td>
                          <td><code>{r.dc_number || '—'}</code></td>
                          <td><code>{r.invoice_number || '—'}</code></td>
                          <td><code style={{ color: '#6d28d9', fontWeight: 700 }}>{r.heat_lot_number || '—'}</code></td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#6d28d9' }}>
                            {fmtINR(r.qty)} Nos
                          </td>
                          <td style={{ textAlign: 'right' }}>{fmtINR(r.weight_in_kg, 1)} kg</td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={8}><div className="empty">No heat treatment receipts in {sel.label}.</div></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 5: Verified Operating Expense Invoices */}
            {evidenceTab === 'expenses' && (
              <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Inv Date</th>
                      <th>Category</th>
                      <th>Vendor</th>
                      <th>Invoice No.</th>
                      <th>Scanned File</th>
                      <th style={{ textAlign: 'right' }}>Taxable Base (₹)</th>
                      <th style={{ textAlign: 'right' }}>GST (₹)</th>
                      <th style={{ textAlign: 'right' }}>Total Billed (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.evidence?.expenseInvoices?.length ? (
                      sel.evidence.expenseInvoices.map((e: any) => (
                        <tr key={e.id}>
                          <td>{fmtDate(e.document_date || e.expense_month)}</td>
                          <td><span className="badge">{e.category}</span></td>
                          <td><b>{e.vendor_name}</b></td>
                          <td><code>{e.document_number || '—'}</code></td>
                          <td style={{ fontSize: 11, color: '#475569' }}>📄 {e.original_filename || '—'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>₹{fmtINR(e.amount)}</td>
                          <td style={{ textAlign: 'right', color: '#b45309' }}>₹{fmtINR(e.gst_amount)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#15803d' }}>
                            ₹{fmtINR(e.total_with_gst)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={8}><div className="empty">No scanned tax invoices recorded in {sel.label}.</div></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
