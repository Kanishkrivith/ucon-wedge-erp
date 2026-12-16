'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

function fmt(v: any): string {
  return Number(v || 0).toLocaleString('en-IN');
}

const EMPTY_FORM = {
  production_date: new Date().toISOString().slice(0, 10),
  shifts_count: '2',
  is_holiday: false,
  cnc_day: '0', cnc_night: '0', cnc_rej: '0',
  tap1_day: '0', tap1_night: '0', tap1_rej: '0',
  tap2_day: '0', tap2_night: '0', tap2_rej: '0',
  tap3_day: '0', tap3_night: '0', tap3_rej: '0',
  slit1_day: '0', slit1_night: '0', slit1_rej: '0',
  slit2_day: '0', slit2_night: '0', slit2_rej: '0',
  slit3_day: '0', slit3_night: '0', slit3_rej: '0',
  spring_day: '0', spring_night: '0',
  chamfer_qty: '0',
  regrind_slit_cutters: '0',
  regrind_taps: '0',
  ht_sent_qty: '0',
  ht_received_qty: '0',
  store_dispatched_qty: '0',
  operator_notes: '',
  downtime_notes: '',
};

export default function DailyProductionPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-10');
  const [payload, setPayload] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [showEntryForm, setShowEntryForm] = useState<boolean>(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState<boolean>(false);
  const [saveMsg, setSaveMsg] = useState<string>('');
  const [aiBrief, setAiBrief] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);

  const loadMonth = useCallback(async (m: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/daily-production?month=${encodeURIComponent(m)}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load daily production');
      setPayload(json);
    } catch (e: any) {
      setError(e.message || 'Unable to load daily production logbook');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMonth(selectedMonth);
  }, [selectedMonth, loadMonth]);

  function openNewEntry() {
    const defaultDate =
      selectedMonth === new Date().toISOString().slice(0, 7)
        ? new Date().toISOString().slice(0, 10)
        : `${selectedMonth}-01`;
    setForm({ ...EMPTY_FORM, production_date: defaultDate });
    setSaveMsg('');
    setShowEntryForm(true);
  }

  function editRow(r: any) {
    setForm({
      production_date: r.production_date,
      shifts_count: String(r.shifts_count ?? 2),
      is_holiday: Boolean(r.is_holiday),
      cnc_day: String(r.cnc_day || 0), cnc_night: String(r.cnc_night || 0), cnc_rej: String(r.cnc_rej || 0),
      tap1_day: String(r.tap1_day || 0), tap1_night: String(r.tap1_night || 0), tap1_rej: String(r.tap1_rej || 0),
      tap2_day: String(r.tap2_day || 0), tap2_night: String(r.tap2_night || 0), tap2_rej: String(r.tap2_rej || 0),
      tap3_day: String(r.tap3_day || 0), tap3_night: String(r.tap3_night || 0), tap3_rej: String(r.tap3_rej || 0),
      slit1_day: String(r.slit1_day || 0), slit1_night: String(r.slit1_night || 0), slit1_rej: String(r.slit1_rej || 0),
      slit2_day: String(r.slit2_day || 0), slit2_night: String(r.slit2_night || 0), slit2_rej: String(r.slit2_rej || 0),
      slit3_day: String(r.slit3_day || 0), slit3_night: String(r.slit3_night || 0), slit3_rej: String(r.slit3_rej || 0),
      spring_day: String(r.spring_day || 0), spring_night: String(r.spring_night || 0),
      chamfer_qty: String(r.chamfer_qty || 0),
      regrind_slit_cutters: String(r.regrind_slit_cutters || 0),
      regrind_taps: String(r.regrind_taps || 0),
      ht_sent_qty: String(r.ht_sent_qty || 0),
      ht_received_qty: String(r.ht_received_qty || 0),
      store_dispatched_qty: String(r.store_dispatched_qty || 0),
      operator_notes: r.operator_notes || '',
      downtime_notes: r.downtime_notes || '',
    });
    setSaveMsg('');
    setShowEntryForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveMsg('');
    try {
      const res = await fetch('/api/daily-production', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save entry');
      setSaveMsg(`✅ ${json.message}`);
      const savedMonth = form.production_date.slice(0, 7);
      if (savedMonth !== selectedMonth) {
        setSelectedMonth(savedMonth);
      } else {
        setPayload(json);
      }
    } catch (err: any) {
      setSaveMsg(`❌ ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  async function runProductionAiBrief() {
    setAiLoading(true);
    setAiBrief('');
    try {
      const res = await fetch('/api/erp/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'Give Managing Director a complete production status briefing including machine output, WIP bottlenecks, vendor pending stock, and tools availability.',
        }),
      });
      const json = await res.json();
      setAiBrief(json.answer || json.error || 'Unable to generate AI briefing.');
    } catch (e: any) {
      setAiBrief(`Error: ${e.message}`);
    } finally {
      setAiLoading(false);
    }
  }

  const sum = payload?.summary;
  const dt = payload?.dailyTotals;
  const days: any[] = payload?.days || [];
  const cncInputs: any[] = payload?.cncFinishInput || [];
  const liveWip = payload?.liveWip;

  const htTotalBar = sum ? Math.max(1, sum.overallSlitting) : 1;
  const htDonePct = sum ? Math.round((sum.htDone / htTotalBar) * 100) : 0;
  const htReadyPct = sum ? Math.round((sum.readyToHeat / htTotalBar) * 100) : 0;
  const htPendingPct = sum ? Math.max(0, 100 - htDonePct - htReadyPct) : 0;

  return (
    <div className="page" style={{ maxWidth: 1480, margin: '0 auto' }}>
      {/* Top Header */}
      <div className="section-intro" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <div className="eyebrow" style={{ color: '#0284c7' }}>
            DAY-IN / DAY-OUT SHOPFLOOR MACHINE LOGBOOK · AUTO-SYNCS WIP, STOCK &amp; COSTING
          </div>
          <h1>Daily Machine Production &amp; Shift Logbook</h1>
          <p>
            Live daily production across <b>1 CNC Lathe</b>, <b>3 Tapping Machines (T1–T3)</b>, <b>3 Slitting Machines (S1–S3)</b>,{' '}
            <b>Spring Assembly</b>, <b>2 Re-grinders (Steel Magic &amp; Bhavya)</b>, CNC Vendor Inputs, Heat Treatment &amp; Store Dispatches.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              border: '1.5px solid #0b2345',
              fontWeight: 800,
              background: '#fff',
              color: '#0b2345',
            }}
          >
            {(payload?.availableMonths || ['2026-10']).map((m: string) => (
              <option key={m} value={m}>
                {m === '2026-10' ? '📅 October 2026 (Audited Logbook)' : `📅 ${m}`}
              </option>
            ))}
          </select>

          <button className="primary" onClick={openNewEntry} style={{ padding: '9px 16px', borderRadius: 8 }}>
            + Log Day-In / Day-Out Entry
          </button>

          <button
            className="ghost"
            onClick={runProductionAiBrief}
            disabled={aiLoading}
            style={{
              padding: '9px 14px',
              borderRadius: 8,
              background: '#eff6ff',
              border: '1px solid #93c5fd',
              color: '#1e3a8a',
              fontWeight: 700,
            }}
          >
            {aiLoading ? '🤖 Analyzing…' : '🤖 MD AI Production Brief'}
          </button>

          <Link
            href="/inventory"
            className="ghost"
            style={{
              padding: '9px 14px',
              borderRadius: 8,
              textDecoration: 'none',
              background: '#f0fdf4',
              border: '1px solid #86efac',
              color: '#166534',
              fontWeight: 700,
            }}
          >
            ▦ Live Stock &amp; Vendor WIP →
          </Link>
        </div>
      </div>

      {/* Inline AI Production Briefing Box */}
      {aiBrief && (
        <div
          className="panel"
          style={{
            marginBottom: 16,
            background: 'linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)',
            border: '1.5px solid #60a5fa',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <b style={{ color: '#1e3a8a', fontSize: 13 }}>🤖 UCON MD AI Operations Briefing (Grounded in Live PostgreSQL)</b>
            <button className="ghost" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => setAiBrief('')}>
              Dismiss
            </button>
          </div>
          <div style={{ whiteSpace: 'pre-line', fontSize: 13, lineHeight: 1.6, color: '#0f172a' }}>{aiBrief}</div>
        </div>
      )}

      {/* Day-In / Day-Out Entry Form */}
      {showEntryForm && (
        <form
          onSubmit={handleSave}
          className="panel"
          style={{
            marginBottom: 18,
            border: '2px solid #0284c7',
            background: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <div className="eyebrow" style={{ color: '#0284c7' }}>LIVE DAY-IN / DAY-OUT AUTO-SYNC ENTRY</div>
              <h2 style={{ margin: 0, fontSize: 17 }}>Record / Edit Daily Machine Output (Day + Night Shifts)</h2>
            </div>
            <button type="button" className="ghost" onClick={() => setShowEntryForm(false)}>
              Close ✕
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, marginBottom: 12 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Production Date *
              <input
                type="date"
                required
                value={form.production_date}
                onChange={(e) => setForm({ ...form, production_date: e.target.value })}
                style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 4 }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Shifts Run (0 / 1 / 1.5 / 2)
              <input
                type="number"
                step="0.5"
                min="0"
                max="3"
                value={form.shifts_count}
                onChange={(e) => setForm({ ...form, shifts_count: e.target.value })}
                style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 4 }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, paddingTop: 20 }}>
              <input
                type="checkbox"
                checked={form.is_holiday}
                onChange={(e) => setForm({ ...form, is_holiday: e.target.checked })}
              />
              Holiday / Maintenance Cleaning Day
            </label>
          </div>

          {/* Machine Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 12 }}>
            {[
              { title: 'CNC Lathe (Ace Micromatic)', d: 'cnc_day', n: 'cnc_night', r: 'cnc_rej', bg: '#eff6ff' },
              { title: 'Tapping 1 (ReForm T1)', d: 'tap1_day', n: 'tap1_night', r: 'tap1_rej', bg: '#f0fdf4' },
              { title: 'Tapping 2 (ReForm T2)', d: 'tap2_day', n: 'tap2_night', r: 'tap2_rej', bg: '#f0fdf4' },
              { title: 'Tapping 3 (ReForm T3)', d: 'tap3_day', n: 'tap3_night', r: 'tap3_rej', bg: '#f0fdf4' },
              { title: 'Slitting 1 (Accurate S1)', d: 'slit1_day', n: 'slit1_night', r: 'slit1_rej', bg: '#fefce8' },
              { title: 'Slitting 2 (Accurate S2)', d: 'slit2_day', n: 'slit2_night', r: 'slit2_rej', bg: '#fefce8' },
              { title: 'Slitting 3 (Accurate S3)', d: 'slit3_day', n: 'slit3_night', r: 'slit3_rej', bg: '#fefce8' },
            ].map((m) => (
              <div key={m.title} style={{ background: m.bg, padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>{m.title}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700 }}>
                    Day
                    <input
                      type="number"
                      min="0"
                      value={(form as any)[m.d]}
                      onChange={(e) => setForm({ ...form, [m.d]: e.target.value })}
                      style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                  </label>
                  <label style={{ fontSize: 10.5, fontWeight: 700 }}>
                    Night
                    <input
                      type="number"
                      min="0"
                      value={(form as any)[m.n]}
                      onChange={(e) => setForm({ ...form, [m.n]: e.target.value })}
                      style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                  </label>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: '#b91c1c' }}>
                    Rej
                    <input
                      type="number"
                      min="0"
                      value={(form as any)[m.r]}
                      onChange={(e) => setForm({ ...form, [m.r]: e.target.value })}
                      style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid #fca5a5' }}
                    />
                  </label>
                </div>
              </div>
            ))}

            {/* Spring + Chamfer + Regrind + HT/Store */}
            <div style={{ background: '#f5f3ff', padding: 10, borderRadius: 8, border: '1px solid #c4b5fd' }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#4c1d95', marginBottom: 6 }}>Spring Assembly &amp; Chamfer</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                <label style={{ fontSize: 10.5, fontWeight: 700 }}>
                  Spr Day
                  <input type="number" min="0" value={form.spring_day} onChange={(e) => setForm({ ...form, spring_day: e.target.value })} style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                </label>
                <label style={{ fontSize: 10.5, fontWeight: 700 }}>
                  Spr Night
                  <input type="number" min="0" value={form.spring_night} onChange={(e) => setForm({ ...form, spring_night: e.target.value })} style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                </label>
                <label style={{ fontSize: 10.5, fontWeight: 700 }}>
                  Chamfer
                  <input type="number" min="0" value={form.chamfer_qty} onChange={(e) => setForm({ ...form, chamfer_qty: e.target.value })} style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                </label>
              </div>
            </div>
          </div>

          {/* Regrinders, Heat Treatment & Store Dispatches */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, marginBottom: 12 }}>
            <label style={{ fontSize: 11.5, fontWeight: 700 }}>
              Slitting Cutters Reground (Steel Magic)
              <input type="number" min="0" value={form.regrind_slit_cutters} onChange={(e) => setForm({ ...form, regrind_slit_cutters: e.target.value })} style={{ width: '100%', padding: 7, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 3 }} />
            </label>
            <label style={{ fontSize: 11.5, fontWeight: 700 }}>
              Taps Reground (Bhavya)
              <input type="number" min="0" value={form.regrind_taps} onChange={(e) => setForm({ ...form, regrind_taps: e.target.value })} style={{ width: '100%', padding: 7, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 3 }} />
            </label>
            <label style={{ fontSize: 11.5, fontWeight: 700 }}>
              Sent to Heat Treatment (Pcs)
              <input type="number" min="0" value={form.ht_sent_qty} onChange={(e) => setForm({ ...form, ht_sent_qty: e.target.value })} style={{ width: '100%', padding: 7, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 3 }} />
            </label>
            <label style={{ fontSize: 11.5, fontWeight: 700 }}>
              HT Received Back (Pcs)
              <input type="number" min="0" value={form.ht_received_qty} onChange={(e) => setForm({ ...form, ht_received_qty: e.target.value })} style={{ width: '100%', padding: 7, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 3 }} />
            </label>
            <label style={{ fontSize: 11.5, fontWeight: 700 }}>
              Dispatched to Store (Pcs)
              <input type="number" min="0" value={form.store_dispatched_qty} onChange={(e) => setForm({ ...form, store_dispatched_qty: e.target.value })} style={{ width: '100%', padding: 7, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 3 }} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
            <label style={{ fontSize: 11.5, fontWeight: 700 }}>
              Operator / Batch / Production Remarks
              <input
                value={form.operator_notes}
                onChange={(e) => setForm({ ...form, operator_notes: e.target.value })}
                placeholder="e.g. Night shift Harsha + Yogesh · 16T rod lot finished"
                style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 3 }}
              />
            </label>
            <label style={{ fontSize: 11.5, fontWeight: 700 }}>
              Leaves / Machine Downtime Notes
              <input
                value={form.downtime_notes}
                onChange={(e) => setForm({ ...form, downtime_notes: e.target.value })}
                placeholder="e.g. S3 stopped at 4 PM / PT Yogesh leave"
                style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1', marginTop: 3 }}
              />
            </label>
          </div>

          {saveMsg && (
            <div className={saveMsg.startsWith('❌') ? 'error-box' : 'notice'} style={{ marginBottom: 10 }}>
              {saveMsg}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="primary" disabled={saving}>
              {saving ? 'Saving & Syncing ERP…' : 'Save Daily Entry & Auto-Sync Entire ERP'}
            </button>
            <button type="button" className="ghost" onClick={() => setShowEntryForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}

      {/* Top Monthly Machine Production KPI Grid */}
      <div
        className="stats-grid"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', marginBottom: 18 }}
      >
        <div className="stat-card" style={{ borderLeft: '4px solid #1d4ed8' }}>
          <div className="stat-label">UCON CNC (1 Machine)</div>
          <div className="stat-value" style={{ color: '#1d4ed8' }}>{loading ? '…' : fmt(sum?.cncOk)}</div>
          <div className="stat-sub">Ace Micromatic · Rej: <b style={{ color: '#dc2626' }}>{fmt(sum?.cncRej)}</b></div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #15803d' }}>
          <div className="stat-label">Total Tapping (T1 + T2 + T3)</div>
          <div className="stat-value" style={{ color: '#15803d' }}>{loading ? '…' : fmt(sum?.tappingTotal)}</div>
          <div className="stat-sub">
            T1: <b>{fmt(sum?.tap1Ok)}</b> · T2: <b>{fmt(sum?.tap2Ok)}</b> · Rej: <b style={{ color: '#dc2626' }}>{fmt(sum?.tappingRej)}</b>
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #b45309' }}>
          <div className="stat-label">Overall Slitting (S1+S2+S3)</div>
          <div className="stat-value" style={{ color: '#b45309' }}>{loading ? '…' : fmt(sum?.overallSlitting)}</div>
          <div className="stat-sub">
            S1: {fmt(sum?.slit1Ok)} · S2: {fmt(sum?.slit2Ok)} · S3: {fmt(sum?.slit3Ok)}
          </div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #7c3aed' }}>
          <div className="stat-label">Spring Assembly</div>
          <div className="stat-value" style={{ color: '#7c3aed' }}>{loading ? '…' : fmt(sum?.springOk)}</div>
          <div className="stat-sub">Total shifts: <b>{dt?.totalShifts || 0}</b> ({dt?.workingDays || 0} working days)</div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #0284c7' }}>
          <div className="stat-label">CNC Finish Input (All Vendors)</div>
          <div className="stat-value" style={{ color: '#0284c7' }}>{loading ? '…' : fmt(sum?.cncFinishInputTotal)}</div>
          <div className="stat-sub">UCON + SMI + EBE + MSN + Tooker + Prema</div>
        </div>

        <div className="stat-card" style={{ borderLeft: '4px solid #0f766e', background: '#f0fdfa' }}>
          <div className="stat-label">Sent to Store &amp; Ready to Site</div>
          <div className="stat-value" style={{ color: '#0f766e' }}>{loading ? '…' : fmt(sum?.sentToStore)}</div>
          <div className="stat-sub">Ready to Site on floor: <b style={{ color: '#0f766e' }}>{fmt(sum?.readyToSite)} pcs</b></div>
        </div>
      </div>

      {/* 3-Column Reconciliation Row (Exact Digital Twin of Handwritten Logbook Page 4!) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
          marginBottom: 20,
        }}
      >
        {/* Card 1: CNC Finish Input by Vendor */}
        <section className="panel" style={{ border: '1px solid #bfdbfe' }}>
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="eyebrow" style={{ color: '#1d4ed8' }}>SOURCE OF CNC BLANKS</div>
              <h2 style={{ margin: 0, fontSize: 16 }}>CNC Finish Input by Vendor</h2>
            </div>
            <span className="badge green">Total: {fmt(sum?.cncFinishInputTotal)}</span>
          </div>
          <table style={{ width: '100%', fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>Vendor</th>
                <th style={{ textAlign: 'right' }}>Quantity</th>
                <th style={{ textAlign: 'right' }}>Share</th>
              </tr>
            </thead>
            <tbody>
              {cncInputs.map((c: any) => {
                const pct = sum?.cncFinishInputTotal > 0 ? ((c.qty / sum.cncFinishInputTotal) * 100).toFixed(1) : '0';
                return (
                  <tr key={c.code}>
                    <td>
                      <b>{c.vendor}</b>
                      <div style={{ fontSize: 10.5, color: '#64748b' }}>{c.source}</div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>{fmt(c.qty)}</td>
                    <td style={{ textAlign: 'right', color: '#475569' }}>{pct}%</td>
                  </tr>
                );
              })}
              <tr style={{ background: '#eff6ff', fontWeight: 900 }}>
                <td>TOTAL CNC FINISH INPUT</td>
                <td style={{ textAlign: 'right', color: '#1d4ed8' }}>{fmt(sum?.cncFinishInputTotal)}</td>
                <td style={{ textAlign: 'right' }}>100%</td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* Card 2: Overall Slitting & Heat Treatment Reconciliation */}
        <section className="panel" style={{ border: '1px solid #fde68a' }}>
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="eyebrow" style={{ color: '#b45309' }}>EXACT WEDGE-FOR-WEDGE BALANCE</div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Slitting ➔ Heat Treatment Status</h2>
            </div>
            <span className="badge amber">{fmt(sum?.overallSlitting)} Slitted</span>
          </div>

          {/* Stacked Progress Bar */}
          <div style={{ display: 'flex', height: 14, borderRadius: 99, overflow: 'hidden', background: '#e2e8f0', marginBottom: 12 }}>
            <div style={{ width: `${htDonePct}%`, background: '#16a34a' }} title={`HT Done: ${fmt(sum?.htDone)}`} />
            <div style={{ width: `${htReadyPct}%`, background: '#f59e0b' }} title={`Ready to Heat: ${fmt(sum?.readyToHeat)}`} />
            <div style={{ width: `${htPendingPct}%`, background: '#dc2626' }} title={`HT Not Received: ${fmt(sum?.htNotReceived)}`} />
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', background: '#f0fdf4', borderRadius: 8, border: '1px solid #bbf7d0' }}>
              <span><b style={{ color: '#15803d' }}>● Heat Treatment Done</b> (Received Hardened)</span>
              <b style={{ color: '#15803d', fontSize: 14 }}>{fmt(sum?.htDone)} ({htDonePct}%)</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', background: '#fffbeb', borderRadius: 8, border: '1px solid #fde68a' }}>
              <span><b style={{ color: '#b45309' }}>● Ready to Heat</b> (Waiting Dispatch at UCON)</span>
              <b style={{ color: '#b45309', fontSize: 14 }}>{fmt(sum?.readyToHeat)} ({htReadyPct}%)</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca' }}>
              <span><b style={{ color: '#b91c1c' }}>● Heat Treat NOT Received</b> (Pending at Vendor)</span>
              <b style={{ color: '#b91c1c', fontSize: 14 }}>{fmt(sum?.htNotReceived)} ({htPendingPct}%)</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}>
              <span><b>Tapped ➔ Slitting Floor WIP Queue (Live)</b></span>
              <b style={{ color: '#1e3a8a' }}>{fmt(liveWip?.waitingForSlitting)} pcs waiting slitting</b>
            </div>
          </div>
        </section>

        {/* Card 3: Sent to Store & Ready to Site */}
        <section className="panel" style={{ border: '1px solid #99f6e4' }}>
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="eyebrow" style={{ color: '#0f766e' }}>FINISHED WEDGE DISPATCHES</div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Sent to Perugudi Store &amp; Ready Stock</h2>
            </div>
            <span className="badge green">{fmt(sum?.sentToStore)} Sent</span>
          </div>

          <table style={{ width: '100%', fontSize: 12.5, marginBottom: 12 }}>
            <thead>
              <tr>
                <th>Dispatch Date</th>
                <th>Destination</th>
                <th style={{ textAlign: 'right' }}>Wedges Sent</th>
              </tr>
            </thead>
            <tbody>
              {(sum?.storeDispatchSchedule || []).length > 0 ? (
                sum.storeDispatchSchedule.map((s: any, idx: number) => (
                  <tr key={idx}>
                    <td><b>{s.date}</b></td>
                    <td>{s.destination || 'Perugudi Central Store'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 800, color: '#0f766e' }}>{fmt(s.qty)}</td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={3} className="muted">No store dispatches logged for this month yet.</td></tr>
              )}
              <tr style={{ background: '#f0fdfa', fontWeight: 900 }}>
                <td colSpan={2}>TOTAL SENT TO STORE</td>
                <td style={{ textAlign: 'right', color: '#0f766e' }}>{fmt(sum?.sentToStore)}</td>
              </tr>
            </tbody>
          </table>

          <div
            style={{
              padding: '12px 14px',
              background: '#dcfce7',
              borderRadius: 10,
              border: '1.5px solid #16a34a',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#14532d' }}>READY TO SITE (FINISHED FLOOR STOCK)</div>
              <div style={{ fontSize: 11, color: '#166534' }}>Hardened &amp; ready for immediate dispatch</div>
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#15803d' }}>{fmt(sum?.readyToSite)}</div>
          </div>
        </section>
      </div>

      {/* Complete Day-by-Day Machine Production Table */}
      <section className="panel">
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="eyebrow">COMPLETE DAILY SHOPFLOOR LEDGER ({selectedMonth})</div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Day-Wise Machine Output — Day Shift + Night Shift Breakdown ({days.length} days)
            </h2>
            <small className="muted">
              Click any date row&apos;s <b>Edit</b> button to update shifts, rejections, regrinds, HT or store dispatches — entire ERP auto-updates!
            </small>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <span className="badge">{dt?.workingDays || 0} Working Days</span>
            <span className="badge amber">{dt?.totalShifts || 0} Total Shifts</span>
          </div>
        </div>

        {loading ? (
          <div className="empty">Loading daily machine logbook…</div>
        ) : (
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#0b2345', color: '#ffffff' }}>
                  <th style={{ color: '#fff' }}>Date</th>
                  <th style={{ color: '#fff', textAlign: 'center' }}>Shifts</th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>CNC<br /><small style={{ opacity: 0.75 }}>Ace</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>TAP 1<br /><small style={{ opacity: 0.75 }}>D + N</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>TAP 2<br /><small style={{ opacity: 0.75 }}>D + N</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>TAP 3<br /><small style={{ opacity: 0.75 }}>D + N</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>SLIT 1<br /><small style={{ opacity: 0.75 }}>D + N</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>SLIT 2<br /><small style={{ opacity: 0.75 }}>D + N</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>SLIT 3<br /><small style={{ opacity: 0.75 }}>D + N</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>Slit<br /><small style={{ opacity: 0.75 }}>Total</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>Spring<br /><small style={{ opacity: 0.75 }}>D + N</small></th>
                  <th style={{ color: '#fff', textAlign: 'right' }}>Store / HT</th>
                  <th style={{ color: '#fff' }}>Operator / Leave / Downtime Notes</th>
                  <th style={{ color: '#fff' }}></th>
                </tr>
              </thead>
              <tbody>
                {days.length > 0 ? (
                  days.map((r: any) => (
                    <tr
                      key={r.production_date}
                      style={{
                        background: r.is_holiday
                          ? '#fef2f2'
                          : r.day_of_week === 'Sun'
                          ? '#fffbeb'
                          : undefined,
                      }}
                    >
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <b>{r.production_date}</b>{' '}
                        <span style={{ fontSize: 10.5, color: r.day_of_week === 'Sun' ? '#b45309' : '#64748b' }}>
                          {r.day_of_week}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {r.is_holiday ? (
                          <span className="badge red" style={{ fontSize: 10 }}>Holiday</span>
                        ) : (
                          <span className="badge" style={{ fontSize: 10.5 }}>{r.shifts_count}</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>
                        {r.cnc_total > 0 ? fmt(r.cnc_total) : '—'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {r.tap1_total > 0 ? (
                          <>
                            <b>{fmt(r.tap1_total)}</b>
                            <div style={{ fontSize: 10, color: '#64748b' }}>
                              {fmt(r.tap1_day)}{r.tap1_night > 0 ? `+${fmt(r.tap1_night)}` : ''}
                            </div>
                          </>
                        ) : '—'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {r.tap2_total > 0 ? (
                          <>
                            <b>{fmt(r.tap2_total)}</b>
                            <div style={{ fontSize: 10, color: '#64748b' }}>
                              {fmt(r.tap2_day)}{r.tap2_night > 0 ? `+${fmt(r.tap2_night)}` : ''}
                            </div>
                          </>
                        ) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', color: '#64748b' }}>
                        {r.tap3_total > 0 ? fmt(r.tap3_total) : '—'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {r.slit1_total > 0 ? (
                          <>
                            <b>{fmt(r.slit1_total)}</b>
                            {r.slit1_night > 0 && (
                              <div style={{ fontSize: 10, color: '#64748b' }}>{fmt(r.slit1_day)}+{fmt(r.slit1_night)}</div>
                            )}
                          </>
                        ) : '—'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {r.slit2_total > 0 ? (
                          <>
                            <b>{fmt(r.slit2_total)}</b>
                            {r.slit2_night > 0 && (
                              <div style={{ fontSize: 10, color: '#64748b' }}>{fmt(r.slit2_day)}+{fmt(r.slit2_night)}</div>
                            )}
                          </>
                        ) : '—'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {r.slit3_total > 0 ? (
                          <>
                            <b>{fmt(r.slit3_total)}</b>
                            {r.slit3_night > 0 && (
                              <div style={{ fontSize: 10, color: '#64748b' }}>{fmt(r.slit3_day)}+{fmt(r.slit3_night)}</div>
                            )}
                          </>
                        ) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#b45309', background: '#fffbeb' }}>
                        {r.slitting_total > 0 ? fmt(r.slitting_total) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', color: '#6d28d9' }}>
                        {r.spring_total > 0 ? (
                          <>
                            <b>{fmt(r.spring_total)}</b>
                            {r.spring_night > 0 && (
                              <div style={{ fontSize: 10, color: '#64748b' }}>{fmt(r.spring_day)}+{fmt(r.spring_night)}</div>
                            )}
                          </>
                        ) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontSize: 11, whiteSpace: 'nowrap' }}>
                        {r.store_dispatched_qty > 0 && (
                          <div style={{ color: '#0f766e', fontWeight: 800 }}>Store: {fmt(r.store_dispatched_qty)}</div>
                        )}
                        {r.ht_sent_qty > 0 && (
                          <div style={{ color: '#b45309' }}>HT Sent: {fmt(r.ht_sent_qty)}</div>
                        )}
                        {r.ht_received_qty > 0 && (
                          <div style={{ color: '#15803d' }}>HT In: {fmt(r.ht_received_qty)}</div>
                        )}
                        {!r.store_dispatched_qty && !r.ht_sent_qty && !r.ht_received_qty && '—'}
                      </td>
                      <td style={{ fontSize: 11, maxWidth: 260 }}>
                        {r.operator_notes && <div>{r.operator_notes}</div>}
                        {r.downtime_notes && (
                          <div style={{ color: '#b91c1c', fontWeight: 600 }}>⚠ {r.downtime_notes}</div>
                        )}
                      </td>
                      <td>
                        <button
                          className="ghost"
                          style={{ fontSize: 11, padding: '3px 8px' }}
                          onClick={() => editRow(r)}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={14}>
                      <div className="empty">
                        No daily entries logged for {selectedMonth} yet. Click <b>+ Log Day-In / Day-Out Entry</b> above to start!
                      </div>
                    </td>
                  </tr>
                )}

                {/* Daily Sum Footer */}
                {days.length > 0 && (
                  <>
                    <tr style={{ background: '#f1f5f9', fontWeight: 800, borderTop: '2px solid #0b2345' }}>
                      <td>DAILY LOG SUM</td>
                      <td style={{ textAlign: 'center' }}>{dt?.totalShifts}</td>
                      <td style={{ textAlign: 'right', color: '#1d4ed8' }}>{fmt(dt?.cncTotal)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(dt?.tap1Total)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(dt?.tap2Total)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(dt?.tap3Total)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(dt?.slit1Total)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(dt?.slit2Total)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(dt?.slit3Total)}</td>
                      <td style={{ textAlign: 'right', color: '#b45309' }}>{fmt(dt?.slittingTotal)}</td>
                      <td style={{ textAlign: 'right', color: '#6d28d9' }}>{fmt(dt?.springTotal)}</td>
                      <td style={{ textAlign: 'right', color: '#0f766e' }}>Store: {fmt(dt?.storeDispatched)}</td>
                      <td colSpan={2} style={{ fontSize: 11 }}>
                        Chamfer: {fmt(dt?.chamferTotal)} · Reground: {fmt(dt?.regrindSlitCutters)} cutters / {fmt(dt?.regrindTaps)} taps
                      </td>
                    </tr>

                    {sum?.isAudited && (
                      <tr style={{ background: '#dcfce7', fontWeight: 900, borderTop: '1.5px solid #16a34a' }}>
                        <td>SIGNED LOGBOOK TOTAL</td>
                        <td style={{ textAlign: 'center' }}>Audited</td>
                        <td style={{ textAlign: 'right', color: '#1d4ed8' }}>
                          {fmt(sum.cncOk)}
                          <div style={{ fontSize: 10, color: '#dc2626' }}>Rej: {sum.cncRej}</div>
                        </td>
                        <td style={{ textAlign: 'right', color: '#15803d' }}>
                          {fmt(sum.tap1Ok)}
                          <div style={{ fontSize: 10, color: '#dc2626' }}>Rej: {sum.tap1Rej}</div>
                        </td>
                        <td style={{ textAlign: 'right', color: '#15803d' }}>
                          {fmt(sum.tap2Ok)}
                          <div style={{ fontSize: 10, color: '#dc2626' }}>Rej: {sum.tap2Rej}</div>
                        </td>
                        <td style={{ textAlign: 'right' }}>{fmt(sum.tap3Ok)}</td>
                        <td style={{ textAlign: 'right' }}>{fmt(sum.slit1Ok)}</td>
                        <td style={{ textAlign: 'right' }}>{fmt(sum.slit2Ok)}</td>
                        <td style={{ textAlign: 'right' }}>{fmt(sum.slit3Ok)}</td>
                        <td style={{ textAlign: 'right', color: '#b45309', fontSize: 13 }}>{fmt(sum.overallSlitting)}</td>
                        <td style={{ textAlign: 'right', color: '#6d28d9' }}>{fmt(sum.springOk)}</td>
                        <td style={{ textAlign: 'right', color: '#0f766e' }}>{fmt(sum.sentToStore)}</td>
                        <td colSpan={2} style={{ fontSize: 10.5, color: '#166534' }}>
                          Official Page 4 Signed Totals · Total Rej: {fmt(sum.cncRej + sum.tappingRej)} pcs
                        </td>
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
