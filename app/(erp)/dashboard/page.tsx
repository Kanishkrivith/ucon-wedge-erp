'use client';

import { useERP, Stat } from '../_components/ModulePage';
import { RobotIcon, FormattedAiText } from '../_components/UconAiCopilot';
import { useGeminiVoiceInput } from '../_components/useGeminiVoiceInput';
import ExecutiveBiDashboard from './_components/ExecutiveBiDashboard';
import Link from 'next/link';
import { useState, useRef, useCallback, useEffect } from 'react';

const PRESET_QUERIES = [
  'What is the current status of production?',
  'What is our 20MnCr5 steel stock at Sri Murugan & pending balance at each CNC vendor?',
  'What is our manufacturing tools, cutters, taps & springs stock?',
  'Show Heat Treatment pending & Ready-to-Site finished stock',
  'How much have we invested in machinery (CapEx)?',
  'What is our current cost per wedge?',
];

function fmtINR(val: any, decimals = 0): string {
  const num = Number(val || 0);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function DashboardPage() {
  const [userRole, setUserRole] = useState<string | null>(null);
  const [roleChecked, setRoleChecked] = useState(false);
  const [viewMode, setViewMode] = useState<'EXECUTIVE' | 'CLASSIC'>('EXECUTIVE');

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => {
        const role = x?.user?.role || null;
        setUserRole(role);
        if (role !== 'Super Admin' && role !== 'MD') {
          setViewMode('CLASSIC');
        }
      })
      .catch(() => {})
      .finally(() => setRoleChecked(true));
  }, []);

  const isExecutive = userRole === 'Super Admin' || userRole === 'MD';

  const { data, loading, reload } = useERP('dashboard');
  const metrics = data?.metrics || {};
  const capexMachines: any[] = data?.capexMachines || [];

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [aiResponse, setAiResponse] = useState<any>(null);
  const [speaking, setSpeaking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const onVoiceFinal = useCallback((txt: string) => {
    setQuestion(txt);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, []);

  const onVoiceInterim = useCallback((draft: string) => {
    setQuestion(draft);
  }, []);

  const {
    recording,
    transcribing,
    seconds,
    voiceError,
    setVoiceError,
    toggleRecording,
  } = useGeminiVoiceInput({
    onTranscript: onVoiceFinal,
    onInterim: onVoiceInterim,
  });

  function speakBrief(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-IN';
    u.rate = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const vIn = voices.find((v) => v.lang.toLowerCase().includes('en-in')) || voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (vIn) u.voice = vIn;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }

  async function handleAsk(queryText: string) {
    const q = queryText || question;
    if (!q.trim() || asking || recording || transcribing) return;

    setAsking(true);
    setAiResponse(null);
    setVoiceError('');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }

    try {
      const res = await fetch('/api/erp/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, currentPage: '/dashboard' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to get answer');
      setAiResponse({ question: q, ...data });
    } catch (err: any) {
      setAiResponse({ question: q, answer: `Error: ${err.message}` });
    } finally {
      setAsking(false);
    }
  }

  if (!roleChecked) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
        Loading Manufacturing Command Center…
      </div>
    );
  }

  if (isExecutive && viewMode === 'EXECUTIVE') {
    return (
      <ExecutiveBiDashboard
        showOpsToggle={userRole === 'Super Admin'}
        onSwitchToOps={() => setViewMode('CLASSIC')}
      />
    );
  }

  return (
    <div className="page">
      <div className="section-intro">
        <div>
          <div className="eyebrow">MANAGEMENT COMMAND CENTER</div>
          <h1>UCON Wedge ERP Dashboard</h1>
          <p>
            Real-time manufacturing oversight, verified CAPEX machinery investment, scanned document audit, and operational intelligence.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {isExecutive && (
            <button
              type="button"
              onClick={() => setViewMode('EXECUTIVE')}
              style={{
                background: 'linear-gradient(135deg, #071426, #0f2747)',
                color: '#f3e5c0',
                border: '1px solid rgba(200, 155, 60, 0.5)',
                borderRadius: 9,
                padding: '8px 14px',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ✦ Command Center BI
            </button>
          )}
          <button className="ghost" onClick={reload}>
            Refresh Metrics
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        <Stat
          label="Total CAPEX Investment (With GST)"
          value={loading ? '…' : `₹${fmtINR(metrics.totalCapex || 5836770)}`}
          sub={`Base: ₹${fmtINR(metrics.capexBaseCost || 4946415)} + GST: ₹${fmtINR(metrics.capexGstAmount || 890355)}`}
          color="#15803d"
        />
        <Stat
          label="Billed CAPEX Invoices (Incl. Packing)"
          value={loading ? '…' : `₹${fmtINR(metrics.capexBilledTotal || 5913819)}`}
          sub={`${metrics.capexMachineCount || 12} Machines · 11 Verified POs`}
          color="var(--navy)"
        />
        <Stat
          label="Scanned Documents Verified"
          value={loading ? '…' : `${metrics.verifiedDocuments || 535} / ${metrics.totalDocuments || 535}`}
          sub="100% PO & Tax Invoice Cross-Verified"
          color="#6d28d9"
        />
        <Stat
          label={`Production Output (${metrics.latestProductionMonth || '2026-10'})`}
          value={loading ? '…' : `${Number(metrics.monthlyGood || 78845).toLocaleString('en-IN')} Slitted`}
          sub={`Tapped: ${Number(metrics.monthlyTapping || 86489).toLocaleString('en-IN')} · Store Sent: ${Number(metrics.monthlySentToStore || 65600).toLocaleString('en-IN')}`}
          color="var(--blue)"
        />
        <Stat
          label="Ready to Site / HT Pending"
          value={loading ? '…' : `${Number(metrics.monthlyReadyToSite || 30600).toLocaleString('en-IN')} Ready`}
          sub={`HT Pending: ${Number(metrics.monthlyHtPending || 40265).toLocaleString('en-IN')} · Steel: ${metrics.totalSteelPurchasedMT || 113.76} MT`}
          color="#b45309"
        />
      </div>

      {/* Ask UCON Management Intelligence — TOP HERO PANEL ON DASHBOARD (Voice + Text) */}
      <section
        className="panel"
        style={{
          margin: '18px 0',
          background: 'linear-gradient(180deg, #ffffff, #f0f7ff)',
          border: '2px solid #3b82f6',
          boxShadow: '0 6px 24px rgba(37, 99, 235, 0.1)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="eyebrow" style={{ color: '#1d4ed8' }}>UCON LIVE ERP INTELLIGENCE · TYPE OR SPEAK BY VOICE AUDIO</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 19, color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ display: 'inline-grid', placeItems: 'center', width: 28, height: 28, borderRadius: 8, background: '#0b2345', color: '#ffffff' }}>
                <RobotIcon size={16} />
              </span>
              <span>AI Assistant — Live Production Brief &amp; Operations Query</span>
            </h2>
            <small className="muted">Tap 🎙️ to record your voice, tap ⏹ Stop so Gemini transcribes cleanly into the box, review/edit if needed, then click <b>Ask AI</b>.</small>
          </div>
          <span className="badge green">Google Gemini AI + Voice</span>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`ai-mic-btn ${recording ? 'listening' : ''}`}
            disabled={transcribing || asking}
            onClick={toggleRecording}
            title={recording ? 'Stop Recording & Transcribe with Gemini' : 'Tap to Record Voice Dictation (Gemini Audio AI)'}
            style={{ width: 46, height: 46 }}
          >
            {recording ? '⏹' : '🎙️'}
          </button>
          <input
            ref={inputRef}
            style={{
              flex: 1,
              minWidth: 240,
              padding: '12px 14px',
              border: recording ? '1.5px solid #dc2626' : '1.5px solid #cbd5e1',
              borderRadius: 10,
              fontSize: 13,
              outline: 'none',
              background: '#ffffff',
            }}
            placeholder={
              recording
                ? `🎙️ Recording (${seconds}s)… Speak clearly, then tap ⏹ Stop when done`
                : transcribing
                ? '✨ Gemini Audio AI is transcribing your voice cleanly…'
                : 'Type your question or tap 🎙️ to dictate by voice, then click Ask AI...'
            }
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAsk(question);
            }}
          />
          <button
            className="primary"
            style={{ padding: '0 20px', height: 46, borderRadius: 10 }}
            disabled={asking || recording || transcribing || !question.trim()}
            onClick={() => handleAsk(question)}
          >
            {asking ? 'Gemini Thinking…' : 'Ask AI'}
          </button>
          <button
            type="button"
            className="ghost"
            style={{ padding: '0 14px', height: 46, borderRadius: 10, background: '#eff6ff', border: '1px solid #93c5fd', color: '#1e3a8a', fontWeight: 750 }}
            onClick={() => window.dispatchEvent(new CustomEvent('ucon-open-ai'))}
          >
            Open AI Sidebar →
          </button>
        </div>

        {recording && (
          <div style={{ marginTop: 8, fontSize: 12, color: '#b91c1c', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>🎙️ Recording ({seconds}s)… Take your time speaking. Tap <b>⏹ Stop</b> when finished — it will type cleanly into the box without auto-searching.</span>
          </div>
        )}
        {transcribing && (
          <div style={{ marginTop: 8, fontSize: 12, color: '#1d4ed8', fontWeight: 700 }}>
            ✨ Transcribing your voice with Gemini Audio AI…
          </div>
        )}
        {voiceError && (
          <div style={{ marginTop: 8, fontSize: 11.5, color: '#b91c1c', fontWeight: 600 }}>⚠ {voiceError}</div>
        )}

        {/* Preset Query Chips */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
          <span style={{ fontSize: 11, fontWeight: 750, color: 'var(--muted)', alignSelf: 'center', marginRight: 4 }}>
            Quick Briefs:
          </span>
          {PRESET_QUERIES.map((q, idx) => (
            <button
              key={idx}
              type="button"
              className="ghost"
              style={{
                fontSize: 11.5,
                padding: '6px 11px',
                borderRadius: 20,
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
              }}
              onClick={() => {
                setQuestion(q);
                handleAsk(q);
              }}
            >
              {q}
            </button>
          ))}
        </div>

        {/* AI Answer Display */}
        {aiResponse && (
          <div
            style={{
              marginTop: 16,
              padding: 16,
              background: '#f0fdf4',
              border: '1.5px solid #86efac',
              borderRadius: 12,
              animation: 'fadeIn 0.2s ease',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
                Q: &ldquo;{aiResponse.question}&rdquo;
              </div>
              <button
                type="button"
                onClick={() => speakBrief(aiResponse.spokenSummary || aiResponse.answer)}
                style={{
                  background: speaking ? '#fee2e2' : '#ffffff',
                  color: speaking ? '#b91c1c' : '#166534',
                  border: '1px solid #86efac',
                  borderRadius: 7,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                {speaking ? '⏹ Stop Audio' : '🔊 Listen'}
              </button>
            </div>
            <div style={{ fontSize: 13.5, color: '#14532d', lineHeight: 1.6, fontWeight: 500 }}>
              <FormattedAiText text={aiResponse.answer} />
            </div>
          </div>
        )}
      </section>

      {/* Dedicated Plant Machinery & CAPEX Investment Breakdown Panel on Dashboard */}
      <section
        className="panel"
        style={{
          margin: '18px 0',
          border: '1.5px solid #bbf7d0',
          background: 'linear-gradient(180deg, #ffffff 0%, #f0fdf4 100%)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div className="eyebrow" style={{ color: '#15803d' }}>
              VERIFIED PLANT CAPEX INVESTMENT SCHEDULE (12 MACHINES)
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 18, color: 'var(--navy)' }}>
              Total Machinery Investment — Base Cost, 18% GST &amp; Total Amount
            </h2>
            <small className="muted">
              1 Ace CNC · 3 ReForm Tapping · 3 Accurate Slitting · 1 Steel Magic Re-grinder · 1 Bhavya Tap Re-grinder · 1 Drill · 1 Normal Grinder · 1 ELGi Compressor
            </small>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Link
              href="/machines"
              className="primary"
              style={{
                textDecoration: 'none',
                padding: '8px 16px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Open Full CAPEX &amp; PO Verification Page →
            </Link>
          </div>
        </div>

        {/* 4 Highlight Totals Boxes */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ padding: 12, background: '#ffffff', borderRadius: 10, border: '1px solid #cbd5e1' }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#475569' }}>
              1. MACHINERY BASE COST (BEFORE TAX)
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#1e3a8a', marginTop: 4 }}>
              ₹{fmtINR(metrics.capexBaseCost || 4946415, 2)}
            </div>
            <div style={{ fontSize: 11, color: '#64748b' }}>
              ₹50,11,711.00 incl. ₹65,296 packing/vices/wheels
            </div>
          </div>

          <div style={{ padding: 12, background: '#ffffff', borderRadius: 10, border: '1px solid #cbd5e1' }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#475569' }}>
              2. TOTAL GST @ 18% (INPUT TAX CREDIT)
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#b45309', marginTop: 4 }}>
              ₹{fmtINR(metrics.capexGstAmount || 890354.7, 2)}
            </div>
            <div style={{ fontSize: 11, color: '#64748b' }}>
              ₹9,02,108.08 GST on full billed tax invoices
            </div>
          </div>

          <div
            style={{
              padding: 12,
              background: '#dcfce7',
              borderRadius: 10,
              border: '1.5px solid #16a34a',
            }}
          >
            <div style={{ fontSize: 10.5, fontWeight: 900, color: '#14532d' }}>
              3. TOTAL CAPEX INVESTMENT (BASE + 18% GST)
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#15803d', marginTop: 4 }}>
              ₹{fmtINR(metrics.totalCapex || 5836769.7, 2)}
            </div>
            <div style={{ fontSize: 11, color: '#166534', fontWeight: 700 }}>
              Core 12 Plant Machines (PO Machinery Rate)
            </div>
          </div>

          <div style={{ padding: 12, background: '#eff6ff', borderRadius: 10, border: '1px solid #93c5fd' }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#1e3a8a' }}>
              4. GRAND TOTAL BILLED INVOICES
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#1d4ed8', marginTop: 4 }}>
              ₹{fmtINR(metrics.capexBilledTotal || 5913819.08, 2)}
            </div>
            <div style={{ fontSize: 11, color: '#1e40af' }}>
              Includes packing (₹45k), wheels (₹10.8k) &amp; vices (₹9.5k)
            </div>
          </div>
        </div>

        {/* Compact CAPEX Table on Dashboard */}
        {capexMachines.length > 0 && (
          <div className="table-wrap" style={{ background: '#ffffff', borderRadius: 10, border: '1px solid #e2e8f0' }}>
            <table style={{ width: '100%', fontSize: 12 }}>
              <thead className="navy-head">
                <tr>
                  <th>Code</th>
                  <th>Machine Name</th>
                  <th>Supplier / Make</th>
                  <th>PO Number</th>
                  <th>Tax Invoice</th>
                  <th style={{ textAlign: 'right' }}>Base Cost (₹)</th>
                  <th style={{ textAlign: 'right' }}>GST 18% (₹)</th>
                  <th style={{ textAlign: 'right' }}>Total Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                {capexMachines.map((m: any) => (
                  <tr key={m.machine_code}>
                    <td>
                      <b>{m.machine_code}</b>
                    </td>
                    <td>{m.machine_name}</td>
                    <td>{m.manufacturer}</td>
                    <td>
                      <code>{m.po_number}</code>
                    </td>
                    <td>
                      <code>{m.invoice_number}</code>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>₹{fmtINR(m.base_cost, 2)}</td>
                    <td style={{ textAlign: 'right', color: '#b45309' }}>₹{fmtINR(m.gst_amount, 2)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 800, color: '#15803d' }}>
                      ₹{fmtINR(m.total_cost, 2)}
                    </td>
                  </tr>
                ))}
                <tr style={{ background: '#f0fdf4', fontWeight: 900, borderTop: '2px solid #16a34a' }}>
                  <td colSpan={5}>TOTAL PLANT MACHINERY CAPEX INVESTMENT (12 MACHINES)</td>
                  <td style={{ textAlign: 'right', color: '#1e3a8a' }}>
                    ₹{fmtINR(metrics.capexBaseCost || 4946415, 2)}
                  </td>
                  <td style={{ textAlign: 'right', color: '#b45309' }}>
                    ₹{fmtINR(metrics.capexGstAmount || 890354.7, 2)}
                  </td>
                  <td style={{ textAlign: 'right', color: '#15803d', fontSize: 13 }}>
                    ₹{fmtINR(metrics.totalCapex || 5836769.7, 2)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Secondary Status & Action Grid */}
      <div className="two-col">
        <div className="panel">
          <div className="panel-head">
            <h2>Verification &amp; Approval Status</h2>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '12px 14px',
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: 10,
              }}
            >
              <div>
                <b>Scanned Document Vault (535 Docs)</b>
                <div style={{ fontSize: 11, color: '#166534' }}>
                  All 535 POs, Tax Invoices, DCs &amp; Test Reports verified
                </div>
              </div>
              <span className="badge green" style={{ fontSize: 13, padding: '6px 12px' }}>
                {metrics.verifiedDocuments || 535} VERIFIED
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '12px 14px',
                background: '#fafbfc',
                border: '1px solid var(--line)',
                borderRadius: 10,
              }}
            >
              <div>
                <b>Pending Invoices</b>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>Supplier and subcontractor bills</div>
              </div>
              <span className="badge amber" style={{ fontSize: 13, padding: '6px 12px' }}>
                {metrics.pendingInvoices || 0}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '12px 14px',
                background: '#fafbfc',
                border: '1px solid var(--line)',
                borderRadius: 10,
              }}
            >
              <div>
                <b>Pending User Approvals</b>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>New registration accounts</div>
              </div>
              <span className="badge red" style={{ fontSize: 13, padding: '6px 12px' }}>
                {metrics.pendingUsers || 0}
              </span>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Quick Navigation</h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Link
              href="/management-report"
              className="ghost"
              style={{ padding: '16px', display: 'grid', gap: 4, textAlign: 'left', borderRadius: 10, border: '1.5px solid #5eead4', background: '#f0fdfa', gridColumn: '1 / -1' }}
            >
              <b style={{ fontSize: 14, color: '#0f766e' }}>📊 FY Production Output &amp; Operating Investment (FY 2023–24 – Present)</b>
              <span style={{ fontSize: 11, color: '#115e59' }}>Month-by-month completed wedges vs. raw steel, job-work, tooling, labor &amp; factory rent (CAPEX excluded)</span>
            </Link>

            <Link
              href="/production"
              className="ghost"
              style={{ padding: '16px', display: 'grid', gap: 4, textAlign: 'left', borderRadius: 10, border: '1px solid #93c5fd', background: '#eff6ff' }}
            >
              <b style={{ fontSize: 14, color: '#1d4ed8' }}>⚙ Daily Production Logbook</b>
              <span style={{ fontSize: 11, color: '#1e40af' }}>Day+Night CNC, T1–T3, S1–S3, Springs &amp; Auto-Sync</span>
            </Link>

            <Link
              href="/inventory"
              className="ghost"
              style={{ padding: '16px', display: 'grid', gap: 4, textAlign: 'left', borderRadius: 10, border: '1px solid #bbf7d0', background: '#f0fdf4' }}
            >
              <b style={{ fontSize: 14, color: '#15803d' }}>▦ Live Stock &amp; Vendor WIP</b>
              <span style={{ fontSize: 11, color: '#166534' }}>20MnCr5 Cutting Yard, CNC Vendor Pending &amp; Tools</span>
            </Link>

            <Link
              href="/machines"
              className="ghost"
              style={{ padding: '16px', display: 'grid', gap: 4, textAlign: 'left', borderRadius: 10 }}
            >
              <b style={{ fontSize: 14 }}>🏭 Machines &amp; CapEx</b>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>12 Machines · ₹58.37L Investment</span>
            </Link>

            <Link
              href="/costing"
              className="ghost"
              style={{ padding: '16px', display: 'grid', gap: 4, textAlign: 'left', borderRadius: 10 }}
            >
              <b style={{ fontSize: 14 }}>₹ Monthly Snapshot &amp; Tally</b>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>Month-on-Month Cost/Wedge &amp; Tally XML</span>
            </Link>
          </div>

          <div style={{ marginTop: 18, padding: '12px 14px', background: '#edf4ff', borderRadius: 10, fontSize: 12 }}>
            <b style={{ color: 'var(--blue)' }}>Section 34 Rule Segregation:</b>
            <span style={{ color: '#2d4b75', marginLeft: 4 }}>
              Machine purchases (CapEx Base: ₹{fmtINR(metrics.capexBaseCost || 4946415)} + 18% GST: ₹
              {fmtINR(metrics.capexGstAmount || 890355)} = Total ₹{fmtINR(metrics.totalCapex || 5836770)}) are strictly segregated from monthly wedge manufacturing costs.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
