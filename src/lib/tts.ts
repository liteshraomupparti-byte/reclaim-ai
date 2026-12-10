/* eslint-disable @typescript-eslint/no-explicit-any */

export interface TTSOptions {
  voiceName?: string;
  rate?: number;
  pitch?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}

const PREFERRED_VOICE_HINTS = [
  'aria',
  'jenny',
  'guy',
  'google us english',
  'google uk english',
  'natural',
  'samantha',
  'zira',
  'david',
];

export function isTTSSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/#{1,6}\s*/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[•·]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getRankedVoices(): SpeechSynthesisVoice[] {
  if (!isTTSSupported()) return [];
  const all = window.speechSynthesis.getVoices();
  if (!all.length) return [];

  const en = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = en.length ? en : all;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    for (let i = 0; i < PREFERRED_VOICE_HINTS.length; i++) {
      if (name.includes(PREFERRED_VOICE_HINTS[i])) return 100 - i * 8;
    }
    return v.localService ? 10 : 25;
  };

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
}

export function subscribeVoices(cb: (voices: SpeechSynthesisVoice[]) => void): () => void {
  if (!isTTSSupported()) return () => {};
  const emit = () => cb(getRankedVoices());
  emit();
  window.speechSynthesis.addEventListener?.('voiceschanged', emit);
  return () => {
    window.speechSynthesis.removeEventListener?.('voiceschanged', emit);
  };
}

let activeSessionId = 0;
let chromeKeepAliveTimer: number | null = null;

function clearKeepAlive() {
  if (chromeKeepAliveTimer !== null) {
    window.clearInterval(chromeKeepAliveTimer);
    chromeKeepAliveTimer = null;
  }
}

export function stopSpeaking(): void {
  activeSessionId += 1;
  clearKeepAlive();
  if (isTTSSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function splitIntoChunks(text: string): string[] {
  const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((current + ' ' + trimmed).length > 220 && current) {
      chunks.push(current.trim());
      current = trimmed;
    } else {
      current = current ? `${current} ${trimmed}` : trimmed;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [text];
}

export function speakText(rawText: string, options: TTSOptions = {}): boolean {
  if (!isTTSSupported()) {
    options.onError?.('Text-to-speech is not supported in this browser.');
    return false;
  }

  const text = cleanTextForSpeech(rawText);
  if (!text) return false;

  stopSpeaking();
  const sessionId = activeSessionId;
  const voices = getRankedVoices();
  const chosenVoice =
    (options.voiceName && voices.find((v) => v.name === options.voiceName)) || voices[0] || null;

  const chunks = splitIntoChunks(text);
  let idx = 0;
  let started = false;

  // Workaround for Chrome SpeechSynthesis pausing after ~15 seconds
  chromeKeepAliveTimer = window.setInterval(() => {
    if (sessionId !== activeSessionId) {
      clearKeepAlive();
      return;
    }
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      window.speechSynthesis.resume();
    }
  }, 12000);

  const speakNext = () => {
    if (sessionId !== activeSessionId) return;
    if (idx >= chunks.length) {
      clearKeepAlive();
      options.onEnd?.();
      return;
    }

    const utter = new SpeechSynthesisUtterance(chunks[idx]);
    if (chosenVoice) utter.voice = chosenVoice;
    utter.lang = chosenVoice?.lang || 'en-US';
    utter.rate = options.rate ?? 1.02;
    utter.pitch = options.pitch ?? 1.0;

    utter.onstart = () => {
      if (sessionId !== activeSessionId) return;
      if (!started) {
        started = true;
        options.onStart?.();
      }
    };

    utter.onend = () => {
      if (sessionId !== activeSessionId) return;
      idx += 1;
      speakNext();
    };

    utter.onerror = (ev) => {
      if (sessionId !== activeSessionId) return;
      clearKeepAlive();
      if (ev.error !== 'interrupted' && ev.error !== 'canceled') {
        options.onError?.(`Voice playback error: ${ev.error}`);
      }
      options.onEnd?.();
    };

    window.speechSynthesis.speak(utter);
  };

  // Tiny delay after cancel() avoids a Chrome race condition where the first utterance drops
  window.setTimeout(speakNext, 40);
  return true;
}

// Speech-to-Text (Voice Input) helper
export function isVoiceInputSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as any;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startVoiceInput(callbacks: {
  onTranscript: (text: string, isFinal: boolean) => void;
  onEnd: () => void;
  onError?: (msg: string) => void;
}): (() => void) | null {
  const w = window as any;
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const recognition = new SpeechRec();
  recognition.lang = 'en-US';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event: any) => {
    let transcript = '';
    let isFinal = false;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    callbacks.onTranscript(transcript.trim(), isFinal);
  };

  recognition.onerror = (ev: any) => {
    if (ev.error === 'not-allowed') {
      callbacks.onError?.('Microphone permission denied.');
    } else if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
      callbacks.onError?.('Could not capture voice input.');
    }
    callbacks.onEnd();
  };

  recognition.onend = () => {
    callbacks.onEnd();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onEnd();
    return null;
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}
