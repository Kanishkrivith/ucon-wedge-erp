'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { useGeminiVoiceInput } from './useGeminiVoiceInput';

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

/** Cleanly renders **bold** segments from Gemini responses without raw markdown asterisks */
export function FormattedAiText({ text }: { text: string }) {
  const lines = String(text || '').split('\n');
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      {lines.map((line, idx) => {
        if (!line.trim()) return <div key={idx} style={{ height: 4 }} />;
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <div key={idx} style={{ lineHeight: 1.55 }}>
            {parts.map((part, pIdx) =>
              part.startsWith('**') && part.endsWith('**') ? (
                <strong key={pIdx} style={{ fontWeight: 800, color: '#0b2345' }}>
                  {part.slice(2, -2)}
                </strong>
              ) : (
                <React.Fragment key={pIdx}>{part}</React.Fragment>
              )
            )}
          </div>
        );
      })}
    </div>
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
        'Welcome to **UCON AI Assistant** (Powered by Google Gemini + Live PostgreSQL).\n' +
        '• Type any question OR tap **🎙️** to dictate by voice, review the typed text, then press **Send**.\n' +
        '• Ask about daily machine output, any specific date, Sri Murugan steel stock, vendor pending balances, Heat Treatment, tools/springs, CAPEX, or cost per wedge.',
      spokenSummary:
        'Welcome to UCON AI Assistant. Tap the microphone to dictate your question, then click Send.',
      engine: 'Gemini AI · Live PostgreSQL',
      timestamp: 'Ready',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  // Studio-grade Gemini Audio dictation — NEVER auto-submits!
  const handleFinalTranscript = useCallback((cleanText: string) => {
    setInput(cleanText);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, []);

  const handleInterimTranscript = useCallback((draft: string) => {
    setInput(draft);
  }, []);

  const {
    recording,
    transcribing,
    seconds,
    voiceError,
    setVoiceError,
    toggleRecording,
  } = useGeminiVoiceInput({
    onTranscript: handleFinalTranscript,
    onInterim: handleInterimTranscript,
  });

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
      utter.lang = 'en-IN';
      utter.rate = 1.02;
      const voices = window.speechSynthesis.getVoices();
      const indianVoice =
        voices.find((v) => v.lang.toLowerCase().includes('en-in')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (indianVoice) utter.voice = indianVoice;
      utter.onstart = () => setSpeakingId(msgId);
      utter.onend = () => setSpeakingId(null);
      utter.onerror = () => setSpeakingId(null);
      window.speechSynthesis.speak(utter);
    },
    [speakingId, stopSpeaking]
  );

  const askAi = useCallback(
    async (queryText: string) => {
      const q = queryText.trim();
      if (!q || loading || recording || transcribing) return;

      stopSpeaking();
      setVoiceError('');
      setInput('');

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: q,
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
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: `Unable to reach AI Assistant right now: ${err.message}`,
            timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, recording, transcribing, pathname, setVoiceError, stopSpeaking]
  );

  // Listen for custom global event so any page can open the sidebar
  useEffect(() => {
    const handler = (e: any) => {
      onToggle(true);
      const customQuery = e?.detail?.query;
      if (customQuery) {
        askAi(customQuery);
      }
    };
    window.addEventListener('ucon-open-ai', handler);
    return () => window.removeEventListener('ucon-open-ai', handler);
  }, [onToggle, askAi]);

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
              GOOGLE GEMINI · LIVE POSTGRESQL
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
                GEMINI
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggle(false)}
            title="Minimize AI Assistant"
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

        {/* One-Click Quick Questions Bar */}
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
              disabled={loading || recording || transcribing}
              onClick={() => askAi(b.query)}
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
              {m.role === 'assistant' ? (
                <FormattedAiText text={m.text} />
              ) : (
                <div style={{ whiteSpace: 'pre-line' }}>{m.text}</div>
              )}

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
                    {speakingId === m.id ? '⏹ Stop' : '🔊 Listen'}
                  </button>
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="ai-msg-bot" style={{ color: '#1d4ed8', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
              <RobotIcon size={15} />
              <span>Gemini AI is analyzing live PostgreSQL data…</span>
            </div>
          )}
        </div>

        {/* Input & Gemini Voice Dictation Footer */}
        <div className="ai-copilot-footer">
          {recording && (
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
              <span>🎙️ Recording ({seconds}s)… Tap Stop when finished speaking</span>
              <button
                type="button"
                onClick={toggleRecording}
                style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, padding: '3px 9px', fontSize: 11, fontWeight: 800 }}
              >
                ⏹ Stop &amp; Type
              </button>
            </div>
          )}

          {transcribing && (
            <div
              style={{
                background: '#eff6ff',
                border: '1px solid #93c5fd',
                color: '#1e40af',
                borderRadius: 8,
                padding: '7px 10px',
                fontSize: 11.5,
                fontWeight: 750,
                marginBottom: 8,
              }}
            >
              ✨ Gemini Audio AI is transcribing your voice cleanly into the box…
            </div>
          )}

          {voiceError && (
            <div style={{ background: '#fff7ed', color: '#c2410c', border: '1px solid #fdba74', borderRadius: 8, padding: '6px 9px', fontSize: 11, marginBottom: 8 }}>
              {voiceError}
            </div>
          )}

          <div style={{ display: 'flex', gap: 7, alignItems: 'flex-end' }}>
            <button
              type="button"
              className={`ai-mic-btn ${recording ? 'listening' : ''}`}
              disabled={transcribing || loading}
              onClick={toggleRecording}
              title={recording ? 'Stop Recording & Transcribe' : 'Tap to Dictate by Voice (Gemini Audio AI)'}
            >
              {recording ? '⏹' : '🎙️'}
            </button>

            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  askAi(input);
                }
              }}
              placeholder={
                recording
                  ? 'Listening… tap ⏹ Stop when done speaking'
                  : transcribing
                  ? 'Transcribing with Gemini…'
                  : 'Type your question or tap 🎙️ to dictate, then click Send…'
              }
              style={{
                flex: 1,
                padding: '8px 11px',
                borderRadius: 10,
                border: recording ? '1.5px solid #dc2626' : '1.5px solid #cbd5e1',
                fontSize: 12.5,
                outline: 'none',
                background: '#f8fafc',
                resize: 'none',
                lineHeight: 1.4,
              }}
            />

            <button
              type="button"
              className="primary"
              disabled={loading || recording || transcribing || !input.trim()}
              onClick={() => askAi(input)}
              style={{ height: 42, padding: '0 14px', borderRadius: 10 }}
            >
              Send
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 7, fontSize: 10.5, color: '#64748b' }}>
            <span>Voice types cleanly first — press <b>Send</b> when ready</span>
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
