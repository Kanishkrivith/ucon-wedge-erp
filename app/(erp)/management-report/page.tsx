'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

function fmt(v: any, dec = 0): string {
  return Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function fmtLakhs(v: any): string {
  const num = Number(v || 0);
  if (num >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`;
  if (num >= 100000) return `₹${(num / 100000).toFixed(2)} L`;
  return `₹${fmt(num)}`;
}

const PERIOD_OPTIONS = [
  { key: 'FROM_FIRST_MACHINE', label: 'From 1st Machine Purchase (Apr 2024 – Present)', group: 'Timeline' },
  { key: 'PLUS_6M_FIRST_MACHINE', label: '6 Months After 1st Machine (Oct 2024 – Present)', group: 'Timeline' },
  { key: 'MINUS_6M_FIRST_MACHINE', label: '6 Months Before 1st Machine (Oct 2023 – Present)', group: 'Timeline' },
  { key: 'ALL_SINCE_2023', label: 'Complete History (FY 2023–24 to Present)', group: 'Timeline' },
  { key: 'FY2023_24', label: 'FY 2023–24 (Apr 2023 – Mar 2024)', group: 'Financial Year' },
  { key: 'FY2024_25', label: 'FY 2024–25 (Apr 2024 – Mar 2025)', group: 'Financial Year' },
  { key: 'FY2025_26', label: 'FY 2025–26 (Apr 2025 – Mar 2026)', group: 'Financial Year' },
  { key: 'FY2026_27', label: 'FY 2026–27 (Apr 2026 – Mar 2027)', group: 'Financial Year' },
];

const QUICK_FY_TABS = [
  { key: 'ALL_SINCE_2023', label: 'All (2023–Now)' },
  { key: 'FROM_FIRST_MACHINE', label: '1st Machine (Apr 24–Now)' },
  { key: 'PLUS_6M_FIRST_MACHINE', label: '+6 Mo Post-Machine (Oct 24–Now)' },
  { key: 'FY2023_24', label: 'FY 2023–24' },
  { key: 'FY2024_25', label: 'FY 2024–25' },
  { key: 'FY2025_26', label: 'FY 2025–26' },
  { key: 'FY2026_27', label: 'FY 2026–27' },
];

export default function ManagementReportPage() {
  const [period, setPeriod] = useState<string>('FROM_FIRST_MACHINE');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [hoveredMonth, setHoveredMonth] = useState<any>(null);

  // Overhead entry drawer state (Labor, Factory Rent, Electricity, Misc, Headcount)
  const [showOvhForm, setShowOvhForm] = useState<boolean>(false);
  const [ovhSaving, setOvhSaving] = useState<boolean>(false);
  const [ovhMsg, setOvhMsg] = useState<string>('');
  const [ovhForm, setOvhForm] = useState({
    month_key: '2026-10',
    labor_wages: '0',
    factory_rent: '0',
    electricity_power: '0',
    admin_misc: '0',
    headcount: '0',
    notes: '',
  });

  const loadReport = useCallback(async (p: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/management-summary?period=${encodeURIComponent(p)}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load management summary');
      setData(json);
    } catch (e: any) {
      setError(e.message || 'Unable to load management report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(period);
  }, [period, loadReport]);

  function openOverheadEditor(m?: any) {
    if (m) {
      setOvhForm({
        month_key: m.month,
        labor_wages: String(m.laborWages || 0),
        factory_rent: String(m.factoryRent || 0),
        electricity_power: String(m.electricityPower || 0),
        admin_misc: String(m.adminMisc || 0),
        headcount: String(m.headcount || 0),
        notes: m.overheadNotes || '',
      });
    } else {
      setOvhForm({
        month_key: '2026-10',
        labor_wages: '0',
        factory_rent: '0',
        electricity_power: '0',
        admin_misc: '0',
        headcount: '0',
        notes: '',
      });
    }
    setOvhMsg('');
    setShowOvhForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveOverheads(e: React.FormEvent) {
    e.preventDefault();
    setOvhSaving(true);
    setOvhMsg('');
    try {
      const res = await fetch('/api/management-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ovhForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save overheads');
      setOvhMsg(`✅ ${json.message}`);
      await loadReport(period);
    } catch (err: any) {
      setOvhMsg(`❌ ${err.message}`);
    } finally {
      setOvhSaving(false);
    }
  }

  function exportCsv() {
    const rows: any[] = data?.months || [];
    if (!rows.length) return;
    const headers = [
      'Month',
      'FY',
      'Raw Steel (MT)',
      'Steel Spend (INR)',
      'Cutting + CNC + HT (INR)',
      'Tools & Springs (INR)',
      'Labor Wages (INR)',
      'Factory Rent (INR)',
      'Electricity (INR)',
      'Admin Misc (INR)',
      'Total Operating Investment Excl CAPEX (INR)',
      'Wedges Produced Completed',
      'Sent to Store',
      'Cash Cost/Wedge (INR)',
      'Normalized True Unit Cost (INR)',
      'Headcount',
    ];
    const csvRows = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.label,
          r.fy,
          r.steelMT,
          r.steelSpend,
          r.jobWorkSpend,
          r.toolsSpend,
          r.laborWages,
          r.factoryRent,
          r.electricityPower,
          r.adminMisc,
          r.totalOperatingInvestment,
          r.productionCompletedPcs,
          r.storeDispatchedPcs,
          r.actualCashCostPerWedge,
          r.normalizedCostPerWedge,
          r.headcount,
        ].join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `UCON_Management_Investment_vs_Output_${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const months: any[] = data?.months || [];
  const totals = data?.totals;
  const milestones = data?.milestones;
  const fy2324 = data?.fyComparison?.fy2324;
  const fy2425 = data?.fyComparison?.fy2425;
  const fy2526 = data?.fyComparison?.fy2526;
  const fy2627 = data?.fyComparison?.fy2627;
  const capexRef = data?.excludedCapexReference;

  // Chart scaling
  const maxProd = Math.max(10000, ...months.map((m) => m.productionCompletedPcs || 0));
  const maxInv = Math.max(100000, ...months.map((m) => m.totalOperatingInvestment || 0));

  // Cost Mix Breakdown
  const totalInvForMix = Math.max(1, totals?.totalOperatingInvestment || 1);
  const costMixItems = [
    { label: '20MnCr5 Raw Steel', val: totals?.steelSpend || 0, color: '#1d4ed8' },
    { label: 'CNC Subcontracting', val: totals?.cncSpend || 0, color: '#0284c7' },
    { label: 'Heat Treatment', val: totals?.htSpend || 0, color: '#d97706' },
    { label: 'Tools, Cutters, Taps & Springs', val: totals?.toolsSpend || 0, color: '#7c3aed' },
    { label: 'Rod Cutting', val: totals?.cuttingSpend || 0, color: '#0f766e' },
    { label: 'Labor Wages', val: totals?.laborWages || 0, color: '#16a34a' },
    { label: 'Factory Rent, EB & Misc', val: (totals?.factoryRent || 0) + (totals?.electricityPower || 0) + (totals?.adminMisc || 0), color: '#dc2626' },
  ];

  const yoyProdMultiple =
    fy2526?.productionCompletedPcs > 0
      ? (fy2627?.productionCompletedPcs / fy2526.productionCompletedPcs).toFixed(1)
      : null;

  return (
    <div className="page" style={{ maxWidth: 1480, margin: '0 auto' }}>
      {/* Executive Header */}
      <div className="section-intro" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <div className="eyebrow" style={{ color: '#0f766e' }}>
            MANAGEMENT PERFORMANCE DASHBOARD · FINANCIAL YEAR OPERATING INVESTMENT VS. PRODUCTION OUTPUT
          </div>
          <h1>FY Production Output &amp; Operating Investment</h1>
          <p>
            Month-by-month view of <b>Manufacturing Production Completed</b> (independent of store dispatches) versus{' '}
            <b>Direct Operating Input Investment</b> (Raw Steel, Cutting, CNC, Heat Treatment, Tooling, Labor &amp; Factory Rent).{' '}
            <b style={{ color: '#15803d' }}>CAPEX Machinery strictly excluded.</b>
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            className="primary"
            onClick={() => openOverheadEditor()}
            style={{ padding: '9px 15px', borderRadius: 8 }}
          >
            + Add Labor, Rent &amp; Overheads
          </button>
          <button
            className="ghost"
            onClick={exportCsv}
            style={{ padding: '9px 14px', borderRadius: 8, fontWeight: 750 }}
          >
            ⬇ Export CSV
          </button>
          <span
            className="badge green"
            style={{ padding: '7px 11px', fontSize: 11, border: '1px solid #86efac' }}
            title={capexRef?.note}
          >
            CAPEX ({fmtLakhs(capexRef?.totalCapexINR || 5836770)}) Strictly Excluded
          </span>
        </div>
      </div>

      {/* Financial Year Dropdown + Quick Window Tabs + Machine Milestone Reference */}
      <div
        className="panel"
        style={{
          marginBottom: 16,
          padding: '12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          background: '#f8fafc',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12, fontWeight: 800, color: '#0b2345', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Financial Year / Period:</span>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1.5px solid #0b2345',
                  fontWeight: 800,
                  fontSize: 12.5,
                  background: '#ffffff',
                  color: '#0b2345',
                  minWidth: 290,
                }}
              >
                <optgroup label="Plant Milestones & Full Timeline">
                  {PERIOD_OPTIONS.filter((o) => o.group === 'Timeline').map((opt) => (
                    <option key={opt.key} value={opt.key}>{opt.label}</option>
                  ))}
                </optgroup>
                <optgroup label="Individual Financial Years (Since 2023)">
                  {PERIOD_OPTIONS.filter((o) => o.group === 'Financial Year').map((opt) => (
                    <option key={opt.key} value={opt.key}>{opt.label}</option>
                  ))}
                </optgroup>
              </select>
            </label>
          </div>

          <div style={{ fontSize: 11.5, color: '#334155', fontWeight: 600 }}>
            🏭 <b>1st Machine PO:</b> {milestones?.firstMachinePoDate || '2024-04-01'} ({milestones?.firstMachineName || 'Slitting #1 & Tapping #1'}) ·{' '}
            <b>1st Invoice:</b> {milestones?.firstMachineInvoiceDate || '2024-07-06'} ·{' '}
            <b>+6 Mo Window:</b> {milestones?.sixMonthsAfterFirstMachine || '2024-10'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {QUICK_FY_TABS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setPeriod(opt.key)}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 800,
                border: period === opt.key ? '1.5px solid #0b2345' : '1px solid #cbd5e1',
                background: period === opt.key ? '#0b2345' : '#ffffff',
                color: period === opt.key ? '#ffffff' : '#1e293b',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Monthly Labor, Factory Rent & Overheads Entry Drawer (Ready for Tomorrow's Upload!) */}
      {showOvhForm && (
        <form
          onSubmit={saveOverheads}
          className="panel"
          style={{ marginBottom: 18, border: '2px solid #0f766e', background: '#f0fdfa' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <div className="eyebrow" style={{ color: '#0f766e' }}>MONTHLY FIXED OVERHEADS ENTRY (LABOR · FACTORY RENT · POWER)</div>
              <h2 style={{ margin: 0, fontSize: 17 }}>Update Monthly Labor, Factory Rent &amp; Power Overheads</h2>
            </div>
            <button type="button" className="ghost" onClick={() => setShowOvhForm(false)}>
              Close ✕
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10, marginBottom: 12 }}>
            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Month (YYYY-MM) *
              <input
                type="month"
                required
                value={ovhForm.month_key}
                onChange={(e) => setOvhForm({ ...ovhForm, month_key: e.target.value })}
                style={{ width: '100%', padding: 8, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Labor &amp; Staff Wages (₹)
              <input
                type="number"
                min="0"
                step="1"
                value={ovhForm.labor_wages}
                onChange={(e) => setOvhForm({ ...ovhForm, labor_wages: e.target.value })}
                placeholder="e.g. 240000"
                style={{ width: '100%', padding: 8, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Manpower / Workers Count
              <input
                type="number"
                min="0"
                value={ovhForm.headcount}
                onChange={(e) => setOvhForm({ ...ovhForm, headcount: e.target.value })}
                placeholder="e.g. 12"
                style={{ width: '100%', padding: 8, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Factory Rent (₹)
              <input
                type="number"
                min="0"
                step="1"
                value={ovhForm.factory_rent}
                onChange={(e) => setOvhForm({ ...ovhForm, factory_rent: e.target.value })}
                placeholder="e.g. 85000"
                style={{ width: '100%', padding: 8, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Electricity / EB &amp; Power (₹)
              <input
                type="number"
                min="0"
                step="1"
                value={ovhForm.electricity_power}
                onChange={(e) => setOvhForm({ ...ovhForm, electricity_power: e.target.value })}
                placeholder="e.g. 45000"
                style={{ width: '100%', padding: 8, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Admin / Maintenance / Misc (₹)
              <input
                type="number"
                min="0"
                step="1"
                value={ovhForm.admin_misc}
                onChange={(e) => setOvhForm({ ...ovhForm, admin_misc: e.target.value })}
                placeholder="e.g. 15000"
                style={{ width: '100%', padding: 8, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>
          </div>

          <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 10 }}>
            Remarks / Payroll &amp; Rent Notes
            <input
              value={ovhForm.notes}
              onChange={(e) => setOvhForm({ ...ovhForm, notes: e.target.value })}
              placeholder="e.g. 8 operators + 2 PT helpers + shed rent + EB bill"
              style={{ width: '100%', padding: 8, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
            />
          </label>

          {ovhMsg && (
            <div className={ovhMsg.startsWith('❌') ? 'error-box' : 'notice'} style={{ marginBottom: 10 }}>
              {ovhMsg}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="primary" disabled={ovhSaving}>
              {ovhSaving ? 'Saving Overheads…' : 'Save Monthly Overheads & Recalculate'}
            </button>
            <button type="button" className="ghost" onClick={() => setShowOvhForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}

      {/* Top 6 Executive KPI Cards */}
      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', marginBottom: 18 }}>
        <div className="stat-card" style={{ borderLeft: '4px solid #1d4ed8', background: '#f8fbff' }}>
          <div className="stat-label">Total Wedges Produced (Completed)</div>
          <div className="stat-value" style={{ color: '#1d4ed8' }}>
            {loading ? '…' : fmt(totals?.productionCompletedPcs)}
          </div>
          <div className="stat-sub">
            Avg: <b>{fmt(totals?.avgMonthlyProduction)}/mo</b> · Peak: <b>{totals?.peakMonth ? `${totals.peakMonth.label} (${fmt(totals.peakMonth.pcs)})` : '—'}</b>
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #15803d', background: '#f0fdf4' }}>
          <div className="stat-label">Operating Input Investment (Excl. CAPEX)</div>
          <div className="stat-value" style={{ color: '#15803d' }}>
            {loading ? '…' : fmtLakhs(totals?.totalOperatingInvestment)}
          </div>
          <div className="stat-sub">
            Exact Base: <b>₹{fmt(totals?.totalOperatingInvestment)}</b> · GST: ₹{fmt(totals?.totalGst)}
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #0284c7' }}>
          <div className="stat-label">Raw Steel Invested (20MnCr5)</div>
          <div className="stat-value" style={{ color: '#0369a1' }}>
            {loading ? '…' : `${fmt(totals?.steelMT, 2)} MT`}
          </div>
          <div className="stat-sub">
            Spend: <b>{fmtLakhs(totals?.steelSpend)}</b> · Est. {fmt((totals?.steelMT || 0) * 6600)} wedges yield
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #7c3aed' }}>
          <div className="stat-label">Job-Work &amp; Manufacturing Tools</div>
          <div className="stat-value" style={{ color: '#6d28d9' }}>
            {loading ? '…' : fmtLakhs((totals?.jobWorkSpend || 0) + (totals?.toolsSpend || 0))}
          </div>
          <div className="stat-sub">
            Cut/CNC/HT: <b>{fmtLakhs(totals?.jobWorkSpend)}</b> · Tools/Springs: <b>{fmtLakhs(totals?.toolsSpend)}</b>
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #dc2626' }}>
          <div className="stat-label">Labor, Factory Rent &amp; Power</div>
          <div className="stat-value" style={{ color: totals?.fixedOverheads > 0 ? '#b91c1c' : '#64748b' }}>
            {loading ? '…' : totals?.fixedOverheads > 0 ? fmtLakhs(totals.fixedOverheads) : '₹0 (Ready)'}
          </div>
          <div className="stat-sub">
            {totals?.fixedOverheads > 0
              ? `Labor: ${fmtLakhs(totals.laborWages)} · Rent/EB: ${fmtLakhs(totals.factoryRent + totals.electricityPower)}`
              : 'Click "+ Add Labor, Rent & Overheads" to upload'}
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #b45309' }}>
          <div className="stat-label">True Unit Cost / Wedge (Excl. CAPEX)</div>
          <div className="stat-value" style={{ color: '#b45309' }}>
            {loading ? '…' : `₹${fmt(totals?.weightedNormalizedCostPerWedge, 2)}`}
          </div>
          <div className="stat-sub">
            Cash Ratio: <b>₹{fmt(totals?.avgCostPerWedgeCash, 2)}/pc</b> · Store Sent: <b>{fmt(totals?.storeDispatchedPcs)}</b>
          </div>
        </div>
      </div>

      {/* All 4 Financial Years Side-by-Side Comparison Strip (FY 2023-24 to FY 2026-27) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        {[
          {
            key: 'FY2023_24',
            fy: 'FY 2023–24',
            span: 'Apr 2023 – Mar 2024',
            tag: 'Unit Setup',
            sum: fy2324,
            highlight: false,
          },
          {
            key: 'FY2024_25',
            fy: 'FY 2024–25',
            span: 'Apr 2024 – Mar 2025',
            tag: '1st Machines & Trials',
            sum: fy2425,
            highlight: false,
          },
          {
            key: 'FY2025_26',
            fy: 'FY 2025–26',
            span: 'Apr 2025 – Mar 2026',
            tag: 'Ramp-Up Year',
            sum: fy2526,
            highlight: false,
          },
          {
            key: 'FY2026_27',
            fy: 'FY 2026–27 (YTD)',
            span: 'Apr 2026 – Present',
            tag: yoyProdMultiple ? `${yoyProdMultiple}× vs FY 25–26` : 'Full Scale',
            sum: fy2627,
            highlight: true,
          },
        ].map((card) => (
          <div
            key={card.key}
            onClick={() => setPeriod(card.key)}
            className="panel"
            style={{
              cursor: 'pointer',
              padding: 14,
              border: period === card.key ? '2px solid #0b2345' : card.highlight ? '1.5px solid #93c5fd' : '1px solid #cbd5e1',
              background: card.highlight ? 'linear-gradient(180deg, #ffffff 0%, #eff6ff 100%)' : '#ffffff',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#64748b' }}>{card.span}</div>
                <h2 style={{ margin: 0, fontSize: 15, color: '#0b2345' }}>{card.fy}</h2>
              </div>
              <span className={`badge ${card.highlight ? 'green' : ''}`} style={{ fontSize: 10 }}>
                {card.tag}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div style={{ background: card.highlight ? '#ffffff' : '#f8fafc', padding: 8, borderRadius: 7, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, color: '#475569' }}>PRODUCED</div>
                <div style={{ fontSize: 16, fontWeight: 900, color: '#1d4ed8' }}>{fmt(card.sum?.productionCompletedPcs)}</div>
                <div style={{ fontSize: 10, color: '#64748b' }}>Store: {fmt(card.sum?.storeDispatchedPcs)}</div>
              </div>
              <div style={{ background: card.highlight ? '#ffffff' : '#f8fafc', padding: 8, borderRadius: 7, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, color: '#475569' }}>INPUT INV.</div>
                <div style={{ fontSize: 16, fontWeight: 900, color: '#15803d' }}>{fmtLakhs(card.sum?.totalOperatingInvestment)}</div>
                <div style={{ fontSize: 10, color: '#64748b' }}>Steel: {fmt(card.sum?.steelMT, 2)} MT</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Visual Analytics Row: Dual Bar Chart + Cost Mix */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.8fr) minmax(300px, 1fr)', gap: 16, marginBottom: 18 }}>
        {/* Left: Month-by-Month Production Completed vs Operating Investment Chart */}
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div className="eyebrow" style={{ color: '#1d4ed8' }}>MONTH-ON-MONTH VISUAL PERFORMANCE</div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Wedges Produced (Completed) vs. Operating Investment</h2>
            </div>
            <div style={{ display: 'flex', gap: 12, fontSize: 11.5, fontWeight: 700 }}>
              <span style={{ color: '#1d4ed8' }}>■ Wedges Produced</span>
              <span style={{ color: '#16a34a' }}>■ Input Investment (₹)</span>
            </div>
          </div>

          {hoveredMonth && (
            <div
              style={{
                background: '#0b2345',
                color: '#ffffff',
                borderRadius: 8,
                padding: '8px 12px',
                fontSize: 12,
                marginBottom: 10,
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <b>{hoveredMonth.label} ({hoveredMonth.fy})</b>
              <span>Produced: <b>{fmt(hoveredMonth.productionCompletedPcs)} pcs</b></span>
              <span>Operating Inv: <b>{fmtLakhs(hoveredMonth.totalOperatingInvestment)}</b></span>
              <span>Steel: <b>{fmt(hoveredMonth.steelMT, 2)} MT</b></span>
              <span>Store Sent: <b>{fmt(hoveredMonth.storeDispatchedPcs)} pcs</b></span>
            </div>
          )}

          {loading ? (
            <div className="empty">Loading chart…</div>
          ) : (
            <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 8,
                  height: 220,
                  minWidth: Math.max(600, months.length * 48),
                  paddingTop: 22,
                  borderBottom: '1.5px solid #cbd5e1',
                }}
              >
                {months.map((m) => {
                  const prodH = Math.max(3, Math.round((m.productionCompletedPcs / maxProd) * 165));
                  const invH = Math.max(3, Math.round((m.totalOperatingInvestment / maxInv) * 165));
                  const isHov = hoveredMonth?.month === m.month;
                  return (
                    <div
                      key={m.month}
                      onMouseEnter={() => setHoveredMonth(m)}
                      onClick={() => setHoveredMonth(m)}
                      style={{
                        flex: 1,
                        minWidth: 40,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        cursor: 'pointer',
                        background: isHov ? '#eff6ff' : 'transparent',
                        borderRadius: 6,
                        padding: '4px 2px 0',
                      }}
                    >
                      <div style={{ fontSize: 9.5, fontWeight: 800, color: '#1e3a8a', marginBottom: 3 }}>
                        {m.productionCompletedPcs >= 1000 ? `${(m.productionCompletedPcs / 1000).toFixed(0)}k` : m.productionCompletedPcs || ''}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 170 }}>
                        <div
                          style={{
                            width: 14,
                            height: prodH,
                            background: m.hasAuditedRecon ? '#1e40af' : '#3b82f6',
                            borderRadius: '4px 4px 0 0',
                          }}
                          title={`${m.label} Produced: ${fmt(m.productionCompletedPcs)} pcs`}
                        />
                        <div
                          style={{
                            width: 12,
                            height: invH,
                            background: '#16a34a',
                            borderRadius: '4px 4px 0 0',
                          }}
                          title={`${m.label} Investment: ₹${fmt(m.totalOperatingInvestment)}`}
                        />
                      </div>
                      <div style={{ fontSize: 9.5, fontWeight: 750, color: '#334155', marginTop: 6, textAlign: 'center' }}>
                        {m.label.replace(' 20', "'")}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Right: Operating Cost Mix Breakdown */}
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="eyebrow" style={{ color: '#0f766e' }}>WHERE MONEY WAS INVESTED</div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Operating Investment Mix (No CAPEX)</h2>
            </div>
          </div>

          {/* Stacked Bar */}
          <div style={{ display: 'flex', height: 16, borderRadius: 99, overflow: 'hidden', background: '#e2e8f0', marginBottom: 14 }}>
            {costMixItems.map((it) => {
              const pct = (it.val / totalInvForMix) * 100;
              if (pct <= 0.3) return null;
              return <div key={it.label} style={{ width: `${pct}%`, background: it.color }} title={`${it.label}: ${fmtLakhs(it.val)} (${pct.toFixed(1)}%)`} />;
            })}
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {costMixItems.map((it) => {
              const pct = ((it.val / totalInvForMix) * 100).toFixed(1);
              return (
                <div
                  key={it.label}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 9px',
                    background: '#f8fafc',
                    borderRadius: 7,
                    fontSize: 12,
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, color: '#1e293b' }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: it.color, display: 'inline-block' }} />
                    {it.label}
                  </span>
                  <span style={{ fontWeight: 800, color: '#0f172a' }}>
                    {fmtLakhs(it.val)} <small style={{ color: '#64748b', fontWeight: 700 }}>({pct}%)</small>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Complete Month-by-Month Management Investment vs. Production Table */}
      <section className="panel">
        <div className="panel-head" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="eyebrow">COMPLETE INTERLINKED MONTHLY PERFORMANCE LEDGER</div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Month-by-Month Operating Investment vs. Wedges Produced ({months.length} Months)
            </h2>
            <small className="muted">
              Click <b>Overheads</b> on any month row to update Labor Wages, Manpower Count, Factory Rent &amp; Electricity — cost per wedge recalculates automatically.
            </small>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/production" className="ghost" style={{ textDecoration: 'none', fontSize: 12 }}>
              ⚙ Daily Logbook →
            </Link>
            <Link href="/inventory" className="ghost" style={{ textDecoration: 'none', fontSize: 12 }}>
              ▦ Live Stock &amp; WIP →
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="empty">Loading financial year statement…</div>
        ) : (
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 12 }}>
              <thead className="navy-head">
                <tr>
                  <th>Month</th>
                  <th style={{ textAlign: 'right' }}>Raw Steel<small>(MT)</small></th>
                  <th style={{ textAlign: 'right' }}>Steel Spend<small>(₹ Base)</small></th>
                  <th style={{ textAlign: 'right' }}>Cut+CNC+HT<small>(₹ Base)</small></th>
                  <th style={{ textAlign: 'right' }}>Tools/Springs<small>(₹ Base)</small></th>
                  <th style={{ textAlign: 'right' }}>Labor+Rent+EB<small>(Overheads)</small></th>
                  <th style={{ textAlign: 'right' }}>Total Input<small>Excl. CAPEX</small></th>
                  <th style={{ textAlign: 'right' }}>Wedges Produced<small>Mfg Completed</small></th>
                  <th style={{ textAlign: 'right' }}>Sent to Store<small>Dispatched</small></th>
                  <th style={{ textAlign: 'right' }}>Cash ₹/Pc</th>
                  <th style={{ textAlign: 'right' }}>True ₹/Pc</th>
                  <th>Status / Overheads</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month} style={{ background: m.hasAuditedRecon ? '#eff6ff' : undefined }}>
                    <td>
                      <b>{m.label}</b>
                      <div style={{ fontSize: 10, color: '#64748b' }}>{m.fy}</div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#0369a1' }}>
                      {m.steelMT > 0 ? fmt(m.steelMT, 2) : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {m.steelSpend > 0 ? `₹${fmt(m.steelSpend)}` : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {m.jobWorkSpend > 0 ? `₹${fmt(m.jobWorkSpend)}` : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {m.toolsSpend > 0 ? `₹${fmt(m.toolsSpend)}` : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: m.fixedOverheads > 0 ? '#b91c1c' : '#94a3b8' }}>
                      {m.fixedOverheads > 0 ? (
                        <>
                          ₹{fmt(m.fixedOverheads)}
                          {m.headcount > 0 && <div style={{ fontSize: 9.5, color: '#64748b' }}>{m.headcount} staff</div>}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 900, color: '#15803d', background: '#f0fdf4' }}>
                      ₹{fmt(m.totalOperatingInvestment)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 900, color: '#1d4ed8', fontSize: 13 }}>
                      {fmt(m.productionCompletedPcs)}
                      {m.hasAuditedRecon && (
                        <div style={{ fontSize: 9.5, color: '#1e40af', fontWeight: 700 }}>
                          Slit: {fmt(m.slittingPcs)} · Tap: {fmt(m.tappingPcs)}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', color: '#0f766e', fontWeight: 700 }}>
                      {m.storeDispatchedPcs > 0 ? fmt(m.storeDispatchedPcs) : '—'}
                    </td>
                    <td style={{ textAlign: 'right', color: '#475569' }}>
                      {m.actualCashCostPerWedge > 0 ? `₹${fmt(m.actualCashCostPerWedge, 2)}` : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 800, color: '#b45309' }}>
                      {m.normalizedCostPerWedge > 0 ? `₹${fmt(m.normalizedCostPerWedge, 2)}` : '—'}
                    </td>
                    <td style={{ whiteSpace: 'normal', minWidth: 165 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="ghost"
                          style={{ fontSize: 10.5, padding: '3px 8px', fontWeight: 750 }}
                          onClick={() => openOverheadEditor(m)}
                        >
                          {m.hasOverheads ? '✎ Edit Overheads' : '+ Labor / Rent'}
                        </button>
                        {m.statusFlags?.includes('CNC/HT Bills Pending') && (
                          <span className="badge amber" style={{ fontSize: 9.5 }}>Job-Work Bills Pending</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

                {/* Grand Total Footer Row */}
                {months.length > 0 && totals && (
                  <tr style={{ background: '#dcfce7', fontWeight: 900, borderTop: '2.5px solid #0b2345' }}>
                    <td>PERIOD TOTAL ({months.length} Mo)</td>
                    <td style={{ textAlign: 'right', color: '#0369a1' }}>{fmt(totals.steelMT, 2)} MT</td>
                    <td style={{ textAlign: 'right' }}>₹{fmt(totals.steelSpend)}</td>
                    <td style={{ textAlign: 'right' }}>₹{fmt(totals.jobWorkSpend)}</td>
                    <td style={{ textAlign: 'right' }}>₹{fmt(totals.toolsSpend)}</td>
                    <td style={{ textAlign: 'right', color: '#b91c1c' }}>₹{fmt(totals.fixedOverheads)}</td>
                    <td style={{ textAlign: 'right', color: '#15803d', fontSize: 13 }}>
                      ₹{fmt(totals.totalOperatingInvestment)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#1d4ed8', fontSize: 13.5 }}>
                      {fmt(totals.productionCompletedPcs)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#0f766e' }}>{fmt(totals.storeDispatchedPcs)}</td>
                    <td style={{ textAlign: 'right' }}>₹{fmt(totals.avgCostPerWedgeCash, 2)}</td>
                    <td style={{ textAlign: 'right', color: '#b45309' }}>₹{fmt(totals.weightedNormalizedCostPerWedge, 2)}</td>
                    <td style={{ fontSize: 10.5, color: '#166534' }}>CAPEX Strictly Excluded</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
