import { useCallback, useEffect, useRef, useState } from 'react';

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

export function useSpeechInput(onFinalText: (text: string) => void) {
  const ctor = getSpeechCtor();
  const supported = Boolean(ctor);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const onFinalRef = useRef(onFinalText);
  const latestInterimRef = useRef('');
  const flushedRef = useRef(false);
  onFinalRef.current = onFinalText;

  const flushRemainingInterim = useCallback(() => {
    const leftover = latestInterimRef.current.trim();
    if (!flushedRef.current && leftover) {
      flushedRef.current = true;
      latestInterimRef.current = '';
      onFinalRef.current(leftover);
    }
  }, []);

  const stop = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      flushRemainingInterim();
    }
    setListening(false);
  }, [flushRemainingInterim]);

  const start = useCallback(() => {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setError('当前浏览器不支持实时语音，请用 Safari 打开或直接打字');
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

    const rec = new Ctor();
    rec.lang = 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (ev) => {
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
        setError('请允许麦克风权限（若桌面图标模式受限，请用 Safari 打开）');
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
      flushRemainingInterim();
      setListening(false);
      setInterimText('');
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
    };
  }, []);

  return { supported, listening, interimText, error, start, stop, toggle };
}
