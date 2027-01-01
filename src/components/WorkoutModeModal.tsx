import {
  ArrowRight,
  BellRing,
  Check,
  Flame,
  Minimize2,
  Music,
  Plus,
  RotateCcw,
  SkipForward,
  Timer,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { deleteCustomRingtone, getCustomRingtone, saveCustomRingtone } from '../db/database';
import type { CustomExercise, SplitDayPlan, UserProfile } from '../db/types';
import { buildCheckinSummary, resolvePlanExerciseWeight } from '../engine/planParser';
import { buildExtraPlanExercise } from './ExtraWorkoutSheet';
import {
  acquireWakeLock,
  playCountdownTick,
  playWorkoutCompleteFanfare,
  previewWorkoutSound,
  releaseAllAudioSessions,
  releaseWakeLock,
  setCustomRingtoneBlob,
  speakCoachCountdownHint,
  speakCoachExerciseDone,
  startAlarmLoop,
  startBackgroundKeepAlive,
  stopAlarmLoop,
  stopBackgroundKeepAlive,
  unlockAudioContext,
  updateBackgroundKeepAliveMeta,
  updateBackgroundKeepAliveProgress,
  WORKOUT_SOUND_OPTIONS,
  type WorkoutSoundId,
} from '../engine/workoutAudio';
import {
  cancelRestPush,
  disableWorkoutPush,
  enableWorkoutPush,
  isWebPushEnabled,
  scheduleRestPush,
  sendTestWorkoutPush,
} from '../engine/workoutPush';
import {
  completeOneSet,
  initSessionProgress,
  toCheckinStates,
  undoOneSet,
} from '../engine/workoutSession';

interface WorkoutModeModalProps {
  open: boolean;
  day: SplitDayPlan;
  profile: UserProfile;
  isExtraMode?: boolean;
  isPureCounter?: boolean;
  customExercises?: CustomExercise[];
  initialProgress: Record<string, number>;
  initialElapsedSec?: number;
  onElapsedChange?: (elapsedSec: number) => void;
  onUpdateExerciseRest?: (exerciseId: string, seconds: number) => Promise<void>;
  onProgressChange: (progress: Record<string, number>) => void;
  onFinishCheckin: (
    progress: Record<string, number>,
    durationMin: number,
    overrideDay?: SplitDayPlan,
  ) => Promise<void>;
  onClose: () => void;
}

type ModalPhase = 'ready' | 'resting' | 'alarming' | 'exercise_done' | 'resting_next' | 'summary';

const REST_SECONDS_KEY = 'fitpulse_rest_seconds_v1';
const SOUND_ENABLED_KEY = 'fitpulse_workout_sound_v1';
const SOUND_ID_KEY = 'fitpulse_workout_sound_id_v2';
const TICKS_ENABLED_KEY = 'fitpulse_workout_ticks_v1';
const BG_KEEPALIVE_KEY = 'fitpulse_workout_bg_keepalive_v2';
const COACH_VOICE_KEY = 'fitpulse_workout_coach_v1';
const MIN_SET_GUARD_KEY = 'fitpulse_workout_min_set_guard_v1';
const REST_PRESETS = [60, 90, 120];
const GUARD_PRESETS = [0, 3, 5, 8, 10];

function loadSavedRestSeconds(): number {
  try {
    const raw = localStorage.getItem(REST_SECONDS_KEY);
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 5 && val <= 600) return Math.round(val);
  } catch {
    // ignore
  }
  return 60;
}

function loadSavedSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_ENABLED_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

function loadSavedSoundId(): WorkoutSoundId {
  try {
    const raw = localStorage.getItem(SOUND_ID_KEY) as WorkoutSoundId | null;
    if (raw === 'custom' || (raw && WORKOUT_SOUND_OPTIONS.some((o) => o.id === raw))) return raw;
  } catch {
    // ignore
  }
  return 'marimba';
}

function loadSavedTicksEnabled(): boolean {
  try {
    const raw = localStorage.getItem(TICKS_ENABLED_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

function loadSavedBgKeepAlive(): boolean {
  try {
    return localStorage.getItem(BG_KEEPALIVE_KEY) === 'true';
  } catch {
    return false;
  }
}

function loadSavedCoachVoice(): boolean {
  try {
    const raw = localStorage.getItem(COACH_VOICE_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

function loadSavedMinSetGuardSec(): number {
  try {
    const raw = localStorage.getItem(MIN_SET_GUARD_KEY);
    if (raw !== null) {
      const val = Number(raw);
      if (Number.isFinite(val) && val >= 0 && val <= 30) return Math.round(val);
    }
  } catch {
    // ignore
  }
  return 5;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function WorkoutModeModal({
  open,
  day,
  profile,
  isExtraMode = false,
  isPureCounter = false,
  customExercises = [],
  initialProgress,
  initialElapsedSec = 0,
  onElapsedChange,
  onUpdateExerciseRest,
  onProgressChange,
  onFinishCheckin,
  onClose,
}: WorkoutModeModalProps) {
  const [progress, setProgress] = useState<Record<string, number>>(() =>
    initSessionProgress(day.exercises, initialProgress),
  );
  const [activeExId, setActiveExId] = useState<string>(() => day.exercises[0]?.id ?? '');
  const [phase, setPhase] = useState<ModalPhase>('ready');
  const [nextExIdAfterDone, setNextExIdAfterDone] = useState<string | null>(null);

  const [defaultRestSeconds, setDefaultRestSeconds] = useState<number>(loadSavedRestSeconds);
  const [localRestOverrides, setLocalRestOverrides] = useState<Record<string, number>>({});
  const [extraSetsByEx, setExtraSetsByEx] = useState<Record<string, number>>({});
  const [postRestChoice, setPostRestChoice] = useState<'next' | 'extra'>('next');
  const [restDraft, setRestDraft] = useState<string>('60');
  const [showRestConfig, setShowRestConfig] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(loadSavedSoundEnabled);
  const [soundId, setSoundId] = useState<WorkoutSoundId>(loadSavedSoundId);
  const [ticksEnabled, setTicksEnabled] = useState<boolean>(loadSavedTicksEnabled);
  const [bgKeepAliveEnabled, setBgKeepAliveEnabled] = useState<boolean>(loadSavedBgKeepAlive);
  const [coachVoiceEnabled, setCoachVoiceEnabled] = useState<boolean>(loadSavedCoachVoice);
  const [webPushEnabled, setWebPushEnabled] = useState<boolean>(isWebPushEnabled);
  const [webPushBusy, setWebPushBusy] = useState(false);
  const [webPushHint, setWebPushHint] = useState<string | null>(null);
  const [customRingtoneName, setCustomRingtoneName] = useState<string | null>(null);
  const [showSoundConfig, setShowSoundConfig] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [minSetGuardSec, setMinSetGuardSec] = useState<number>(loadSavedMinSetGuardSec);
  const [guardRemainingSec, setGuardRemainingSec] = useState<number>(0);
  const [guardBlockedMsg, setGuardBlockedMsg] = useState<string | null>(null);
  const readyEnteredAtRef = useRef<number>(Date.now());
  const guardMsgTimerRef = useRef<number | null>(null);

  const [restTotalSec, setRestTotalSec] = useState<number>(60);
  const [restRemainingSec, setRestRemainingSec] = useState<number>(0);
  const restEndAtRef = useRef<number | null>(null);
  const lastTickSecondRef = useRef<number | null>(null);
  const lastMetaSecondRef = useRef<number | null>(null);
  const restTotalSecRef = useRef<number>(60);
  restTotalSecRef.current = restTotalSec;
  const coachSpokenForRestRef = useRef(false);
  const pendingNextExAfterAlarmRef = useRef<string | null>(null);
  const pendingExtraExAfterAlarmRef = useRef<string | null>(null);
  const postRestChoiceRef = useRef(postRestChoice);
  postRestChoiceRef.current = postRestChoice;
  const ringtoneFileInputRef = useRef<HTMLInputElement | null>(null);
  const sessionStartAtRef = useRef<number>(Date.now());
  const baseElapsedSecRef = useRef<number>(initialElapsedSec);
  const [elapsedSec, setElapsedSec] = useState<number>(initialElapsedSec);
  const [submitting, setSubmitting] = useState(false);
  const [summaryNameDraft, setSummaryNameDraft] = useState('');

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const soundIdRef = useRef(soundId);
  soundIdRef.current = soundId;
  const ticksRef = useRef(ticksEnabled);
  ticksRef.current = ticksEnabled;
  const bgKeepAliveRef = useRef(bgKeepAliveEnabled);
  bgKeepAliveRef.current = bgKeepAliveEnabled;
  const coachVoiceRef = useRef(coachVoiceEnabled);
  coachVoiceRef.current = coachVoiceEnabled;
  const webPushRef = useRef(webPushEnabled);
  webPushRef.current = webPushEnabled;

  // Hydrate when modal transitions to open
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      const hydrated = initSessionProgress(day.exercises, initialProgress);
      setProgress(hydrated);
      const firstUnfinished =
        day.exercises.find((e) => (hydrated[e.id] ?? 0) < e.targetSets) ?? day.exercises[0];
      setActiveExId(firstUnfinished?.id ?? '');
      const allDone =
        day.exercises.length > 0 &&
        day.exercises.every((e) => (hydrated[e.id] ?? 0) >= e.targetSets);
      setPhase(allDone ? 'summary' : 'ready');
      setNextExIdAfterDone(null);
      restEndAtRef.current = null;
      baseElapsedSecRef.current = initialElapsedSec;
      sessionStartAtRef.current = Date.now();
      setElapsedSec(initialElapsedSec);
      setShowRestConfig(false);
      setLocalRestOverrides({});
      setExtraSetsByEx({});
      setPostRestChoice('next');
      setShowSoundConfig(false);
      setMinimized(false);
      setSummaryNameDraft('');
      lastTickSecondRef.current = null;
      pendingNextExAfterAlarmRef.current = null;
      pendingExtraExAfterAlarmRef.current = null;
      stopAlarmLoop();
      stopBackgroundKeepAlive();
      void getCustomRingtone().then((rt) => {
        if (rt?.blob) {
          setCustomRingtoneBlob(rt.blob);
          setCustomRingtoneName(rt.name);
        } else {
          setCustomRingtoneBlob(null);
          setCustomRingtoneName(null);
          if (soundIdRef.current === 'custom') {
            setSoundId('marimba');
          }
        }
      });
    }
    prevOpenRef.current = open;
  }, [open, day, initialProgress, initialElapsedSec]);

  useEffect(() => {
    if (!open) {
      releaseAllAudioSessions();
      void cancelRestPush();
    }
    return () => {
      releaseAllAudioSessions();
      void cancelRestPush();
    };
  }, [open]);

  // Release iOS AVAudioSession immediately when backgrounded unless silent keep-alive is explicitly enabled during rest
  useEffect(() => {
    const onVisibilityRelease = () => {
      if (document.visibilityState !== 'hidden') return;
      const isActiveRest = phase === 'resting' || phase === 'resting_next' || phase === 'alarming';
      if (!open || !bgKeepAliveRef.current || !isActiveRest) {
        releaseAllAudioSessions();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityRelease);
    return () => document.removeEventListener('visibilitychange', onVisibilityRelease);
  }, [open, phase]);

  // Live total workout elapsed timer (training + rest)
  useEffect(() => {
    if (!open || phase === 'summary') return;
    const updateElapsed = () => {
      const total =
        baseElapsedSecRef.current +
        Math.max(0, Math.floor((Date.now() - sessionStartAtRef.current) / 1000));
      setElapsedSec(total);
    };
    updateElapsed();
    const id = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(id);
  }, [open, phase]);

  useEffect(() => {
    try {
      localStorage.setItem(REST_SECONDS_KEY, String(defaultRestSeconds));
    } catch {
      // ignore
    }
  }, [defaultRestSeconds]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_ENABLED_KEY, String(soundEnabled));
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_ID_KEY, soundId);
    } catch {
      // ignore
    }
  }, [soundId]);

  useEffect(() => {
    try {
      localStorage.setItem(TICKS_ENABLED_KEY, String(ticksEnabled));
    } catch {
      // ignore
    }
  }, [ticksEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(BG_KEEPALIVE_KEY, String(bgKeepAliveEnabled));
    } catch {
      // ignore
    }
  }, [bgKeepAliveEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(COACH_VOICE_KEY, String(coachVoiceEnabled));
    } catch {
      // ignore
    }
  }, [coachVoiceEnabled]);

  // Screen Wake Lock while open
  useEffect(() => {
    if (!open) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const lock = async () => {
      const s = await acquireWakeLock();
      if (cancelled) {
        await releaseWakeLock(s);
      } else {
        sentinel = s;
      }
    };
    void lock();

    const onVis = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void lock();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void releaseWakeLock(sentinel);
    };
  }, [open]);

  const effectiveExercises = useMemo(
    () =>
      day.exercises.map((e) => ({
        ...e,
        targetSets: e.targetSets + (extraSetsByEx[e.id] ?? 0),
      })),
    [day.exercises, extraSetsByEx],
  );

  const activeEx = useMemo(
    () => effectiveExercises.find((e) => e.id === activeExId) ?? effectiveExercises[0],
    [effectiveExercises, activeExId],
  );
  const activeExRef = useRef(activeEx);
  activeExRef.current = activeEx;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const nextExObjForTick = nextExIdAfterDone
    ? effectiveExercises.find((e) => e.id === nextExIdAfterDone) ?? null
    : null;
  const nextExObjRef = useRef(nextExObjForTick);
  nextExObjRef.current = nextExObjForTick;

  const finishRestPhase = useCallback(
    (playSound: boolean) => {
      restEndAtRef.current = null;
      lastTickSecondRef.current = null;
      lastMetaSecondRef.current = null;
      coachSpokenForRestRef.current = false;
      setRestRemainingSec(0);
      if (webPushRef.current) {
        void cancelRestPush();
      }

      if (playSound && soundRef.current) {
        if (phase === 'resting_next') {
          if (postRestChoiceRef.current === 'extra' && activeExRef.current) {
            pendingNextExAfterAlarmRef.current = null;
            pendingExtraExAfterAlarmRef.current = activeExRef.current.id;
          } else {
            pendingNextExAfterAlarmRef.current = nextExIdAfterDone;
            pendingExtraExAfterAlarmRef.current = null;
          }
          setNextExIdAfterDone(null);
        } else {
          pendingNextExAfterAlarmRef.current = null;
          pendingExtraExAfterAlarmRef.current = null;
        }
        startAlarmLoop(soundIdRef.current);
        updateBackgroundKeepAliveMeta('🔔 休息结束！', `${activeEx?.name ?? '下一组'} 开始训练`);
        setPhase('alarming');
        return;
      }

      stopAlarmLoop();
      stopBackgroundKeepAlive();
      if (phase === 'resting_next') {
        if (postRestChoiceRef.current === 'extra' && activeExRef.current) {
          const targetId = activeExRef.current.id;
          setExtraSetsByEx((prev) => ({ ...prev, [targetId]: (prev[targetId] ?? 0) + 1 }));
        } else if (nextExIdAfterDone) {
          setActiveExId(nextExIdAfterDone);
        }
        setNextExIdAfterDone(null);
        setPostRestChoice('next');
      }
      setPhase('ready');
    },
    [nextExIdAfterDone, phase, activeEx?.name],
  );

  const handleStopAlarmAndResume = () => {
    stopAlarmLoop();
    stopBackgroundKeepAlive();
    if (pendingExtraExAfterAlarmRef.current) {
      const targetId = pendingExtraExAfterAlarmRef.current;
      pendingExtraExAfterAlarmRef.current = null;
      setExtraSetsByEx((prev) => ({ ...prev, [targetId]: (prev[targetId] ?? 0) + 1 }));
    } else if (pendingNextExAfterAlarmRef.current) {
      setActiveExId(pendingNextExAfterAlarmRef.current);
      pendingNextExAfterAlarmRef.current = null;
    }
    setPostRestChoice('next');
    setPhase('ready');
  };

  // Anti-misclick cooldown right after entering ready state (opening workout, finishing rest, or switching exercise)
  useEffect(() => {
    if (!open || phase !== 'ready') {
      setGuardRemainingSec(0);
      setGuardBlockedMsg(null);
      return;
    }
    if (minSetGuardSec <= 0) {
      setGuardRemainingSec(0);
      setGuardBlockedMsg(null);
      return;
    }
    const enteredAt = Date.now();
    readyEnteredAtRef.current = enteredAt;
    setGuardRemainingSec(minSetGuardSec);
    setGuardBlockedMsg(null);

    const id = window.setInterval(() => {
      const rem = (enteredAt + minSetGuardSec * 1000 - Date.now()) / 1000;
      if (rem <= 0) {
        setGuardRemainingSec(0);
        setGuardBlockedMsg(null);
        window.clearInterval(id);
      } else {
        setGuardRemainingSec(rem);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [open, phase, activeExId, minSetGuardSec]);

  useEffect(() => {
    return () => {
      if (guardMsgTimerRef.current !== null) window.clearTimeout(guardMsgTimerRef.current);
    };
  }, []);

  // Timestamp-based countdown interval
  useEffect(() => {
    if (!open || (phase !== 'resting' && phase !== 'resting_next')) return;

    const tick = () => {
      const endAt = restEndAtRef.current;
      if (!endAt) return;
      const rem = (endAt - Date.now()) / 1000;
      if (rem <= 0) {
        finishRestPhase(true);
      } else {
        setRestRemainingSec(rem);
        if (rem <= 5.2 && rem > 3.2 && !coachSpokenForRestRef.current) {
          coachSpokenForRestRef.current = true;
          if (soundRef.current && coachVoiceRef.current) {
            if (phase === 'resting_next' && nextExObjRef.current) {
              speakCoachCountdownHint(0, nextExObjRef.current.name);
            } else if (activeExRef.current) {
              const ex = activeExRef.current;
              const remSets = Math.max(0, ex.targetSets - (progressRef.current[ex.id] ?? 0));
              if (remSets === 1 || remSets === 2) {
                speakCoachCountdownHint(remSets);
              }
            }
          }
        }
        const ceilSec = Math.ceil(rem);
        if (lastMetaSecondRef.current !== ceilSec) {
          lastMetaSecondRef.current = ceilSec;
          if (bgKeepAliveRef.current) {
            updateBackgroundKeepAliveProgress(
              rem,
              restTotalSecRef.current,
              activeExRef.current?.name ?? '训练中',
            );
          }
        }
        if (ceilSec <= 3 && ceilSec >= 1 && lastTickSecondRef.current !== ceilSec) {
          lastTickSecondRef.current = ceilSec;
          if (soundRef.current && ticksRef.current) {
            playCountdownTick();
          }
        }
      }
    };

    tick();
    const id = window.setInterval(tick, 200);
    const onVisTick = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisTick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisTick);
    };
  }, [open, phase, finishRestPhase]);

  const startRest = (
    targetPhase: 'resting' | 'resting_next',
    durationSec: number,
    nextExerciseName?: string,
  ) => {
    stopAlarmLoop();
    unlockAudioContext();
    const safeSec = Math.max(5, Math.round(durationSec));
    const endAt = Date.now() + safeSec * 1000;
    lastTickSecondRef.current = null;
    lastMetaSecondRef.current = null;
    coachSpokenForRestRef.current = false;
    restEndAtRef.current = endAt;
    restTotalSecRef.current = safeSec;
    setRestTotalSec(safeSec);
    setRestRemainingSec(safeSec);
    setPhase(targetPhase);
    const displayTarget = nextExerciseName ?? activeEx?.name ?? '下一组';
    if (bgKeepAliveRef.current) {
      startBackgroundKeepAlive(
        '组间休息倒计时',
        nextExerciseName ? `下一项 · ${nextExerciseName}` : `${displayTarget} · 准备下一组`,
      );
      updateBackgroundKeepAliveProgress(safeSec, safeSec, displayTarget);
    }
    if (webPushRef.current) {
      void scheduleRestPush({
        fireAtMs: endAt,
        title: '🔔 休息结束！',
        body: nextExerciseName ? `准备下一个动作：${nextExerciseName}` : `${displayTarget} 开始训练`,
      });
    }
  };

  const adjustRest = (deltaSec: number) => {
    unlockAudioContext();
    if (!restEndAtRef.current) return;
    lastTickSecondRef.current = null;
    lastMetaSecondRef.current = null;
    const nextEnd = Math.max(Date.now() + 1000, restEndAtRef.current + deltaSec * 1000);
    restEndAtRef.current = nextEnd;
    const newRem = (nextEnd - Date.now()) / 1000;
    setRestRemainingSec(newRem);
    if (newRem > restTotalSec) setRestTotalSec(Math.ceil(newRem));
    if (webPushRef.current) {
      const nextName = phase === 'resting_next' ? nextExObjRef.current?.name : undefined;
      void scheduleRestPush({
        fireAtMs: nextEnd,
        title: '🔔 休息结束！',
        body: nextName
          ? `准备下一个动作：${nextName}`
          : `${activeEx?.name ?? '下一组'} 开始训练`,
      });
    }
  };

  const activeRestSec =
    (activeEx ? localRestOverrides[activeEx.id] : undefined) ??
    activeEx?.restSeconds ??
    defaultRestSeconds;

  const totalDoneSets = useMemo(
    () => effectiveExercises.reduce((s, e) => s + Math.min(e.targetSets, progress[e.id] ?? 0), 0),
    [effectiveExercises, progress],
  );

  const effectiveSummaryDay = useMemo(() => {
    const trimmed = summaryNameDraft.trim();
    if (!isPureCounter || !trimmed || effectiveExercises.length === 0) {
      return {
        ...day,
        exercises: effectiveExercises,
      };
    }
    const baseEx = effectiveExercises[0];
    const resolvedEx = {
      ...buildExtraPlanExercise(
        trimmed,
        baseEx.targetReps,
        baseEx.targetSets,
        baseEx.restSeconds ?? defaultRestSeconds,
        customExercises,
      ),
      id: baseEx.id,
    };
    return {
      ...day,
      name: `加练 · ${resolvedEx.name}`,
      exercises: [resolvedEx],
    };
  }, [isPureCounter, summaryNameDraft, day, effectiveExercises, defaultRestSeconds, customExercises]);

  const summaryData = useMemo(() => {
    const checkinStates = toCheckinStates(effectiveSummaryDay.exercises, progress);
    return buildCheckinSummary(effectiveSummaryDay, checkinStates, profile);
  }, [effectiveSummaryDay, progress, profile]);

  if (!open || !activeEx) return null;

  const doneSetsForActive = progress[activeEx.id] ?? 0;
  const currentSetNumber = Math.min(doneSetsForActive + 1, activeEx.targetSets);
  const isOnFinalSet = doneSetsForActive + 1 >= activeEx.targetSets;
  const resolvedWeight = resolvePlanExerciseWeight(activeEx, profile);

  const applyRestForActive = (sec: number) => {
    const clamped = Math.min(600, Math.max(5, Math.round(sec)));
    setDefaultRestSeconds(clamped);
    setLocalRestOverrides((prev) => ({ ...prev, [activeEx.id]: clamped }));
    setRestDraft(String(clamped));
    if (onUpdateExerciseRest) {
      void onUpdateExerciseRest(activeEx.id, clamped);
    }
  };

  const handleCompleteSet = () => {
    if (minSetGuardSec > 0) {
      const remMs = readyEnteredAtRef.current + minSetGuardSec * 1000 - Date.now();
      if (remMs > 0) {
        const secLeft = Math.ceil(remMs / 1000);
        setGuardBlockedMsg(`防误触保护中，${secLeft} 秒后可点击`);
        if (guardMsgTimerRef.current !== null) window.clearTimeout(guardMsgTimerRef.current);
        guardMsgTimerRef.current = window.setTimeout(() => setGuardBlockedMsg(null), 1600);
        return;
      }
    }
    unlockAudioContext();
    const res = completeOneSet(effectiveExercises, progress, activeEx.id);
    setProgress(res.nextProgress);
    onProgressChange(res.nextProgress);

    if (res.isAllCompleted) {
      if (soundEnabled) playWorkoutCompleteFanfare(soundIdRef.current, coachVoiceEnabled);
      setPhase('summary');
      return;
    }

    if (res.isLastSetOfExercise) {
      const nextEx = res.nextUnfinishedExerciseId
        ? effectiveExercises.find((e) => e.id === res.nextUnfinishedExerciseId) ?? null
        : null;
      if (soundEnabled && coachVoiceEnabled) {
        speakCoachExerciseDone(activeEx.name);
      }
      setPostRestChoice('next');
      setNextExIdAfterDone(res.nextUnfinishedExerciseId);
      startRest('resting_next', activeRestSec, nextEx?.name);
      return;
    }

    startRest('resting', activeRestSec);
  };

  const handleSelectPostRestChoice = (choice: 'next' | 'extra') => {
    setPostRestChoice(choice);
    if (!activeEx) return;
    const isExtra = choice === 'extra';
    const nextName = nextExObjRef.current?.name;
    if (bgKeepAliveRef.current) {
      updateBackgroundKeepAliveMeta(
        '组间休息倒计时',
        isExtra
          ? `${activeEx.name} · 结束后加练 1 组`
          : nextName
            ? `下一项 · ${nextName}`
            : '准备下一项',
      );
    }
    if (webPushRef.current && restEndAtRef.current && restEndAtRef.current > Date.now()) {
      void scheduleRestPush({
        fireAtMs: restEndAtRef.current,
        title: '🔔 休息结束！',
        body: isExtra
          ? `${activeEx.name} 加练 1 组 开始训练`
          : nextName
            ? `准备下一个动作：${nextName}`
            : '开始下一组训练',
      });
    }
  };

  const handleAddExtraSet = (startFreshRest = false) => {
    if (!activeEx) return;
    unlockAudioContext();
    setExtraSetsByEx((prev) => ({
      ...prev,
      [activeEx.id]: (prev[activeEx.id] ?? 0) + 1,
    }));
    setNextExIdAfterDone(null);
    pendingNextExAfterAlarmRef.current = null;
    if (startFreshRest || !restEndAtRef.current || restEndAtRef.current <= Date.now()) {
      startRest('resting', activeRestSec);
      return;
    }
    setPhase('resting');
    if (bgKeepAliveRef.current) {
      updateBackgroundKeepAliveMeta('组间休息倒计时', `${activeEx.name} · 加练下一组`);
    }
    if (webPushRef.current && restEndAtRef.current) {
      void scheduleRestPush({
        fireAtMs: restEndAtRef.current,
        title: '🔔 休息结束！',
        body: `${activeEx.name} 加练下一组`,
      });
    }
  };

  const handleUndoSet = () => {
    const next = undoOneSet(progress, activeEx.id);
    setProgress(next);
    onProgressChange(next);
  };

  const handleSelectExercise = (exId: string) => {
    // Keep rest countdown running without interruption when switching exercises
    if ((phase === 'resting' || phase === 'resting_next') && restEndAtRef.current && restEndAtRef.current > Date.now()) {
      setActiveExId(exId);
      if (phase === 'resting_next') {
        setNextExIdAfterDone(exId);
      }
      return;
    }
    stopAlarmLoop();
    stopBackgroundKeepAlive();
    restEndAtRef.current = null;
    pendingNextExAfterAlarmRef.current = null;
    setNextExIdAfterDone(null);
    setActiveExId(exId);
    setPhase('ready');
  };

  const nextExerciseObj = nextExIdAfterDone
    ? effectiveExercises.find((e) => e.id === nextExIdAfterDone) ?? null
    : null;

  // Keep-style center circle SVG ring math
  const circleRadius = 110;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const setFraction = activeEx.targetSets > 0 ? Math.min(1, doneSetsForActive / activeEx.targetSets) : 0;
  const restFraction = restTotalSec > 0 ? Math.max(0, Math.min(1, restRemainingSec / restTotalSec)) : 0;
  const ringOffset =
    phase === 'resting' || phase === 'resting_next'
      ? circleCircumference * (1 - restFraction)
      : circleCircumference * (1 - setFraction);

  const elapsedMin = Math.max(1, Math.round(elapsedSec / 60));

  const handleExit = () => {
    stopAlarmLoop();
    stopBackgroundKeepAlive();
    const latestSec =
      baseElapsedSecRef.current +
      Math.max(0, Math.floor((Date.now() - sessionStartAtRef.current) / 1000));
    onElapsedChange?.(latestSec);
    onClose();
  };

  if (minimized) {
    const isRestingNow = phase === 'resting' || phase === 'resting_next';
    const isAlarmingNow = phase === 'alarming';
    const pillContent = (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        onContextMenu={(e) => e.preventDefault()}
        className={`workout-no-select fixed bottom-[76px] right-4 z-50 rounded-full px-3.5 py-2 shadow-xl border flex items-center gap-2 text-xs font-bold tabular-nums active:scale-95 transition-all ${
          isAlarmingNow
            ? 'bg-[#EF5335] text-white border-rose-300/60 animate-bounce'
            : isRestingNow
              ? 'bg-slate-900/95 text-amber-300 border-amber-400/40 backdrop-blur-md'
              : 'bg-slate-900/95 text-[#24C789] border-emerald-400/40 backdrop-blur-md'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            isAlarmingNow
              ? 'bg-white animate-ping'
              : isRestingNow
                ? 'bg-amber-400 animate-pulse'
                : 'bg-[#24C789] animate-pulse'
          }`}
        />
        <span>
          {isAlarmingNow
            ? '🔔 休息结束 · 点回训练'
            : isRestingNow
              ? `休息 ${formatClock(restRemainingSec)}`
              : `训练中 ${formatClock(elapsedSec)}`}
        </span>
      </button>
    );
    return typeof document !== 'undefined' ? createPortal(pillContent, document.body) : pillContent;
  }

  const modalContent = (
    <div
      onContextMenu={(e) => {
        if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
          e.preventDefault();
        }
      }}
      className="workout-no-select fixed inset-0 z-50 bg-[#0F1117] text-white flex flex-col justify-between safe-top pb-[env(safe-area-inset-bottom)]"
    >
      {/* Minimal Top Bar */}
      <div>
        <header className="px-5 pt-4 pb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExit}
              aria-label="退出"
              className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/75 active:scale-95 transition-transform"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              title="收起到悬浮窗继续计时，可切换趋势/历史等页面"
              className="h-9 rounded-full bg-white/8 hover:bg-white/15 px-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-white/80 active:scale-95 transition-transform"
            >
              <Minimize2 className="w-3.5 h-3.5 text-[#24C789]" />
              <span>收起</span>
            </button>
          </div>

          <span className="text-sm font-semibold text-white/55 tabular-nums tracking-wide">
            {formatClock(elapsedSec)}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                unlockAudioContext();
                setShowRestConfig(false);
                setShowSoundConfig((v) => !v);
              }}
              aria-label="提示音设置"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                showSoundConfig
                  ? 'bg-[#24C789] text-[#0F1117]'
                  : 'bg-white/8 hover:bg-white/15 text-white/75'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className={`w-4 h-4 ${showSoundConfig ? 'text-[#0F1117]' : 'text-[#24C789]'}`} />
              ) : (
                <VolumeX className={`w-4 h-4 ${showSoundConfig ? 'text-[#0F1117]' : 'text-white/40'}`} />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setRestDraft(String(activeRestSec));
                setShowSoundConfig(false);
                setShowRestConfig((v) => !v);
              }}
              className={`h-9 rounded-full px-3 inline-flex items-center gap-1 text-xs font-semibold tabular-nums transition-colors ${
                showRestConfig ? 'bg-[#24C789] text-[#0F1117]' : 'bg-white/8 text-white/80'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              {activeRestSec}s
            </button>
          </div>
        </header>

        {/* Sound Preset Config Popover */}
        {showSoundConfig && (
          <div className="mx-5 mt-1 rounded-2xl bg-[#181B24] border border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-1.5 flex-wrap text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-white/85 font-medium">铃声</span>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioContext();
                    if (soundEnabled) stopAlarmLoop();
                    setSoundEnabled((v) => !v);
                  }}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    soundEnabled ? 'bg-[#24C789] text-[#0F1117]' : 'bg-white/10 text-white/50'
                  }`}
                >
                  {soundEnabled ? '开' : '静音'}
                </button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioContext();
                    const next = !coachVoiceEnabled;
                    setCoachVoiceEnabled(next);
                    if (next) speakCoachCountdownHint(1);
                  }}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    coachVoiceEnabled && soundEnabled
                      ? 'bg-white/15 text-[#24C789]'
                      : 'bg-white/6 text-white/45'
                  }`}
                >
                  语音鼓励 {coachVoiceEnabled ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioContext();
                    setTicksEnabled((v) => !v);
                  }}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    ticksEnabled && soundEnabled
                      ? 'bg-white/15 text-[#24C789]'
                      : 'bg-white/6 text-white/45'
                  }`}
                >
                  3-2-1 {ticksEnabled ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioContext();
                    setBgKeepAliveEnabled((v) => !v);
                  }}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    bgKeepAliveEnabled
                      ? 'bg-white/15 text-[#24C789]'
                      : 'bg-white/6 text-white/45'
                  }`}
                >
                  后台保活 {bgKeepAliveEnabled ? '开' : '关'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {WORKOUT_SOUND_OPTIONS.map((opt) => {
                const active = soundEnabled && soundId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      unlockAudioContext();
                      setSoundEnabled(true);
                      setSoundId(opt.id);
                      previewWorkoutSound(opt.id);
                    }}
                    className={`rounded-xl px-2 py-2 text-left transition-all ${
                      active
                        ? 'bg-[#24C789] text-[#0F1117]'
                        : 'bg-white/8 text-white/75 hover:bg-white/12'
                    }`}
                  >
                    <p className="text-xs font-bold leading-tight">{opt.label}</p>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        active ? 'text-[#0F1117]/75' : 'text-white/45'
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  stopAlarmLoop();
                  setShowSoundConfig(false);
                }}
                className="rounded-xl px-2 py-2 bg-white/12 text-xs font-medium text-white/85 flex items-center justify-center"
              >
                完成
              </button>
            </div>

            {/* Custom Ringtone Upload Row */}
            <div className="pt-1 border-t border-white/10 flex items-center gap-2">
              <input
                ref={ringtoneFileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  unlockAudioContext();
                  const saved = await saveCustomRingtone(file);
                  setCustomRingtoneBlob(saved.blob);
                  setCustomRingtoneName(saved.name);
                  setSoundEnabled(true);
                  setSoundId('custom');
                  previewWorkoutSound('custom');
                }}
              />

              {customRingtoneName ? (
                <div className="flex-1 flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioContext();
                      setSoundEnabled(true);
                      setSoundId('custom');
                      previewWorkoutSound('custom');
                    }}
                    className={`flex-1 min-w-0 rounded-xl px-2.5 py-2 text-left flex items-center gap-1.5 transition-all ${
                      soundEnabled && soundId === 'custom'
                        ? 'bg-[#24C789] text-[#0F1117]'
                        : 'bg-white/8 text-white/80 hover:bg-white/12'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-semibold truncate">{customRingtoneName}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ringtoneFileInputRef.current?.click()}
                    className="rounded-xl bg-white/8 hover:bg-white/15 px-2.5 py-2 text-[11px] text-white/75 shrink-0"
                  >
                    换一首
                  </button>
                  <button
                    type="button"
                    aria-label="删除自定义铃声"
                    onClick={async () => {
                      stopAlarmLoop();
                      await deleteCustomRingtone();
                      setCustomRingtoneBlob(null);
                      setCustomRingtoneName(null);
                      if (soundId === 'custom') setSoundId('marimba');
                    }}
                    className="rounded-xl bg-white/8 hover:bg-rose-500/20 p-2 text-white/50 hover:text-rose-300 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => ringtoneFileInputRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-white/20 hover:border-[#24C789] py-2 px-3 text-xs font-medium text-white/75 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[#24C789]" />
                  <span>上传本地铃声 / 音乐（MP3 / M4A / WAV）</span>
                </button>
              )}
            </div>

            {/* Background System Web Push Notification */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white/90">
                    后台系统推送提醒
                  </p>
                  <p className="text-[10px] text-white/45 leading-snug">
                    刷抖音/听歌不被打断，支持 -15s/+15s 与跳过实时同步
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {webPushEnabled && (
                    <button
                      type="button"
                      disabled={webPushBusy}
                      onClick={async () => {
                        setWebPushBusy(true);
                        setWebPushHint('正在发送测试推送...');
                        const res = await sendTestWorkoutPush();
                        setWebPushHint(
                          res.ok
                            ? '✅ 已发送！请看手机顶部系统通知横幅'
                            : res.error ?? '发送失败',
                        );
                        setWebPushBusy(false);
                      }}
                      className="rounded-full bg-white/10 hover:bg-white/16 px-2 py-1 text-[10px] text-white/80 disabled:opacity-40"
                    >
                      测试推送
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={webPushBusy}
                    onClick={async () => {
                      if (webPushEnabled) {
                        await disableWorkoutPush();
                        setWebPushEnabled(false);
                        setWebPushHint('已关闭后台系统推送');
                        return;
                      }
                      setWebPushBusy(true);
                      setWebPushHint('正在请求通知权限...');
                      const res = await enableWorkoutPush();
                      if (res.ok) {
                        setWebPushEnabled(true);
                        setWebPushHint('✅ 已开启！切后台刷抖音到点也会弹系统提醒');
                      } else {
                        setWebPushEnabled(false);
                        setWebPushHint(res.error ?? '开启失败');
                      }
                      setWebPushBusy(false);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                      webPushEnabled
                        ? 'bg-[#24C789] text-[#0F1117]'
                        : 'bg-white/10 text-white/55'
                    }`}
                  >
                    {webPushBusy ? '处理中...' : webPushEnabled ? '已开启' : '未开启'}
                  </button>
                </div>
              </div>
              {webPushHint && (
                <p className="text-[10px] text-white/65 leading-relaxed">{webPushHint}</p>
              )}
            </div>
          </div>
        )}

        {/* Per-Exercise Rest Config Popover */}
        {showRestConfig && (
          <div className="mx-5 mt-1 rounded-2xl bg-[#181B24] border border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/80 font-medium truncate">{activeEx.name} 休息时长</span>
              {onUpdateExerciseRest && (
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateExerciseRest('__ALL__', activeRestSec);
                    setShowRestConfig(false);
                  }}
                  className="text-[11px] text-[#24C789] shrink-0"
                >
                  应用全部
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {REST_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    applyRestForActive(sec);
                    setShowRestConfig(false);
                  }}
                  className={`rounded-xl py-2 text-xs font-bold tabular-nums transition-all ${
                    activeRestSec === sec
                      ? 'bg-[#24C789] text-[#0F1117]'
                      : 'bg-white/8 text-white/70 hover:bg-white/12'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                value={restDraft}
                onChange={(e) => {
                  setRestDraft(e.target.value);
                  const parsed = Number(e.target.value);
                  if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 600) {
                    applyRestForActive(parsed);
                  }
                }}
                onBlur={() => {
                  const parsed = Number(restDraft);
                  if (!Number.isFinite(parsed) || parsed < 5 || parsed > 600) {
                    setRestDraft(String(activeRestSec));
                  }
                }}
                placeholder="自定义秒数"
                className="flex-1 rounded-xl bg-white/8 border border-white/10 px-3 py-1.5 text-xs text-white tabular-nums focus:outline-none focus:border-[#24C789]"
              />
              <button
                type="button"
                onClick={() => setShowRestConfig(false)}
                className="rounded-xl bg-white/12 px-3 py-1.5 text-xs font-medium text-white"
              >
                完成
              </button>
            </div>

            {/* Anti-misclick threshold selector */}
            <div className="pt-2 border-t border-white/10 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-white/75 font-medium">开练防误触保护</span>
                <span className="text-white/45 tabular-nums">
                  {minSetGuardSec > 0 ? `前 ${minSetGuardSec} 秒点击无效` : '已关闭'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {GUARD_PRESETS.map((sec) => {
                  const active = minSetGuardSec === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setMinSetGuardSec(sec);
                        try {
                          localStorage.setItem(MIN_SET_GUARD_KEY, String(sec));
                        } catch {
                          // ignore
                        }
                      }}
                      className={`rounded-xl py-1.5 text-[11px] font-bold tabular-nums transition-all ${
                        active
                          ? 'bg-[#24C789] text-[#0F1117]'
                          : 'bg-white/8 text-white/65 hover:bg-white/12'
                      }`}
                    >
                      {sec === 0 ? '关' : `${sec}s`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Slim Exercise Switcher */}
        <div className="px-5 pt-3 flex items-center gap-5 overflow-x-auto no-scrollbar">
          {effectiveExercises.map((ex) => {
            const done = progress[ex.id] ?? 0;
            const isComplete = done >= ex.targetSets;
            const isCurrent = ex.id === activeEx.id && phase !== 'summary';
            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => handleSelectExercise(ex.id)}
                className={`shrink-0 pb-2 text-xs font-semibold transition-all border-b-2 inline-flex items-center gap-1 ${
                  isCurrent
                    ? 'text-white border-[#24C789]'
                    : isComplete
                      ? 'text-[#24C789]/80 border-transparent'
                      : 'text-white/35 border-transparent'
                }`}
              >
                {isComplete && <Check className="w-3 h-3" strokeWidth={3} />}
                <span>{ex.name}</span>
                <span className="tabular-nums opacity-70">
                  {done}/{ex.targetSets}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Spacious Keep-Style Center Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-6">
        {(phase === 'ready' || phase === 'resting' || phase === 'resting_next') && (
          <div className="w-full max-w-sm flex flex-col items-center text-center">
            {/* Exercise Title */}
            {phase === 'resting_next' && nextExerciseObj ? (
              <>
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  {activeEx.name} 已完成
                </h2>
                <p className="mt-1.5 text-sm text-white/55 tabular-nums">
                  {postRestChoice === 'extra' ? (
                    <span className="text-[#24C789] font-medium">
                      倒计时结束后：{activeEx.name} 加练 1 组
                    </span>
                  ) : (
                    <>
                      倒计时结束后：下一项 · {nextExerciseObj.name} · {nextExerciseObj.targetReps}次
                      {resolvePlanExerciseWeight(nextExerciseObj, profile)
                        ? ` · ${resolvePlanExerciseWeight(nextExerciseObj, profile)}kg`
                        : ''}
                    </>
                  )}
                </p>
              </>
            ) : (
              <>
                <h2 className="text-3xl font-bold tracking-tight text-white">
                  {activeEx.name}
                </h2>
                <p className="mt-1.5 text-sm text-white/45 tabular-nums">
                  {activeEx.targetReps}次{resolvedWeight ? ` · ${resolvedWeight}kg` : ''}
                </p>
              </>
            )}

            {/* Giant 240px Circle: GO -> Countdown */}
            <div className="relative w-60 h-60 my-8 flex items-center justify-center">
              <svg className="absolute inset-0 w-60 h-60 -rotate-90 pointer-events-none" viewBox="0 0 240 240">
                <circle
                  cx="120"
                  cy="120"
                  r={circleRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="6"
                />
                <circle
                  cx="120"
                  cy="120"
                  r={circleRadius}
                  fill="none"
                  stroke={phase === 'ready' ? '#24C789' : '#FBBF24'}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circleCircumference}
                  strokeDashoffset={ringOffset}
                  style={{ transition: 'stroke-dashoffset 0.2s linear, stroke 0.3s ease' }}
                />
              </svg>

              {phase === 'ready' ? (
                <button
                  type="button"
                  onClick={handleCompleteSet}
                  style={{ touchAction: 'manipulation' }}
                  className="group relative w-60 h-60 rounded-full flex items-center justify-center focus:outline-none select-none cursor-pointer"
                >
                  <span
                    className={`w-48 h-48 rounded-full text-white flex flex-col items-center justify-center transition-all ${
                      guardRemainingSec > 0
                        ? 'bg-[#24C789]/55 shadow-none'
                        : 'bg-[#24C789] group-hover:bg-[#20b57c] shadow-[0_0_50px_rgba(36,199,137,0.35)] group-active:scale-95'
                    }`}
                  >
                    <span className="text-5xl font-extrabold tracking-wider leading-none select-none">
                      {isOnFinalSet ? '完成' : '休息'}
                    </span>
                    {guardRemainingSec > 0 && (
                      <span className="mt-2 text-[11px] font-semibold text-white/85 tabular-nums">
                        防误触 {Math.ceil(guardRemainingSec)}s
                      </span>
                    )}
                  </span>
                </button>
              ) : (
                <div className="relative w-48 h-48 rounded-full bg-[#161922] flex items-center justify-center">
                  <span className="text-6xl font-bold tracking-tight tabular-nums text-white">
                    {formatClock(restRemainingSec)}
                  </span>
                </div>
              )}
            </div>

            {/* Clean Set Indicator OR Countdown Actions */}
            {phase === 'ready' ? (
              <div className="space-y-3">
                {guardBlockedMsg && (
                  <p className="text-xs font-semibold text-amber-300 tabular-nums animate-pulse">
                    {guardBlockedMsg}
                  </p>
                )}
                <p className="text-base font-semibold text-white/90 tabular-nums">
                  第 {currentSetNumber} / {activeEx.targetSets} 组
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {Array.from({ length: activeEx.targetSets }).map((_, idx) => {
                    const isDone = idx < doneSetsForActive;
                    const isCurrentDot = idx === doneSetsForActive;
                    return (
                      <span
                        key={idx}
                        className={`h-2 rounded-full transition-all ${
                          isDone
                            ? 'w-2 bg-[#24C789]'
                            : isCurrentDot
                              ? 'w-5 bg-white'
                              : 'w-2 bg-white/15'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            ) : phase === 'resting_next' ? (
              <div className="w-full space-y-3.5">
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => adjustRest(-15)}
                    className="rounded-full bg-white/8 hover:bg-white/15 px-4 py-2 text-xs font-semibold text-white/80 tabular-nums active:scale-95 transition-transform"
                  >
                    -15s
                  </button>
                  <button
                    type="button"
                    onClick={() => finishRestPhase(false)}
                    className="rounded-full bg-white/14 hover:bg-white/22 text-white font-semibold px-5 py-2 text-xs active:scale-95 transition-transform inline-flex items-center gap-1"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    跳过休息
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustRest(15)}
                    className="rounded-full bg-white/8 hover:bg-white/15 px-4 py-2 text-xs font-semibold text-white/80 tabular-nums active:scale-95 transition-transform"
                  >
                    +15s
                  </button>
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] text-white/40">倒计时结束后自动进入：</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSelectPostRestChoice('extra')}
                      className={`rounded-full font-bold py-3 px-3 text-sm active:scale-95 transition-all inline-flex items-center justify-center gap-1 border ${
                        postRestChoice === 'extra'
                          ? 'bg-[#24C789] text-[#0F1117] border-[#24C789] shadow-[0_0_20px_rgba(36,199,137,0.3)]'
                          : 'bg-white/6 hover:bg-white/12 text-white/75 border-white/15'
                      }`}
                    >
                      {postRestChoice === 'extra' ? (
                        <Check className="w-4 h-4" strokeWidth={3} />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      加练 1 组
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPostRestChoice('next')}
                      className={`rounded-full font-bold py-3 px-3 text-sm active:scale-95 transition-all inline-flex items-center justify-center gap-1 border ${
                        postRestChoice === 'next'
                          ? 'bg-white text-[#0F1117] border-white shadow-sm'
                          : 'bg-white/6 hover:bg-white/12 text-white/75 border-white/15'
                      }`}
                    >
                      {postRestChoice === 'next' && <Check className="w-4 h-4" strokeWidth={3} />}
                      <span>下一项</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => adjustRest(-15)}
                  className="rounded-full bg-white/8 hover:bg-white/15 px-4 py-2 text-xs font-semibold text-white/80 tabular-nums active:scale-95 transition-transform"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => finishRestPhase(false)}
                  className="rounded-full bg-white text-[#0F1117] font-bold px-6 py-2.5 text-sm active:scale-95 transition-transform inline-flex items-center gap-1.5"
                >
                  <SkipForward className="w-4 h-4" />
                  跳过
                </button>
                <button
                  type="button"
                  onClick={() => adjustRest(15)}
                  className="rounded-full bg-white/8 hover:bg-white/15 px-4 py-2 text-xs font-semibold text-white/80 tabular-nums active:scale-95 transition-transform"
                >
                  +15s
                </button>
              </div>
            )}
          </div>
        )}

        {phase === 'alarming' && (
          <div className="w-full max-w-sm flex flex-col items-center text-center">
            <h2 className="text-3xl font-bold tracking-tight text-white">
              {pendingNextExAfterAlarmRef.current
                ? day.exercises.find((e) => e.id === pendingNextExAfterAlarmRef.current)?.name ?? activeEx.name
                : activeEx.name}
            </h2>
            <p className="mt-1.5 text-sm text-[#EF5335] font-semibold">休息结束</p>

            <div className="relative w-60 h-60 my-8 flex items-center justify-center">
              <div className="absolute inset-2 rounded-full bg-[#EF5335]/20 animate-ping" />
              <button
                type="button"
                onClick={handleStopAlarmAndResume}
                className="relative w-48 h-48 rounded-full bg-[#EF5335] hover:bg-[#e1472a] text-white shadow-[0_0_55px_rgba(239,83,53,0.5)] flex flex-col items-center justify-center gap-2 active:scale-95 transition-transform"
              >
                <BellRing className="w-9 h-9 animate-bounce" />
                <span className="text-4xl font-extrabold tracking-wider leading-none select-none">
                  开练
                </span>
              </button>
            </div>

            <p className="text-xs text-white/45">点击停铃并进入下一组</p>
          </div>
        )}

        {phase === 'exercise_done' && (
          <div className="w-full max-w-xs flex flex-col items-center text-center space-y-8">
            <div className="w-32 h-32 rounded-full bg-[#24C789]/15 border-2 border-[#24C789] flex items-center justify-center">
              <Check className="w-12 h-12 text-[#24C789]" strokeWidth={3} />
            </div>
            <div className="space-y-1">
              <h2 className="text-2xl font-bold text-white">{activeEx.name} 完成</h2>
              {nextExerciseObj && (
                <p className="text-sm text-white/45">下一项：{nextExerciseObj.name}</p>
              )}
            </div>

            <div className="w-full space-y-3">
              <button
                type="button"
                onClick={() => startRest('resting_next', activeRestSec)}
                className="w-full rounded-full bg-white/10 hover:bg-white/15 text-white font-semibold py-3.5 text-sm active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2"
              >
                <Timer className="w-4 h-4 text-amber-300" />
                休息 {activeRestSec}s
              </button>
              <button
                type="button"
                onClick={() => {
                  if (nextExIdAfterDone) setActiveExId(nextExIdAfterDone);
                  setNextExIdAfterDone(null);
                  setPhase('ready');
                }}
                className="w-full rounded-full bg-[#24C789] hover:bg-[#20b57c] text-white font-bold py-3.5 text-sm active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2"
              >
                <span>下一个动作</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {phase === 'summary' && (
          <div className="w-full max-w-xs flex flex-col items-center text-center space-y-6">
            <div className="w-20 h-20 rounded-full bg-[#24C789]/15 border border-[#24C789]/40 flex items-center justify-center">
              <Trophy className="w-9 h-9 text-[#24C789]" />
            </div>
            <h2 className="text-2xl font-bold text-white">
              {isExtraMode ? '加练完成' : '训练完成'}
            </h2>

            <div className="w-full grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/5 py-4 px-3">
                <p className="text-xs text-white/45">总用时</p>
                <p className="text-2xl font-bold text-white tabular-nums mt-1">
                  {elapsedMin} <span className="text-xs font-normal text-white/45">分钟</span>
                </p>
              </div>
              {isPureCounter && !summaryNameDraft.trim() ? (
                <div className="rounded-2xl bg-white/5 py-4 px-3">
                  <p className="text-xs text-white/45">完成组数</p>
                  <p className="text-2xl font-bold text-[#24C789] tabular-nums mt-1">
                    {totalDoneSets} <span className="text-xs font-normal text-white/45">组</span>
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-white/5 py-4 px-3">
                  <p className="text-xs text-white/45 inline-flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-orange-400" />
                    消耗
                  </p>
                  <p className="text-2xl font-bold text-[#24C789] tabular-nums mt-1">
                    {summaryData.totalKcal} <span className="text-xs font-normal text-white/45">kcal</span>
                  </p>
                </div>
              )}
            </div>

            {isPureCounter && (
              <input
                type="text"
                value={summaryNameDraft}
                onChange={(e) => setSummaryNameDraft(e.target.value)}
                placeholder="输入动作名算热量（选填，如 俯卧撑）"
                className="w-full rounded-2xl bg-white/8 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#24C789]"
              />
            )}

            {isPureCounter ? (
              <div className="w-full space-y-2.5">
                {summaryNameDraft.trim() && (
                  <button
                    type="button"
                    disabled={submitting || summaryData.items.length === 0}
                    onClick={async () => {
                      setSubmitting(true);
                      try {
                        await onFinishCheckin(progress, elapsedMin, effectiveSummaryDay);
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                    className="w-full rounded-full bg-[#24C789] hover:bg-[#20b57c] text-white font-bold py-4 text-base active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2"
                  >
                    <Check className="w-5 h-5" strokeWidth={3} />
                    {submitting ? '保存中...' : `保存加练 (+${summaryData.totalKcal} kcal)`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className={`w-full rounded-full font-bold py-3.5 text-sm active:scale-[0.98] transition-transform ${
                    summaryNameDraft.trim()
                      ? 'bg-white/10 hover:bg-white/15 text-white/75'
                      : 'bg-[#24C789] hover:bg-[#20b57c] text-white'
                  }`}
                >
                  直接结束
                </button>
              </div>
            ) : (
              <div className="w-full space-y-2.5">
                <button
                  type="button"
                  disabled={submitting || summaryData.items.length === 0}
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      await onFinishCheckin(
                        progress,
                        elapsedMin,
                        Object.keys(extraSetsByEx).length > 0 ? effectiveSummaryDay : undefined,
                      );
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="w-full rounded-full bg-[#24C789] hover:bg-[#20b57c] text-white font-bold py-4 text-base active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2"
                >
                  <Check className="w-5 h-5" strokeWidth={3} />
                  {submitting
                    ? '保存中...'
                    : isExtraMode
                      ? `完成加练打卡 (${totalDoneSets}组)`
                      : `完成打卡 (${totalDoneSets}组)`}
                </button>
                <button
                  type="button"
                  onClick={() => handleAddExtraSet(true)}
                  className="w-full rounded-full bg-white/8 hover:bg-white/14 border border-white/10 text-[#24C789] font-semibold py-3 text-xs active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  再加练 1 组（{activeEx.name}）
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Quiet Bottom Action Bar */}
      <footer className="px-6 pb-6 h-12 flex items-center justify-center gap-6 text-xs text-white/40">
        {phase === 'ready' && (
          <>
            {doneSetsForActive > 0 && (
              <button
                type="button"
                onClick={handleUndoSet}
                className="inline-flex items-center gap-1 hover:text-white/75"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                撤销
              </button>
            )}
            {day.exercises.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const idx = day.exercises.findIndex((e) => e.id === activeEx.id);
                  const next = day.exercises[(idx + 1) % day.exercises.length];
                  if (next) handleSelectExercise(next.id);
                }}
                className="inline-flex items-center gap-1 hover:text-white/75"
              >
                <SkipForward className="w-3.5 h-3.5" />
                下一个
              </button>
            )}
          </>
        )}
      </footer>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
