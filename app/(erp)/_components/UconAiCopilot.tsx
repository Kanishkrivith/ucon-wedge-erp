'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname } from 'next/navigation';

interface EvidenceCard {
  label: string;
  value: string;
  sub: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  spokenSummary?: string;
  viaVoice?: boolean;
  engine?: string;
  evidenceCards?: EvidenceCard[];
  timestamp: string;
}

export function RobotIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="3" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />
      <circle cx="9.5" cy="14" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="14" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

const QUICK_BRIEFS = [
  { label: 'Production Brief', query: 'Give a complete live production status brief including machine output, bottlenecks, steel stock, vendor pending balances, and tools.' },
  { label: 'Steel & Vendor Pending', query: 'What is our 20MnCr5 steel stock at Sri Murugan cutting yard and pending rod balance at each CNC vendor?' },
  { label: 'HT Pending & Store', query: 'Show Heat Treatment pending wedges at Unitherm & Techmat, Ready to Heat stock, Store dispatches, and Ready to Site stock.' },
  { label: 'Tools & Springs Stock', query: 'What is our live stock of slitting cutters, buttress taps, retaining springs, carbide inserts, and coolants?' },
  { label: 'Leaves & Downtime', query: 'Summarize operator leaves, machine stops, holidays, and highest production days in October 2026.' },
  { label: 'CAPEX & Cost/Wedge', query: 'Give me total CAPEX machinery investment with GST and our current normalized cost per wedge.' },
];

export default function UconAiCopilot({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: (next: boolean) => void;
}) {
  const pathname = usePathname();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        'Welcome to UCON AI Assistant.\n' +
        '• Type any question OR tap the 🎙️ Microphone button to ask by voice.\n' +
        '• Grounded 100% in live PostgreSQL: Daily Machine Production (Oct 2026 + live), 20MnCr5 Cutting Yard Stock, CNC Vendor Pending Rods, Heat Treatment, Tools/Springs, CAPEX & Costing.',
      spokenSummary:
        'Welcome to UCON AI Assistant. Tap the microphone to ask any production, stock, vendor, or costing question by voice.',
      engine: 'Live PostgreSQL Grounded',
      timestamp: 'Ready',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'ta-IN'>('en-IN');
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [speechSupported, setSpeechSupported] = useState(true);

  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      setSpeechSupported(Boolean(SR));
    }
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, []);

  const speakText = useCallback(
    (msgId: string, textToSpeak: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      if (speakingId === msgId) {
        stopSpeaking();
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(textToSpeak);
      utter.lang = voiceLang === 'ta-IN' ? 'en-IN' : 'en-IN';
      utter.rate = 1.02;
      const voices = window.speechSynthesis.getVoices();
      const indianVoice = voices.find((v) => v.lang.toLowerCase().includes('en-in')) || voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (indianVoice) utter.voice = indianVoice;
      utter.onstart = () => setSpeakingId(msgId);
      utter.onend = () => setSpeakingId(null);
      utter.onerror = () => setSpeakingId(null);
      window.speechSynthesis.speak(utter);
    },
    [speakingId, stopSpeaking, voiceLang]
  );

  const askAi = useCallback(
    async (queryText: string, viaVoice = false) => {
      const q = queryText.trim();
      if (!q || loading) return;

      stopSpeaking();
      setVoiceError('');
      setInput('');

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: q,
        viaVoice,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      };

      const historyPayload = messagesRef.current
        .filter((m) => m.id !== 'welcome')
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      setLoading(true);

      try {
        const res = await fetch('/api/erp/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: q,
            currentPage: pathname || '/dashboard',
            history: historyPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI query failed');

        const botId = `a-${Date.now()}`;
        const botMsg: ChatMessage = {
          id: botId,
          role: 'assistant',
          text: data.answer || 'No response generated.',
          spokenSummary: data.spokenSummary || data.answer,
          engine: data.engine,
          evidenceCards: data.evidenceCards,
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, botMsg]);

        if (autoSpeak || viaVoice) {
          speakText(botId, botMsg.spokenSummary || botMsg.text);
        }
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: `Unable to reach UCON AI right now: ${err.message}`,
            timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, pathname, autoSpeak, speakText, stopSpeaking]
  );

  // Listen for custom global event so any page button can trigger a specific AI brief in the right-side copilot!
  useEffect(() => {
    const handler = (e: any) => {
      onToggle(true);
      const customQuery = e?.detail?.query;
      if (customQuery) {
        askAi(customQuery, false);
      }
    };
    window.addEventListener('ucon-open-ai', handler);
    return () => window.removeEventListener('ucon-open-ai', handler);
  }, [onToggle, askAi]);

  function toggleVoiceListening() {
    setVoiceError('');
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setVoiceError('Voice input requires Chrome, Edge, or Safari.');
      return;
    }

    stopSpeaking();
    try {
      const rec = new SR();
      rec.lang = voiceLang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let latestTranscript = '';

      rec.onstart = () => {
        setListening(true);
        setVoiceError('');
      };

      rec.onresult = (event: any) => {
        let interim = '';
        let finalTxt = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) finalTxt += piece;
          else interim += piece;
        }
        latestTranscript = (finalTxt || interim).trim();
        setInput(latestTranscript);
      };

      rec.onerror = (event: any) => {
        setListening(false);
        if (event.error === 'not-allowed') {
          setVoiceError('Microphone permission blocked. Please allow mic access in your browser.');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setVoiceError(`Voice error: ${event.error}`);
        }
      };

      rec.onend = () => {
        setListening(false);
        if (latestTranscript.trim().length > 1) {
          askAi(latestTranscript.trim(), true);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch (e: any) {
      setListening(false);
      setVoiceError(e.message || 'Could not start microphone.');
    }
  }

  return (
    <>
      {/* Sleek Right-Edge Persistent Dock Tab (Visible on EVERY page when closed) */}
      {!open && (
        <button
          type="button"
          className="ai-edge-tab"
          onClick={() => onToggle(true)}
          title="Open AI Assistant (Type or Speak Audio)"
        >
          <RobotIcon size={18} />
          <span className="ai-tab-vertical">AI ASSISTANT</span>
        </button>
      )}

      {/* Right-Side Persistent AI Assistant Toolbar Drawer */}
      <aside className={`ai-copilot-drawer ${open ? 'open' : ''}`} aria-label="UCON AI Assistant">
        {/* Header */}
        <div className="ai-copilot-head">
          <div>
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '1.2px', color: '#93c5fd', textTransform: 'uppercase' }}>
              UCON LIVE ERP INTELLIGENCE
            </div>
            <div style={{ fontSize: 15, fontWeight: 850, display: 'flex', alignItems: 'center', gap: 7, marginTop: 2 }}>
              <RobotIcon size={18} />
              <span>AI Assistant</span>
              <span
                style={{
                  fontSize: 9.5,
                  background: '#16a34a',
                  color: '#fff',
                  padding: '2px 6px',
                  borderRadius: 99,
                  fontWeight: 800,
                }}
              >
                LIVE DB
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => {
                const next = !autoSpeak;
                setAutoSpeak(next);
                if (!next) stopSpeaking();
              }}
              title={autoSpeak ? 'Auto-Voice Readback ON' : 'Auto-Voice Readback OFF'}
              style={{
                background: autoSpeak ? '#16a34a' : 'rgba(255,255,255,0.14)',
                border: 'none',
                color: '#fff',
                borderRadius: 7,
                padding: '5px 8px',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              {autoSpeak ? '🔊 Voice ON' : '🔇 Voice'}
            </button>
            <button
              type="button"
              onClick={() => onToggle(false)}
              title="Minimize AI Toolbar"
              style={{
                background: 'rgba(255,255,255,0.16)',
                border: 'none',
                color: '#fff',
                borderRadius: 7,
                width: 30,
                height: 30,
                fontSize: 14,
                fontWeight: 800,
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* One-Click Executive Briefings Bar */}
        <div
          style={{
            padding: '10px 12px',
            background: '#eff6ff',
            borderBottom: '1px solid #bfdbfe',
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          {QUICK_BRIEFS.map((b) => (
            <button
              key={b.label}
              type="button"
              disabled={loading}
              onClick={() => askAi(b.query, false)}
              style={{
                background: '#ffffff',
                border: '1px solid #93c5fd',
                color: '#1e3a8a',
                borderRadius: 99,
                padding: '4px 9px',
                fontSize: 10.5,
                fontWeight: 750,
              }}
            >
              {b.label}
            </button>
          ))}
        </div>

        {/* Conversation Feed */}
        <div ref={scrollRef} className="ai-copilot-body">
          {messages.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'ai-msg-user' : 'ai-msg-bot'}>
              {m.role === 'user' && m.viaVoice && (
                <div style={{ fontSize: 9.5, color: '#93c5fd', fontWeight: 800, marginBottom: 3 }}>
                  🎙️ SPOKEN VOICE QUERY
                </div>
              )}

              <div style={{ whiteSpace: 'pre-line' }}>{m.text}</div>

              {m.evidenceCards && m.evidenceCards.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 10 }}>
                  {m.evidenceCards.map((c, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #dbeafe',
                        borderRadius: 8,
                        padding: '6px 8px',
                      }}
                    >
                      <div style={{ fontSize: 9.5, fontWeight: 800, color: '#1e40af', textTransform: 'uppercase' }}>
                        {c.label}
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 900, color: '#0f172a', marginTop: 1 }}>{c.value}</div>
                      <div style={{ fontSize: 9.5, color: '#475569', lineHeight: 1.25 }}>{c.sub}</div>
                    </div>
                  ))}
                </div>
              )}

              {m.role === 'assistant' && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: 8,
                    paddingTop: 6,
                    borderTop: '1px solid #f1f5f9',
                    fontSize: 10,
                    color: '#64748b',
                  }}
                >
                  <span>{m.engine ? `✓ ${m.engine}` : m.timestamp}</span>
                  <button
                    type="button"
                    onClick={() => speakText(m.id, m.spokenSummary || m.text)}
                    style={{
                      background: speakingId === m.id ? '#fee2e2' : '#eff6ff',
                      color: speakingId === m.id ? '#b91c1c' : '#1d4ed8',
                      border: 'none',
                      borderRadius: 6,
                      padding: '3px 8px',
                      fontSize: 10.5,
                      fontWeight: 750,
                    }}
                  >
                    {speakingId === m.id ? '⏹ Stop Audio' : '🔊 Read Aloud'}
                  </button>
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="ai-msg-bot" style={{ color: '#1d4ed8', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
              <RobotIcon size={15} />
              <span>Querying live PostgreSQL &amp; preparing answer…</span>
            </div>
          )}
        </div>

        {/* Input & Voice Audio Footer */}
        <div className="ai-copilot-footer">
          {listening && (
            <div
              style={{
                background: '#fef2f2',
                border: '1px solid #fca5a5',
                color: '#b91c1c',
                borderRadius: 8,
                padding: '7px 10px',
                fontSize: 11.5,
                fontWeight: 750,
                marginBottom: 8,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span>🎙️ Listening ({voiceLang === 'en-IN' ? 'English-IN' : 'Tamil'})… Speak now!</span>
              <button
                type="button"
                onClick={toggleVoiceListening}
                style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, padding: '2px 8px', fontSize: 10.5, fontWeight: 700 }}
              >
                Stop
              </button>
            </div>
          )}

          {voiceError && (
            <div style={{ background: '#fff7ed', color: '#c2410c', border: '1px solid #fdba74', borderRadius: 8, padding: '6px 9px', fontSize: 11, marginBottom: 8 }}>
              {voiceError}
            </div>
          )}

          <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
            {speechSupported && (
              <button
                type="button"
                className={`ai-mic-btn ${listening ? 'listening' : ''}`}
                onClick={toggleVoiceListening}
                title={listening ? 'Stop Voice Recording' : 'Tap to Speak Your Question (Audio)'}
              >
                {listening ? '⏹' : '🎙️'}
              </button>
            )}

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  askAi(input, false);
                }
              }}
              placeholder={listening ? 'Listening to your voice…' : 'Type or tap 🎙️ to ask anything…'}
              style={{
                flex: 1,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1.5px solid #cbd5e1',
                fontSize: 12.5,
                outline: 'none',
                background: '#f8fafc',
              }}
            />

            <button
              type="button"
              className="primary"
              disabled={loading || !input.trim()}
              onClick={() => askAi(input, false)}
              style={{ height: 42, padding: '0 14px', borderRadius: 10 }}
            >
              Send
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, fontSize: 10.5, color: '#64748b' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Voice Lang:</span>
              <button
                type="button"
                onClick={() => setVoiceLang(voiceLang === 'en-IN' ? 'ta-IN' : 'en-IN')}
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  padding: '2px 7px',
                  fontSize: 10.5,
                  fontWeight: 750,
                  color: '#0f172a',
                }}
              >
                {voiceLang === 'en-IN' ? '🇮🇳 English (IN)' : '🇮🇳 Tamil'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setMessages((prev) => prev.slice(0, 1));
              }}
              style={{ background: 'transparent', border: 'none', color: '#64748b', fontSize: 10.5, fontWeight: 700 }}
            >
              Clear Chat
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
