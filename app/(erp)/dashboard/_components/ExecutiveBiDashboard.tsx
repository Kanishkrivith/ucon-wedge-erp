'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import ProcessLaborView from '../../process-labor/_components/ProcessLaborView';

// Luxury Executive Boardroom Palette
const PALETTE = {
  obsidian: '#071426',
  navy: '#0f2747',
  navyMid: '#183a66',
  gold: '#c89b3c',
  goldLight: '#f3e5c0',
  goldDark: '#9a7221',
  emerald: '#059669',
  emeraldSoft: '#ecfdf5',
  teal: '#0d9488',
  sapphire: '#2563eb',
  indigo: '#4f46e5',
  amber: '#d97706',
  ruby: '#dc2626',
  rubySoft: '#fef2f2',
  pearl: '#f4f6f9',
  card: '#ffffff',
  border: '#e2e8f0',
  ink: '#0f172a',
  muted: '#64748b',
};

const CHART_COLORS = ['#0f2747', '#059669', '#c89b3c', '#2563eb', '#6366f1', '#0d9488', '#d97706', '#64748b'];

function fmtInt(v: number): string {
  return Math.round(v || 0).toLocaleString('en-IN');
}

function fmtINRCompact(v: number): string {
  const n = Number(v || 0);
  if (Math.abs(n) >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`;
  if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(2)} L`;
  if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(1)} K`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

function fmtINRFull(v: number): string {
  return `₹${Math.round(v || 0).toLocaleString('en-IN')}`;
}

// Smooth SVG Area Sparkline for Luxury KPI Cards
function Sparkline({
  values,
  stroke,
  fillId,
}: {
  values: number[];
  stroke: string;
  fillId: string;
}) {
  const pts = values.length >= 2 ? values : [0, values[0] || 1, values[0] || 1];
  const max = Math.max(...pts, 1);
  const min = Math.min(...pts, 0);
  const range = max - min || 1;
  const W = 220;
  const H = 42;
  const step = W / (pts.length - 1);

  const coords = pts.map((v, i) => ({
    x: Number((i * step).toFixed(1)),
    y: Number((H - 5 - ((v - min) / range) * (H - 12)).toFixed(1)),
  }));

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const areaPath = `${linePath} L ${W} ${H} L 0 ${H} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 38, display: 'block', marginTop: 8 }} preserveAspectRatio="none">
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${fillId})`} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r="3" fill={stroke} />
    </svg>
  );
}

// Crisp Interactive SVG Donut Chart with Center Callout
function LuxuryDonut({
  slices,
  centerValue,
  centerLabel,
  size = 152,
}: {
  slices: Array<{ label: string; value: number; color: string; formatted: string }>;
  centerValue: string;
  centerLabel: string;
  size?: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = 54;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg viewBox="0 0 140 140" style={{ width: size, height: size, transform: 'rotate(-90deg)' }}>
          <circle cx="70" cy="70" r={r} fill="none" stroke="#f1f5f9" strokeWidth="20" />
          {total > 0 &&
            slices.map((s, idx) => {
              const frac = Math.max(0, s.value) / total;
              const dash = frac * circ;
              const currentOffset = offset;
              offset += dash;
              const isHov = hovered === idx;
              return (
                <circle
                  key={s.label}
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={isHov ? 23 : 19}
                  strokeDasharray={`${Math.max(0, dash - 1.2)} ${circ}`}
                  strokeDashoffset={-currentOffset}
                  style={{ transition: 'stroke-width 0.16s ease', cursor: 'pointer' }}
                  onMouseEnter={() => setHovered(idx)}
                  onMouseLeave={() => setHovered(null)}
                />
              );
            })}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            pointerEvents: 'none',
            padding: 16,
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 900, color: PALETTE.obsidian, lineHeight: 1.15 }}>
            {hovered !== null && slices[hovered] ? slices[hovered].formatted : centerValue}
          </div>
          <div style={{ fontSize: 9.5, fontWeight: 700, color: PALETTE.muted, marginTop: 2, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
            {hovered !== null && slices[hovered] ? slices[hovered].label.slice(0, 18) : centerLabel}
          </div>
        </div>
      </div>

      {/* Crisp Legend */}
      <div style={{ width: '100%', display: 'grid', gap: 5 }}>
        {slices.map((s, idx) => {
          const pct = total > 0 ? ((s.value / total) * 100).toFixed(1) : '0.0';
          return (
            <div
              key={s.label}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 11.5,
                padding: '3px 6px',
                borderRadius: 6,
                background: hovered === idx ? '#f8fafc' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <span style={{ width: 9, height: 9, borderRadius: 3, background: s.color, flexShrink: 0 }} />
                <span style={{ color: '#334155', fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.label}
                </span>
              </span>
              <span style={{ fontWeight: 800, color: PALETTE.obsidian, whiteSpace: 'nowrap', marginLeft: 8 }}>
                {s.formatted} <span style={{ color: PALETTE.muted, fontWeight: 650, fontSize: 10.5 }}>({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Monthly Production Bar + Benchmark Line Combo Chart
function ProductionComboChart({
  data,
}: {
  data: Array<{ label: string; short: string; value: number; target: number }>;
}) {
  const [hov, setHov] = useState<number | null>(null);
  const rows = data.slice(-10);
  if (rows.length === 0) {
    return <div style={{ padding: 36, textAlign: 'center', color: PALETTE.muted, fontSize: 12 }}>No monthly production records in selected filter.</div>;
  }

  const maxVal = Math.max(...rows.map((r) => Math.max(r.value, r.target)), 1000);
  const W = 460;
  const H = 205;
  const padL = 42;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / rows.length;
  const barW = Math.min(28, Math.max(12, slotW * 0.56));

  const yOf = (v: number) => padT + plotH - (v / maxVal) * plotH;
  const targetPath = rows
    .map((r, i) => {
      const cx = padL + i * slotW + slotW / 2;
      return `${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${yOf(r.target).toFixed(1)}`;
    })
    .join(' ');

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={{ display: 'flex', gap: 14, fontSize: 10.5, fontWeight: 700, color: PALETTE.muted }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: PALETTE.navy }} /> Wedges Produced
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 14, height: 2, borderTop: `2px dashed ${PALETTE.gold}` }} /> Avg / Target
          </span>
        </div>
        {hov !== null && rows[hov] && (
          <span style={{ fontSize: 11, fontWeight: 800, color: PALETTE.navy, background: PALETTE.goldLight, padding: '2px 8px', borderRadius: 99 }}>
            {rows[hov].label}: {fmtInt(rows[hov].value)} pcs
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 215, display: 'block' }}>
        <defs>
          <linearGradient id="execBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" />
            <stop offset="100%" stopColor="#0f2747" />
          </linearGradient>
          <linearGradient id="execBarPeak" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c89b3c" />
            <stop offset="100%" stopColor="#0f2747" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padT + plotH * (1 - frac);
          const lbl = Math.round(maxVal * frac);
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeDasharray={frac === 0 ? undefined : '3 3'} />
              <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="#64748b" fontWeight="650">
                {lbl >= 1000 ? `${(lbl / 1000).toFixed(0)}K` : lbl}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {rows.map((r, i) => {
          const cx = padL + i * slotW + slotW / 2;
          const x = cx - barW / 2;
          const y = yOf(r.value);
          const h = Math.max(2, padT + plotH - y);
          const isPeak = r.value === Math.max(...rows.map((x) => x.value));
          return (
            <g key={r.label} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)} style={{ cursor: 'pointer' }}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx="4"
                fill={isPeak ? 'url(#execBarPeak)' : 'url(#execBarGrad)'}
                opacity={hov === null || hov === i ? 1 : 0.55}
              />
              {r.value > 0 && (
                <text x={cx} y={y - 4} textAnchor="middle" fontSize="8.5" fontWeight="800" fill={isPeak ? PALETTE.goldDark : PALETTE.navy}>
                  {r.value >= 1000 ? `${(r.value / 1000).toFixed(1)}K` : r.value}
                </text>
              )}
              <text x={cx} y={H - 12} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#475569">
                {r.short}
              </text>
            </g>
          );
        })}

        {/* Target / Moving Average Dashed Line */}
        <path d={targetPath} fill="none" stroke={PALETTE.gold} strokeWidth="2.2" strokeDasharray="5 4" />
        {rows.map((r, i) => {
          const cx = padL + i * slotW + slotW / 2;
          return <circle key={`t-${i}`} cx={cx} cy={yOf(r.target)} r="2.8" fill="#ffffff" stroke={PALETTE.goldDark} strokeWidth="1.6" />;
        })}
      </svg>
    </div>
  );
}

// Smooth Unit Cost Trend Line Chart
function UnitCostTrendChart({
  data,
}: {
  data: Array<{ label: string; short: string; unitCost: number; yieldPct: number }>;
}) {
  const rows = data.filter((d) => d.unitCost > 0).slice(-8);
  if (rows.length < 2) {
    return <div style={{ padding: 36, textAlign: 'center', color: PALETTE.muted, fontSize: 12 }}>Select a wider Financial Year window to view multi-month unit cost trend.</div>;
  }

  const maxV = Math.max(...rows.map((r) => r.unitCost), 10) * 1.15;
  const W = 440;
  const H = 190;
  const padL = 42;
  const padR = 18;
  const padT = 22;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const step = plotW / Math.max(rows.length - 1, 1);

  const pts = rows.map((r, i) => ({
    ...r,
    x: padL + i * step,
    y: padT + plotH - (r.unitCost / maxV) * plotH,
  }));

  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = `${path} L ${pts[pts.length - 1].x.toFixed(1)} ${padT + plotH} L ${pts[0].x.toFixed(1)} ${padT + plotH} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 196, display: 'block' }}>
      <defs>
        <linearGradient id="unitCostGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0d9488" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0d9488" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0, 0.33, 0.66, 1].map((f) => {
        const y = padT + plotH * (1 - f);
        return (
          <g key={f}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeDasharray={f === 0 ? undefined : '3 3'} />
            <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="#64748b" fontWeight="650">
              ₹{Math.round(maxV * f)}
            </text>
          </g>
        );
      })}
      <path d={area} fill="url(#unitCostGrad)" />
      <path d={path} fill="none" stroke="#0d9488" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="4.2" fill="#ffffff" stroke="#0f2747" strokeWidth="2.2" />
          <text x={p.x} y={p.y - 8} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#0f2747">
            ₹{p.unitCost.toFixed(0)}
          </text>
          <text x={p.x} y={H - 10} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#475569">
            {p.short}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function ExecutiveBiDashboard({
  onSwitchToOps,
  showOpsToggle = false,
}: {
  onSwitchToOps?: () => void;
  showOpsToggle?: boolean;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activePage, setActivePage] = useState<1 | 2 | 3>(1);

  // Interactive BI Slicers (Left Rail)
  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [shiftFilter, setShiftFilter] = useState<'ALL' | 'DAY' | 'NIGHT'>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');

  const fetchData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/executive-dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to load manufacturing intelligence');
      setData(json);
    } catch (err: any) {
      setError(err.message || 'Error loading metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const allMonths: any[] = data?.months || [];
  const availableFYs = useMemo(() => {
    const set = new Set<string>(['FY 2023-24', 'FY 2024-25', 'FY 2025-26', 'FY 2026-27']);
    allMonths.forEach((m) => set.add(m.fy));
    return Array.from(set).sort().reverse();
  }, [allMonths]);

  // Apply Slicers to Monthly Series
  const filteredMonths = useMemo(() => {
    return allMonths.filter((m) => {
      if (fyFilter !== 'ALL' && m.fy !== fyFilter) return false;
      if (monthFilter !== 'ALL' && m.monthShort !== monthFilter) return false;
      return true;
    });
  }, [allMonths, fyFilter, monthFilter]);

  // Core Aggregated KPIs reacting instantaneously to EVERY slicer
  const kpis = useMemo(() => {
    let produced = 0;
    let rejections = 0;
    let steelMT = 0;
    let rodsCutQty = 0;
    let steelSpend = 0;
    let cuttingSpend = 0;
    let cncSpend = 0;
    let htSpend = 0;
    let springSpend = 0;
    let sawRegrindSpend = 0;
    let tapRegrindSpend = 0;
    let packingSpend = 0;
    let toolsSpend = 0;
    let overheads = 0;
    let storeSent = 0;
    let tappingTotal = 0;
    let slittingTotal = 0;
    let springTotal = 0;
    let inHouseCnc = 0;
    let cncInward = 0;
    let htInward = 0;
    let shifts = 0;
    let loggedDays = 0;
    let regrindSlit = 0;
    let regrindTaps = 0;
    let cncRej = 0;
    let tapRej = 0;
    let slitRej = 0;

    const processLaborTotals: Record<string, { operators: number; hours: number; costInr: number }> = {};
    const partnerTotals: Record<string, number> = {};
    const machineTotals = {
      cnc: { day: 0, night: 0, rej: 0 },
      tap1: { day: 0, night: 0, rej: 0 },
      tap2: { day: 0, night: 0, rej: 0 },
      tap3: { day: 0, night: 0, rej: 0 },
      slit1: { day: 0, night: 0, rej: 0 },
      slit2: { day: 0, night: 0, rej: 0 },
      slit3: { day: 0, night: 0, rej: 0 },
      spring: { day: 0, night: 0 },
    };

    for (const m of filteredMonths) {
      // Unit filter applies directly to wedge production when a specific CNC unit is chosen
      const monthUnitPcs =
        unitFilter === 'ALL'
          ? m.productionCompletedPcs
          : Number(m.cncByPartner?.[unitFilter] || 0);

      produced += monthUnitPcs;
      rejections += m.rejectionsPcs || 0;
      cncRej += m.cncRej || 0;
      tapRej += m.tapRej || 0;
      slitRej += m.slitRej || 0;
      steelMT += m.steelMT || 0;
      rodsCutQty += m.rodsCutQty || 0;
      steelSpend += m.steelSpend || 0;
      cuttingSpend += m.cuttingSpend || 0;
      cncSpend += m.cncSpend || 0;
      htSpend += m.htSpend || 0;
      springSpend += m.springSpend || 0;
      sawRegrindSpend += m.sawRegrindSpend || 0;
      tapRegrindSpend += m.tapRegrindSpend || 0;
      packingSpend += m.packingSpend || 0;
      toolsSpend += m.toolsSpend || 0;
      overheads += m.fixedOverheads || 0;
      storeSent += m.storeDispatchedPcs || 0;
      tappingTotal += m.tappingPcs || 0;
      slittingTotal += m.slittingPcs || 0;
      springTotal += m.springPcs || 0;
      inHouseCnc += m.inHouseCncPcs || 0;
      cncInward += m.cncInwardPcs || 0;
      htInward += m.htInwardPcs || 0;
      shifts += m.shiftsLogged || 0;
      loggedDays += m.loggedDays || 0;
      regrindSlit += m.regrindSlit || 0;
      regrindTaps += m.regrindTaps || 0;

      for (const [pCode, pl] of Object.entries(m.processLabor || {}) as Array<[string, any]>) {
        const cur = processLaborTotals[pCode] || { operators: 0, hours: 0, costInr: 0 };
        cur.operators = Math.max(cur.operators, Number(pl?.operators || 0));
        cur.hours += Number(pl?.hours || 0);
        cur.costInr += Number(pl?.costInr || 0);
        processLaborTotals[pCode] = cur;
      }

      for (const [partner, qty] of Object.entries(m.cncByPartner || {})) {
        partnerTotals[partner] = (partnerTotals[partner] || 0) + Number(qty || 0);
      }

      if (m.machines) {
        for (const k of ['cnc', 'tap1', 'tap2', 'tap3', 'slit1', 'slit2', 'slit3'] as const) {
          machineTotals[k].day += m.machines[k]?.day || 0;
          machineTotals[k].night += m.machines[k]?.night || 0;
          machineTotals[k].rej += m.machines[k]?.rej || 0;
        }
        machineTotals.spring.day += m.machines.spring?.day || 0;
        machineTotals.spring.night += m.machines.spring?.night || 0;
      }
    }

    const totalAllOpex =
      steelSpend +
      cuttingSpend +
      cncSpend +
      htSpend +
      springSpend +
      sawRegrindSpend +
      tapRegrindSpend +
      packingSpend +
      toolsSpend +
      overheads;

    // Apply Process Stage slicer to focused operating cost if user selects a specific separated process
    let operatingCost = totalAllOpex;
    if (stageFilter === 'RAW_STEEL') operatingCost = steelSpend;
    else if (stageFilter === 'ROD_CUTTING') operatingCost = cuttingSpend;
    else if (stageFilter === 'CNC_TURNING') operatingCost = cncSpend;
    else if (stageFilter === 'HEAT_TREATMENT') operatingCost = htSpend;
    else if (stageFilter === 'SPRING') operatingCost = springSpend + (processLaborTotals['SPRING_ASSEMBLY']?.costInr || 0);
    else if (stageFilter === 'SAW_REGRIND') operatingCost = sawRegrindSpend + (processLaborTotals['SAW_BLADE_REGRINDING']?.costInr || 0);
    else if (stageFilter === 'TAP_REGRIND') operatingCost = tapRegrindSpend + (processLaborTotals['TAPPING_REGRINDING']?.costInr || 0);
    else if (stageFilter === 'TOOLS_PACKING') operatingCost = toolsSpend + packingSpend;

    const unitCost = produced > 0 ? operatingCost / produced : 0;
    const yieldPct = produced + rejections > 0 ? (produced / (produced + rejections)) * 100 : 100;
    const dispatchPct = produced > 0 ? Math.min(100, (storeSent / produced) * 100) : 0;

    // MoM trend calculation (latest active month vs previous active month)
    const activeProdMonths = filteredMonths.filter((m) => m.productionCompletedPcs > 0);
    const lastM = activeProdMonths[activeProdMonths.length - 1];
    const prevM = activeProdMonths[activeProdMonths.length - 2];
    const prodDeltaPct =
      lastM && prevM && prevM.productionCompletedPcs > 0
        ? ((lastM.productionCompletedPcs - prevM.productionCompletedPcs) / prevM.productionCompletedPcs) * 100
        : null;
    const costDeltaPct =
      lastM && prevM && prevM.totalOpex > 0
        ? ((lastM.totalOpex - prevM.totalOpex) / prevM.totalOpex) * 100
        : null;

    return {
      produced,
      rejections,
      cncRej,
      tapRej,
      slitRej,
      steelMT,
      rodsCutQty,
      steelSpend,
      cuttingSpend,
      cncSpend,
      htSpend,
      springSpend,
      sawRegrindSpend,
      tapRegrindSpend,
      packingSpend,
      toolsSpend,
      overheads,
      totalAllOpex,
      operatingCost,
      unitCost,
      yieldPct,
      storeSent,
      dispatchPct,
      tappingTotal,
      slittingTotal,
      springTotal,
      inHouseCnc,
      cncInward,
      htInward,
      shifts,
      loggedDays,
      regrindSlit,
      regrindTaps,
      processLaborTotals,
      partnerTotals,
      machineTotals,
      prodDeltaPct,
      costDeltaPct,
    };
  }, [filteredMonths, stageFilter, unitFilter]);

  // Top Vendors by Operating Spend (reacts to FY + Month slicers)
  const topVendors = useMemo(() => {
    const rows: any[] = data?.vendorSpendRows || [];
    const map = new Map<string, { name: string; type: string; spend: number; docs: number }>();
    for (const r of rows) {
      if (fyFilter !== 'ALL' && r.fy !== fyFilter) continue;
      if (monthFilter !== 'ALL' && r.month) {
        const idx = parseInt(r.month.split('-')[1], 10) - 1;
        const mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        if (mNames[idx] !== monthFilter) continue;
      }
      const cur = map.get(r.vendorName) || { name: r.vendorName, type: r.vendorType, spend: 0, docs: 0 };
      cur.spend += Number(r.spendBase || 0);
      cur.docs += Number(r.docCount || 0);
      map.set(r.vendorName, cur);
    }
    return Array.from(map.values())
      .filter((v) => v.spend > 0)
      .sort((a, b) => b.spend - a.spend)
      .slice(0, 6);
  }, [data, fyFilter, monthFilter]);

  // Machine output bars reacting to Day / Night / All Shift slicer
  const machineBars = useMemo(() => {
    const m = kpis.machineTotals;
    const pick = (x: { day: number; night: number }) =>
      shiftFilter === 'DAY' ? x.day : shiftFilter === 'NIGHT' ? x.night : x.day + x.night;
    return [
      { name: 'Tapping #2 (ReForm)', qty: pick(m.tap2), color: '#0f2747' },
      { name: 'Tapping #1 (ReForm)', qty: pick(m.tap1), color: '#183a66' },
      { name: 'Slitting #2 (Accurate)', qty: pick(m.slit2), color: '#059669' },
      { name: 'Slitting #3 (Accurate)', qty: pick(m.slit3), color: '#0d9488' },
      { name: 'Spring Assembly', qty: pick(m.spring), color: '#c89b3c' },
      { name: 'Slitting #1 (Accurate)', qty: pick(m.slit1), color: '#2563eb' },
      { name: 'CNC Lathe (ACE)', qty: pick(m.cnc), color: '#4f46e5' },
    ].sort((a, b) => b.qty - a.qty);
  }, [kpis.machineTotals, shiftFilter]);

  const costDonutSlices = useMemo(() => {
    return [
      { label: 'Raw Steel (20MnCr5)', value: kpis.steelSpend, color: '#0f2747', formatted: fmtINRCompact(kpis.steelSpend) },
      { label: '20MnCr5 Rod Cutting (CNC)', value: kpis.cuttingSpend, color: '#0284c7', formatted: fmtINRCompact(kpis.cuttingSpend) },
      { label: 'CNC Wedge Turning', value: kpis.cncSpend, color: '#059669', formatted: fmtINRCompact(kpis.cncSpend) },
      { label: 'Heat Treatment', value: kpis.htSpend, color: '#c89b3c', formatted: fmtINRCompact(kpis.htSpend) },
      { label: 'Spring', value: kpis.springSpend, color: '#d97706', formatted: fmtINRCompact(kpis.springSpend) },
      { label: 'Saw & Tap Regrinding', value: kpis.sawRegrindSpend + kpis.tapRegrindSpend, color: '#7c3aed', formatted: fmtINRCompact(kpis.sawRegrindSpend + kpis.tapRegrindSpend) },
      { label: 'Tools, Coolants & Packing', value: kpis.toolsSpend + kpis.packingSpend, color: '#2563eb', formatted: fmtINRCompact(kpis.toolsSpend + kpis.packingSpend) },
      { label: 'Labor, Rent & Power', value: kpis.overheads, color: '#6366f1', formatted: fmtINRCompact(kpis.overheads) },
    ].filter((s) => s.value > 0);
  }, [kpis]);

  const partnerDonutSlices = useMemo(() => {
    return Object.entries(kpis.partnerTotals)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, val], i) => ({
        label: name,
        value: val,
        color: CHART_COLORS[i % CHART_COLORS.length],
        formatted: `${fmtInt(val)} pcs`,
      }));
  }, [kpis.partnerTotals]);

  const prodSeries = useMemo(() => {
    const active = filteredMonths.filter((m) => m.productionCompletedPcs > 0 || m.totalOpex > 0);
    const avg = active.length > 0 ? active.reduce((s, x) => s + x.productionCompletedPcs, 0) / active.length : 50000;
    return active.map((m) => ({
      label: m.label,
      short: `${m.monthShort} '${m.month.slice(2, 4)}`,
      value: unitFilter === 'ALL' ? m.productionCompletedPcs : Number(m.cncByPartner?.[unitFilter] || 0),
      target: Math.round(Math.max(avg * 1.1, 45000)),
      unitCost: m.unitCost,
      yieldPct: m.qualityYieldPct,
    }));
  }, [filteredMonths, unitFilter]);

  const hasFilters = fyFilter !== 'ALL' || monthFilter !== 'ALL' || stageFilter !== 'ALL' || shiftFilter !== 'ALL' || unitFilter !== 'ALL';
  const resetFilters = () => {
    setFyFilter('ALL');
    setMonthFilter('ALL');
    setStageFilter('ALL');
    setShiftFilter('ALL');
    setUnitFilter('ALL');
  };

  const stock = data?.stockSnapshot;
  const capex = data?.capexSummary;
  const docHealth = data?.documentHealth;
  const wip = stock?.inHouseWipPipeline;
  const rawSteel = stock?.rawSteelSummary;

  const MONTHS_FY_ORDER = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
  const UNITS = ['UCON In-House', 'Sri Murugan', 'Everbright', 'Tooker Ind.', 'MSN Engg.', 'Prema Engg.'];

  return (
    <div style={{ background: PALETTE.pearl, minHeight: 'calc(100vh - 72px)', padding: '18px 22px 48px' }}>
      <div style={{ maxWidth: 1620, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* TOP LUXURY OBSIDIAN-GOLD COMMAND HEADER */}
        <header
          style={{
            background: `linear-gradient(135deg, ${PALETTE.obsidian} 0%, ${PALETTE.navy} 55%, ${PALETTE.navyMid} 100%)`,
            borderRadius: 16,
            padding: '18px 24px',
            border: '1px solid rgba(200, 155, 60, 0.35)',
            boxShadow: '0 14px 36px rgba(7, 20, 38, 0.22)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
            color: '#ffffff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 12,
                background: 'linear-gradient(145deg, #d8b15a 0%, #9a7221 100%)',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 900,
                fontSize: 16,
                color: PALETTE.obsidian,
                letterSpacing: '0.5px',
                boxShadow: '0 4px 14px rgba(200, 155, 60, 0.4)',
                flexShrink: 0,
              }}
            >
              UW
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '1.6px', color: '#e5c67a', textTransform: 'uppercase' }}>
                UCON WEDGE MANUFACTURING · PLANT INTELLIGENCE SUITE
              </div>
              <h1 style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 850, letterSpacing: '-0.4px', color: '#ffffff' }}>
                MANUFACTURING COMMAND CENTER
              </h1>
            </div>
          </div>

          {/* 3-PAGE EXECUTIVE VIEW SWITCHER */}
          <div
            style={{
              display: 'inline-flex',
              background: 'rgba(255, 255, 255, 0.08)',
              padding: 4,
              borderRadius: 11,
              border: '1px solid rgba(200, 155, 60, 0.28)',
              gap: 4,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={() => setActivePage(1)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: 'none',
                fontSize: 11.5,
                fontWeight: 800,
                cursor: 'pointer',
                background: activePage === 1 ? 'linear-gradient(135deg, #d8b15a, #b68a2e)' : 'transparent',
                color: activePage === 1 ? PALETTE.obsidian : '#cbd5e1',
                transition: 'all 0.15s ease',
              }}
            >
              01 · Production &amp; Cost
            </button>
            <button
              type="button"
              onClick={() => setActivePage(2)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: 'none',
                fontSize: 11.5,
                fontWeight: 800,
                cursor: 'pointer',
                background: activePage === 2 ? 'linear-gradient(135deg, #d8b15a, #b68a2e)' : 'transparent',
                color: activePage === 2 ? PALETTE.obsidian : '#cbd5e1',
                transition: 'all 0.15s ease',
              }}
            >
              02 · Stock WIP &amp; CapEx
            </button>
            <button
              type="button"
              onClick={() => setActivePage(3)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: 'none',
                fontSize: 11.5,
                fontWeight: 800,
                cursor: 'pointer',
                background: activePage === 3 ? 'linear-gradient(135deg, #d8b15a, #b68a2e)' : 'transparent',
                color: activePage === 3 ? PALETTE.obsidian : '#cbd5e1',
                transition: 'all 0.15s ease',
              }}
            >
              03 · Process Labor &amp; Hours
            </button>
          </div>

          {/* Right Live Refresh & Optional Ops Switch */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ textAlign: 'right', fontSize: 10.5, color: '#cbd5e1', lineHeight: 1.3 }}>
              <div style={{ color: '#86efac', fontWeight: 750 }}>● Live PostgreSQL Sync</div>
              <div>
                {data?.generatedAt
                  ? new Date(data.generatedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                  : 'Syncing…'}
              </div>
            </div>
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              style={{
                background: 'rgba(255,255,255,0.1)',
                color: '#ffffff',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: 9,
                padding: '8px 12px',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ↻ {loading ? 'Syncing' : 'Refresh'}
            </button>
            {showOpsToggle && onSwitchToOps && (
              <button
                type="button"
                onClick={onSwitchToOps}
                style={{
                  background: 'transparent',
                  color: '#e5c67a',
                  border: '1px solid rgba(200, 155, 60, 0.45)',
                  borderRadius: 9,
                  padding: '8px 12px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Classic View
              </button>
            )}
          </div>
        </header>

        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '12px 16px', borderRadius: 10, fontSize: 13, fontWeight: 650 }}>
            {error}
          </div>
        )}

        {/* MAIN BI WORKSPACE: LEFT INTERACTIVE SLICER RAIL + RIGHT EXECUTIVE CANVAS */}
        <div className="exec-bi-layout">
          {/* LEFT INTERACTIVE BI SLICER RAIL */}
          <aside
            className="exec-bi-slicers"
            style={{
              background: PALETTE.card,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: 14,
              boxShadow: '0 8px 24px rgba(7, 20, 38, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: 8 }}>
              <span style={{ fontSize: 10.5, fontWeight: 850, letterSpacing: '1px', color: PALETTE.navy, textTransform: 'uppercase' }}>
                BI Slicers
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  style={{ border: 'none', background: '#fef3c7', color: PALETTE.goldDark, fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 99, cursor: 'pointer' }}
                >
                  Reset
                </button>
              )}
            </div>

            {/* Slicer 1: Financial Year */}
            <div>
              <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.muted, textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6 }}>
                Financial Year
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {['ALL', ...availableFYs].map((fy) => {
                  const active = fyFilter === fy;
                  return (
                    <button
                      key={fy}
                      type="button"
                      onClick={() => setFyFilter(fy)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 10px',
                        borderRadius: 7,
                        border: active ? `1px solid ${PALETTE.navy}` : '1px solid #e2e8f0',
                        background: active ? PALETTE.navy : '#f8fafc',
                        color: active ? '#ffffff' : '#334155',
                        fontSize: 11.5,
                        fontWeight: active ? 800 : 650,
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span>{fy === 'ALL' ? 'All Years' : fy}</span>
                      {active && <span style={{ width: 6, height: 6, borderRadius: 99, background: PALETTE.gold }} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slicer 2: Month (Compact 3-col grid) */}
            <div>
              <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.muted, textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6 }}>
                Month
              </div>
              <button
                type="button"
                onClick={() => setMonthFilter('ALL')}
                style={{
                  width: '100%',
                  marginBottom: 4,
                  padding: '5px 8px',
                  borderRadius: 6,
                  border: monthFilter === 'ALL' ? `1px solid ${PALETTE.navy}` : '1px solid #e2e8f0',
                  background: monthFilter === 'ALL' ? PALETTE.navy : '#f8fafc',
                  color: monthFilter === 'ALL' ? '#ffffff' : '#334155',
                  fontSize: 11,
                  fontWeight: 750,
                  cursor: 'pointer',
                }}
              >
                All Months
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                {MONTHS_FY_ORDER.map((m) => {
                  const active = monthFilter === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMonthFilter(active ? 'ALL' : m)}
                      style={{
                        padding: '5px 4px',
                        borderRadius: 6,
                        border: active ? `1px solid ${PALETTE.goldDark}` : '1px solid #e2e8f0',
                        background: active ? PALETTE.goldLight : '#ffffff',
                        color: active ? PALETTE.obsidian : '#475569',
                        fontSize: 10.5,
                        fontWeight: active ? 850 : 650,
                        cursor: 'pointer',
                      }}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slicer 3: Process Stage (Separated Granular Operations) */}
            <div>
              <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.muted, textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6 }}>
                Process Cost Focus
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {[
                  ['ALL', 'All Processes'],
                  ['RAW_STEEL', 'Raw Steel (20MnCr5)'],
                  ['ROD_CUTTING', '20MnCr5 Rod Cutting'],
                  ['CNC_TURNING', 'CNC Wedge Turning'],
                  ['SPRING', 'Spring Assembly'],
                  ['SAW_REGRIND', 'Saw Blade Regrinding'],
                  ['TAP_REGRIND', 'Tapping Regrinding'],
                  ['HEAT_TREATMENT', 'Heat Treatment'],
                  ['TOOLS_PACKING', 'Tools & Packing'],
                ].map(([code, lbl]) => {
                  const active = stageFilter === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setStageFilter(code)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 9px',
                        borderRadius: 7,
                        border: active ? `1px solid ${PALETTE.emerald}` : '1px solid #e2e8f0',
                        background: active ? PALETTE.emerald : '#f8fafc',
                        color: active ? '#ffffff' : '#334155',
                        fontSize: 11,
                        fontWeight: active ? 800 : 650,
                        cursor: 'pointer',
                      }}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slicer 4: Shift */}
            <div>
              <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.muted, textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6 }}>
                Shopfloor Shift
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                {(['ALL', 'DAY', 'NIGHT'] as const).map((sh) => {
                  const active = shiftFilter === sh;
                  return (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => setShiftFilter(sh)}
                      style={{
                        padding: '5px 4px',
                        borderRadius: 6,
                        border: active ? `1px solid ${PALETTE.navy}` : '1px solid #e2e8f0',
                        background: active ? PALETTE.navy : '#f8fafc',
                        color: active ? '#ffffff' : '#475569',
                        fontSize: 10.5,
                        fontWeight: 750,
                        cursor: 'pointer',
                      }}
                    >
                      {sh === 'ALL' ? 'All' : sh === 'DAY' ? 'Day' : 'Night'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slicer 5: CNC Production Unit */}
            <div>
              <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.muted, textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6 }}>
                Production Unit
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {['ALL', ...UNITS].map((u) => {
                  const active = unitFilter === u;
                  return (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnitFilter(u)}
                      style={{
                        textAlign: 'left',
                        padding: '5px 9px',
                        borderRadius: 6,
                        border: active ? `1px solid ${PALETTE.navy}` : '1px solid #e2e8f0',
                        background: active ? '#eff6ff' : '#ffffff',
                        color: active ? PALETTE.navy : '#475569',
                        fontSize: 11,
                        fontWeight: active ? 800 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      {u === 'ALL' ? 'All Units (6)' : u}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* RIGHT EXECUTIVE DASHBOARD CANVAS */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>

            {loading && !data ? (
              <div style={{ background: '#ffffff', borderRadius: 14, padding: 60, textAlign: 'center', color: PALETTE.muted, border: `1px solid ${PALETTE.border}` }}>
                Loading live manufacturing intelligence from PostgreSQL…
              </div>
            ) : activePage === 1 ? (
              /* ===================== PAGE 1: PRODUCTION, COST & QUALITY ===================== */
              <>
                {/* ROW 1: 6 LUXURY KPI CARDS WITH LIVE SVG SPARKLINES */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(235px, 1fr))', gap: 14 }}>
                  {/* Card 1: Quantity Produced */}
                  <div style={{ background: PALETTE.card, borderRadius: 14, padding: '16px 18px 12px', border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', borderTop: `3px solid ${PALETTE.emerald}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: PALETTE.muted, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                        Wedges Produced
                      </span>
                      <span style={{ width: 30, height: 30, borderRadius: 8, background: '#ecfdf5', color: PALETTE.emerald, display: 'grid', placeItems: 'center', fontSize: 15, fontWeight: 900 }}>
                        ⚙
                      </span>
                    </div>
                    <div style={{ fontSize: 27, fontWeight: 900, color: PALETTE.obsidian, marginTop: 6, letterSpacing: '-0.6px' }}>
                      {fmtInt(kpis.produced)} <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>pcs</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.emerald, marginTop: 3 }}>
                      {kpis.prodDeltaPct !== null
                        ? `${kpis.prodDeltaPct >= 0 ? '▲' : '▼'} ${Math.abs(kpis.prodDeltaPct).toFixed(1)}% vs prior month`
                        : `${filteredMonths.filter((m) => m.productionCompletedPcs > 0).length} active production months`}
                    </div>
                    <Sparkline values={filteredMonths.map((m) => m.productionCompletedPcs)} stroke={PALETTE.emerald} fillId="spProd" />
                  </div>

                  {/* Card 2: Quality & Rejections */}
                  <div style={{ background: PALETTE.card, borderRadius: 14, padding: '16px 18px 12px', border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', borderTop: `3px solid ${PALETTE.ruby}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: PALETTE.muted, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                        Rejections &amp; Quality
                      </span>
                      <span style={{ width: 30, height: 30, borderRadius: 8, background: '#fef2f2', color: PALETTE.ruby, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 900 }}>
                        ✓
                      </span>
                    </div>
                    <div style={{ fontSize: 27, fontWeight: 900, color: PALETTE.obsidian, marginTop: 6, letterSpacing: '-0.6px' }}>
                      {fmtInt(kpis.rejections)} <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>pcs</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.emerald, marginTop: 3 }}>
                      First-Pass Yield: <b>{kpis.yieldPct.toFixed(2)}%</b> · Logged Shifts: {kpis.shifts || 0}
                    </div>
                    <Sparkline
                      values={(data?.dailyLog || []).slice(-14).map((d: any) => Number(d.total_rej || 0))}
                      stroke={PALETTE.ruby}
                      fillId="spRej"
                    />
                  </div>

                  {/* Card 3: Raw Steel Invested */}
                  <div style={{ background: PALETTE.card, borderRadius: 14, padding: '16px 18px 12px', border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', borderTop: `3px solid ${PALETTE.gold}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: PALETTE.muted, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                        Raw Steel (20MnCr5)
                      </span>
                      <span style={{ width: 30, height: 30, borderRadius: 8, background: '#fef9e7', color: PALETTE.goldDark, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 900 }}>
                        ▮
                      </span>
                    </div>
                    <div style={{ fontSize: 27, fontWeight: 900, color: PALETTE.obsidian, marginTop: 6, letterSpacing: '-0.6px' }}>
                      {kpis.steelMT.toFixed(2)} <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>MT</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.goldDark, marginTop: 3 }}>
                      Est. Yield: {fmtInt(kpis.steelMT * 6600)} pcs · Spend: {fmtINRCompact(kpis.steelSpend)}
                    </div>
                    <Sparkline values={filteredMonths.map((m) => m.steelMT)} stroke={PALETTE.gold} fillId="spSteel" />
                  </div>

                  {/* Card 4: Operating Production Cost */}
                  <div style={{ background: PALETTE.card, borderRadius: 14, padding: '16px 18px 12px', border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', borderTop: `3px solid ${PALETTE.sapphire}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: PALETTE.muted, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                        Operating Production Cost
                      </span>
                      <span style={{ width: 30, height: 30, borderRadius: 8, background: '#eff6ff', color: PALETTE.sapphire, display: 'grid', placeItems: 'center', fontSize: 15, fontWeight: 900 }}>
                        ₹
                      </span>
                    </div>
                    <div style={{ fontSize: 27, fontWeight: 900, color: PALETTE.obsidian, marginTop: 6, letterSpacing: '-0.6px' }}>
                      {fmtINRCompact(kpis.operatingCost)}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.sapphire, marginTop: 3 }}>
                      CAPEX ({fmtINRCompact(capex?.totalCost || 5836770)}) strictly excluded
                    </div>
                    <Sparkline values={filteredMonths.map((m) => m.totalOpex)} stroke={PALETTE.sapphire} fillId="spOpex" />
                  </div>

                  {/* Card 5: True Cost Per Wedge */}
                  <div style={{ background: PALETTE.card, borderRadius: 14, padding: '16px 18px 12px', border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', borderTop: `3px solid ${PALETTE.teal}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: PALETTE.muted, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                        Operating Cost / Wedge
                      </span>
                      <span style={{ width: 30, height: 30, borderRadius: 8, background: '#f0fdfa', color: PALETTE.teal, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 900 }}>
                        ⚖
                      </span>
                    </div>
                    <div style={{ fontSize: 27, fontWeight: 900, color: PALETTE.obsidian, marginTop: 6, letterSpacing: '-0.6px' }}>
                      {kpis.unitCost > 0 ? `₹${kpis.unitCost.toFixed(2)}` : '—'} <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>/ pc</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.teal, marginTop: 3 }}>
                      Direct Steel + CNC + HT + Tooling + Overheads
                    </div>
                    <Sparkline values={filteredMonths.filter((m) => m.unitCost > 0).map((m) => m.unitCost)} stroke={PALETTE.teal} fillId="spUnit" />
                  </div>

                  {/* Card 6: Store Dispatches & Ready to Site */}
                  <div style={{ background: PALETTE.card, borderRadius: 14, padding: '16px 18px 12px', border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', borderTop: `3px solid ${PALETTE.indigo}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: PALETTE.muted, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                        Store Dispatch &amp; Ready
                      </span>
                      <span style={{ width: 30, height: 30, borderRadius: 8, background: '#eef2ff', color: PALETTE.indigo, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 900 }}>
                        ↗
                      </span>
                    </div>
                    <div style={{ fontSize: 27, fontWeight: 900, color: PALETTE.obsidian, marginTop: 6, letterSpacing: '-0.6px' }}>
                      {fmtInt(kpis.storeSent)} <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>pcs</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.indigo, marginTop: 3 }}>
                      Ready to Site: <b>{fmtInt(wip?.readyToSite || 0)}</b> · HT Pending: {fmtInt(wip?.pendingAtHeatTreater || 0)}
                    </div>
                    <Sparkline values={filteredMonths.map((m) => m.storeDispatchedPcs)} stroke={PALETTE.indigo} fillId="spDisp" />
                  </div>
                </div>

                {/* ROW 2: PRODUCTION TREND COMBO + COST BREAKDOWN DONUT + CNC UNIT SHARE DONUT */}
                <div className="exec-bi-row3">
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>OUTPUT VELOCITY</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>PRODUCTION TREND (Wedges)</h2>
                      </div>
                      <span style={{ fontSize: 11, color: PALETTE.muted, fontWeight: 650 }}>{fyFilter === 'ALL' ? 'Recent Active Months' : fyFilter}</span>
                    </div>
                    <ProductionComboChart data={prodSeries} />
                  </section>

                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>OPEX STRUCTURE</div>
                      <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>COST BREAKDOWN</h2>
                    </div>
                    <LuxuryDonut
                      slices={costDonutSlices}
                      centerValue={fmtINRCompact(kpis.totalAllOpex)}
                      centerLabel="Total OPEX"
                    />
                  </section>

                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>CAPACITY SHARE</div>
                      <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>OUTPUT BY CNC UNIT</h2>
                    </div>
                    <LuxuryDonut
                      slices={partnerDonutSlices}
                      centerValue={fmtInt(Object.values(kpis.partnerTotals).reduce((a, b) => a + b, 0))}
                      centerLabel="CNC Wedges"
                    />
                  </section>
                </div>

                {/* ROW 3: MANUFACTURING PROCESS SUMMARY TABLE + UNIT COST TREND */}
                <div className="exec-bi-row2">
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', overflowX: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>END-TO-END OPERATIONS</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>MANUFACTURING PROCESS SUMMARY</h2>
                      </div>
                      <Link href="/management-report" style={{ fontSize: 11.5, fontWeight: 750, color: PALETTE.sapphire, textDecoration: 'none' }}>
                        Full FY Ledger →
                      </Link>
                    </div>

                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: PALETTE.obsidian, color: '#ffffff' }}>
                          <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 750, borderRadius: '7px 0 0 0' }}>Process Stage</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 750 }}>Volume</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 750 }}>Operating Spend</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 750, borderRadius: '0 7px 0 0' }}>Share / Health</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          {
                            stage: '1. Raw Steel (20MnCr5)',
                            vol: `${kpis.steelMT.toFixed(2)} MT`,
                            spend: kpis.steelSpend,
                            note: `${fmtInt(kpis.steelMT * 6600)} est. pcs`,
                          },
                          {
                            stage: '2. 20MnCr5 Rod Cutting for CNC Vendor',
                            vol: kpis.rodsCutQty > 0 ? `${fmtInt(kpis.rodsCutQty)} rods` : 'Cutting Yard',
                            spend: kpis.cuttingSpend,
                            note: kpis.processLaborTotals['ROD_CUTTING']?.hours
                              ? `${kpis.processLaborTotals['ROD_CUTTING'].hours.toFixed(0)} hrs labor`
                              : 'Bandsaw Cutting (SMI)',
                          },
                          {
                            stage: '3. CNC Wedge Turning',
                            vol: `${fmtInt(kpis.cncInward || kpis.inHouseCnc)} pcs`,
                            spend: kpis.cncSpend,
                            note: kpis.processLaborTotals['CNC_TURNING']?.hours
                              ? `${Object.keys(kpis.partnerTotals).length || 6} units · ${kpis.processLaborTotals['CNC_TURNING'].hours.toFixed(0)} hrs`
                              : `${Object.keys(kpis.partnerTotals).length || 6} CNC units`,
                          },
                          {
                            stage: '4. In-House Tapping (T1–T3)',
                            vol: `${fmtInt(kpis.tappingTotal)} pcs`,
                            spend: kpis.processLaborTotals['TAPPING']?.costInr || 0,
                            note: kpis.processLaborTotals['TAPPING']?.hours
                              ? `${kpis.processLaborTotals['TAPPING'].hours.toFixed(0)} hrs · ${kpis.tapRej} rej`
                              : `${kpis.tapRej} rej · 99.9% yield`,
                          },
                          {
                            stage: '5. In-House Slitting (S1–S3)',
                            vol: `${fmtInt(kpis.slittingTotal)} pcs`,
                            spend: kpis.processLaborTotals['SLITTING']?.costInr || 0,
                            note: kpis.processLaborTotals['SLITTING']?.hours
                              ? `${kpis.processLaborTotals['SLITTING'].hours.toFixed(0)} hrs labor`
                              : '3× Accurate Slitting',
                          },
                          {
                            stage: '6. Spring Assembly (High-Labor)',
                            vol: `${fmtInt(kpis.springTotal)} pcs`,
                            spend: kpis.springSpend + (kpis.processLaborTotals['SPRING_ASSEMBLY']?.costInr || 0),
                            note: kpis.processLaborTotals['SPRING_ASSEMBLY']?.hours
                              ? `${kpis.processLaborTotals['SPRING_ASSEMBLY'].hours.toFixed(0)} hrs labor`
                              : 'High-labor manual bench',
                          },
                          {
                            stage: '7. Regrinding of Saw Blade',
                            vol: `${fmtInt(kpis.regrindSlit)} blades`,
                            spend: kpis.sawRegrindSpend + (kpis.processLaborTotals['SAW_BLADE_REGRINDING']?.costInr || 0),
                            note: kpis.processLaborTotals['SAW_BLADE_REGRINDING']?.hours
                              ? `${kpis.processLaborTotals['SAW_BLADE_REGRINDING'].hours.toFixed(0)} hrs labor`
                              : 'Steel Magic + Coating',
                          },
                          {
                            stage: '8. Tapping Regrinding',
                            vol: `${fmtInt(kpis.regrindTaps)} taps`,
                            spend: kpis.tapRegrindSpend + (kpis.processLaborTotals['TAPPING_REGRINDING']?.costInr || 0),
                            note: kpis.processLaborTotals['TAPPING_REGRINDING']?.hours
                              ? `${kpis.processLaborTotals['TAPPING_REGRINDING'].hours.toFixed(0)} hrs labor`
                              : 'Bhavya Tap Re-Grinder',
                          },
                          {
                            stage: '9. Heat Treatment (Case Hardening)',
                            vol: `${fmtInt(kpis.htInward || wip?.heatTreatmentDone || 0)} pcs`,
                            spend: kpis.htSpend,
                            note: `${fmtInt(wip?.pendingAtHeatTreater || 0)} at HT`,
                          },
                          {
                            stage: '10. Tools, Coolants, Packing & Factory Overheads',
                            vol: `${fmtInt(kpis.storeSent)} dispatched`,
                            spend:
                              kpis.toolsSpend +
                              kpis.packingSpend +
                              Math.max(
                                0,
                                kpis.overheads -
                                  ((kpis.processLaborTotals['TAPPING']?.costInr || 0) +
                                    (kpis.processLaborTotals['SLITTING']?.costInr || 0) +
                                    (kpis.processLaborTotals['SPRING_ASSEMBLY']?.costInr || 0) +
                                    (kpis.processLaborTotals['SAW_BLADE_REGRINDING']?.costInr || 0) +
                                    (kpis.processLaborTotals['TAPPING_REGRINDING']?.costInr || 0))
                              ),
                            note: 'Tools, Oil, Crates, Rent & Power',
                          },
                        ].map((row, i) => (
                          <tr key={row.stage} style={{ borderBottom: '1px solid #f1f5f9', background: row.stage.includes('Spring') ? '#fffdf2' : i % 2 === 1 ? '#fafbfd' : '#ffffff' }}>
                            <td style={{ padding: '8px 10px', fontWeight: 750, color: PALETTE.obsidian }}>{row.stage}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: '#334155' }}>{row.vol}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: PALETTE.navy }}>
                              {row.spend > 0 ? fmtINRFull(row.spend) : 'In-House'}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontSize: 11, color: row.stage.includes('Spring') ? PALETTE.goldDark : PALETTE.emerald, fontWeight: 700 }}>{row.note}</td>
                          </tr>
                        ))}
                        <tr style={{ background: '#0f2747', color: '#ffffff' }}>
                          <td style={{ padding: '10px', fontWeight: 850, borderRadius: '0 0 0 7px' }}>TOTAL OPERATING SUMMARY</td>
                          <td style={{ padding: '10px', textAlign: 'right', fontWeight: 850 }}>{fmtInt(kpis.produced)} pcs</td>
                          <td style={{ padding: '10px', textAlign: 'right', fontWeight: 900, color: '#f3e5c0' }}>
                            {fmtINRFull(kpis.totalAllOpex)}
                          </td>
                          <td style={{ padding: '10px', textAlign: 'right', fontWeight: 800, color: '#86efac', borderRadius: '0 0 7px 0' }}>
                            {kpis.unitCost > 0 ? `₹${kpis.unitCost.toFixed(2)} / wedge` : '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </section>

                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>COST EFFICIENCY CURVE</div>
                      <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>UNIT COST TREND (₹ / Wedge)</h2>
                    </div>
                    <UnitCostTrendChart data={prodSeries} />
                    <div style={{ marginTop: 10, padding: '8px 12px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                      <span style={{ color: PALETTE.muted, fontWeight: 650 }}>Quality First-Pass Yield</span>
                      <span style={{ color: PALETTE.emerald, fontWeight: 850 }}>{kpis.yieldPct.toFixed(2)}% ({fmtInt(kpis.rejections)} rej)</span>
                    </div>
                  </section>
                </div>

                {/* ROW 4: 3 BOTTOM HORIZONTAL ANALYTICS CARDS */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}>
                  {/* Bottom 1: In-House Machine Output (Reacts to Day/Night Shift Slicer!) */}
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>SHOPFLOOR MACHINES</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 14.5, fontWeight: 850, color: PALETTE.obsidian }}>
                          IN-HOUSE OUTPUT ({shiftFilter === 'ALL' ? 'Day + Night' : shiftFilter === 'DAY' ? 'Day Shift' : 'Night Shift'})
                        </h2>
                      </div>
                      <Link href="/production" style={{ fontSize: 11, fontWeight: 750, color: PALETTE.sapphire, textDecoration: 'none' }}>Logbook →</Link>
                    </div>
                    <div style={{ display: 'grid', gap: 9 }}>
                      {machineBars.map((b) => {
                        const maxQ = Math.max(...machineBars.map((x) => x.qty), 1);
                        const pct = Math.max(3, Math.round((b.qty / maxQ) * 100));
                        return (
                          <div key={b.name}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 3 }}>
                              <span style={{ fontWeight: 700, color: '#334155' }}>{b.name}</span>
                              <span style={{ fontWeight: 850, color: PALETTE.obsidian }}>{fmtInt(b.qty)} pcs</span>
                            </div>
                            <div style={{ height: 8, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: b.color, borderRadius: 99 }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Bottom 2: Top Operating Vendors by Spend */}
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>SUPPLIER CONCENTRATION</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 14.5, fontWeight: 850, color: PALETTE.obsidian }}>TOP OPERATING VENDORS</h2>
                      </div>
                      <Link href="/vendors" style={{ fontSize: 11, fontWeight: 750, color: PALETTE.sapphire, textDecoration: 'none' }}>Directory →</Link>
                    </div>
                    <div style={{ display: 'grid', gap: 9 }}>
                      {topVendors.length === 0 ? (
                        <div style={{ fontSize: 12, color: PALETTE.muted, padding: 20, textAlign: 'center' }}>No billed invoices in this period.</div>
                      ) : (
                        topVendors.map((v, idx) => {
                          const maxS = Math.max(...topVendors.map((x) => x.spend), 1);
                          const pct = Math.max(4, Math.round((v.spend / maxS) * 100));
                          return (
                            <div key={v.name}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 3, gap: 8 }}>
                                <span style={{ fontWeight: 700, color: '#334155', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</span>
                                <span style={{ fontWeight: 850, color: PALETTE.obsidian, whiteSpace: 'nowrap' }}>{fmtINRCompact(v.spend)}</span>
                              </div>
                              <div style={{ height: 8, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                                <div
                                  style={{
                                    width: `${pct}%`,
                                    height: '100%',
                                    background: idx === 0 ? `linear-gradient(90deg, ${PALETTE.navy}, ${PALETTE.gold})` : CHART_COLORS[idx % CHART_COLORS.length],
                                    borderRadius: 99,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>

                  {/* Bottom 3: Quality, Tool Regrinding & Vault Health */}
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>QUALITY &amp; GOVERNANCE</div>
                      <h2 style={{ margin: '2px 0 12px', fontSize: 14.5, fontWeight: 850, color: PALETTE.obsidian }}>REJECTIONS, TOOLING &amp; AUDIT</h2>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div style={{ padding: 10, borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca' }}>
                          <div style={{ fontSize: 10, fontWeight: 750, color: '#991b1b' }}>TAPPING REJECTIONS</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#7f1d1d', marginTop: 2 }}>{fmtInt(kpis.tapRej)} pcs</div>
                        </div>
                        <div style={{ padding: 10, borderRadius: 10, background: '#fff7ed', border: '1px solid #fed7aa' }}>
                          <div style={{ fontSize: 10, fontWeight: 750, color: '#9a3412' }}>CNC REJECTIONS</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#7c2d12', marginTop: 2 }}>{fmtInt(kpis.cncRej)} pcs</div>
                        </div>
                        <div style={{ padding: 10, borderRadius: 10, background: '#f0fdfa', border: '1px solid #99f6e4' }}>
                          <div style={{ fontSize: 10, fontWeight: 750, color: '#0f766e' }}>REGRIND CYCLES</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#115e59', marginTop: 2 }}>{fmtInt(kpis.regrindSlit + kpis.regrindTaps)}</div>
                        </div>
                        <div style={{ padding: 10, borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                          <div style={{ fontSize: 10, fontWeight: 750, color: '#1e40af' }}>VERIFIED DOCS</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#1e3a8a', marginTop: 2 }}>
                            {docHealth?.verified || 0}/{docHealth?.total || 0}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActivePage(2)}
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: 9,
                        border: 'none',
                        background: `linear-gradient(135deg, ${PALETTE.obsidian}, ${PALETTE.navyMid})`,
                        color: '#f3e5c0',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Open Page 02 · Live Stock WIP &amp; CAPEX Fleet →
                    </button>
                  </section>
                </div>
              </>
            ) : activePage === 2 ? (
              /* ===================== PAGE 2: SUPPLY CHAIN, LIVE STOCK WIP & CAPEX FLEET ===================== */
              <>
                {/* END-TO-END LIVE MATERIAL FLOW PIPELINE */}
                <section
                  style={{
                    background: `linear-gradient(135deg, ${PALETTE.obsidian} 0%, ${PALETTE.navy} 100%)`,
                    borderRadius: 14,
                    padding: 18,
                    border: '1px solid rgba(200, 155, 60, 0.35)',
                    color: '#ffffff',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 800, color: '#e5c67a', letterSpacing: '1.2px', textTransform: 'uppercase' }}>
                        LIVE END-TO-END PLANT MATERIAL PIPELINE
                      </div>
                      <h2 style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 850, color: '#ffffff' }}>
                        20MnCr5 Steel → Cutting Yard → CNC Vendors → In-House Tapping/Slitting → Heat Treatment → Store
                      </h2>
                    </div>
                    <Link href="/inventory" style={{ fontSize: 11.5, fontWeight: 750, color: '#e5c67a', textDecoration: 'none' }}>
                      Open Live Stock Ledger →
                    </Link>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                    {[
                      { step: '01 · STEEL PURCHASED', val: `${(rawSteel?.totalPurchasedMT || 0).toFixed(2)} MT`, sub: '20MnCr5 Round Bars', accent: '#c89b3c' },
                      { step: '02 · CUTTING YARD STOCK', val: `${(rawSteel?.combinedCuttingAndRawStockMT || 0).toFixed(2)} MT`, sub: `Sri Murugan: ${(rawSteel?.sriMuruganCuttingYardAvailableMT || 0).toFixed(2)} MT`, accent: '#38bdf8' },
                      { step: '03 · CNC VENDOR PENDING', val: `${fmtInt(stock?.vendorSummary?.totalPendingWedgesAtVendors || 0)} pcs`, sub: `${(stock?.vendorSummary?.totalPendingRodMTAtVendors || 0).toFixed(2)} MT in rods`, accent: '#fbbf24' },
                      { step: '04 · IN-HOUSE SLITTED', val: `${fmtInt(wip?.slittedCompleted || 0)} pcs`, sub: `Tapped: ${fmtInt(wip?.tappedCompleted || 0)} pcs`, accent: '#34d399' },
                      { step: '05 · AT HEAT TREATMENT', val: `${fmtInt(wip?.pendingAtHeatTreater || 0)} pcs`, sub: `Done: ${fmtInt(wip?.heatTreatmentDone || 0)} · Ready: ${fmtInt(wip?.readyToHeat || 0)}`, accent: '#fb923c' },
                      { step: '06 · STORE DISPATCHED', val: `${fmtInt(wip?.sentToStoreAllTime || 0)} pcs`, sub: `Ready to Site: ${fmtInt(wip?.readyToSite || 0)} pcs`, accent: '#a78bfa' },
                    ].map((node) => (
                      <div
                        key={node.step}
                        style={{
                          background: 'rgba(255,255,255,0.06)',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderTop: `3px solid ${node.accent}`,
                          borderRadius: 10,
                          padding: '12px 14px',
                        }}
                      >
                        <div style={{ fontSize: 9.5, fontWeight: 800, color: '#cbd5e1', letterSpacing: '0.6px' }}>{node.step}</div>
                        <div style={{ fontSize: 20, fontWeight: 900, color: '#ffffff', marginTop: 4 }}>{node.val}</div>
                        <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 3 }}>{node.sub}</div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* ROW 2: CNC VENDOR WIP RECONCILIATION + CAPEX MACHINERY PORTFOLIO */}
                <div className="exec-bi-row2">
                  {/* CNC Vendor Rod-to-Wedge WIP Table */}
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', overflowX: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>VENDOR WIP TRACKER</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>CNC ROD GIVEN vs. WEDGES RETURNED</h2>
                      </div>
                      <Link href="/stock-flow" style={{ fontSize: 11.5, fontWeight: 750, color: PALETTE.sapphire, textDecoration: 'none' }}>Stock Flow →</Link>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ background: PALETTE.obsidian, color: '#ffffff' }}>
                          <th style={{ padding: '8px 10px', textAlign: 'left', borderRadius: '6px 0 0 0' }}>CNC Unit / Vendor</th>
                          <th style={{ padding: '8px 8px', textAlign: 'right' }}>Rods (MT)</th>
                          <th style={{ padding: '8px 8px', textAlign: 'right' }}>Returned</th>
                          <th style={{ padding: '8px 8px', textAlign: 'right' }}>Pending</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right', borderRadius: '0 6px 0 0' }}>Yield %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(stock?.vendorBalances || []).map((vb: any, i: number) => (
                          <tr key={vb.vendor} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 1 ? '#fafbfd' : '#ffffff' }}>
                            <td style={{ padding: '8px 10px', fontWeight: 750, color: PALETTE.obsidian }}>{vb.vendor}</td>
                            <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 650 }}>{Number(vb.rodsGivenMT || 0).toFixed(2)}</td>
                            <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 800, color: PALETTE.emerald }}>{fmtInt(vb.wedgesReturnedTotal)}</td>
                            <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 800, color: vb.pendingWedges > 0 ? PALETTE.amber : PALETTE.muted }}>
                              {fmtInt(vb.pendingWedges)}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                              <span
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: 99,
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  background: vb.conversionPct >= 90 ? '#dcfce7' : vb.conversionPct >= 65 ? '#fef3c7' : '#fee2e2',
                                  color: vb.conversionPct >= 90 ? '#166534' : vb.conversionPct >= 65 ? '#92400e' : '#991b1b',
                                }}
                              >
                                {Number(vb.conversionPct || 0).toFixed(0)}%
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>

                  {/* CAPEX Machinery Fleet Portfolio (Strictly Segregated from OPEX!) */}
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>CAPITAL ASSETS · SEGREGATED FROM OPEX</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>
                          CAPEX MACHINERY FLEET ({capex?.machineCount || 12})
                        </h2>
                      </div>
                      <Link href="/machines" style={{ fontSize: 11.5, fontWeight: 750, color: PALETTE.sapphire, textDecoration: 'none' }}>CAPEX Sheet →</Link>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                      <div style={{ padding: '10px 12px', borderRadius: 10, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                        <div style={{ fontSize: 10, fontWeight: 750, color: '#166534' }}>TOTAL CAPEX (WITH GST)</div>
                        <div style={{ fontSize: 20, fontWeight: 900, color: '#14532d', marginTop: 2 }}>{fmtINRFull(capex?.totalCost || 5836770)}</div>
                        <div style={{ fontSize: 10, color: '#15803d' }}>Base {fmtINRCompact(capex?.baseCost || 4946415)} + GST {fmtINRCompact(capex?.gstAmount || 890355)}</div>
                      </div>
                      <div style={{ padding: '10px 12px', borderRadius: 10, background: '#faf5ff', border: '1px solid #e9d5ff' }}>
                        <div style={{ fontSize: 10, fontWeight: 750, color: '#6b21a8' }}>BILLED INVOICES (INCL. PACK)</div>
                        <div style={{ fontSize: 20, fontWeight: 900, color: '#581c87', marginTop: 2 }}>{fmtINRFull(capex?.billedTotal || 5913819)}</div>
                        <div style={{ fontSize: 10, color: '#7e22ce' }}>100% PO vs Scanned Verified</div>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: 7, maxHeight: 235, overflowY: 'auto', paddingRight: 4 }}>
                      {(capex?.machines || []).map((mc: any) => {
                        const pct = capex?.totalCost ? Math.max(4, Math.round((mc.totalCost / capex.totalCost) * 100)) : 8;
                        return (
                          <div key={mc.code} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                              <span style={{ fontWeight: 700, color: PALETTE.obsidian }}>{mc.name} <span style={{ color: PALETTE.muted, fontWeight: 500 }}>· {mc.vendor}</span></span>
                              <span style={{ fontWeight: 800, color: PALETTE.navy }}>{fmtINRCompact(mc.totalCost)}</span>
                            </div>
                            <div style={{ height: 6, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: `linear-gradient(90deg, ${PALETTE.navy}, ${PALETTE.gold})`, borderRadius: 99 }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>

                {/* ROW 3: MANUFACTURING TOOLS & CONSUMABLES STOCK + DOCUMENT VAULT & A-V AUDIT */}
                <div className="exec-bi-row2">
                  {/* Tools & Springs Live Stock */}
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)', overflowX: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>CRITICAL SHOPFLOOR CONSUMABLES</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>TOOLS, TAPS, SPRINGS &amp; COOLANTS STOCK</h2>
                      </div>
                      <Link href="/tools" style={{ fontSize: 11.5, fontWeight: 750, color: PALETTE.sapphire, textDecoration: 'none' }}>Tool Room →</Link>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ background: PALETTE.obsidian, color: '#ffffff' }}>
                          <th style={{ padding: '8px 10px', textAlign: 'left', borderRadius: '6px 0 0 0' }}>Item</th>
                          <th style={{ padding: '8px 8px', textAlign: 'right' }}>Purchased</th>
                          <th style={{ padding: '8px 8px', textAlign: 'right' }}>Available</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right', borderRadius: '0 6px 0 0' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(stock?.toolStocks || []).map((t: any, i: number) => (
                          <tr key={t.code} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 1 ? '#fafbfd' : '#ffffff' }}>
                            <td style={{ padding: '8px 10px', fontWeight: 700, color: PALETTE.obsidian }}>{t.name}</td>
                            <td style={{ padding: '8px 8px', textAlign: 'right', color: PALETTE.muted }}>{fmtInt(t.purchasedQty)} {t.unit}</td>
                            <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 850, color: PALETTE.navy }}>{fmtInt(t.availableStock)} {t.unit}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                              <span
                                style={{
                                  padding: '2px 8px',
                                  borderRadius: 99,
                                  fontSize: 10,
                                  fontWeight: 800,
                                  background: t.status === 'HEALTHY' ? '#dcfce7' : t.status === 'WATCH' ? '#fef3c7' : '#fee2e2',
                                  color: t.status === 'HEALTHY' ? '#166534' : t.status === 'WATCH' ? '#92400e' : '#991b1b',
                                }}
                              >
                                {t.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>

                  {/* Document Vault & A-V Audit Compliance */}
                  <section style={{ background: PALETTE.card, borderRadius: 14, padding: 18, border: `1px solid ${PALETTE.border}`, boxShadow: '0 6px 20px rgba(7, 20, 38, 0.04)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: PALETTE.goldDark, letterSpacing: '0.8px', textTransform: 'uppercase' }}>DIGITAL VAULT &amp; TRACEABILITY</div>
                        <h2 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 850, color: PALETTE.obsidian }}>DOCUMENT COMPLIANCE (A–V)</h2>
                      </div>
                      <Link href="/documents" style={{ fontSize: 11.5, fontWeight: 750, color: PALETTE.sapphire, textDecoration: 'none' }}>Vault →</Link>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
                      <div style={{ padding: 10, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                        <div style={{ fontSize: 18, fontWeight: 900, color: PALETTE.obsidian }}>{docHealth?.total || 0}</div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: PALETTE.muted }}>Total Bills</div>
                      </div>
                      <div style={{ padding: 10, borderRadius: 10, background: '#f0fdf4', border: '1px solid #bbf7d0', textAlign: 'center' }}>
                        <div style={{ fontSize: 18, fontWeight: 900, color: PALETTE.emerald }}>{docHealth?.verified || 0}</div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#166534' }}>Verified</div>
                      </div>
                      <div style={{ padding: 10, borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe', textAlign: 'center' }}>
                        <div style={{ fontSize: 18, fontWeight: 900, color: PALETTE.sapphire }}>{docHealth?.activeVendors || 0}</div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#1e40af' }}>Vendors</div>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: 7 }}>
                      {(docHealth?.categoryBreakdown || []).slice(0, 6).map((c: any, idx: number) => {
                        const maxL = Math.max(...(docHealth?.categoryBreakdown || []).map((x: any) => x.lines), 1);
                        const pct = Math.max(5, Math.round((c.lines / maxL) * 100));
                        return (
                          <div key={`${c.category}-${c.capexOrOpex}-${idx}`}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2, gap: 6 }}>
                              <span style={{ fontWeight: 700, color: '#334155', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.category}</span>
                              <span style={{ fontWeight: 800, color: PALETTE.obsidian, whiteSpace: 'nowrap' }}>{c.lines} lines</span>
                            </div>
                            <div style={{ height: 6, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: CHART_COLORS[idx % CHART_COLORS.length], borderRadius: 99 }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>
              </>
            ) : (
              /* ===================== PAGE 3: PROCESS LABOR HOURS, WAGES & RESOURCE PLANNING ===================== */
              <ProcessLaborView embedded />
            )}

            {/* BOTTOM LUXURY NAVIGATION STRIP (Inspired by Reference Banner) */}
            <footer
              style={{
                background: `linear-gradient(90deg, ${PALETTE.obsidian} 0%, ${PALETTE.navy} 50%, ${PALETTE.obsidian} 100%)`,
                borderRadius: 12,
                padding: '12px 18px',
                border: '1px solid rgba(200, 155, 60, 0.3)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 10,
              }}
            >
              {[
                { href: '/process-labor', icon: '⏱', title: 'PROCESS LABOR & HOURS', sub: 'Operation Time & Manpower Plan' },
                { href: '/production', icon: '⚙', title: 'TRACK PRODUCTION', sub: 'Daily Shifts & Machines' },
                { href: '/management-report', icon: '₹', title: 'COST CONTROL', sub: 'FY Output vs Investment' },
                { href: '/inventory', icon: '▦', title: 'LIVE STOCK & WIP', sub: 'Steel, Rods & Heat Treatment' },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    textDecoration: 'none',
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <span style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(200, 155, 60, 0.18)', color: '#e5c67a', display: 'grid', placeItems: 'center', fontSize: 15, flexShrink: 0 }}>
                    {item.icon}
                  </span>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 850, color: '#ffffff', letterSpacing: '0.6px' }}>{item.title}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>{item.sub}</div>
                  </div>
                </Link>
              ))}
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
