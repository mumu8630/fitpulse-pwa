export type WorkoutSoundId = 'marimba' | 'piano' | 'radar' | 'chime' | 'voice' | 'custom';

export interface WorkoutSoundOption {
  id: Exclude<WorkoutSoundId, 'custom'>;
  label: string;
  desc: string;
}

export const WORKOUT_SOUND_OPTIONS: WorkoutSoundOption[] = [
  { id: 'marimba', label: '马林巴', desc: '苹果风木琴' },
  { id: 'piano', label: '温暖钢琴', desc: '柔和和弦' },
  { id: 'radar', label: '雷达唤醒', desc: '闹钟节奏' },
  { id: 'chime', label: '水晶风铃', desc: '清透悦耳' },
  { id: 'voice', label: '清纯女声', desc: '甜美鼓励' },
];

type SynthClipKey = 'silent_loop' | 'tick' | 'marimba' | 'piano' | 'radar' | 'chime' | 'fanfare';

const SAMPLE_RATE = 22050;
const clipUrlCache = new Map<SynthClipKey, string>();

let alarmAudioEl: HTMLAudioElement | null = null;
let keepAliveAudioEl: HTMLAudioElement | null = null;
let tickAudioEl: HTMLAudioElement | null = null;
let coachAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;

let customRingtoneUrl: string | null = null;
let voiceLoopTimer: number | null = null;
let vibrateLoopTimer: number | null = null;
let previewStopTimer: number | null = null;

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

function createAudioEl(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  const el = new Audio();
  el.preload = 'auto';
  el.setAttribute('playsinline', 'true');
  return el;
}

function getAlarmAudioEl(): HTMLAudioElement | null {
  if (!alarmAudioEl) alarmAudioEl = createAudioEl();
  return alarmAudioEl;
}

function getKeepAliveAudioEl(): HTMLAudioElement | null {
  if (!keepAliveAudioEl) keepAliveAudioEl = createAudioEl();
  return keepAliveAudioEl;
}

function getTickAudioEl(): HTMLAudioElement | null {
  if (!tickAudioEl) tickAudioEl = createAudioEl();
  return tickAudioEl;
}

function getCoachAudioEl(): HTMLAudioElement | null {
  if (!coachAudioEl) coachAudioEl = createAudioEl();
  return coachAudioEl;
}

function coachUrl(filename: string): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}audio/coach/${filename}`;
}

function playCoachMp3(filename: string, fallbackText: string): void {
  const el = getCoachAudioEl();
  if (el) {
    try {
      el.loop = false;
      el.src = coachUrl(filename);
      el.currentTime = 0;
      el.volume = 1;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => speakZh(fallbackText));
      }
      return;
    } catch {
      // fall through
    }
  }
  speakZh(fallbackText);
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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

function addWarmNote(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  freq: number,
  amp: number,
  decayRate: number,
  overtoneWeight = 0.25,
) {
  const startIdx = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
  const endIdx = Math.min(buf.length, Math.floor((startSec + durSec) * SAMPLE_RATE));
  const attackSamples = Math.max(1, Math.floor(0.01 * SAMPLE_RATE));
  for (let i = startIdx; i < endIdx; i++) {
    const t = (i - startIdx) / SAMPLE_RATE;
    const attack = Math.min(1, (i - startIdx) / attackSamples);
    const tailFade = Math.min(1, (durSec - t) / 0.03);
    const env = attack * Math.max(0, tailFade) * Math.exp(-decayRate * t);
    const body = Math.sin(2 * Math.PI * freq * t);
    const overtone = Math.sin(2 * Math.PI * freq * 2 * t) * overtoneWeight * Math.exp(-decayRate * 1.4 * t);
    const mallet = Math.sin(2 * Math.PI * freq * 4 * t) * 0.1 * Math.exp(-35 * t);
    buf[i] += (body + overtone + mallet) * amp * env;
  }
}

function synthesizeClip(key: SynthClipKey): Float32Array {
  if (key === 'silent_loop') {
    // Ultra-quiet 2-second loop so Media Session stays alive without audible noise
    const buf = new Float32Array(Math.floor(2.0 * SAMPLE_RATE));
    buf[0] = 0.0002;
    return buf;
  }

  if (key === 'tick') {
    const buf = new Float32Array(Math.floor(0.09 * SAMPLE_RATE));
    addWarmNote(buf, 0, 0.08, 880, 0.35, 22, 0.15);
    return buf;
  }

  if (key === 'marimba') {
    // Cheerful Apple-style marimba arpeggio (~2.1s)
    const buf = new Float32Array(Math.floor(2.1 * SAMPLE_RATE));
    const notes: Array<[number, number]> = [
      [0.0, 523.25], // C5
      [0.14, 659.25], // E5
      [0.28, 783.99], // G5
      [0.42, 1046.5], // C6
      [0.64, 783.99], // G5
      [0.78, 659.25], // E5
      [0.92, 783.99], // G5
      [1.08, 1046.5], // C6
    ];
    for (const [t, f] of notes) {
      addWarmNote(buf, t, 0.55, f, 0.42, 6.5, 0.18);
    }
    return buf;
  }

  if (key === 'piano') {
    // Warm electric piano chord progression (~2.4s)
    const buf = new Float32Array(Math.floor(2.4 * SAMPLE_RATE));
    const chords: Array<[number, number[]]> = [
      [0.0, [349.23, 440.0, 523.25, 659.25]], // Fmaj7
      [0.65, [392.0, 493.88, 587.33, 659.25]], // G6
      [1.25, [523.25, 659.25, 783.99, 987.77]], // Cmaj7
    ];
    for (const [t, freqs] of chords) {
      freqs.forEach((f, idx) => {
        addWarmNote(buf, t + idx * 0.025, 0.95, f, 0.22, 3.2, 0.22);
      });
    }
    return buf;
  }

  if (key === 'radar') {
    // Classic 4-pulse radar alarm pattern (~1.8s)
    const buf = new Float32Array(Math.floor(1.8 * SAMPLE_RATE));
    const pulses: Array<[number, number]> = [
      [0.0, 1046.5],
      [0.18, 783.99],
      [0.36, 1046.5],
      [0.54, 1318.5],
      [0.92, 1046.5],
      [1.1, 783.99],
    ];
    for (const [t, f] of pulses) {
      addWarmNote(buf, t, 0.16, f, 0.45, 7.5, 0.3);
    }
    return buf;
  }

  if (key === 'chime') {
    // Airy wind-chime shimmer (~2.2s)
    const buf = new Float32Array(Math.floor(2.2 * SAMPLE_RATE));
    const notes: Array<[number, number]> = [
      [0.0, 659.25], // E5
      [0.12, 987.77], // B5
      [0.24, 1318.5], // E6
      [0.36, 1661.2], // G#6
      [0.75, 1318.5], // E6
      [0.95, 1975.5], // B6
    ];
    for (const [t, f] of notes) {
      addWarmNote(buf, t, 0.9, f, 0.28, 3.8, 0.15);
    }
    return buf;
  }

  // fanfare
  const buf = new Float32Array(Math.floor(1.1 * SAMPLE_RATE));
  addWarmNote(buf, 0.0, 0.35, 523.25, 0.4, 5.0, 0.2);
  addWarmNote(buf, 0.13, 0.35, 659.25, 0.42, 5.0, 0.2);
  addWarmNote(buf, 0.26, 0.75, 783.99, 0.45, 3.5, 0.22);
  addWarmNote(buf, 0.26, 0.75, 1046.5, 0.25, 3.8, 0.15);
  return buf;
}

function getClipUrl(key: SynthClipKey): string | null {
  if (typeof URL === 'undefined' || typeof Blob === 'undefined') return null;
  const cached = clipUrlCache.get(key);
  if (cached) return cached;
  const url = encodeWavUrl(synthesizeClip(key));
  clipUrlCache.set(key, url);
  return url;
}

export function setCustomRingtoneBlob(blob: Blob | null): void {
  if (customRingtoneUrl) {
    try {
      URL.revokeObjectURL(customRingtoneUrl);
    } catch {
      // ignore
    }
    customRingtoneUrl = null;
  }
  if (blob && typeof URL !== 'undefined') {
    customRingtoneUrl = URL.createObjectURL(blob);
  }
}

export function hasCustomRingtone(): boolean {
  return customRingtoneUrl !== null;
}

function resolveAlarmUrl(soundId: WorkoutSoundId): string | null {
  if (soundId === 'custom' && customRingtoneUrl) {
    return customRingtoneUrl;
  }
  const key: SynthClipKey =
    soundId === 'custom' || soundId === 'voice' ? 'marimba' : soundId;
  return getClipUrl(key);
}

function fallbackWebAudio(key: SynthClipKey): void {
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
    // ignore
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

    const silentUrl = getClipUrl('silent_loop');
    if (silentUrl) {
      for (const el of [getAlarmAudioEl(), getTickAudioEl(), getCoachAudioEl()]) {
        if (el && el.paused && !el.src) {
          el.src = silentUrl;
          el.volume = 0.01;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              el.pause();
              el.currentTime = 0;
            }).catch(() => {
              // ignore
            });
          }
        }
      }
    }
  } catch {
    // ignore
  }
}

export function updateBackgroundKeepAliveMeta(title: string, artist: string): void {
  try {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album: '练记 FitPulse',
      });
    }
  } catch {
    // ignore
  }
}

export function updateBackgroundKeepAliveProgress(
  remainingSec: number,
  totalSec: number,
  exerciseName: string,
): void {
  const s = Math.max(0, Math.ceil(remainingSec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  updateBackgroundKeepAliveMeta(`剩余 ${mm}:${ss} · 休息中`, exerciseName);

  try {
    if (
      typeof navigator !== 'undefined' &&
      'mediaSession' in navigator &&
      typeof navigator.mediaSession.setPositionState === 'function'
    ) {
      const safeTotal = Math.max(1, Math.round(totalSec));
      const elapsed = Math.max(0, Math.min(safeTotal, safeTotal - remainingSec));
      navigator.mediaSession.setPositionState({
        duration: safeTotal,
        playbackRate: 1,
        position: elapsed,
      });
    }
  } catch {
    // ignore position state errors
  }
}

export function startBackgroundKeepAlive(title: string, artist: string): void {
  const el = getKeepAliveAudioEl();
  const url = getClipUrl('silent_loop');
  if (el && url) {
    try {
      if (el.src !== url) el.src = url;
      el.loop = true;
      el.volume = 0.01;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // ignore autoplay error
        });
      }
    } catch {
      // ignore
    }
  }
  updateBackgroundKeepAliveMeta(title, artist);
  try {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
  } catch {
    // ignore
  }
}

export function stopBackgroundKeepAlive(): void {
  const el = getKeepAliveAudioEl();
  if (el) {
    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      // ignore
    }
  }
  try {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
  } catch {
    // ignore
  }
}

export function playCountdownTick(): void {
  const el = getTickAudioEl();
  const url = getClipUrl('tick');
  if (el && url) {
    try {
      el.loop = false;
      el.src = url;
      el.currentTime = 0;
      el.volume = 0.85;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => fallbackWebAudio('tick'));
      }
      return;
    } catch {
      // fall through
    }
  }
  fallbackWebAudio('tick');
}

export function stopAlarmLoop(): void {
  if (voiceLoopTimer !== null) {
    window.clearInterval(voiceLoopTimer);
    voiceLoopTimer = null;
  }
  if (vibrateLoopTimer !== null) {
    window.clearInterval(vibrateLoopTimer);
    vibrateLoopTimer = null;
  }
  if (previewStopTimer !== null) {
    window.clearTimeout(previewStopTimer);
    previewStopTimer = null;
  }
  for (const el of [getAlarmAudioEl(), getCoachAudioEl()]) {
    if (el) {
      try {
        el.loop = false;
        el.pause();
        el.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // ignore
  }
}

export function previewWorkoutSound(soundId: WorkoutSoundId): void {
  stopAlarmLoop();
  if (soundId === 'voice') {
    playCoachMp3('rest_done.mp3', '休息结束啦，开始下一组吧！');
    return;
  }

  const url = resolveAlarmUrl(soundId);
  const el = getAlarmAudioEl();
  if (el && url) {
    try {
      el.loop = false;
      el.src = url;
      el.currentTime = 0;
      el.volume = 1;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => fallbackWebAudio(soundId === 'custom' ? 'marimba' : soundId));
      }
      if (soundId === 'custom') {
        previewStopTimer = window.setTimeout(() => {
          stopAlarmLoop();
        }, 4500);
      }
      return;
    } catch {
      // fall through
    }
  }
  fallbackWebAudio(soundId === 'custom' ? 'marimba' : soundId);
}

export function startAlarmLoop(soundId: WorkoutSoundId): void {
  stopAlarmLoop();

  const pulseVibrate = () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([180, 90, 180]);
      }
    } catch {
      // ignore
    }
  };
  pulseVibrate();
  vibrateLoopTimer = window.setInterval(pulseVibrate, 2200);

  if (soundId === 'voice') {
    const triggerVoice = () => {
      playCoachMp3('rest_done.mp3', '休息结束啦，开始下一组吧！');
    };
    triggerVoice();
    voiceLoopTimer = window.setInterval(triggerVoice, 3200);
    return;
  }

  const url = resolveAlarmUrl(soundId);
  const el = getAlarmAudioEl();
  if (el && url) {
    try {
      el.loop = true;
      el.src = url;
      el.currentTime = 0;
      el.volume = 1;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => fallbackWebAudio(soundId === 'custom' ? 'marimba' : soundId));
      }
      return;
    } catch {
      // fall through
    }
  }
  fallbackWebAudio(soundId === 'custom' ? 'marimba' : soundId);
}

function pickRandom<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)] ?? list[0];
}

export function speakCoachCountdownHint(remainingSets: number, nextExerciseName?: string): void {
  if (nextExerciseName) {
    playCoachMp3('next_ex.mp3', `休息好啦，准备下一个动作，${nextExerciseName}，深呼吸哦！`);
    return;
  }
  if (remainingSets === 1) {
    const [file, text] = pickRandom<[string, string]>([
      ['last1_a.mp3', '加油！还有最后一组，咬牙冲完就拿下啦！'],
      ['last1_b.mp3', '最后一组咯，拿出最棒的状态，冲呀！'],
    ]);
    playCoachMp3(file, text);
    return;
  }
  if (remainingSets === 2) {
    const [file, text] = pickRandom<[string, string]>([
      ['last2_a.mp3', '加油！只剩最后两组啦，稳住节奏哦！'],
      ['last2_b.mp3', '还有两组就搞定啦，你可以的！'],
    ]);
    playCoachMp3(file, text);
  }
}

export function speakCoachExerciseDone(exerciseName: string): void {
  const [file, text] = pickRandom<[string, string]>([
    ['ex_done_a.mp3', `太棒啦！${exerciseName}全部完成，你超厉害的！`],
    ['ex_done_b.mp3', `干得漂亮，${exerciseName}拿下啦，继续保持哦！`],
  ]);
  playCoachMp3(file, text);
}

export function speakCoachWorkoutComplete(): void {
  const [file, text] = pickRandom<[string, string]>([
    ['all_done_a.mp3', '哇，你太棒啦！今天的训练全部完成，记得拉伸喝水哦！'],
    ['all_done_b.mp3', '完美收工！今天的每一滴汗水都算数，自律的你最棒啦！'],
  ]);
  playCoachMp3(file, text);
}

export function playWorkoutCompleteFanfare(
  soundId: WorkoutSoundId = 'marimba',
  coachEnabled = true,
): void {
  stopAlarmLoop();
  const el = getAlarmAudioEl();
  const url = getClipUrl('fanfare');
  if (el && url) {
    try {
      el.loop = false;
      el.src = url;
      el.currentTime = 0;
      el.volume = 1;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => fallbackWebAudio('fanfare'));
      }
    } catch {
      fallbackWebAudio('fanfare');
    }
  } else {
    fallbackWebAudio('fanfare');
  }
  if (coachEnabled || soundId === 'voice') {
    window.setTimeout(() => {
      speakCoachWorkoutComplete();
    }, 350);
  }
}

export const DEFAULT_IOS_SHORTCUT_NAME = '练记倒计时';

export function triggerIosShortcutTimer(
  seconds: number,
  shortcutName: string = DEFAULT_IOS_SHORTCUT_NAME,
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const safeSec = Math.max(1, Math.round(seconds));
  const cleanName = shortcutName.trim() || DEFAULT_IOS_SHORTCUT_NAME;
  const url = `shortcuts://run-shortcut?name=${encodeURIComponent(cleanName)}&input=text&text=${safeSec}`;
  try {
    const a = document.createElement('a');
    a.href = url;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      try {
        document.body.removeChild(a);
      } catch {
        // ignore
      }
    }, 300);
  } catch {
    try {
      window.location.href = url;
    } catch {
      // ignore
    }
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
    // ignore
  }
}
