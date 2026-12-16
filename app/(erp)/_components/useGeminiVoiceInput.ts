'use client';

import { useState, useRef, useCallback, useEffect } from 'react';

interface UseGeminiVoiceOptions {
  onTranscript: (text: string) => void;
  onInterim?: (text: string) => void;
}

/**
 * Studio-grade voice dictation hook powered by Gemini Audio AI (/api/erp/transcribe).
 * - Tap Mic to start recording (speaks as long as you want; pauses NEVER cut you off).
 * - Live draft preview appears while speaking on browsers with SpeechRecognition.
 * - Tap Stop -> Gemini transcribes the exact audio with UCON domain terms (20MnCr5, Sri Murugan, etc.)
 *   and places the clean text into the input box.
 * - NEVER auto-submits! User reviews/edits and clicks Ask AI / Send whenever ready.
 */
export function useGeminiVoiceInput({ onTranscript, onInterim }: UseGeminiVoiceOptions) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const srRef = useRef<any>(null);
  const draftRef = useRef<string>('');
  const timerRef = useRef<any>(null);

  const cleanupStreams = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (srRef.current) {
      try {
        srRef.current.onend = null;
        srRef.current.stop();
      } catch {}
      srRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cleanupStreams();
  }, [cleanupStreams]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupStreams();
      setRecording(false);
      if (draftRef.current.trim()) {
        onTranscript(draftRef.current.trim());
      }
    }
  }, [cleanupStreams, onTranscript]);

  const startRecording = useCallback(async () => {
    setVoiceError('');
    draftRef.current = '';

    if (typeof window === 'undefined') return;

    // Start MediaRecorder for studio-grade Gemini audio transcription
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;

        const preferredMimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
        const chosenMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
        const mr = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
        chunksRef.current = [];

        mr.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        mr.onstop = async () => {
          const capturedDraft = draftRef.current.trim();
          const mimeType = mr.mimeType || chosenMime || 'audio/webm';
          const audioBlob = new Blob(chunksRef.current, { type: mimeType });
          cleanupStreams();
          setRecording(false);
          setSeconds(0);

          if (audioBlob.size < 400) {
            if (capturedDraft) onTranscript(capturedDraft);
            else setVoiceError('Recording was too short. Tap Mic, speak clearly, then tap Stop.');
            return;
          }

          setTranscribing(true);
          try {
            const fd = new FormData();
            const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
            fd.append('audio', audioBlob, `voice.${ext}`);

            const res = await fetch('/api/erp/transcribe', { method: 'POST', body: fd });
            const json = await res.json();

            if (res.ok && json.transcript && String(json.transcript).trim()) {
              onTranscript(String(json.transcript).trim());
            } else if (capturedDraft) {
              // Fall back to live speech preview if Gemini returned blank
              onTranscript(capturedDraft);
            } else {
              setVoiceError(json.error || 'No clear speech detected. Please try again.');
            }
          } catch (err: any) {
            if (capturedDraft) {
              onTranscript(capturedDraft);
            } else {
              setVoiceError(err?.message || 'Could not transcribe audio.');
            }
          } finally {
            setTranscribing(false);
          }
        };

        mediaRecorderRef.current = mr;
        mr.start(250);
        setRecording(true);
        setSeconds(0);
        timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);

        // Optional live draft preview while recording (continuous, never stops or submits!)
        const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (SR) {
          try {
            const sr = new SR();
            sr.lang = 'en-IN';
            sr.continuous = true;
            sr.interimResults = true;
            sr.onresult = (ev: any) => {
              let full = '';
              for (let i = 0; i < ev.results.length; i++) {
                full += ev.results[i][0]?.transcript || '';
              }
              draftRef.current = full.trim();
              if (onInterim && draftRef.current) onInterim(draftRef.current);
            };
            sr.onerror = () => {};
            sr.start();
            srRef.current = sr;
          } catch {}
        }
        return;
      } catch (err: any) {
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setVoiceError('Microphone permission denied. Please click the lock icon in your browser bar and allow Microphone.');
          return;
        }
        setVoiceError(err?.message || 'Unable to access microphone.');
        return;
      }
    }

    setVoiceError('Audio recording is not supported in this browser. Please use Chrome, Edge, or Safari.');
  }, [cleanupStreams, onInterim, onTranscript]);

  const toggleRecording = useCallback(() => {
    if (recording) stopRecording();
    else startRecording();
  }, [recording, startRecording, stopRecording]);

  return {
    recording,
    transcribing,
    seconds,
    voiceError,
    setVoiceError,
    toggleRecording,
    stopRecording,
  };
}
