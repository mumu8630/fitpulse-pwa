import {
  Check,
  ChevronLeft,
  Flame,
  Footprints,
  Lock,
  LockOpen,
  RotateCcw,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createId } from '../db/database';
import type { UserProfile, WorkoutItem } from '../db/types';
import {
  formatBurnSpeedup,
  recommendCalorieGoals,
  resolveCardioTriad,
  type SlowJogCadence,
} from '../engine/calorieCalc';
import { CelebrationBurst } from './CelebrationBurst';

interface CardioBubbleLoggerProps {
  profile: UserProfile;
  onSaveCardio: (item: WorkoutItem, summaryText: string, durationMin?: number) => Promise<void>;
}

type FieldKey = 'kcal' | 'duration' | 'distance';

interface CardioBubbleOption {
  id: string;
  name: string;
  emoji: string;
  tagline: string;
  supportsDistance: boolean;
  bubbleGrad: string;
  ringCls: string;
  pulseColor: string;
  delay: string;
  duration: string;
  floatCls: string;
  sizeCls: string;
  textSizeCls: string;
  posStyle: { left: string; top: string };
}

const CARDIO_BUBBLES: CardioBubbleOption[] = [
  {
    id: 'slow_walk',
    name: '慢走',
    emoji: '🚶',
    tagline: '饭后遛弯',
    supportsDistance: true,
    bubbleGrad: 'from-emerald-400 to-teal-500',
    ringCls: 'ring-emerald-300/80 shadow-emerald-500/30',
    pulseColor: 'bg-emerald-400/35',
    delay: '0s',
    duration: '3.2s',
    floatCls: 'animate-float-bob',
    sizeCls: 'w-[76px] h-[76px]',
    textSizeCls: 'text-[11px]',
    posStyle: { left: '16%', top: '20%' },
  },
  {
    id: 'slow_jog',
    name: '超慢跑',
    emoji: '🏃',
    tagline: '180-200 步频',
    supportsDistance: true,
    bubbleGrad: 'from-amber-400 to-orange-500',
    ringCls: 'ring-amber-300/80 shadow-amber-500/30',
    pulseColor: 'bg-orange-400/35',
    delay: '0.3s',
    duration: '3.8s',
    floatCls: 'animate-float-bob-slow',
    sizeCls: 'w-[96px] h-[96px]',
    textSizeCls: 'text-xs',
    posStyle: { left: '48%', top: '28%' },
  },
  {
    id: 'running',
    name: '跑步',
    emoji: '🔥',
    tagline: '高效刷脂',
    supportsDistance: true,
    bubbleGrad: 'from-rose-500 to-orange-500',
    ringCls: 'ring-rose-300/80 shadow-rose-500/30',
    pulseColor: 'bg-rose-400/35',
    delay: '0.6s',
    duration: '2.9s',
    floatCls: 'animate-float-bob',
    sizeCls: 'w-[84px] h-[84px]',
    textSizeCls: 'text-[11px]',
    posStyle: { left: '82%', top: '20%' },
  },
  {
    id: 'jump_rope',
    name: '跳绳',
    emoji: '🪢',
    tagline: '暴汗燃脂',
    supportsDistance: false,
    bubbleGrad: 'from-violet-500 to-purple-600',
    ringCls: 'ring-violet-300/80 shadow-violet-500/30',
    pulseColor: 'bg-violet-400/35',
    delay: '0.45s',
    duration: '3.4s',
    floatCls: 'animate-float-bob-slow',
    sizeCls: 'w-[62px] h-[62px]',
    textSizeCls: 'text-[10px]',
    posStyle: { left: '15%', top: '53%' },
  },
  {
    id: 'cycling',
    name: '骑行',
    emoji: '🚴',
    tagline: '护膝有氧',
    supportsDistance: true,
    bubbleGrad: 'from-sky-400 to-blue-500',
    ringCls: 'ring-sky-300/80 shadow-sky-500/30',
    pulseColor: 'bg-sky-400/35',
    delay: '0.15s',
    duration: '3.6s',
    floatCls: 'animate-float-bob',
    sizeCls: 'w-[72px] h-[72px]',
    textSizeCls: 'text-[11px]',
    posStyle: { left: '41%', top: '64%' },
  },
  {
    id: 'stair_climb',
    name: '爬楼/坡',
    emoji: '⛰️',
    tagline: '翘臀燃脂',
    supportsDistance: false,
    bubbleGrad: 'from-indigo-500 to-blue-600',
    ringCls: 'ring-indigo-300/80 shadow-indigo-500/30',
    pulseColor: 'bg-indigo-400/35',
    delay: '0.25s',
    duration: '4.1s',
    floatCls: 'animate-float-bob-slow',
    sizeCls: 'w-[68px] h-[68px]',
    textSizeCls: 'text-[10px]',
    posStyle: { left: '72%', top: '55%' },
  },
  {
    id: 'swimming',
    name: '游泳',
    emoji: '🏊',
    tagline: '全身塑形',
    supportsDistance: true,
    bubbleGrad: 'from-cyan-400 to-sky-500',
    ringCls: 'ring-cyan-300/80 shadow-cyan-500/30',
    pulseColor: 'bg-cyan-400/35',
    delay: '0.75s',
    duration: '3.5s',
    floatCls: 'animate-float-bob',
    sizeCls: 'w-[60px] h-[60px]',
    textSizeCls: 'text-[10px]',
    posStyle: { left: '19%', top: '84%' },
  },
  {
    id: 'custom_cardio',
    name: '额外',
    emoji: '✨',
    tagline: '自定义消耗',
    supportsDistance: false,
    bubbleGrad: 'from-fuchsia-500 via-pink-500 to-amber-500',
    ringCls: 'ring-pink-300/80 shadow-pink-500/30',
    pulseColor: 'bg-pink-400/35',
    delay: '0.5s',
    duration: '3.7s',
    floatCls: 'animate-float-bob-slow',
    sizeCls: 'w-[72px] h-[72px]',
    textSizeCls: 'text-[11px]',
    posStyle: { left: '65%', top: '84%' },
  },
];

const STARFIELD_DECOR_BUBBLES = [
  { left: '31%', top: '12%', size: 'w-3 h-3', cls: 'bg-amber-300/35', delay: '0.2s' },
  { left: '66%', top: '14%', size: 'w-2.5 h-2.5', cls: 'bg-rose-300/35', delay: '1.1s' },
  { left: '89%', top: '44%', size: 'w-3.5 h-3.5', cls: 'bg-indigo-300/30', delay: '0.7s' },
  { left: '28%', top: '43%', size: 'w-2 h-2', cls: 'bg-emerald-300/40', delay: '1.4s' },
  { left: '43%', top: '88%', size: 'w-3 h-3', cls: 'bg-sky-300/35', delay: '0.5s' },
  { left: '88%', top: '79%', size: 'w-2.5 h-2.5', cls: 'bg-pink-300/35', delay: '0.9s' },
];

const CUSTOM_NAME_CHIPS = ['羽毛球', '爬山', '日常活动', '椭圆机', '逛街暴走'];

const CADENCE_OPTIONS: Array<{ val: SlowJogCadence; label: string }> = [
  { val: 180, label: '180步频' },
  { val: 190, label: '190步频' },
  { val: 200, label: '200步频' },
];

const PRESETS_BY_FIELD: Record<FieldKey, number[]> = {
  kcal: [150, 250, 350, 500],
  duration: [15, 30, 45, 60],
  distance: [2, 3, 5, 8],
};

const BUMPS_BY_FIELD: Record<FieldKey, Array<{ delta: number; label: string }>> = {
  kcal: [
    { delta: -50, label: '-50' },
    { delta: 50, label: '+50' },
    { delta: 100, label: '+100' },
  ],
  duration: [
    { delta: -5, label: '-5分' },
    { delta: 5, label: '+5分' },
    { delta: 10, label: '+10分' },
  ],
  distance: [
    { delta: -0.5, label: '-0.5km' },
    { delta: 0.5, label: '+0.5km' },
    { delta: 1, label: '+1km' },
  ],
};

const MICRO_BUBBLES = [
  { left: '18%', size: 'w-2.5 h-2.5', delay: '0s', dur: '2.1s' },
  { left: '36%', size: 'w-1.5 h-1.5', delay: '0.6s', dur: '2.5s' },
  { left: '54%', size: 'w-2 h-2', delay: '1.1s', dur: '2.0s' },
  { left: '72%', size: 'w-1.5 h-1.5', delay: '0.3s', dur: '2.7s' },
  { left: '84%', size: 'w-2 h-2', delay: '1.5s', dur: '2.3s' },
];

const HOLD_SEC_OPTIONS = [1.5, 2, 3, 5] as const;
const HOLD_SEC_STORAGE_KEY = 'fitpulse_cardio_hold_sec';
const ORB_RING_RADIUS = 68;
const ORB_RING_CIRCUMFERENCE = 2 * Math.PI * ORB_RING_RADIUS;
const CADENCE_STORAGE_KEY = 'fitpulse_slow_jog_cadence';

function loadSavedHoldSec(): number {
  try {
    const raw = Number(localStorage.getItem(HOLD_SEC_STORAGE_KEY));
    if ((HOLD_SEC_OPTIONS as readonly number[]).includes(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 3;
}

function loadSavedCadence(): SlowJogCadence {
  try {
    const raw = Number(localStorage.getItem(CADENCE_STORAGE_KEY));
    if (raw === 180 || raw === 190 || raw === 200) return raw;
  } catch {
    // ignore storage errors
  }
  return 180;
}

interface SavedCardioReceipt {
  name: string;
  emoji: string;
  bubbleGrad: string;
  kcal: number;
  durationMin: number;
  distanceKm?: number;
  milkTeaCups: string;
  speedupLabel?: string;
}

export function CardioBubbleLogger({ profile, onSaveCardio }: CardioBubbleLoggerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cadence, setCadence] = useState<SlowJogCadence>(loadSavedCadence);
  const [customName, setCustomName] = useState('');
  const [activeField, setActiveField] = useState<FieldKey>('kcal');
  const [manualInputs, setManualInputs] = useState<{ kcal: string; duration: string; distance: string }>({
    kcal: '250',
    duration: '',
    distance: '',
  });
  const [orbPulseKey, setOrbPulseKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [receipt, setReceipt] = useState<SavedCardioReceipt | null>(null);

  // Hold-to-unlock state (user-configurable duration)
  const [holdSec, setHoldSec] = useState<number>(loadSavedHoldSec);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [holdCancelHint, setHoldCancelHint] = useState(false);
  const holdStartRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);
  const cancelHintTimerRef = useRef<number | null>(null);

  const holdDurationMs = holdSec * 1000;

  const handleCycleHoldSec = () => {
    const idx = HOLD_SEC_OPTIONS.indexOf(holdSec as (typeof HOLD_SEC_OPTIONS)[number]);
    const next = HOLD_SEC_OPTIONS[(idx + 1) % HOLD_SEC_OPTIONS.length];
    setHoldSec(next);
    try {
      localStorage.setItem(HOLD_SEC_STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const selected = useMemo(
    () => (selectedId ? CARDIO_BUBBLES.find((b) => b.id === selectedId) ?? null : null),
    [selectedId],
  );
  const isCustomCardio = selected?.id === 'custom_cardio';

  const refDeficit = useMemo(
    () =>
      recommendCalorieGoals({
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        sex: profile.sex,
        age: profile.age,
        weeklyDaysGoal: profile.weeklyDaysGoal,
        fitnessGoal: profile.fitnessGoal,
        activityLevel: profile.activityLevel,
      }).dailyDeficitKcal,
    [
      profile.weightKg,
      profile.heightCm,
      profile.sex,
      profile.age,
      profile.weeklyDaysGoal,
      profile.fitnessGoal,
      profile.activityLevel,
    ],
  );

  const manualKcalNum = Number(manualInputs.kcal);
  const manualDurationNum = Number(manualInputs.duration);
  const manualDistanceNum = Number(manualInputs.distance);

  const triad = useMemo(
    () =>
      resolveCardioTriad({
        exerciseId: selected?.id ?? 'slow_jog',
        weightKg: profile.weightKg,
        cadence,
        manualDurationMin:
          manualInputs.duration.trim() !== '' && manualDurationNum > 0 ? manualDurationNum : undefined,
        manualDistanceKm:
          manualInputs.distance.trim() !== '' && manualDistanceNum > 0 ? manualDistanceNum : undefined,
        manualKcal: manualInputs.kcal.trim() !== '' && manualKcalNum > 0 ? manualKcalNum : undefined,
      }),
    [
      selected?.id,
      profile.weightKg,
      cadence,
      manualInputs.duration,
      manualInputs.distance,
      manualInputs.kcal,
      manualDurationNum,
      manualDistanceNum,
      manualKcalNum,
    ],
  );

  const liveKcal = triad.kcal;
  const milkTeaCups = (liveKcal / 260).toFixed(1);
  const speedup = formatBurnSpeedup(liveKcal, refDeficit);
  const fillPct = Math.min(100, Math.max(16, Math.round((liveKcal / 500) * 100)));
  const manualCount =
    (manualInputs.kcal.trim() !== '' ? 1 : 0) +
    (manualInputs.duration.trim() !== '' ? 1 : 0) +
    (selected?.supportsDistance && manualInputs.distance.trim() !== '' ? 1 : 0);

  const clearHoldAnim = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    holdStartRef.current = null;
    setIsHolding(false);
    setHoldProgress(0);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (cancelHintTimerRef.current !== null) window.clearTimeout(cancelHintTimerRef.current);
    };
  }, []);

  const handleOpenBubble = (b: CardioBubbleOption) => {
    clearHoldAnim();
    setHoldCancelHint(false);
    setSelectedId(b.id);
    setCustomName('');
    setActiveField('kcal');
    setManualInputs({ kcal: b.id === 'custom_cardio' ? '150' : '250', duration: '', distance: '' });
    setReceipt(null);
    setOrbPulseKey((k) => k + 1);
  };

  const handleSelectCadence = (next: SlowJogCadence) => {
    setCadence(next);
    setOrbPulseKey((k) => k + 1);
    try {
      localStorage.setItem(CADENCE_STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleBumpActive = (delta: number) => {
    const currentRaw = manualInputs[activeField].trim();
    const fallbackVal =
      activeField === 'kcal'
        ? triad.kcal
        : activeField === 'duration'
          ? triad.durationMin
          : triad.distanceKm ?? 0;
    const base = currentRaw !== '' ? Number(currentRaw) || 0 : fallbackVal;
    const nextRaw = Math.max(activeField === 'distance' ? 0.5 : 1, base + delta);
    const formatted =
      activeField === 'distance' ? String(Number(nextRaw.toFixed(1))) : String(Math.round(nextRaw));
    setManualInputs((prev) => ({ ...prev, [activeField]: formatted }));
    setOrbPulseKey((k) => k + 1);
  };

  const handleSaveCardioEntry = async () => {
    if (!selected || liveKcal <= 0 || saving) return;
    setSaving(true);
    try {
      const displayName =
        selected.id === 'slow_jog'
          ? `${selected.name} ${cadence}步频`
          : selected.id === 'custom_cardio'
            ? customName.trim() || '额外消耗'
            : selected.name;
      const hasManualKcal = manualInputs.kcal.trim() !== '' && manualKcalNum > 0;
      const item: WorkoutItem = {
        id: createId('cardio'),
        type: 'cardio',
        exerciseId: selected.id,
        name: displayName,
        muscleGroup: '有氧',
        durationMin: triad.durationMin > 0 ? triad.durationMin : undefined,
        distanceKm:
          triad.supportsDistance && triad.distanceKm && triad.distanceKm > 0
            ? triad.distanceKm
            : undefined,
        explicitKcal: hasManualKcal || selected.id === 'custom_cardio' ? triad.kcal : undefined,
        estimatedKcal: triad.kcal,
        estimationNote: triad.note,
      };
      const parts = [displayName];
      if (item.distanceKm) parts.push(`${item.distanceKm}km`);
      if (item.durationMin) parts.push(`${item.durationMin}分钟`);
      parts.push(`${triad.kcal} kcal`);

      await onSaveCardio(item, parts.join(' · '), item.durationMin);
      setBurstKey((k) => k + 1);
      setReceipt({
        name: displayName,
        emoji: selected.emoji,
        bubbleGrad: selected.bubbleGrad,
        kcal: triad.kcal,
        durationMin: triad.durationMin,
        distanceKm: item.distanceKm,
        milkTeaCups,
        speedupLabel: speedup?.shortLabel,
      });
    } finally {
      setSaving(false);
    }
  };

  const startHold = () => {
    if (!selected || liveKcal <= 0 || saving || isHolding) return;
    if (cancelHintTimerRef.current !== null) {
      window.clearTimeout(cancelHintTimerRef.current);
      cancelHintTimerRef.current = null;
    }
    setHoldCancelHint(false);
    holdCompletedRef.current = false;
    holdStartRef.current = performance.now();
    setIsHolding(true);
    setHoldProgress(0);

    const step = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / holdDurationMs);
      setHoldProgress(progress);

      if (progress >= 1) {
        holdCompletedRef.current = true;
        clearHoldAnim();
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(35);
          }
        } catch {
          // ignore vibrate unsupported
        }
        void handleSaveCardioEntry();
        return;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const cancelHold = () => {
    if (!isHolding && holdStartRef.current === null) return;
    const heldMs = holdStartRef.current !== null ? performance.now() - holdStartRef.current : 0;
    const completed = holdCompletedRef.current;
    clearHoldAnim();
    if (!completed && heldMs > 120) {
      setHoldCancelHint(true);
      cancelHintTimerRef.current = window.setTimeout(() => {
        setHoldCancelHint(false);
      }, 2000);
    }
  };

  const remainingHoldSec = Math.max(0, (1 - holdProgress) * holdSec).toFixed(1);
  const ringOffset = ORB_RING_CIRCUMFERENCE * (1 - holdProgress);

  return (
    <section className="relative rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs overflow-hidden">
      <CelebrationBurst triggerKey={burstKey} emojis={['🫧', '🔥', '🏃', '⚡', '✨']} />

      {receipt ? (
        /* Stage 3: In-Place Celebration Receipt */
        <div className="space-y-4 py-2 animate-bubble-expand">
          <div className="flex flex-col items-center text-center space-y-2">
            <div
              className={`w-16 h-16 rounded-full bg-gradient-to-br ${receipt.bubbleGrad} text-white shadow-md flex items-center justify-center relative`}
            >
              <span className="text-2xl">{receipt.emoji}</span>
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center">
                <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />
              </span>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {receipt.name} · 已计入今日！
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                已消灭 {receipt.milkTeaCups} 杯奶茶 🧋
                {receipt.speedupLabel && (
                  <span className="text-emerald-600 font-semibold ml-1.5">
                    · ⚡ 减重{receipt.speedupLabel}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div className="rounded-2xl bg-orange-50/80 border border-orange-100 py-2.5 px-2">
              <p className="text-[10px] text-orange-700/80 font-medium">燃脂消耗</p>
              <p className="text-base font-extrabold text-orange-600 mt-0.5">{receipt.kcal} kcal</p>
            </div>
            <div className="rounded-2xl bg-indigo-50/80 border border-indigo-100 py-2.5 px-2">
              <p className="text-[10px] text-indigo-700/80 font-medium">运动时长</p>
              <p className="text-base font-extrabold text-indigo-600 mt-0.5">
                {receipt.durationMin > 0 ? `${receipt.durationMin} 分钟` : '未记时长'}
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-50/80 border border-emerald-100 py-2.5 px-2">
              <p className="text-[10px] text-emerald-700/80 font-medium">累计里程</p>
              <p className="text-base font-extrabold text-emerald-600 mt-0.5">
                {receipt.distanceKm ? `${receipt.distanceKm} km` : '非里程项'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2.5 text-xs font-semibold text-slate-700 active:scale-[0.98] transition-all"
            >
              再记一笔同类
            </button>
            <button
              type="button"
              onClick={() => {
                setReceipt(null);
                setSelectedId(null);
              }}
              className={`rounded-2xl bg-gradient-to-r ${receipt.bubbleGrad} text-white py-2.5 text-xs font-bold shadow-sm active:scale-[0.98] transition-all`}
            >
              换其他有氧
            </button>
          </div>
        </div>
      ) : !selected ? (
        /* Stage 1: Organic Free-form Starfield Bubble Pool */
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-base">🫧</span>
              <h2 className="text-sm font-bold text-slate-800">有氧气泡实验室</h2>
            </div>
            <button
              type="button"
              onClick={handleCycleHoldSec}
              title="点击切换保存时的长按解锁时长"
              className="inline-flex items-center gap-1 text-[11px] rounded-full bg-slate-100 hover:bg-slate-200/80 text-slate-600 px-2.5 py-0.5 font-semibold active:scale-95 transition-all tabular-nums"
            >
              <Lock className="w-3 h-3 text-slate-500" />
              长按 {holdSec}秒
            </button>
          </div>

          <div className="rounded-3xl bg-gradient-to-br from-slate-50 via-sky-50/50 to-orange-50/40 border border-slate-100 px-2 py-3">
            <div className="relative h-[285px] w-full overflow-hidden">
              {STARFIELD_DECOR_BUBBLES.map((d, idx) => (
                <span
                  key={idx}
                  style={{ left: d.left, top: d.top, animationDelay: d.delay }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${d.size} ${d.cls} animate-float-bob-slow pointer-events-none`}
                />
              ))}

              {CARDIO_BUBBLES.map((b) => (
                <div
                  key={b.id}
                  style={b.posStyle}
                  className="absolute -translate-x-1/2 -translate-y-1/2"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenBubble(b)}
                    style={{ animationDelay: b.delay, animationDuration: b.duration }}
                    className={`relative rounded-full bg-gradient-to-br ${b.bubbleGrad} text-white flex flex-col items-center justify-center select-none transition-transform duration-200 hover:scale-110 active:scale-95 shadow-md ${b.floatCls} ${b.sizeCls}`}
                  >
                    <span className="absolute top-2 left-3 w-3 h-1.5 rounded-full bg-white/45 rotate-[-25deg] pointer-events-none" />
                    <span className={b.id === 'slow_jog' ? 'text-2xl leading-none' : 'text-lg leading-none'}>
                      {b.emoji}
                    </span>
                    <span className={`${b.textSizeCls} font-bold mt-0.5 leading-tight`}>{b.name}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Stage 2: Expanded Morphing Cardio Stage + 3s Hold-to-Unlock */
        <div key={selected.id} className="space-y-3.5 animate-bubble-expand">
          {/* Top Bar: Back + Selected Title + Cadence Pills */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                clearHoldAnim();
                setSelectedId(null);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1 text-xs font-semibold text-slate-700 active:scale-95 transition-all"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              换项目
            </button>

            {selected.id === 'slow_jog' ? (
              <div className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200/70 p-0.5">
                {CADENCE_OPTIONS.map((opt) => {
                  const active = cadence === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => handleSelectCadence(opt.val)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all ${
                        active
                          ? 'bg-orange-500 text-white shadow-xs'
                          : 'text-orange-700 hover:bg-orange-100/70'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="text-xs font-bold text-slate-700">
                {selected.emoji} {isCustomCardio ? '额外消耗' : selected.name} · {selected.tagline}
              </span>
            )}
          </div>

          {/* Centerpiece Dynamic Liquid Energy Orb with 3s SVG Charge Ring */}
          <div className="rounded-3xl bg-gradient-to-br from-slate-50 via-white to-orange-50/40 border border-slate-100 py-4 px-3 flex flex-col items-center gap-3">
            <div className="relative flex items-center justify-center w-36 h-36">
              {/* Cadence-synced outer pulse ring */}
              <span
                style={{
                  animationDuration:
                    selected.id === 'slow_jog' ? `${(60 / cadence).toFixed(3)}s` : '1.9s',
                }}
                className={`absolute w-32 h-32 rounded-full ${selected.pulseColor} animate-ring-pulse pointer-events-none`}
              />

              {/* SVG 3-second Hold-to-Unlock Progress Ring */}
              <svg
                className="absolute inset-0 w-36 h-36 -rotate-90 pointer-events-none"
                viewBox="0 0 144 144"
              >
                <circle
                  cx="72"
                  cy="72"
                  r={ORB_RING_RADIUS}
                  fill="none"
                  stroke="rgba(148,163,184,0.22)"
                  strokeWidth="4"
                />
                <circle
                  cx="72"
                  cy="72"
                  r={ORB_RING_RADIUS}
                  fill="none"
                  stroke={holdProgress >= 0.85 ? '#10b981' : '#f97316'}
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={ORB_RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                  className="transition-colors duration-150"
                />
              </svg>

              <button
                type="button"
                key={orbPulseKey}
                disabled={liveKcal <= 0 || saving}
                onPointerDown={startHold}
                onPointerUp={cancelHold}
                onPointerLeave={cancelHold}
                onPointerCancel={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  touchAction: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                }}
                className={`relative w-32 h-32 rounded-full bg-gradient-to-br ${selected.bubbleGrad} shadow-lg overflow-hidden flex flex-col items-center justify-center text-white select-none transition-transform duration-150 disabled:opacity-50 animate-orb-bounce ${
                  isHolding ? 'scale-95 ring-4 ring-white/50' : ''
                }`}
              >
                {/* Dynamic liquid fill */}
                <div
                  style={{ height: `${fillPct}%` }}
                  className="absolute inset-x-0 bottom-0 bg-white/18 transition-all duration-500 pointer-events-none"
                />

                {/* Rising micro-bubbles inside orb */}
                {MICRO_BUBBLES.map((mb, i) => (
                  <span
                    key={i}
                    style={{
                      left: mb.left,
                      bottom: '8px',
                      animationDelay: mb.delay,
                      animationDuration: mb.dur,
                    }}
                    className={`absolute rounded-full bg-white/45 animate-micro-bubble pointer-events-none ${mb.size}`}
                  />
                ))}

                {/* Gloss highlight */}
                <span className="absolute top-2.5 left-5 w-6 h-2.5 rounded-full bg-white/40 rotate-[-25deg] pointer-events-none" />

                <span className="relative text-lg leading-none">{selected.emoji}</span>
                <div className="relative flex items-baseline gap-0.5 mt-0.5 tabular-nums">
                  <span className="text-2xl font-black tracking-tight">{liveKcal}</span>
                  <span className="text-[10px] font-bold opacity-90">kcal</span>
                </div>
                <span className="relative inline-flex items-center gap-1 text-[10px] font-semibold text-white/95 tabular-nums mt-0.5">
                  {isHolding ? (
                    <>
                      <LockOpen className="w-3 h-3" />
                      充能 {remainingHoldSec}s
                    </>
                  ) : (
                    <>
                      <Lock className="w-2.5 h-2.5 opacity-90" />
                      ≈ {milkTeaCups} 杯奶茶
                    </>
                  )}
                </span>
              </button>
            </div>

            {/* Tactile Quick-Bump Pills + Speedup Badge */}
            <div className="flex items-center justify-center gap-1.5 flex-wrap">
              {BUMPS_BY_FIELD[activeField].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => handleBumpActive(b.delta)}
                  className="rounded-full bg-white border border-slate-200 hover:border-slate-300 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-2xs active:scale-90 transition-transform tabular-nums"
                >
                  {b.label}
                </button>
              ))}
              {speedup && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 px-2.5 py-1 text-[11px] font-bold tabular-nums">
                  <Zap className="w-3 h-3" />
                  {speedup.compactLabel}
                </span>
              )}
            </div>
          </div>

          {/* Custom Cardio Name Input + Quick Chips */}
          {isCustomCardio && (
            <div className="space-y-2 rounded-2xl bg-pink-50/50 border border-pink-100 p-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                <input
                  type="text"
                  maxLength={18}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="活动名称（选填，默认「额外消耗」）"
                  className="w-full bg-transparent text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {CUSTOM_NAME_CHIPS.map((tag) => {
                  const active = customName.trim() === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setCustomName(active ? '' : tag)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-all ${
                        active
                          ? 'bg-pink-500 text-white border-pink-500'
                          : 'bg-white text-slate-600 border-pink-200/70 hover:bg-pink-50'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Input Grid: 2-column for Custom Cardio, 3-column for Standard Cardio */}
          <div className="space-y-2">
            <div className={`grid gap-2 ${isCustomCardio ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {/* 1. Calories FIRST */}
              <label
                onClick={() => setActiveField('kcal')}
                className={`rounded-2xl border px-2.5 py-2 flex flex-col gap-0.5 transition-all cursor-text ${
                  activeField === 'kcal'
                    ? 'border-orange-400 bg-white ring-2 ring-orange-100'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                    <Flame className="w-3 h-3 text-orange-500" />
                    大卡
                  </span>
                  <span
                    className={`text-[9px] font-semibold px-1 rounded ${
                      manualInputs.kcal.trim() !== ''
                        ? 'bg-orange-100 text-orange-700'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {manualInputs.kcal.trim() !== '' ? '已填' : isCustomCardio ? '必填' : '推算'}
                  </span>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  value={manualInputs.kcal}
                  onFocus={() => setActiveField('kcal')}
                  onChange={(e) => {
                    setManualInputs((prev) => ({ ...prev, kcal: e.target.value }));
                    setOrbPulseKey((k) => k + 1);
                  }}
                  placeholder={triad.kcal > 0 ? String(triad.kcal) : '0'}
                  className="w-full bg-transparent text-base font-extrabold text-orange-600 placeholder:text-orange-400/80 tabular-nums focus:outline-none"
                />
              </label>

              {/* 2. Duration */}
              <label
                onClick={() => setActiveField('duration')}
                className={`rounded-2xl border px-2.5 py-2 flex flex-col gap-0.5 transition-all cursor-text ${
                  activeField === 'duration'
                    ? 'border-indigo-400 bg-white ring-2 ring-indigo-100'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                    <Timer className="w-3 h-3 text-indigo-500" />
                    时长(分)
                  </span>
                  <span
                    className={`text-[9px] font-semibold px-1 rounded ${
                      manualInputs.duration.trim() !== ''
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {manualInputs.duration.trim() !== ''
                      ? '已填'
                      : isCustomCardio
                        ? '选填'
                        : '推算'}
                  </span>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  value={manualInputs.duration}
                  onFocus={() => setActiveField('duration')}
                  onChange={(e) => {
                    setManualInputs((prev) => ({ ...prev, duration: e.target.value }));
                    setOrbPulseKey((k) => k + 1);
                  }}
                  placeholder={
                    isCustomCardio ? '不填也可' : triad.durationMin > 0 ? String(triad.durationMin) : '0'
                  }
                  className="w-full bg-transparent text-base font-extrabold text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none"
                />
              </label>

              {/* 3. Distance (hidden for Custom Cardio) */}
              {!isCustomCardio && (
                <label
                  onClick={() => {
                    if (selected.supportsDistance) setActiveField('distance');
                  }}
                  className={`rounded-2xl border px-2.5 py-2 flex flex-col gap-0.5 transition-all ${
                    !selected.supportsDistance
                      ? 'border-slate-100 bg-slate-50/40 opacity-50 cursor-not-allowed'
                      : activeField === 'distance'
                        ? 'border-emerald-400 bg-white ring-2 ring-emerald-100 cursor-text'
                        : 'border-slate-200 bg-slate-50/70 cursor-text'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                      <Footprints className="w-3 h-3 text-emerald-500" />
                      公里
                    </span>
                    {selected.supportsDistance ? (
                      <span
                        className={`text-[9px] font-semibold px-1 rounded ${
                          manualInputs.distance.trim() !== ''
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200/70 text-slate-500'
                        }`}
                      >
                        {manualInputs.distance.trim() !== '' ? '已填' : '推算'}
                      </span>
                    ) : (
                      <span className="text-[9px] text-slate-400">无</span>
                    )}
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    disabled={!selected.supportsDistance}
                    value={selected.supportsDistance ? manualInputs.distance : ''}
                    onFocus={() => setActiveField('distance')}
                    onChange={(e) => {
                      setManualInputs((prev) => ({ ...prev, distance: e.target.value }));
                      setOrbPulseKey((k) => k + 1);
                    }}
                    placeholder={
                      selected.supportsDistance
                        ? triad.distanceKm && triad.distanceKm > 0
                          ? String(triad.distanceKm)
                          : '0'
                        : '--'
                    }
                    className="w-full bg-transparent text-base font-extrabold text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none disabled:cursor-not-allowed"
                  />
                </label>
              )}
            </div>

            {/* Quick Presets for Active Field + Reset */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {PRESETS_BY_FIELD[activeField].map((val) => {
                  const unit = activeField === 'duration' ? '分' : activeField === 'distance' ? 'km' : 'kcal';
                  const active = manualInputs[activeField] === String(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setManualInputs((prev) => ({ ...prev, [activeField]: String(val) }));
                        setOrbPulseKey((k) => k + 1);
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-all active:scale-95 tabular-nums ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {val}
                      {unit}
                    </button>
                  );
                })}
              </div>

              {manualCount >= 1 && (
                <button
                  type="button"
                  onClick={() => setManualInputs({ kcal: '', duration: '', distance: '' })}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-600"
                >
                  <RotateCcw className="w-3 h-3" />
                  清空
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-400 text-center tabular-nums">{triad.note}</p>
          </div>

          {/* 3-Second Hold-to-Unlock Lock Bar */}
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={liveKcal <= 0 || saving}
              onPointerDown={startHold}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                touchAction: 'none',
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
              }}
              className={`relative w-full overflow-hidden rounded-2xl bg-gradient-to-r ${selected.bubbleGrad} disabled:opacity-40 text-white font-bold py-3.5 text-sm shadow-md select-none transition-transform duration-150 tabular-nums ${
                isHolding ? 'scale-[0.99]' : ''
              }`}
            >
              {/* Charge fill overlay */}
              <span
                style={{ width: `${Math.round(holdProgress * 100)}%` }}
                className="absolute inset-y-0 left-0 bg-white/30 transition-none pointer-events-none"
              />
              <span className="relative inline-flex items-center justify-center gap-2">
                {isHolding ? (
                  <>
                    <LockOpen className="w-4 h-4 animate-pulse" />
                    {`解锁充能中 ${remainingHoldSec}s... (+${liveKcal} kcal)`}
                  </>
                ) : saving ? (
                  '记录中...'
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    {`长按 ${holdSec} 秒解锁记入 (+${liveKcal} kcal)`}
                  </>
                )}
              </span>
            </button>

            {holdCancelHint && (
              <p className="text-[11px] text-amber-600 font-medium text-center">
                已松手取消 · 需长按满 {holdSec} 秒防误触
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
