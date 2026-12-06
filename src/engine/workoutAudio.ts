export type WorkoutSoundId = 'bell' | 'boxing' | 'whistle' | 'beep' | 'voice';

export interface WorkoutSoundOption {
  id: WorkoutSoundId;
  label: string;
  desc: string;
}

export const WORKOUT_SOUND_OPTIONS: WorkoutSoundOption[] = [
  { id: 'bell', label: '清脆叮咚', desc: '双音铃声' },
  { id: 'boxing', label: '拳击铃', desc: '洪亮金属钟' },
  { id: 'whistle', label: '教练哨', desc: '短促哨音' },
  { id: 'beep', label: '滴滴三连', desc: '电子提示音' },
  { id: 'voice', label: '语音播报', desc: '休息结束' },
];

type SoundClipKey = 'silent' | 'tick' | 'bell' | 'boxing' | 'whistle' | 'beep' | 'fanfare';

const SAMPLE_RATE = 22050;
const clipUrlCache = new Map<SoundClipKey, string>();
let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

function getSharedAudioEl(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
    sharedAudioEl.setAttribute('playsinline', 'true');
  }
  return sharedAudioEl;
}

function encodeWavUrl(samples: Float32Array): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

function addTone(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  freq: number,
  amp: number,
  decayRate = 6,
) {
  const startIdx = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
  const endIdx = Math.min(buf.length, Math.floor((startSec + durSec) * SAMPLE_RATE));
  const attackSamples = Math.max(1, Math.floor(0.012 * SAMPLE_RATE));
  for (let i = startIdx; i < endIdx; i++) {
    const t = (i - startIdx) / SAMPLE_RATE;
    const attack = Math.min(1, (i - startIdx) / attackSamples);
    const env = attack * Math.exp(-decayRate * t);
    buf[i] += Math.sin(2 * Math.PI * freq * t) * amp * env;
  }
}

function synthesizeClip(key: SoundClipKey): Float32Array {
  if (key === 'silent') {
    return new Float32Array(Math.floor(0.05 * SAMPLE_RATE));
  }
  if (key === 'tick') {
    const buf = new Float32Array(Math.floor(0.09 * SAMPLE_RATE));
    addTone(buf, 0, 0.085, 1050, 0.55, 18);
    return buf;
  }
  if (key === 'bell') {
    const buf = new Float32Array(Math.floor(0.8 * SAMPLE_RATE));
    addTone(buf, 0, 0.3, 660, 0.55, 7);
    addTone(buf, 0, 0.25, 1320, 0.22, 10);
    addTone(buf, 0.16, 0.58, 880, 0.65, 5);
    addTone(buf, 0.16, 0.45, 1760, 0.25, 8);
    return buf;
  }
  if (key === 'boxing') {
    const buf = new Float32Array(Math.floor(1.15 * SAMPLE_RATE));
    addTone(buf, 0, 1.1, 820, 0.55, 3.2);
    addTone(buf, 0, 0.9, 1240, 0.35, 4.2);
    addTone(buf, 0, 0.7, 1680, 0.25, 5.5);
    addTone(buf, 0, 0.55, 2110, 0.18, 7.0);
    return buf;
  }
  if (key === 'whistle') {
    const buf = new Float32Array(Math.floor(0.68 * SAMPLE_RATE));
    const bursts: Array<[number, number]> = [
      [0, 0.24],
      [0.3, 0.34],
    ];
    for (const [startSec, durSec] of bursts) {
      const sIdx = Math.floor(startSec * SAMPLE_RATE);
      const eIdx = Math.min(buf.length, Math.floor((startSec + durSec) * SAMPLE_RATE));
      for (let i = sIdx; i < eIdx; i++) {
        const t = (i - sIdx) / SAMPLE_RATE;
        const env = Math.min(1, t / 0.015) * Math.min(1, (durSec - t) / 0.025);
        const f = 2500 + 220 * Math.sin(2 * Math.PI * 36 * t);
        buf[i] += Math.sin(2 * Math.PI * f * t) * 0.65 * Math.max(0, env);
      }
    }
    return buf;
  }
  if (key === 'beep') {
    const buf = new Float32Array(Math.floor(0.75 * SAMPLE_RATE));
    addTone(buf, 0, 0.13, 880, 0.65, 10);
    addTone(buf, 0.18, 0.13, 880, 0.65, 10);
    addTone(buf, 0.36, 0.32, 1320, 0.75, 6);
    return buf;
  }
  // fanfare
  const buf = new Float32Array(Math.floor(0.95 * SAMPLE_RATE));
  addTone(buf, 0, 0.25, 523.25, 0.5, 6);
  addTone(buf, 0.12, 0.28, 659.25, 0.55, 6);
  addTone(buf, 0.24, 0.65, 783.99, 0.6, 4.2);
  addTone(buf, 0.24, 0.65, 1046.5, 0.3, 4.5);
  return buf;
}

function getClipUrl(key: SoundClipKey): string | null {
  if (typeof URL === 'undefined' || typeof Blob === 'undefined') return null;
  const cached = clipUrlCache.get(key);
  if (cached) return cached;
  const url = encodeWavUrl(synthesizeClip(key));
  clipUrlCache.set(key, url);
  return url;
}

function fallbackWebAudio(key: SoundClipKey): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const samples = synthesizeClip(key);
    const audioBuf = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
    audioBuf.copyToChannel(new Float32Array(samples), 0);
    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(ctx.destination);
    src.start();
  } catch {
    // ignore fallback errors
  }
}

function playCachedClip(key: SoundClipKey): void {
  const el = getSharedAudioEl();
  const url = getClipUrl(key);
  if (el && url) {
    try {
      el.src = url;
      el.currentTime = 0;
      el.volume = 1;
      const promise = el.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => fallbackWebAudio(key));
      }
      return;
    } catch {
      // fall through
    }
  }
  fallbackWebAudio(key);
}

function speakZh(text: string): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'zh-CN';
    utter.rate = 1.05;
    utter.volume = 1;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis errors
  }
}

export function unlockAudioContext(): void {
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const silentBuf = ctx.createBuffer(1, 1, SAMPLE_RATE);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
    }
    const el = getSharedAudioEl();
    const silentUrl = getClipUrl('silent');
    if (el && silentUrl && el.paused) {
      el.src = silentUrl;
      el.volume = 0.01;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          el.pause();
          el.currentTime = 0;
        }).catch(() => {
          // ignore autoplay restriction
        });
      }
    }
  } catch {
    // ignore audio unlock errors
  }
}

export function playCountdownTick(): void {
  playCachedClip('tick');
}

export function playRestDoneChime(soundId: WorkoutSoundId = 'bell'): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([140, 70, 200]);
    }
  } catch {
    // ignore vibration errors
  }

  if (soundId === 'voice') {
    playCachedClip('bell');
    speakZh('休息结束，开始下一组');
    return;
  }
  playCachedClip(soundId);
}

export function playWorkoutCompleteFanfare(soundId: WorkoutSoundId = 'bell'): void {
  playCachedClip('fanfare');
  if (soundId === 'voice') {
    speakZh('太棒了，今天训练全部完成');
  }
}

export async function acquireWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return null;
    return await navigator.wakeLock.request('screen');
  } catch {
    return null;
  }
}

export async function releaseWakeLock(sentinel: WakeLockSentinel | null): Promise<void> {
  try {
    if (sentinel && !sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // ignore wake lock release errors
  }
}
