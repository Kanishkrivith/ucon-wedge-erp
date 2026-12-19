'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';

const P = {
  obsidian: '#071426',
  navy: '#0f2747',
  navyMid: '#183a66',
  gold: '#c89b3c',
  goldDark: '#9a7221',
  goldLight: '#fef9e7',
  emerald: '#059669',
  sapphire: '#2563eb',
  purple: '#7c3aed',
  pink: '#db2777',
  border: '#e2e8f0',
  muted: '#64748b',
};

function fmtInt(v: number): string {
  return Math.round(v || 0).toLocaleString('en-IN');
}

function fmtINR(v: number): string {
  return `₹${Math.round(v || 0).toLocaleString('en-IN')}`;
}

function fmtINRCompact(v: number): string {
  const n = Number(v || 0);
  if (Math.abs(n) >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`;
  if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(2)} L`;
  if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(1)} K`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

interface EditableProcessRow {
  code: string;
  seq: number;
  name: string;
  shortName: string;
  workMode: string;
  outputUnit: string;
  isHighLabor: boolean;
  stdPcsPerOperatorHour: number;
  color: string;
  operatorsCount: number;
  workingDays: number;
  hoursPerDay: number;
  overtimeHours: number;
  hourlyWageRate: number;
  machineHours: number;
  liveOutputQty: number;
  outputQty: number;
  directSpendInr: number;
  estBenchmarkHours: number;
  notes: string;
  hasLoggedLabor: boolean;
}

export default function ProcessLaborView({ embedded = false }: { embedded?: boolean }) {
  const [mode, setMode] = useState<'MONTH' | 'FY' | 'ALL'>('MONTH');
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-12');
  const [selectedFy, setSelectedFy] = useState<string>('FY 2026-27');
  const [availableMonths, setAvailableMonths] = useState<string[]>(['2026-12', '2026-11', '2026-10']);
  const [rows, setRows] = useState<EditableProcessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Interactive Resource & Manpower Planning Simulator state
  const [targetWedges, setTargetWedges] = useState<number>(100000);
  const [planDays, setPlanDays] = useState<number>(26);
  const [planHoursPerDay, setPlanHoursPerDay] = useState<number>(8);

  const loadData = async (m = mode, mo = selectedMonth, fy = selectedFy) => {
    setLoading(true);
    setStatusMsg('');
    try {
      const qs = new URLSearchParams({ mode: m, month: mo, fy });
      const res = await fetch(`/api/process-labor?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load process labor data');
      setRows(json.processes || []);
      if (Array.isArray(json.availableMonths) && json.availableMonths.length > 0) {
        setAvailableMonths(json.availableMonths);
      }
    } catch (err: any) {
      setStatusMsg(`Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(mode, selectedMonth, selectedFy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedMonth, selectedFy]);

  const updateRow = (code: string, patch: Partial<EditableProcessRow>) => {
    setRows((prev) => prev.map((r) => (r.code === code ? { ...r, ...patch } : r)));
  };

  // Compute live row totals & factory-wide totals as user edits
  const computedRows = useMemo(() => {
    const raw = rows.map((r) => {
      const regHours = Number((r.operatorsCount * r.workingDays * r.hoursPerDay).toFixed(1));
      const totalHours = Number((regHours + (Number(r.overtimeHours) || 0)).toFixed(1));
      const laborCost = Math.round(totalHours * (Number(r.hourlyWageRate) || 0));
      const totalProcessCost = laborCost + (Number(r.directSpendInr) || 0);
      const effOutput = Number(r.outputQty || r.liveOutputQty || 0);
      const pcsPerHr = totalHours > 0 && effOutput > 0 ? Number((effOutput / totalHours).toFixed(1)) : 0;
      const laborPerUnit = effOutput > 0 && laborCost > 0 ? Number((laborCost / effOutput).toFixed(2)) : 0;
      return {
        ...r,
        regHours,
        totalHours,
        laborCost,
        totalProcessCost,
        effOutput,
        pcsPerHr,
        laborPerUnit,
      };
    });

    const grandHours = raw.reduce((s, r) => s + r.totalHours, 0);
    const grandLaborCost = raw.reduce((s, r) => s + r.laborCost, 0);

    return raw.map((r) => ({
      ...r,
      hoursSharePct: grandHours > 0 ? Number(((r.totalHours / grandHours) * 100).toFixed(1)) : 0,
      costSharePct: grandLaborCost > 0 ? Number(((r.laborCost / grandLaborCost) * 100).toFixed(1)) : 0,
    }));
  }, [rows]);

  const totals = useMemo(() => {
    const totalHours = computedRows.reduce((s, r) => s + r.totalHours, 0);
    const totalOt = computedRows.reduce((s, r) => s + (Number(r.overtimeHours) || 0), 0);
    const totalLaborCost = computedRows.reduce((s, r) => s + r.laborCost, 0);
    const totalDirectSpend = computedRows.reduce((s, r) => s + (Number(r.directSpendInr) || 0), 0);
    const totalOperators = computedRows.reduce((s, r) => s + (Number(r.operatorsCount) || 0), 0);
    const spring = computedRows.find((r) => r.code === 'SPRING_ASSEMBLY');
    const sawRegrind = computedRows.find((r) => r.code === 'SAW_BLADE_REGRINDING');
    const tapRegrind = computedRows.find((r) => r.code === 'TAPPING_REGRINDING');
    const rodCut = computedRows.find((r) => r.code === 'ROD_CUTTING');
    const totalBenchmarkHours = computedRows.reduce((s, r) => s + (Number(r.estBenchmarkHours) || 0), 0);
    return {
      totalHours,
      totalOt,
      totalLaborCost,
      totalDirectSpend,
      combinedCost: totalLaborCost + totalDirectSpend,
      totalOperators,
      avgHourlyRate: totalHours > 0 ? totalLaborCost / totalHours : 0,
      springHours: spring?.totalHours || 0,
      springSharePct: spring?.hoursSharePct || 0,
      springCost: spring?.laborCost || 0,
      regrindHours: (sawRegrind?.totalHours || 0) + (tapRegrind?.totalHours || 0),
      regrindCost: (sawRegrind?.totalProcessCost || 0) + (tapRegrind?.totalProcessCost || 0),
      rodCutSpend: rodCut?.directSpendInr || 0,
      totalBenchmarkHours,
    };
  }, [computedRows]);

  // Forward Manpower & Resource Planning Simulation for targetWedges
  const resourcePlan = useMemo(() => {
    const hrsPerOperator = Math.max(1, planDays * planHoursPerDay);
    return computedRows.map((r) => {
      // Scale target output cleanly per operation type
      let targetQty = targetWedges;
      if (r.code === 'ROD_CUTTING') targetQty = Math.round(targetWedges / 20); // ~20 wedges per 780mm cut rod
      else if (r.code === 'CNC_TURNING') targetQty = Math.round(targetWedges * 0.08); // ~8% in-house CNC lathe share
      else if (r.code === 'SAW_BLADE_REGRINDING') targetQty = Math.max(4, Math.round(targetWedges / 2500)); // 1 blade regrind per ~2,500 slitted wedges
      else if (r.code === 'TAPPING_REGRINDING') targetQty = Math.max(4, Math.round(targetWedges / 3500)); // 1 tap regrind per ~3,500 tapped wedges

      const effectiveRate = r.pcsPerHr > 0 ? r.pcsPerHr : r.stdPcsPerOperatorHour;
      const requiredHours = effectiveRate > 0 ? Number((targetQty / effectiveRate).toFixed(1)) : 0;
      const requiredOperators = Number((requiredHours / hrsPerOperator).toFixed(2));
      const estLaborCost = Math.round(requiredHours * (r.hourlyWageRate > 0 ? r.hourlyWageRate : 95));
      return {
        ...r,
        targetQty,
        effectiveRate,
        requiredHours,
        requiredOperators,
        estLaborCost,
      };
    });
  }, [computedRows, targetWedges, planDays, planHoursPerDay]);

  const totalPlannedHours = resourcePlan.reduce((s, x) => s + x.requiredHours, 0);
  const totalPlannedOperators = resourcePlan.reduce((s, x) => s + x.requiredOperators, 0);

  const handleSaveMonth = async () => {
    if (mode !== 'MONTH') return;
    setSaving(true);
    setStatusMsg('');
    try {
      const payload = {
        month: selectedMonth,
        processes: computedRows.map((r) => ({
          code: r.code,
          operatorsCount: r.operatorsCount,
          workingDays: r.workingDays,
          hoursPerDay: r.hoursPerDay,
          regularHours: r.regHours,
          overtimeHours: r.overtimeHours,
          hourlyWageRate: r.hourlyWageRate,
          laborCostInr: r.laborCost,
          machineHours: r.machineHours,
          outputQty: r.effOutput,
          notes: r.notes,
        })),
      };
      const res = await fetch('/api/process-labor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save process labor plan');
      setStatusMsg(`✓ ${data.message}`);
      await loadData('MONTH', selectedMonth, selectedFy);
    } catch (err: any) {
      setStatusMsg(`Error: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header Banner (only when standalone page; Command Center provides its own obsidian header) */}
      {!embedded && (
        <header
          style={{
            background: `linear-gradient(135deg, ${P.obsidian} 0%, ${P.navy} 60%, ${P.navyMid} 100%)`,
            borderRadius: 16,
            padding: '18px 24px',
            border: '1px solid rgba(200, 155, 60, 0.35)',
            boxShadow: '0 12px 32px rgba(7, 20, 38, 0.2)',
            color: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div>
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '1.4px', color: '#e5c67a', textTransform: 'uppercase' }}>
              OPERATION-WISE TIME, LABOR COST &amp; WORKFORCE PLANNING
            </div>
            <h1 style={{ margin: '3px 0 4px', fontSize: 23, fontWeight: 850, color: '#ffffff' }}>
              Process Labor, Hours &amp; Resource Allocation Dashboard
            </h1>
            <p style={{ margin: 0, fontSize: 12.5, color: '#cbd5e1' }}>
              Track dedicated labor hours, headcount, wage cost, and resource bottlenecks separately for 20MnCr5 Rod Cutting, CNC, Tapping, Slitting, Spring Assembly, Saw Blade Regrinding &amp; Tapping Regrinding.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link
              href="/dashboard"
              style={{
                background: 'rgba(255,255,255,0.1)',
                color: '#f3e5c0',
                border: '1px solid rgba(200, 155, 60, 0.45)',
                borderRadius: 9,
                padding: '8px 14px',
                fontSize: 12,
                fontWeight: 750,
                textDecoration: 'none',
              }}
            >
              ← Command Center
            </Link>
            <Link
              href="/production"
              style={{
                background: 'rgba(255,255,255,0.08)',
                color: '#ffffff',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 9,
                padding: '8px 14px',
                fontSize: 12,
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Daily Logbook →
            </Link>
          </div>
        </header>
      )}

      {/* Period & Filter Control Strip */}
      <div
        style={{
          background: '#ffffff',
          border: `1px solid ${P.border}`,
          borderRadius: 12,
          padding: '12px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          boxShadow: '0 4px 14px rgba(7, 20, 38, 0.04)',
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', border: '1px solid #cbd5e1', borderRadius: 8, overflow: 'hidden' }}>
            {([
              ['MONTH', 'Monthly Entry & Audit'],
              ['FY', 'Financial Year'],
              ['ALL', 'All-Time'],
            ] as const).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                style={{
                  border: 'none',
                  padding: '7px 12px',
                  fontSize: 11.5,
                  fontWeight: 750,
                  cursor: 'pointer',
                  background: mode === m ? P.navy : '#ffffff',
                  color: mode === m ? '#ffffff' : '#334155',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          {mode === 'MONTH' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, fontWeight: 750, color: P.obsidian, background: '#f8fafc' }}
            >
              {availableMonths.map((mo) => (
                <option key={mo} value={mo}>{mo}</option>
              ))}
            </select>
          )}

          {mode === 'FY' && (
            <select
              value={selectedFy}
              onChange={(e) => setSelectedFy(e.target.value)}
              style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, fontWeight: 750, color: P.obsidian, background: '#f8fafc' }}
            >
              {['FY 2026-27', 'FY 2025-26', 'FY 2024-25', 'FY 2023-24'].map((fy) => (
                <option key={fy} value={fy}>{fy}</option>
              ))}
            </select>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {mode === 'MONTH' && (
            <button
              type="button"
              disabled={saving || loading}
              onClick={handleSaveMonth}
              style={{
                background: 'linear-gradient(135deg, #059669, #047857)',
                color: '#ffffff',
                border: 'none',
                borderRadius: 8,
                padding: '8px 16px',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(5, 150, 105, 0.28)',
              }}
            >
              {saving ? 'Saving & Syncing…' : `💾 Save ${selectedMonth} Labor Hours & Sync`}
            </button>
          )}
          <button
            type="button"
            onClick={() => loadData(mode, selectedMonth, selectedFy)}
            style={{
              background: '#f8fafc',
              color: '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              padding: '8px 12px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ↻ Refresh
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 9,
            fontSize: 12.5,
            fontWeight: 700,
            background: statusMsg.startsWith('Error') ? '#fef2f2' : '#f0fdf4',
            color: statusMsg.startsWith('Error') ? '#991b1b' : '#166534',
            border: statusMsg.startsWith('Error') ? '1px solid #fecaca' : '1px solid #bbf7d0',
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* ROW 1: 5 EXECUTIVE PROCESS LABOR KPI CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <div style={{ background: '#ffffff', borderRadius: 13, padding: '14px 16px', border: `1px solid ${P.border}`, borderTop: `3px solid ${P.navy}` }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: P.muted, textTransform: 'uppercase', letterSpacing: '0.6px' }}>Total Labor Hours Utilized</div>
          <div style={{ fontSize: 25, fontWeight: 900, color: P.obsidian, marginTop: 4 }}>
            {totals.totalHours.toLocaleString('en-IN', { maximumFractionDigits: 1 })} <span style={{ fontSize: 12, color: P.muted }}>hrs</span>
          </div>
          <div style={{ fontSize: 11, color: P.muted, marginTop: 3 }}>
            OT: <b>{totals.totalOt.toFixed(1)} hrs</b> · {totals.totalOperators} operators logged
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: 13, padding: '14px 16px', border: `1px solid ${P.border}`, borderTop: `3px solid ${P.emerald}` }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: P.muted, textTransform: 'uppercase', letterSpacing: '0.6px' }}>Process Labor Cost</div>
          <div style={{ fontSize: 25, fontWeight: 900, color: P.obsidian, marginTop: 4 }}>{fmtINRCompact(totals.totalLaborCost)}</div>
          <div style={{ fontSize: 11, color: P.emerald, fontWeight: 700, marginTop: 3 }}>
            {totals.avgHourlyRate > 0 ? `Avg ₹${totals.avgHourlyRate.toFixed(0)} / labor hr` : 'Enter wage rates below to compute'}
          </div>
        </div>

        <div style={{ background: '#fffdf5', borderRadius: 13, padding: '14px 16px', border: '1.5px solid #e6c675', borderTop: `3px solid ${P.gold}` }}>
          <div style={{ fontSize: 10, fontWeight: 850, color: P.goldDark, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            ★ Spring Assembly Labor Load
          </div>
          <div style={{ fontSize: 25, fontWeight: 900, color: P.obsidian, marginTop: 4 }}>
            {totals.springHours > 0 ? `${totals.springHours.toFixed(1)} hrs` : `${(computedRows.find((x) => x.code === 'SPRING_ASSEMBLY')?.estBenchmarkHours || 0).toFixed(0)} est. hrs`}
          </div>
          <div style={{ fontSize: 11, color: P.goldDark, fontWeight: 700, marginTop: 3 }}>
            {totals.springHours > 0
              ? `${totals.springSharePct}% of total plant labor · ${fmtINR(totals.springCost)}`
              : 'High-labor manual task · Track separately'}
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: 13, padding: '14px 16px', border: `1px solid ${P.border}`, borderTop: `3px solid ${P.purple}` }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: P.muted, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            Saw &amp; Tap Regrinding
          </div>
          <div style={{ fontSize: 25, fontWeight: 900, color: P.obsidian, marginTop: 4 }}>
            {totals.regrindHours.toFixed(1)} <span style={{ fontSize: 12, color: P.muted }}>hrs</span>
          </div>
          <div style={{ fontSize: 11, color: P.purple, fontWeight: 700, marginTop: 3 }}>
            Combined Regrind Spend + Labor: {fmtINRCompact(totals.regrindCost)}
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: 13, padding: '14px 16px', border: `1px solid ${P.border}`, borderTop: `3px solid ${P.sapphire}` }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: P.muted, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            20MnCr5 Rod Cutting Spend
          </div>
          <div style={{ fontSize: 25, fontWeight: 900, color: P.obsidian, marginTop: 4 }}>{fmtINRCompact(totals.rodCutSpend)}</div>
          <div style={{ fontSize: 11, color: P.sapphire, fontWeight: 700, marginTop: 3 }}>
            Separated strictly from CNC Turning
          </div>
        </div>
      </div>

      {/* ROW 2: OPERATION-WISE LABOR HOURS & COST ENTRY / ANALYSIS TABLE (ALL 9 PROCESSES SEPARATELY!) */}
      <section style={{ background: '#ffffff', border: `1px solid ${P.border}`, borderRadius: 14, padding: 18, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 800, color: P.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>
              SEPARATED OPERATION MATRIX · 9 INDIVIDUAL MANUFACTURING PROCESSES
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 15.5, fontWeight: 850, color: P.obsidian }}>
              Process-Wise Labor Hours, Wage Cost &amp; Productivity ({mode === 'MONTH' ? selectedMonth : mode === 'FY' ? selectedFy : 'All Time'})
            </h2>
          </div>
          <span style={{ fontSize: 11, color: P.muted, fontWeight: 650 }}>
            {mode === 'MONTH'
              ? 'Edit Operators, Days, Hrs/Day, OT & Wage ₹/Hr directly — totals & cost/pc calculate live.'
              : 'Switch to "Monthly Entry & Audit" to edit & save operator hours for a specific month.'}
          </span>
        </div>

        {loading ? (
          <div style={{ padding: 36, textAlign: 'center', color: P.muted, fontSize: 12.5 }}>Loading process labor metrics…</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5, minWidth: 1050 }}>
            <thead>
              <tr style={{ background: P.obsidian, color: '#ffffff' }}>
                <th style={{ padding: '10px 10px', textAlign: 'left', borderRadius: '7px 0 0 0' }}>Manufacturing Operation</th>
                <th style={{ padding: '10px 6px', textAlign: 'center' }}>Operators</th>
                <th style={{ padding: '10px 6px', textAlign: 'center' }}>Days</th>
                <th style={{ padding: '10px 6px', textAlign: 'center' }}>Hrs/Day</th>
                <th style={{ padding: '10px 6px', textAlign: 'center' }}>OT Hrs</th>
                <th style={{ padding: '10px 8px', textAlign: 'right' }}>Total Labor Hrs</th>
                <th style={{ padding: '10px 6px', textAlign: 'center' }}>Wage ₹/Hr</th>
                <th style={{ padding: '10px 8px', textAlign: 'right' }}>Labor Cost (₹)</th>
                <th style={{ padding: '10px 8px', textAlign: 'right' }}>Direct Bills (₹)</th>
                <th style={{ padding: '10px 8px', textAlign: 'right' }}>Live Output</th>
                <th style={{ padding: '10px 8px', textAlign: 'right' }}>Output / Hr</th>
                <th style={{ padding: '10px 10px', textAlign: 'right', borderRadius: '0 7px 0 0' }}>Labor ₹ / Unit</th>
              </tr>
            </thead>
            <tbody>
              {computedRows.map((r, idx) => (
                <tr
                  key={r.code}
                  style={{
                    borderBottom: '1px solid #f1f5f9',
                    background: r.isHighLabor ? '#fffdf2' : idx % 2 === 1 ? '#fafbfd' : '#ffffff',
                  }}
                >
                  <td style={{ padding: '9px 10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 3, background: r.color, flexShrink: 0 }} />
                      <div>
                        <div style={{ fontWeight: 800, color: P.obsidian, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{r.seq}. {r.name}</span>
                          {r.isHighLabor && (
                            <span style={{ fontSize: 9, fontWeight: 850, background: '#fef3c7', color: '#92400e', border: '1px solid #f59e0b', padding: '1px 6px', borderRadius: 99 }}>
                              HIGH LABOR
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 10, color: P.muted }}>{r.workMode}</div>
                      </div>
                    </div>
                  </td>

                  <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                    {mode === 'MONTH' ? (
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={r.operatorsCount}
                        onChange={(e) => updateRow(r.code, { operatorsCount: Number(e.target.value) || 0 })}
                        style={{ width: 58, padding: '4px 6px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 750, fontSize: 11.5 }}
                      />
                    ) : (
                      <b>{r.operatorsCount}</b>
                    )}
                  </td>

                  <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                    {mode === 'MONTH' ? (
                      <input
                        type="number"
                        min="0"
                        max="31"
                        value={r.workingDays}
                        onChange={(e) => updateRow(r.code, { workingDays: Number(e.target.value) || 0 })}
                        style={{ width: 52, padding: '4px 6px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700, fontSize: 11.5 }}
                      />
                    ) : (
                      <span>{r.workingDays}</span>
                    )}
                  </td>

                  <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                    {mode === 'MONTH' ? (
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="24"
                        value={r.hoursPerDay}
                        onChange={(e) => updateRow(r.code, { hoursPerDay: Number(e.target.value) || 0 })}
                        style={{ width: 52, padding: '4px 6px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700, fontSize: 11.5 }}
                      />
                    ) : (
                      <span>{r.hoursPerDay}</span>
                    )}
                  </td>

                  <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                    {mode === 'MONTH' ? (
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={r.overtimeHours}
                        onChange={(e) => updateRow(r.code, { overtimeHours: Number(e.target.value) || 0 })}
                        style={{ width: 56, padding: '4px 6px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700, fontSize: 11.5 }}
                      />
                    ) : (
                      <span>{r.overtimeHours}</span>
                    )}
                  </td>

                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 850, color: P.obsidian }}>
                    {r.totalHours.toFixed(1)} hrs
                    {r.hoursSharePct > 0 && (
                      <div style={{ fontSize: 9.5, color: P.muted, fontWeight: 700 }}>{r.hoursSharePct}% share</div>
                    )}
                  </td>

                  <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                    {mode === 'MONTH' ? (
                      <input
                        type="number"
                        step="5"
                        min="0"
                        value={r.hourlyWageRate}
                        onChange={(e) => updateRow(r.code, { hourlyWageRate: Number(e.target.value) || 0 })}
                        placeholder="₹/hr"
                        style={{ width: 68, padding: '4px 6px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 750, fontSize: 11.5 }}
                      />
                    ) : (
                      <span>{r.hourlyWageRate > 0 ? `₹${r.hourlyWageRate.toFixed(0)}` : '—'}</span>
                    )}
                  </td>

                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 850, color: r.laborCost > 0 ? P.emerald : P.muted }}>
                    {r.laborCost > 0 ? fmtINR(r.laborCost) : '₹0'}
                  </td>

                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 750, color: P.navy }}>
                    {r.directSpendInr > 0 ? fmtINR(r.directSpendInr) : 'In-House'}
                  </td>

                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 750, color: '#334155' }}>
                    {fmtInt(r.effOutput)} <span style={{ fontSize: 10, color: P.muted }}>{r.outputUnit}</span>
                  </td>

                  <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 750, color: P.sapphire }}>
                    {r.pcsPerHr > 0 ? `${r.pcsPerHr} /hr` : <span style={{ color: '#94a3b8' }}>~{r.stdPcsPerOperatorHour}/hr</span>}
                  </td>

                  <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 850, color: P.obsidian }}>
                    {r.laborPerUnit > 0 ? `₹${r.laborPerUnit.toFixed(2)}` : '—'}
                  </td>
                </tr>
              ))}
              <tr style={{ background: P.navy, color: '#ffffff' }}>
                <td style={{ padding: '10px', fontWeight: 850, borderRadius: '0 0 0 7px' }}>TOTAL PLANT PROCESS SUMMARY</td>
                <td style={{ padding: '10px 6px', textAlign: 'center', fontWeight: 850 }}>{totals.totalOperators}</td>
                <td colSpan={3} style={{ padding: '10px 6px', textAlign: 'center', fontSize: 10.5, color: '#cbd5e1' }}>
                  OT: {totals.totalOt.toFixed(1)} hrs
                </td>
                <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 900, color: '#f3e5c0' }}>{totals.totalHours.toFixed(1)} hrs</td>
                <td style={{ padding: '10px 6px', textAlign: 'center', fontSize: 11 }}>{totals.avgHourlyRate > 0 ? `₹${totals.avgHourlyRate.toFixed(0)}` : '—'}</td>
                <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 900, color: '#86efac' }}>{fmtINR(totals.totalLaborCost)}</td>
                <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 850 }}>{fmtINR(totals.totalDirectSpend)}</td>
                <td colSpan={3} style={{ padding: '10px', textAlign: 'right', fontWeight: 850, color: '#f3e5c0', borderRadius: '0 0 7px 0' }}>
                  Combined: {fmtINR(totals.combinedCost)}
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      {/* ROW 3: TIME CONSUMPTION BAR BREAKDOWN + INTERACTIVE WORKFORCE RESOURCE PLANNER */}
      <div className="exec-bi-row2">
        {/* Left: Process Time & Cost Share Bars */}
        <section style={{ background: '#ffffff', border: `1px solid ${P.border}`, borderRadius: 14, padding: 18, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: P.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>
              TIME CONSUMPTION DISTRIBUTION
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: P.obsidian }}>
              {totals.totalHours > 0 ? 'ACTUAL LABOR HOURS BY OPERATION' : 'ESTIMATED BENCHMARK HOURS BY OPERATION (Log Actuals Above)'}
            </h2>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            {[...computedRows]
              .sort((a, b) => (totals.totalHours > 0 ? b.totalHours - a.totalHours : b.estBenchmarkHours - a.estBenchmarkHours))
              .map((r) => {
                const metricVal = totals.totalHours > 0 ? r.totalHours : r.estBenchmarkHours;
                const maxVal = Math.max(
                  ...computedRows.map((x) => (totals.totalHours > 0 ? x.totalHours : x.estBenchmarkHours)),
                  1
                );
                const pct = Math.max(3, Math.round((metricVal / maxVal) * 100));
                const share =
                  totals.totalHours > 0
                    ? r.hoursSharePct
                    : totals.totalBenchmarkHours > 0
                    ? Number(((r.estBenchmarkHours / totals.totalBenchmarkHours) * 100).toFixed(1))
                    : 0;
                return (
                  <div key={r.code}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 3 }}>
                      <span style={{ fontWeight: 750, color: P.obsidian }}>
                        {r.name} {r.isHighLabor ? '★' : ''}
                      </span>
                      <span style={{ fontWeight: 800, color: '#334155' }}>
                        {metricVal.toFixed(1)} hrs <span style={{ color: P.muted, fontSize: 10.5 }}>({share}%)</span>
                      </span>
                    </div>
                    <div style={{ height: 9, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: r.color, borderRadius: 99 }} />
                    </div>
                  </div>
                );
              })}
          </div>
        </section>

        {/* Right: Interactive Manpower & Resource Planning Simulator */}
        <section style={{ background: '#ffffff', border: `1px solid ${P.border}`, borderRadius: 14, padding: 18, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: P.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>
              FORWARD WORKFORCE PLANNING SIMULATOR
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: P.obsidian }}>
              RESOURCES NEEDED FOR MONTHLY TARGET
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.8fr 0.8fr', gap: 8, marginBottom: 12, padding: 10, background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
            <label style={{ display: 'grid', gap: 3, fontSize: 10.5, fontWeight: 750, color: '#334155' }}>
              Target Wedges / Month
              <input
                type="number"
                step="5000"
                min="10000"
                value={targetWedges}
                onChange={(e) => setTargetWedges(Math.max(1000, Number(e.target.value) || 0))}
                style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontWeight: 850, color: P.navy, fontSize: 12.5 }}
              />
            </label>
            <label style={{ display: 'grid', gap: 3, fontSize: 10.5, fontWeight: 750, color: '#334155' }}>
              Work Days
              <input
                type="number"
                min="1"
                max="31"
                value={planDays}
                onChange={(e) => setPlanDays(Math.max(1, Number(e.target.value) || 26))}
                style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontWeight: 800, fontSize: 12.5 }}
              />
            </label>
            <label style={{ display: 'grid', gap: 3, fontSize: 10.5, fontWeight: 750, color: '#334155' }}>
              Hrs / Shift
              <input
                type="number"
                min="4"
                max="12"
                value={planHoursPerDay}
                onChange={(e) => setPlanHoursPerDay(Math.max(4, Number(e.target.value) || 8))}
                style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontWeight: 800, fontSize: 12.5 }}
              />
            </label>
          </div>

          <div style={{ display: 'grid', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
            {resourcePlan.map((rp) => (
              <div
                key={rp.code}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '7px 10px',
                  borderRadius: 8,
                  background: rp.isHighLabor ? '#fffbeb' : '#f8fafc',
                  border: rp.isHighLabor ? '1px solid #fcd34d' : '1px solid #e2e8f0',
                  fontSize: 11.5,
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, color: P.obsidian }}>{rp.shortName}</div>
                  <div style={{ fontSize: 10, color: P.muted }}>
                    Target: {fmtInt(rp.targetQty)} {rp.outputUnit} @ {rp.effectiveRate}/hr
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 900, color: rp.isHighLabor ? P.goldDark : P.navy }}>
                    {rp.requiredOperators.toFixed(1)} operators
                  </div>
                  <div style={{ fontSize: 10, color: P.muted }}>{rp.requiredHours.toFixed(0)} hrs required</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 9, background: P.obsidian, color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
            <span style={{ fontWeight: 750 }}>Total Planned Workforce ({fmtInt(targetWedges)} pcs)</span>
            <span style={{ fontWeight: 900, color: '#f3e5c0' }}>
              {Math.ceil(totalPlannedOperators)} Operators · {totalPlannedHours.toFixed(0)} hrs
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
