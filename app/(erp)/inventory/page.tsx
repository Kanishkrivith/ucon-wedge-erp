'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useERP } from '../_components/ModulePage';

function fmt(v: any, decimals = 0): string {
  return Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function InventoryStockBalancePage() {
  const { data: legacyInv, reload: reloadLegacy } = useERP('inventory');
  const [snap, setSnap] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [showAdjust, setShowAdjust] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [msg, setMsg] = useState<string>('');
  const [form, setForm] = useState({
    itemId: '',
    movementType: 'RECEIPT',
    quantity: '',
    unitCost: '',
    notes: '',
  });

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/stock-balance', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load stock balance');
      setSnap(json);
    } catch (e: any) {
      setError(e.message || 'Unable to load live stock snapshot');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  async function handleMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!form.itemId || !form.quantity) return;
    setSubmitting(true);
    setMsg('');
    try {
      const res = await fetch('/api/erp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resource: 'inventory_movement', ...form }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to record movement');
      setMsg('✅ Stock movement posted & live stock balances recalculated.');
      setForm({ itemId: '', movementType: 'RECEIPT', quantity: '', unitCost: '', notes: '' });
      reloadLegacy();
      loadSnapshot();
    } catch (err: any) {
      setMsg(`❌ ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  const steel = snap?.rawSteelSummary;
  const vendors: any[] = snap?.vendorBalances || [];
  const wip = snap?.inHouseWipPipeline;
  const htVendors: any[] = snap?.heatTreatmentByVendor || [];
  const tools: any[] = snap?.toolStocks || [];
  const items: any[] = legacyInv?.items || [];

  return (
    <div className="page" style={{ maxWidth: 1480, margin: '0 auto' }}>
      {/* Page Header */}
      <div className="section-intro" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <div className="eyebrow" style={{ color: '#15803d' }}>
            END-TO-END INTERLINKED LIVE STOCK · RAW STEEL ➔ CUTTING YARD ➔ CNC VENDORS ➔ IN-HOUSE WIP ➔ TOOLS
          </div>
          <h1>Live Stock Availability &amp; Vendor WIP Balance</h1>
          <p>
            Real-time tracking of <b>20MnCr5 Steel at Sri Murugan Cutting Yard</b>, <b>Rods Given vs. Wedges Produced vs. Pending</b> at every CNC vendor,{' '}
            <b>UCON In-House Tapping ➔ Slitting ➔ Heat Treatment Mingle Stock</b>, and <b>Manufacturing Tools &amp; Springs Stock</b>.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="ghost" onClick={loadSnapshot}>↻ Refresh Live Stock</button>
          <button className="primary" onClick={() => setShowAdjust(!showAdjust)}>
            {showAdjust ? 'Hide Stock Adjustment' : '+ Post Store Receipt / Issue'}
          </button>
          <Link
            href="/production"
            className="ghost"
            style={{ textDecoration: 'none', background: '#eff6ff', border: '1px solid #93c5fd', color: '#1e3a8a', fontWeight: 700, padding: '8px 14px', borderRadius: 8 }}
          >
            ⚙ Daily Machine Logbook →
          </Link>
        </div>
      </div>

      {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}

      {/* Optional Manual Stock Movement Drawer */}
      {showAdjust && (
        <form className="panel" onSubmit={handleMovement} style={{ marginBottom: 18, border: '2px solid #0284c7', background: '#f8fafc' }}>
          <h3 style={{ marginTop: 0 }}>Post Manual Store Stock Receipt / Issue / Adjustment</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Item *
              <select required value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })} style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 4 }}>
                <option value="">Select Inventory / Tool Item</option>
                {items.map((it: any) => (
                  <option key={it.id} value={it.id}>
                    [{it.item_type}] {it.item_name} ({it.unit})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Movement Type *
              <select value={form.movementType} onChange={(e) => setForm({ ...form, movementType: e.target.value })} style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 4 }}>
                <option value="RECEIPT">Receipt (Incoming)</option>
                <option value="ISSUE">Issue (To Shopfloor / Vendor)</option>
                <option value="ADJUSTMENT">Physical Verification Adjustment</option>
                <option value="REJECTION">Scrap / Broken Tool</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Quantity *
              <input type="number" step="0.001" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              DC / Notes
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Ref DC / Remarks" style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 4 }} />
            </label>
          </div>
          {msg && <div className={msg.startsWith('❌') ? 'error-box' : 'notice'} style={{ marginBottom: 8 }}>{msg}</div>}
          <button className="primary" type="submit" disabled={submitting}>{submitting ? 'Posting…' : 'Post Stock Movement'}</button>
        </form>
      )}

      {/* Top 5 Executive Live Stock KPIs */}
      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', marginBottom: 18 }}>
        <div className="stat-card" style={{ borderLeft: '4px solid #1e3a8a' }}>
          <div className="stat-label">20MnCr5 Steel Remaining (Total)</div>
          <div className="stat-value" style={{ color: '#1e3a8a' }}>
            {loading ? '…' : `${fmt(steel?.totalSteelRemainingSystemWideMT, 2)} MT`}
          </div>
          <div className="stat-sub">
            Bought: <b>{fmt(steel?.totalPurchasedMT, 2)} MT</b> · Converted: <b>{fmt(steel?.totalSteelConsumedByAllCncMT, 2)} MT</b>
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #0284c7', background: '#f0f9ff' }}>
          <div className="stat-label">Stock at Sri Murugan Cutting Yard</div>
          <div className="stat-value" style={{ color: '#0369a1' }}>
            {loading ? '…' : `${fmt(steel?.sriMuruganCuttingYardAvailableMT, 2)} MT`}
          </div>
          <div className="stat-sub">
            + <b>{fmt(steel?.unallocatedRawSteelPoolMT, 2)} MT</b> unallocated raw steel pool = <b>{fmt(steel?.combinedCuttingAndRawStockMT, 2)} MT</b>
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #d97706' }}>
          <div className="stat-label">Pending Balance at CNC Vendors</div>
          <div className="stat-value" style={{ color: '#b45309' }}>
            {loading ? '…' : `${fmt(snap?.vendorSummary?.totalPendingWedgesAtVendors)} pcs`}
          </div>
          <div className="stat-sub">
            ≈ <b>{fmt(snap?.vendorSummary?.totalPendingRodMTAtVendors, 2)} MT</b> cut rods in machining across vendors
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #dc2626' }}>
          <div className="stat-label">Pending at Heat Treaters</div>
          <div className="stat-value" style={{ color: '#b91c1c' }}>
            {loading ? '…' : `${fmt(wip?.pendingAtHeatTreater)} pcs`}
          </div>
          <div className="stat-sub">
            Ready to Heat: <b>{fmt(wip?.readyToHeat)}</b> · Waiting Slit: <b>{fmt(wip?.waitingForSlitting)}</b>
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #16a34a', background: '#f0fdf4' }}>
          <div className="stat-label">Finished Wedges Ready to Site</div>
          <div className="stat-value" style={{ color: '#15803d' }}>
            {loading ? '…' : `${fmt(wip?.readyToSite)} pcs`}
          </div>
          <div className="stat-sub">
            Sent to Store (Cycle): <b>{fmt(wip?.sentToStoreCurrentCycle)}</b> · All-Time: <b>{fmt(wip?.sentToStoreAllTime)}</b>
          </div>
        </div>
      </div>

      {/* SECTION 1: UCON IN-HOUSE MINGLE WIP PIPELINE (Live Auto-Synced from Daily Entries) */}
      <section className="panel" style={{ marginBottom: 18, border: '1.5px solid #bfdbfe', background: 'linear-gradient(180deg, #ffffff 0%, #f8fbff 100%)' }}>
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="eyebrow" style={{ color: '#1d4ed8' }}>UCON PRODUCTION UNIT — LIVE IN-HOUSE MINGLE FLOW</div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              CNC Blanks In ➔ Tapping (T1/T2/T3) ➔ Slitting (S1/S2/S3) ➔ Heat Treatment ➔ Store
            </h2>
            <small className="muted">
              Auto-updates live whenever a Day-In / Day-Out production entry is saved on the Production Logbook page.
            </small>
          </div>
          <span className="badge green">Latest Log: {snap?.latestProductionDate || '2026-12-18'}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
          {[
            { step: '1. CNC Finish Input', val: fmt(wip?.cncFinishInputPool), sub: 'UCON + 5 CNC Vendors', bg: '#eff6ff', border: '#93c5fd', color: '#1e3a8a' },
            { step: '2. Waiting for Tapping', val: fmt(wip?.waitingForTapping), sub: `Tapped OK: ${fmt(wip?.tappedCompleted)}`, bg: '#f8fafc', border: '#cbd5e1', color: '#334155' },
            { step: '3. Tapped ➔ Waiting Slit', val: fmt(wip?.waitingForSlitting), sub: `Slitted OK: ${fmt(wip?.slittedCompleted)}`, bg: '#fefce8', border: '#fcd34d', color: '#92400e' },
            { step: '4. Ready to Heat (Floor)', val: fmt(wip?.readyToHeat), sub: 'Slitted & washed at UCON', bg: '#fff7ed', border: '#fdba74', color: '#c2410c' },
            { step: '5. Pending at Heat Treater', val: fmt(wip?.pendingAtHeatTreater), sub: `HT Done: ${fmt(wip?.heatTreatmentDone)}`, bg: '#fef2f2', border: '#fca5a5', color: '#b91c1c' },
            { step: '6. Springs Assembled', val: fmt(wip?.springsAssembled), sub: 'Live 1:1 spring deduction', bg: '#f5f3ff', border: '#c4b5fd', color: '#5b21b6' },
            { step: '7. Ready to Site / Store', val: fmt(wip?.readyToSite), sub: `Sent to Store: ${fmt(wip?.sentToStoreCurrentCycle)}`, bg: '#dcfce7', border: '#4ade80', color: '#14532d' },
          ].map((c) => (
            <div key={c.step} style={{ background: c.bg, border: `1.5px solid ${c.border}`, borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: c.color, textTransform: 'uppercase' }}>{c.step}</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: c.color, marginTop: 4 }}>{loading ? '…' : c.val}</div>
              <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>{c.sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 2: VENDOR-WISE ROD ALLOCATION vs. PRODUCTION RETURNED vs. PENDING BALANCE */}
      <section className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="eyebrow" style={{ color: '#b45309' }}>SUBCONTRACTOR &amp; IN-HOUSE CNC MASS BALANCE</div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Vendor-Wise Rod Stock Given vs. Wedges Produced vs. Pending Balance
            </h2>
            <small className="muted">
              Standard conversion: <b>6,600 wedges/MT</b> (Section 14 thumb rule) · Actual verified UCON Ace CNC yield: <b>6,487 wedges/MT</b> (12/10 logbook: 1,200 kg ➔ 7,784 pcs).
            </small>
          </div>
          <span className="badge amber">
            Total Produced: {fmt(snap?.vendorSummary?.totalCncWedgesProducedAllTime)} Wedges
          </span>
        </div>

        <div className="table-wrap" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', fontSize: 12.5 }}>
            <thead className="navy-head">
              <tr>
                <th>CNC Vendor / Unit</th>
                <th>Role</th>
                <th style={{ textAlign: 'right' }}>Rods Given<small>(MT)</small></th>
                <th style={{ textAlign: 'right' }}>Expected<small>Wedges</small></th>
                <th style={{ textAlign: 'right' }}>Returned<small>All-Time</small></th>
                <th style={{ textAlign: 'right' }}>Oct 2026<small>Returned</small></th>
                <th style={{ textAlign: 'right' }}>Pending<small>Wedges</small></th>
                <th style={{ textAlign: 'right' }}>Pending<small>Rod (MT)</small></th>
                <th style={{ minWidth: 140 }}>Completion</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v: any) => (
                <tr key={v.vendor} style={{ background: v.role === 'IN_HOUSE' ? '#eff6ff' : v.role === 'CUTTING_AND_CNC' ? '#f0fdf4' : undefined }}>
                  <td><b>{v.vendor}</b></td>
                  <td>
                    <span className={`badge ${v.role === 'IN_HOUSE' ? '' : v.role === 'CUTTING_AND_CNC' ? 'green' : 'amber'}`} style={{ fontSize: 10 }}>
                      {v.role === 'IN_HOUSE' ? 'IN-HOUSE CNC' : v.role === 'CUTTING_AND_CNC' ? 'CUTTING + CNC' : 'CNC VENDOR'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmt(v.rodsGivenMT, 3)} MT</td>
                  <td style={{ textAlign: 'right', color: '#475569' }}>{fmt(v.expectedWedges)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 800, color: '#15803d' }}>{fmt(v.wedgesReturnedTotal)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>{v.wedgesReturnedOct > 0 ? fmt(v.wedgesReturnedOct) : '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 900, color: v.pendingWedges > 10000 ? '#dc2626' : '#b45309' }}>
                    {fmt(v.pendingWedges)}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: v.pendingMT > 2 ? '#dc2626' : '#475569' }}>
                    {fmt(v.pendingMT, 3)} MT
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ flex: 1, height: 8, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.min(100, v.conversionPct)}%`,
                            height: '100%',
                            background: v.conversionPct >= 90 ? '#16a34a' : v.conversionPct >= 65 ? '#0284c7' : '#f59e0b',
                          }}
                        />
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 700 }}>{v.conversionPct}%</span>
                    </div>
                  </td>
                  <td style={{ fontSize: 11 }}>{v.yieldStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 3: 20MnCr5 RAW STEEL CUTTING YARD + HEAT TREATMENT VENDORS (2-Column) */}
      <div className="two-col" style={{ marginBottom: 18 }}>
        {/* Left: 20MnCr5 Raw Steel Stock & Cutting Yard */}
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="eyebrow" style={{ color: '#0369a1' }}>20MnCr5 RAW STEEL &amp; SRI MURUGAN CUTTING YARD</div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Raw Material Purchased vs. Cutting Yard Stock</h2>
            </div>
            <span className="badge">{fmt(steel?.totalPurchasedMT, 3)} MT Total</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
            <div style={{ padding: 10, background: '#f0f9ff', borderRadius: 8, border: '1px solid #bae6fd' }}>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: '#0369a1' }}>AVAILABLE AT SRI MURUGAN CUTTING YARD</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: '#0c4a6e' }}>{fmt(steel?.sriMuruganCuttingYardAvailableMT, 3)} MT</div>
              <div style={{ fontSize: 10.5, color: '#475569' }}>Received 67.52 MT − SMI CNC − Redistributed Rods</div>
            </div>
            <div style={{ padding: 10, background: '#f0fdf4', borderRadius: 8, border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: '#15803d' }}>UNALLOCATED RAW STEEL POOL (INCL. OCT 6 NG 20.5T)</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: '#14532d' }}>{fmt(steel?.unallocatedRawSteelPoolMT, 3)} MT</div>
              <div style={{ fontSize: 10.5, color: '#475569' }}>Available for cutting allocation (~{fmt((steel?.unallocatedRawSteelPoolMT || 0) * 6600)} wedges)</div>
            </div>
          </div>

          <div className="table-wrap">
            <table style={{ width: '100%', fontSize: 12 }}>
              <thead>
                <tr>
                  <th>Steel Vendor</th>
                  <th style={{ textAlign: 'right' }}>Tonnage (MT)</th>
                  <th style={{ textAlign: 'right' }}>Avg ₹/kg</th>
                  <th style={{ textAlign: 'right' }}>Last Receipt</th>
                </tr>
              </thead>
              <tbody>
                {(steel?.vendors || []).map((sv: any) => (
                  <tr key={sv.vendor}>
                    <td><b>{sv.vendor}</b> <small className="muted">({sv.shipments} bills)</small></td>
                    <td style={{ textAlign: 'right', fontWeight: 800 }}>{fmt(sv.mt, 3)} MT</td>
                    <td style={{ textAlign: 'right' }}>₹{fmt(sv.avgRatePerKg, 2)}</td>
                    <td style={{ textAlign: 'right', fontSize: 11 }}>{sv.lastDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Heat Treatment Subcontractor Balances */}
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="eyebrow" style={{ color: '#b91c1c' }}>CASE HARDENING (54–64 HRC) SUBCONTRACTORS</div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Heat Treatment Stock by Vendor (All-Time + Oct)</h2>
            </div>
            <span className="badge red">Oct Pending: {fmt(wip?.pendingAtHeatTreater)}</span>
          </div>

          <div className="table-wrap" style={{ marginBottom: 12 }}>
            <table style={{ width: '100%', fontSize: 12 }}>
              <thead>
                <tr>
                  <th>Heat Treater</th>
                  <th style={{ textAlign: 'right' }}>Sent (Pcs)</th>
                  <th style={{ textAlign: 'right' }}>Received (Pcs)</th>
                  <th style={{ textAlign: 'right' }}>Pending (Pcs)</th>
                  <th style={{ textAlign: 'right' }}>Last Activity</th>
                </tr>
              </thead>
              <tbody>
                {htVendors.map((h: any) => (
                  <tr key={h.vendor}>
                    <td><b>{h.vendor}</b></td>
                    <td style={{ textAlign: 'right' }}>{fmt(h.sentPcs)}</td>
                    <td style={{ textAlign: 'right', color: '#15803d', fontWeight: 700 }}>{fmt(h.receivedPcs)}</td>
                    <td style={{ textAlign: 'right', color: h.pendingPcs > 0 ? '#dc2626' : '#15803d', fontWeight: 800 }}>
                      {fmt(h.pendingPcs)}
                    </td>
                    <td style={{ textAlign: 'right', fontSize: 11 }}>{h.lastDate || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ padding: 12, background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca', fontSize: 12, color: '#7f1d1d' }}>
            <b>Live Heat Treatment Balance ({wip?.cycleLabel || 'Latest Audited + Current Month MTD'}):</b> Out of{' '}
            <b>{fmt(wip?.slittedCompleted)}</b> slitted wedges in the active cycle,{' '}
            <b>{fmt(wip?.heatTreatmentDone)}</b> completed heat treatment, <b>{fmt(wip?.readyToHeat)}</b> are on UCON floor ready to dispatch for HT, and{' '}
            <b>{fmt(wip?.pendingAtHeatTreater)}</b> are currently pending return from heat treatment vendors.
          </div>
        </section>
      </div>

      {/* SECTION 4: MANUFACTURING TOOLS, SPRINGS, COOLANTS & REGRINDING LIVE STOCK */}
      <section className="panel">
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="eyebrow" style={{ color: '#7c3aed' }}>CONSUMABLES &amp; TOOLING STOCK AVAILABILITY (VERIFIED FROM 535 SCANNED INVOICES)</div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Manufacturing Tools, Springs, Coolants &amp; Regrinding Inventory
            </h2>
            <small className="muted">
              Verified cumulative quantities purchased from deduplicated Tax Invoices minus live production-linked consumption &amp; manual store issues.
            </small>
          </div>
          <Link href="/tools" className="ghost" style={{ textDecoration: 'none', fontSize: 12 }}>
            Open Tool Life Tracker →
          </Link>
        </div>

        <div className="table-wrap" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', fontSize: 12.5 }}>
            <thead className="navy-head">
              <tr>
                <th>Tool / Consumable</th>
                <th>Category</th>
                <th style={{ textAlign: 'right' }}>Verified Purchased</th>
                <th style={{ textAlign: 'right' }}>Est. Consumed</th>
                <th style={{ textAlign: 'right' }}>Live Available</th>
                <th style={{ textAlign: 'right' }}>Reorder Level</th>
                <th>Status</th>
                <th>Suppliers &amp; Regrind Cycle</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((t: any) => (
                <tr key={t.code}>
                  <td>
                    <b>{t.name}</b>
                    <div style={{ fontSize: 10.5, color: '#64748b' }}>
                      <code>{t.code}</code> · Spend: ₹{fmt(t.totalSpendINR)}
                    </div>
                  </td>
                  <td><span className="badge" style={{ fontSize: 10 }}>{t.category}</span></td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                    {fmt(t.purchasedQty)} {t.unit}
                  </td>
                  <td style={{ textAlign: 'right', color: '#64748b' }}>
                    {fmt(t.estimatedConsumed)} {t.unit}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 900, fontSize: 14, color: t.status === 'LOW_STOCK' ? '#dc2626' : t.status === 'WATCH' ? '#b45309' : '#15803d' }}>
                    {fmt(t.availableStock)} {t.unit}
                  </td>
                  <td style={{ textAlign: 'right', color: '#64748b' }}>
                    {fmt(t.reorderLevel)} {t.unit}
                  </td>
                  <td>
                    <span className={`badge ${t.status === 'LOW_STOCK' ? 'red' : t.status === 'WATCH' ? 'amber' : 'green'}`}>
                      {t.status === 'LOW_STOCK' ? 'REORDER NOW' : t.status === 'WATCH' ? 'WATCH' : 'HEALTHY'}
                    </span>
                  </td>
                  <td style={{ fontSize: 11.5, minWidth: 210, maxWidth: 300, whiteSpace: 'normal', lineHeight: 1.35 }}>
                    <div><b>{t.vendors}</b></div>
                    <div style={{ color: '#475569' }}>{t.regrindNote}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
