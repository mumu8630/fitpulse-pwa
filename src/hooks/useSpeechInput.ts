import { useCallback, useEffect, useRef, useState } from 'react';
import type { SttConfig } from '../db/types';
import { transcribeAudioBlob } from '../engine/sttClient';

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(nav.standalone) || window.matchMedia?.('(display-mode: standalone)').matches;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

export function useSpeechInput(onFinalText: (text: string) => void, sttConfig?: SttConfig) {
  const cloudEnabled = Boolean(sttConfig?.enabled && sttConfig.apiKey.trim());
  const hasMediaRecorder =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const ctor = getSpeechCtor();
  const mode: 'cloud' | 'browser' = cloudEnabled ? 'cloud' : 'browser';
  const supported = cloudEnabled ? hasMediaRecorder : Boolean(ctor);

  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onFinalRef = useRef(onFinalText);
  onFinalRef.current = onFinalText;

  // Browser SpeechRecognition refs
  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestInterimRef = useRef('');
  const flushedRef = useRef(false);
  const browserStartTimeRef = useRef(0);
  const browserGotResultRef = useRef(false);

  // Cloud MediaRecorder refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cloudStartTimeRef = useRef(0);
  const cancelPendingStartRef = useRef(false);

  const releaseMediaStream = useCallback(() => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  }, []);

  const flushRemainingInterim = useCallback(() => {
    const leftover = latestInterimRef.current.trim();
    if (!flushedRef.current && leftover) {
      flushedRef.current = true;
      latestInterimRef.current = '';
      onFinalRef.current(leftover);
    }
  }, []);

  const stop = useCallback(() => {
    if (cloudEnabled) {
      cancelPendingStartRef.current = true;
      const mr = mediaRecorderRef.current;
      if (mr && mr.state !== 'inactive') {
        try {
          mr.stop();
        } catch {
          releaseMediaStream();
        }
      } else {
        releaseMediaStream();
      }
      setListening(false);
      return;
    }

    try {
      recRef.current?.stop();
    } catch {
      flushRemainingInterim();
    }
    setListening(false);
  }, [cloudEnabled, flushRemainingInterim, releaseMediaStream]);

  const startCloud = useCallback(async () => {
    if (!hasMediaRecorder || !sttConfig) {
      setError('当前环境不支持麦克风录音，请点输入框用手机键盘小话筒听写');
      return;
    }

    setError(null);
    setInterimText('');
    cancelPendingStartRef.current = false;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('无法获取麦克风权限，请在系统设置中允许访问麦克风');
      setListening(false);
      return;
    }

    if (cancelPendingStartRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      setListening(false);
      return;
    }

    mediaStreamRef.current = stream;
    chunksRef.current = [];
    cloudStartTimeRef.current = Date.now();

    const mimeType = pickSupportedMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onerror = () => {
      releaseMediaStream();
      setListening(false);
      setError('录音异常中断，请重试');
    };

    recorder.onstop = () => {
      const durationMs = Date.now() - cloudStartTimeRef.current;
      const recordedType = recorder.mimeType || mimeType || 'audio/mp4';
      const blob = new Blob(chunksRef.current, { type: recordedType });
      chunksRef.current = [];
      releaseMediaStream();
      setListening(false);

      if (durationMs < 300 || blob.size < 400) {
        setError('说话时间太短，请按住多说一会再松开');
        return;
      }

      setTranscribing(true);
      void transcribeAudioBlob(blob, sttConfig)
        .then((text) => {
          if (text) {
            onFinalRef.current(text);
          } else {
            setError('未识别到清晰语音，请靠近麦克风重试');
          }
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : '语音转文字失败');
        })
        .finally(() => {
          setTranscribing(false);
        });
    };

    mediaRecorderRef.current = recorder;
    try {
      recorder.start();
      setListening(true);
    } catch {
      releaseMediaStream();
      setListening(false);
      setError('启动录音失败，请重试');
    }
  }, [hasMediaRecorder, releaseMediaStream, sttConfig]);

  const startBrowser = useCallback(() => {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setError('当前浏览器不支持实时语音，请点输入框用手机键盘听写，或在「我的 → 语音转文字」配置云语音');
      return;
    }

    try {
      recRef.current?.stop();
    } catch {
      // ignore prior instance
    }

    setError(null);
    setInterimText('');
    latestInterimRef.current = '';
    flushedRef.current = false;
    browserStartTimeRef.current = Date.now();
    browserGotResultRef.current = false;

    const rec = new Ctor();
    rec.lang = 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (ev) => {
      browserGotResultRef.current = true;
      let interim = '';
      let finalChunk = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }
      latestInterimRef.current = interim;
      setInterimText(interim);
      if (finalChunk.trim()) {
        onFinalRef.current(finalChunk.trim());
        latestInterimRef.current = '';
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setError(
          isStandalonePwa()
            ? '桌面图标模式受 iOS 限制禁用了系统语音，请到「我的 → 语音转文字」开启云语音，或直接用键盘小话筒听写'
            : '请允许麦克风权限',
        );
      } else if (ev.error === 'no-speech') {
        setError('未检测到声音');
      } else if (ev.error !== 'aborted') {
        setError(`识别中断 (${ev.error})`);
      }
      flushRemainingInterim();
      setListening(false);
      setInterimText('');
    };

    rec.onend = () => {
      const elapsed = Date.now() - browserStartTimeRef.current;
      flushRemainingInterim();
      setListening(false);
      setInterimText('');
      if (isStandalonePwa() && elapsed < 600 && !browserGotResultRef.current) {
        setError('桌面图标模式被 iOS 限制了网页语音，请去「我的 → 语音转文字」免费配一下，或直接点输入框用键盘小话筒');
      }
    };

    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setError('启动录音失败，请重试');
      setListening(false);
    }
  }, [flushRemainingInterim]);

  const start = useCallback(() => {
    if (transcribing) return;
    if (cloudEnabled) {
      void startCloud();
    } else {
      startBrowser();
    }
  }, [cloudEnabled, startBrowser, startCloud, transcribing]);

  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      releaseMediaStream();
    };
  }, [releaseMediaStream]);

  return { supported, listening, transcribing, mode, interimText, error, start, stop, toggle };
}
