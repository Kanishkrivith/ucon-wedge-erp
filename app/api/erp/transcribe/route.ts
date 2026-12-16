import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getGeminiApiKey } from '@/lib/ai/gemini-flash-extractor';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const TRANSCRIBE_PROMPT = `You are a precision speech-to-text transcriber for UCON Wedge Manufacturing Unit ERP (Chennai, India).
Listen carefully to the user's voice audio and transcribe their exact spoken question into clean, properly punctuated text.

DOMAIN VOCABULARY (use these exact spellings when heard):
- Company & Plant: UCON, UCON Wedge Unit, Perugudi Store, Chennai
- Material & Process: 20MnCr5, 20MnCr5H, 25mm round bar, 780mm rod, rod cutting, CNC turning, tapping, T1, T2, T3, slitting, S1, S2, S3, chamfering, spring assembly, heat treatment, case hardening, HRC, load testing, CAPEX, GST, PO, DC, GRN, inward, outward, WIP, heat lot
- Steel Vendors: NG Sales Corporation, Srinivasa Steel, Thirupathy Bright Industries, Material Point, Arihant Iron & Steel
- CNC & Cutting Vendors: Sri Murugan Industries (SMI), Everbright Engineering (EBE), Tooker Industry, MSN Engineering, Prema Engineering, DSM Engineering, Shivalakshmi Industries
- Heat Treatment Vendors: Unitherm Engineers, Techmat Enterprises
- Machinery & Tooling: Ace Micromatic, ReForm tapping machine, Accurate Engineering slitting machine, Steel Magic regrinder, Bhavya tap regrinder, ELGi compressor, slitting cutter, buttress tap, M13.2, M15.3, Alcrona, retaining spring, carbide insert, Castrol Ilocut, Belcool

RULES:
1. If the user speaks English, Indian English, Tamil, or mixed Tamil-English, output a clean, natural English question preserving their exact intent and numbers.
2. Output ONLY the transcribed question text. No quotes, no markdown, no prefixes like "Transcript:".
3. If the audio is silent or unintelligible noise, output an empty string.`;

async function transcribeWithModel(
  apiKey: string,
  model: string,
  mimeType: string,
  base64Audio: string,
  usePrompt: boolean
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const parts: any[] = [];
    if (usePrompt) parts.push({ text: TRANSCRIBE_PROMPT });
    parts.push({ inlineData: { mimeType, data: base64Audio } });

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.0, maxOutputTokens: 300 },
        }),
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return txt !== undefined ? txt : null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const apiKey = await getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured.' },
        { status: 503 }
      );
    }

    const formData = await req.formData();
    const audioFile = formData.get('audio') as Blob | null;
    if (!audioFile || audioFile.size === 0) {
      return NextResponse.json({ error: 'No audio recording received.' }, { status: 400 });
    }

    // Cap at 10 MB for safety
    if (audioFile.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Audio clip is too large (max 10 MB).' }, { status: 400 });
    }

    const arrayBuf = await audioFile.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuf).toString('base64');
    // Normalize mime type (strip codecs param like "audio/webm;codecs=opus" -> "audio/webm")
    const rawMime = audioFile.type || 'audio/webm';
    const mimeType = rawMime.split(';')[0].trim() || 'audio/webm';

    // Try fast domain-aware Gemini 3.1 Flash-Lite first (1.8s), then Gemini Transcribe 1 (1.0s), then Gemini 3.5 Flash-Lite
    const candidates: { model: string; usePrompt: boolean; label: string }[] = [
      { model: 'gemini-3.1-flash-lite', usePrompt: true, label: 'Gemini 3.1 Audio AI' },
      { model: 'gemini-transcribe-1', usePrompt: false, label: 'Gemini Transcribe 1' },
      { model: 'gemini-3.5-flash-lite', usePrompt: true, label: 'Gemini 3.5 Audio AI' },
    ];

    for (const c of candidates) {
      const transcript = await transcribeWithModel(apiKey, c.model, mimeType, base64Audio, c.usePrompt);
      if (transcript !== null) {
        const cleaned = transcript.replace(/^["']|["']$/g, '').trim();
        return NextResponse.json({
          ok: true,
          transcript: cleaned,
          engine: c.label,
        });
      }
    }

    return NextResponse.json(
      { error: 'Could not transcribe audio right now. Please try again or type your question.' },
      { status: 502 }
    );
  } catch (err: any) {
    console.error('POST /api/erp/transcribe error:', err);
    return NextResponse.json({ error: err.message || 'Audio transcription failed.' }, { status: 500 });
  }
}
