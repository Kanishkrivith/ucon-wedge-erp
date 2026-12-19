'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';

function fmtINR(v: any, decimals = 0): string {
  const n = Number(v || 0);
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function StockFlowPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [payload, setPayload] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const loadData = useCallback(async (m: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/monthly-flow?month=${encodeURIComponent(m)}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load stock flow');
      setPayload(json);
    } catch (err: any) {
      setError(err.message || 'Unable to load live stock flow');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(selectedMonth);
  }, [selectedMonth, loadData]);

  const sel = payload?.selectedMonth;
  const dedup = payload?.deduplicationAudit;

  const estCutRodsFromSteel = sel ? Math.round(sel.steelMT * 325) : 0; // ~325 cut 780mm rods per MT
  const estExpectedWedgesFromSteel = sel ? Math.round(sel.steelMT * 6600) : 0; // Sec 14: 6,600 pcs/MT

  return (
    <div style={{ padding: '24px 32px 60px', maxWidth: 1440, margin: '0 auto', color: '#1e293b' }}>
      {/* Top Header Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 20,
        }}
      >
        <div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '1.2px',
              textTransform: 'uppercase',
              color: '#0284c7',
            }}
          >
            LIVE INTERLINKED MATERIAL MASS BALANCE · ZERO DUPLICATION
          </span>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: '4px 0 6px', color: '#0f172a' }}>
            Material &amp; CNC Subcontract Stock Flow
          </h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: 13, lineHeight: 1.5 }}>
            Live PostgreSQL mass balance: Steel Vendors (NG Sales / Thirupathi / Srinivasa / Material Point) ➔ Cutting (Sri Murugan) ➔ CNC Vendors ➔ Slitting &amp; Tapping ➔ Heat Treatment ➔ Store Dispatch.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: 12, fontWeight: 750, color: '#0f172a' }}>
            Period:
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              style={{
                marginLeft: 8,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1.5px solid #0b2345',
                fontWeight: 800,
                background: '#ffffff',
                color: '#0b2345',
              }}
            >
              <option value="ALL">📊 All Months Cumulative (113.8 MT)</option>
              {(payload?.availableMonths || [])
                .filter((m: string) => m !== 'ALL')
                .map((m: string) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
            </select>
          </label>
          <Link
            href="/costing"
            style={{
              background: '#0b2345',
              color: '#ffffff',
              borderRadius: 8,
              padding: '9px 14px',
              fontSize: 12,
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            ₹ Month-on-Month Costing Statement →
          </Link>
          <button
            type="button"
            onClick={() => loadData(selectedMonth)}
            style={{
              background: '#ffffff',
              color: '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              padding: '9px 14px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ↻ Refresh
          </button>
        </div>
      </div>

      {error && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            padding: '12px 16px',
            borderRadius: 10,
            marginBottom: 16,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      {loading && !sel ? (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            padding: 36,
            textAlign: 'center',
            color: '#64748b',
          }}
        >
          Loading verified Steel, Cutting, CNC, and Heat Treatment flows from PostgreSQL…
        </div>
      ) : sel ? (
        <>
          {/* Live Audit Strip */}
          {dedup && (
            <div
              style={{
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: 10,
                padding: '10px 14px',
                marginBottom: 18,
                fontSize: 12,
                color: '#166534',
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <span>
                <b>✓ Live Verified Data ({sel.label}):</b> Reconciled across <b>{dedup.inwardRowsClean}</b> Clean Inward GRINs,{' '}
                <b>{dedup.outwardRowsClean}</b> Clean Outward DCs &amp; <b>{dedup.uniqueActiveDocs}</b> Unique Scanned Documents
                {dedup.duplicatesQuarantined > 0
                  ? ` (${dedup.duplicatesQuarantined} exact duplicate files excluded).`
                  : ' (0 duplicates — vault 100% clean).'}
              </span>
              <span>
                <b>Normalized Cost/Wedge:</b>{' '}
                {sel.normalizedUnitCostPerWedge > 0 ? `₹${sel.normalizedUnitCostPerWedge.toFixed(2)}/pc` : '—'}
              </span>
            </div>
          )}

          {/* Top 5 KPI Metric Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))',
              gap: 14,
              marginBottom: 22,
            }}
          >
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderLeft: '4px solid #1d4ed8', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                1. RAW STEEL PURCHASED
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: '#1e3a8a', marginTop: 4 }}>
                {sel.steelMT.toFixed(2)} MT
              </div>
              <div style={{ fontSize: 11, color: '#475569', marginTop: 3 }}>
                {fmtINR(sel.steelKg)} kg · ₹{fmtINR(sel.steelBaseSpend)} Base · ~{fmtINR(estCutRodsFromSteel)} rods
              </div>
            </div>

            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderLeft: '4px solid #0284c7', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                2. MOVED TO CUTTING &amp; CNC
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: '#0369a1', marginTop: 4 }}>
                {(sel.cuttingSentMT + sel.cncSentMT).toFixed(2)} MT
              </div>
              <div style={{ fontSize: 11, color: '#475569', marginTop: 3 }}>
                Cutting: {sel.cuttingSentMT.toFixed(2)} MT · CNC Vendors: {sel.cncSentMT.toFixed(2)} MT
              </div>
            </div>

            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderLeft: '4px solid #0f766e', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                3. CNC WEDGES RETURNED
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: '#0f766e', marginTop: 4 }}>
                {fmtINR(sel.cncWedgesInward)} pcs
              </div>
              <div style={{ fontSize: 11, color: '#0f766e', marginTop: 3, fontWeight: 600 }}>
                CNC Billed: ₹{fmtINR(sel.cncBaseSpend)} ({fmtINR(sel.cncWedgesBilled)} billed pcs)
              </div>
            </div>

            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderLeft: '4px solid #7c3aed', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                4. HEAT-TREATED WEDGES
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: '#6d28d9', marginTop: 4 }}>
                {fmtINR(sel.htInwardPcs)} pcs
              </div>
              <div style={{ fontSize: 11, color: '#475569', marginTop: 3 }}>
                Sent: {fmtINR(sel.htOutwardPcs)} pcs · HT Spend: ₹{fmtINR(sel.htBaseSpend)}
              </div>
            </div>

            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderLeft: '4px solid #16a34a', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
                5. DISPATCHED TO STORE / SITES
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: '#15803d', marginTop: 4 }}>
                {fmtINR(sel.finishedDispatchedPcs)} pcs
              </div>
              <div style={{ fontSize: 11, color: '#166534', marginTop: 3, fontWeight: 600 }}>
                Theoretical from Steel: ~{fmtINR(estExpectedWedgesFromSteel)} pcs
              </div>
            </div>
          </div>

          {/* SECTION 1: LIVE STEEL VENDORS (NG SALES, THIRUPATHI, SRINIVASA, MATERIAL POINT) */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: 22,
              marginBottom: 22,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: 10,
              }}
            >
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', textTransform: 'uppercase' }}>
                  STAGE 1 &amp; STAGE 2 · VERIFIED RAW STEEL &amp; ROD CUTTING
                </span>
                <h2 style={{ fontSize: 18, fontWeight: 800, margin: '2px 0 0', color: '#0f172a' }}>
                  20MnCr5 Round Bar Purchases by Steel Vendor ({sel.label})
                </h2>
              </div>
              <span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 800 }}>
                Total: {sel.steelMT.toFixed(3)} MT · ₹{fmtINR(sel.steelBaseSpend)} Base
              </span>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                    <th style={{ padding: '10px 12px' }}>Steel Vendor</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Batches</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Tonnage (MT)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Weight (Kg)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Avg Rate (₹/Kg)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Base Spend (₹)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Total w/ GST (₹)</th>
                    <th style={{ padding: '10px 12px' }}>Invoice Refs</th>
                  </tr>
                </thead>
                <tbody>
                  {sel.steelByVendor?.length ? (
                    sel.steelByVendor.map((v: any) => (
                      <tr key={v.vendor} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px', fontWeight: 800, color: '#0f172a' }}>{v.vendor}</td>
                        <td style={{ padding: '12px', textAlign: 'right' }}>{v.count}</td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800, color: '#1d4ed8' }}>
                          {v.mt.toFixed(3)} MT
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right' }}>{fmtINR(v.kg)} kg</td>
                        <td style={{ padding: '12px', textAlign: 'right' }}>₹{v.ratePerKg}</td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 700 }}>₹{fmtINR(v.baseSpend)}</td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800, color: '#15803d' }}>
                          ₹{fmtINR(v.totalSpend)}
                        </td>
                        <td style={{ padding: '12px', fontSize: 11, color: '#64748b' }}>
                          {v.invoices?.join(', ') || '—'}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>
                        No raw steel receipts in {sel.label}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 2: LIVE CNC VENDOR ALLOCATION, WEDGES RETURNED & RATES */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: 22,
              marginBottom: 22,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: 10,
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#0f766e', textTransform: 'uppercase' }}>
                  STAGE 3 · LIVE CNC SUBCONTRACTOR RECONCILIATION
                </span>
                <h2 style={{ fontSize: 18, fontWeight: 800, margin: '2px 0 0', color: '#0f172a' }}>
                  Cut Rods Dispatched to CNC Vendors ➔ Wedges Returned ➔ Job-Work Spend ({sel.label})
                </h2>
              </div>
              <span style={{ fontSize: 12, color: '#475569' }}>
                Target Yield: <b>6,600 wedges / MT</b> (18–22 pcs per 780mm rod)
              </span>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                    <th style={{ padding: '10px 12px' }}>CNC Subcontractor / Vendor</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Cut Steel Sent (MT / Kg)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Wedges Returned (Inward)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Wedges Billed (Scanned Inv)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>CNC Spend Base (₹)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Effective Rate (₹/pc)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Observed Yield</th>
                  </tr>
                </thead>
                <tbody>
                  {sel.cncByVendor?.length ? (
                    sel.cncByVendor.map((v: any) => (
                      <tr key={v.vendor} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px', fontWeight: 800, color: '#0f172a' }}>{v.vendor}</td>
                        <td style={{ padding: '12px', textAlign: 'right' }}>
                          {v.sentMT > 0 ? (
                            <>
                              <b>{v.sentMT.toFixed(2)} MT</b>{' '}
                              <span style={{ fontSize: 11, color: '#64748b' }}>({fmtINR(v.sentKg)} kg)</span>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800, color: '#0284c7' }}>
                          {v.wedgesInward > 0 ? `${fmtINR(v.wedgesInward)} pcs` : '—'}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', color: '#475569' }}>
                          {v.wedgesBilled > 0 ? `${fmtINR(v.wedgesBilled)} pcs` : '—'}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 700 }}>
                          {v.baseSpend > 0 ? `₹${fmtINR(v.baseSpend)}` : '—'}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800, color: '#15803d' }}>
                          {v.avgRatePerPc > 0 ? `₹${v.avgRatePerPc.toFixed(2)}` : '—'}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', fontSize: 11.5, color: '#0f766e', fontWeight: 700 }}>
                          {v.yieldPcsPerMT > 0 ? `${fmtINR(v.yieldPcsPerMT)} pcs/MT` : '—'}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>
                        No CNC vendor activity in {sel.label}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 3: HEAT TREATMENT VENDORS (TECHMAT & UNITHERM) */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: 22,
              marginBottom: 22,
            }}
          >
            <div style={{ marginBottom: 14, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase' }}>
                STAGE 5 · HEAT TREATMENT &amp; HARDNESS VERIFICATION (54–64 HRC)
              </span>
              <h2 style={{ fontSize: 18, fontWeight: 800, margin: '2px 0 0', color: '#0f172a' }}>
                Heat Treatment Outward vs. Inward &amp; Billing ({sel.label})
              </h2>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                    <th style={{ padding: '10px 12px' }}>Heat Treatment Vendor</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Wedges Sent Out (Nos)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Wedges Returned w/ MTC (Nos)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>HT Spend Base (₹)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Avg Rate (₹/pc)</th>
                  </tr>
                </thead>
                <tbody>
                  {sel.htByVendor?.length ? (
                    sel.htByVendor.map((v: any) => (
                      <tr key={v.vendor} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px', fontWeight: 800, color: '#0f172a' }}>{v.vendor}</td>
                        <td style={{ padding: '12px', textAlign: 'right' }}>{fmtINR(v.outwardPcs)} pcs</td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800, color: '#6d28d9' }}>
                          {fmtINR(v.inwardPcs)} pcs
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 700 }}>
                          {v.baseSpend > 0 ? `₹${fmtINR(v.baseSpend)}` : '—'}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 700, color: '#15803d' }}>
                          {v.ratePerPc > 0 ? `₹${v.ratePerPc.toFixed(2)}` : '—'}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>
                        No heat treatment movements in {sel.label}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      {/* SECTION 4: TALLY PRIME ACCOUNTING INTEGRATION & 1-CLICK EXPORT */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          border: '1px solid #334155',
          borderRadius: 12,
          padding: 24,
          color: '#ffffff',
          boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div>
            <span style={{ background: '#2563eb', color: '#ffffff', fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 4 }}>
              TALLY PRIME XML SYNC HUB
            </span>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: '6px 0 4px', color: '#ffffff' }}>
              📊 Export Verified Ledgers &amp; Vouchers to Tally Prime
            </h2>
            <p style={{ color: '#94a3b8', fontSize: 13, margin: 0, maxWidth: 650 }}>
              Export deduplicated steel purchases, cutting charges, CNC job-work bills, and heat treatment invoices directly into Tally Prime XML.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <a
              href="/api/tally/export?type=masters"
              download="ucon_tally_masters_ledgers.xml"
              style={{
                background: '#334155',
                color: '#ffffff',
                padding: '9px 14px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: 'none',
                border: '1px solid #475569',
              }}
            >
              📥 Export Ledgers XML
            </a>
            <a
              href="/api/tally/export?type=all"
              download="ucon_tally_complete_import.xml"
              style={{
                background: '#16a34a',
                color: '#ffffff',
                padding: '9px 16px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              📦 Complete Tally Import Bundle (.xml)
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
