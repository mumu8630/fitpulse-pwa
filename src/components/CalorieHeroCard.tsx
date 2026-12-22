import { Calendar, Check, RotateCcw, Scale } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { UserProfile, WeightLog, WorkoutLog } from '../db/types';
import { CelebrationBurst } from './CelebrationBurst';
import { DatePickerModal } from './DatePickerModal';

interface CalorieHeroCardProps {
  date: string;
  today: string;
  profile: UserProfile;
  todayWeight?: WeightLog;
  todaySplitLog?: WorkoutLog;
  editingSplitCheckin: boolean;
  todayCardio: number;
  todayStrength: number;
  todayTotal: number;
  dailyGoal: number;
  yesterdayTotal: number;
  onDateChange: (nextDate: string) => void;
  onToggleEditSplit: () => void;
  onSaveWeight: (weight: WeightLog) => Promise<void>;
}

interface RankTier {
  level: number;
  title: string;
  emoji: string;
  gradient: string;
  ringColor: string;
  waveColor1: string;
  waveColor2: string;
  waveHeightClass: string;
  glowClass: string;
  emberCount: number;
  emberEmojis: string[];
  minKcal: number;
  nextTarget?: number;
  nextTitle?: string;
}

function getRankTier(kcal: number): RankTier {
  if (kcal >= 500) {
    return {
      level: 5,
      title: '健身房战神',
      emoji: '👑',
      gradient: 'from-fuchsia-700 via-rose-600 to-amber-500',
      ringColor: '#fde047',
      waveColor1: 'rgba(253, 224, 71, 0.32)',
      waveColor2: 'rgba(251, 146, 60, 0.38)',
      waveHeightClass: 'h-20',
      glowClass: 'animate-border-glow',
      emberCount: 8,
      emberEmojis: ['🔥', '🚀', '⚡', '👑'],
      minKcal: 500,
    };
  }
  if (kcal >= 300) {
    return {
      level: 4,
      title: '暴汗狂魔',
      emoji: '⚡',
      gradient: 'from-rose-600 via-red-600 to-amber-500',
      ringColor: '#fef08a',
      waveColor1: 'rgba(253, 186, 116, 0.28)',
      waveColor2: 'rgba(251, 113, 133, 0.32)',
      waveHeightClass: 'h-16',
      glowClass: 'animate-border-glow',
      emberCount: 6,
      emberEmojis: ['🔥', '💥', '⚡'],
      minKcal: 300,
      nextTarget: 500,
      nextTitle: '健身房战神',
    };
  }
  if (kcal >= 150) {
    return {
      level: 3,
      title: '燃脂机器',
      emoji: '🔥',
      gradient: 'from-orange-600 via-orange-500 to-rose-600',
      ringColor: '#fde047',
      waveColor1: 'rgba(254, 215, 170, 0.24)',
      waveColor2: 'rgba(251, 146, 60, 0.28)',
      waveHeightClass: 'h-12',
      glowClass: '',
      emberCount: 4,
      emberEmojis: ['🔥', '✨'],
      minKcal: 150,
      nextTarget: 300,
      nextTitle: '暴汗狂魔',
    };
  }
  if (kcal > 0) {
    return {
      level: 2,
      title: '微微出汗',
      emoji: '💧',
      gradient: 'from-sky-500 via-cyan-500 to-teal-500',
      ringColor: '#e0f2fe',
      waveColor1: 'rgba(255, 255, 255, 0.22)',
      waveColor2: 'rgba(186, 230, 253, 0.28)',
      waveHeightClass: 'h-9',
      glowClass: '',
      emberCount: 3,
      emberEmojis: ['💧', '✨'],
      minKcal: 1,
      nextTarget: 150,
      nextTitle: '燃脂机器',
    };
  }
  return {
    level: 1,
    title: '沙发土豆',
    emoji: '🛋️',
    gradient: 'from-slate-900 via-slate-900 to-indigo-950',
    ringColor: '#38bdf8',
    waveColor1: 'rgba(56, 189, 248, 0.08)',
    waveColor2: 'rgba(99, 102, 241, 0.1)',
    waveHeightClass: 'h-5',
    glowClass: '',
    emberCount: 0,
    emberEmojis: [],
    minKcal: 0,
    nextTarget: 150,
    nextTitle: '燃脂机器',
  };
}

function getFoodBurnText(kcal: number): string {
  const fatGrams = Math.round(kcal / 7.7);
  if (kcal === 0) return '目标：先烧掉 1 罐可乐 (140 kcal) 🥤';
  if (kcal < 140) return `已燃掉 ${fatGrams}g 纯脂肪 · 正在蒸发可乐 🥤`;
  if (kcal < 300) return `已蒸发 ${(kcal / 140).toFixed(1)} 罐可乐 🥤 · 燃脂 ${fatGrams}g`;
  if (kcal < 500) return `已消灭 ${(kcal / 260).toFixed(1)} 杯奶茶 🧋 · 燃脂 ${fatGrams}g`;
  return `已干掉 ${(kcal / 320).toFixed(1)} 份炸鸡腿 🍗 · 燃脂 ${fatGrams}g`;
}

function buildDailyBrief(params: {
  todayTotal: number;
  yesterdayTotal: number;
  safeGoal: number;
  reachedGoal: boolean;
  isToday: boolean;
}): string {
  const { todayTotal, yesterdayTotal, safeGoal, reachedGoal, isToday } = params;
  const hour = new Date().getHours();
  const isLateNight = isToday && (hour >= 22 || hour < 5);
  const isMorning = isToday && hour >= 5 && hour < 10;
  const isEvening = isToday && hour >= 19 && hour < 22;

  if (todayTotal > 0) {
    if (yesterdayTotal > 0) {
      const diff = todayTotal - yesterdayTotal;
      if (isLateNight) {
        const cmp =
          diff > 0
            ? `比昨天还多燃 ${diff} kcal`
            : diff < 0
              ? `比昨天少 ${Math.abs(diff)} kcal，量力而行刚刚好`
              : '和昨天一模一样稳';
        return `🌙 这么晚还在加练，太狠了！${cmp}，练完记得拉伸早点睡 💤`;
      }
      if (diff >= 100) {
        return `🚀 火力反超！今天比昨天多燃了 ${diff} kcal，状态直接起飞！`;
      }
      if (diff > 0) {
        return `🔥 状态稳步上涨，已经比昨天多消耗 ${diff} kcal，今天超棒！`;
      }
      if (diff === 0) {
        return `🎯 节奏大师！今天消耗 ${todayTotal} kcal，和昨天一模一样稳！`;
      }
      if (reachedGoal) {
        return `🏆 今日 ${safeGoal} kcal 目标已达标！虽比昨天少 ${Math.abs(diff)} kcal，依然稳赢！`;
      }
      return `💪 已消耗 ${todayTotal} kcal，距昨天还差 ${Math.abs(diff)} kcal，要不要再冲两组？`;
    }

    // yesterdayTotal === 0
    if (isLateNight) {
      return `🌙 深夜自律人！这么晚还练出 ${todayTotal} kcal，拉伸完早点休息哦 💤`;
    }
    if (isMorning) {
      return `☀️ 一大早就开练拿下 ${todayTotal} kcal，今天代谢直接拉满！`;
    }
    if (reachedGoal) {
      return `⚡ 满血回归！一口气拿下 ${todayTotal} kcal，直接达成今日目标！`;
    }
    const left = Math.max(0, safeGoal - todayTotal);
    return `🔥 今天已经开练 ${todayTotal} kcal，再烧 ${left} kcal 就完成今日目标啦！`;
  }

  // todayTotal === 0
  if (isLateNight) {
    return yesterdayTotal > 0
      ? `🌙 夜深了，昨天刚燃了 ${yesterdayTotal} kcal，太累就早点休息明天再战！`
      : `🌙 已经很晚啦，今天太累就好好睡一觉，明天再向 ${safeGoal} kcal 出发！`;
  }
  if (yesterdayTotal >= safeGoal) {
    return isEvening
      ? `🌆 晚上黄金训练时间！昨天超稳拿下 ${yesterdayTotal} kcal，今晚继续？`
      : `🌟 昨天燃了 ${yesterdayTotal} kcal（已达标！），今天继续稳稳拿下！`;
  }
  if (yesterdayTotal > 0) {
    return isMorning
      ? `☀️ 早安！昨天消耗 ${yesterdayTotal} kcal，今天找个时间动起来 💪`
      : `👏 昨天消耗 ${yesterdayTotal} kcal 已经很棒了，今天继续冲啊 💪`;
  }
  return isEvening
    ? `🌆 晚上好！昨天好好充了电，现在刚好动 20 分钟冲向 ${safeGoal} kcal！`
    : `☀️ 昨天好好充了电，今天向 ${safeGoal} kcal 目标出发！`;
}

export function CalorieHeroCard({
  date,
  today,
  profile,
  todayWeight,
  todaySplitLog,
  editingSplitCheckin,
  todayCardio,
  todayStrength,
  todayTotal,
  dailyGoal,
  yesterdayTotal,
  onDateChange,
  onToggleEditSplit,
  onSaveWeight,
}: CalorieHeroCardProps) {
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showWeightBox, setShowWeightBox] = useState(false);
  const [weightInput, setWeightInput] = useState(String(todayWeight?.weightKg ?? profile.weightKg));
  const [bodyFatInput, setBodyFatInput] = useState(
    todayWeight?.bodyFatPct != null
      ? String(todayWeight.bodyFatPct)
      : profile.bodyFatPct != null
        ? String(profile.bodyFatPct)
        : '',
  );

  useEffect(() => {
    setWeightInput(String(todayWeight?.weightKg ?? profile.weightKg));
    setBodyFatInput(
      todayWeight?.bodyFatPct != null
        ? String(todayWeight.bodyFatPct)
        : profile.bodyFatPct != null
          ? String(profile.bodyFatPct)
          : '',
    );
  }, [date, todayWeight?.weightKg, todayWeight?.bodyFatPct, profile.weightKg, profile.bodyFatPct]);

  const targetKcal = todayTotal;
  const tier = getRankTier(targetKcal);

  // Smooth rolling number animation
  const [animatedKcal, setAnimatedKcal] = useState(targetKcal);
  const prevTargetRef = useRef(targetKcal);
  useEffect(() => {
    const startVal = prevTargetRef.current;
    const endVal = targetKcal;
    if (startVal === endVal) return;

    const startTime = performance.now();
    const duration = 520;
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedKcal(Math.round(startVal + (endVal - startVal) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevTargetRef.current = endVal;
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [targetKcal]);

  // Level-Up crit pop
  const prevLevelRef = useRef(tier.level);
  const [levelUpBanner, setLevelUpBanner] = useState<{ key: number; label: string } | null>(null);
  useEffect(() => {
    if (tier.level > prevLevelRef.current) {
      setLevelUpBanner({ key: Date.now(), label: `UP! 晋级 LV.${tier.level} ${tier.title}` });
      const timer = window.setTimeout(() => setLevelUpBanner(null), 1750);
      prevLevelRef.current = tier.level;
      return () => window.clearTimeout(timer);
    }
    prevLevelRef.current = tier.level;
  }, [tier.level, tier.title]);

  // Unified Goal + Cardio/Strength Donut Ring
  const safeGoal = Math.max(50, dailyGoal || 350);
  const goalPct = Math.round((targetKcal / safeGoal) * 100);
  const reachedGoal = targetKcal >= safeGoal;

  // Goal reached celebration trigger
  const prevReachedRef = useRef(reachedGoal);
  const [goalBurstKey, setGoalBurstKey] = useState(0);
  const [goalBanner, setGoalBanner] = useState<string | null>(null);
  useEffect(() => {
    if (reachedGoal && !prevReachedRef.current) {
      setGoalBurstKey((k) => k + 1);
      setGoalBanner(`🏆 恭喜！今日 ${safeGoal} kcal 目标达成！`);
      const timer = window.setTimeout(() => setGoalBanner(null), 3500);
      prevReachedRef.current = reachedGoal;
      return () => window.clearTimeout(timer);
    }
    prevReachedRef.current = reachedGoal;
  }, [reachedGoal, safeGoal]);

  const denom = Math.max(safeGoal, targetKcal, 1);

  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const cardioLen = (todayCardio / denom) * circumference;
  const strengthLen = (todayStrength / denom) * circumference;

  const briefText = buildDailyBrief({
    todayTotal: targetKcal,
    yesterdayTotal,
    safeGoal,
    reachedGoal,
    isToday: date === today,
  });

  return (
    <>
      <CelebrationBurst triggerKey={goalBurstKey} emojis={['🏆', '🎉', '🔥', '💪', '✨']} />
      <section
        className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${tier.gradient} text-white p-5 shadow-lg transition-all duration-500 ${tier.glowClass}`}
      >
      {/* Multi-layer Dynamic SVG Flame Waves at Bottom */}
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden ${tier.waveHeightClass} transition-all duration-500`}>
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="w-[200%] h-full animate-wave"
        >
          <path
            d="M0,60 C150,110 300,10 450,60 C600,110 750,10 900,60 C1050,110 1200,10 1200,60 L1200,120 L0,120 Z"
            fill={tier.waveColor1}
          />
        </svg>
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="absolute inset-0 w-[200%] h-full animate-wave-reverse"
        >
          <path
            d="M0,75 C180,20 320,115 500,70 C680,25 840,115 1020,70 C1120,45 1200,80 1200,75 L1200,120 L0,120 Z"
            fill={tier.waveColor2}
          />
        </svg>
      </div>

      {/* Rising Embers */}
      {tier.emberCount > 0 && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden select-none">
          {Array.from({ length: tier.emberCount }).map((_, idx) => (
            <span
              key={idx}
              style={{
                left: `${8 + ((idx * 17) % 84)}%`,
                bottom: '-6px',
                animationDelay: `${(idx % 4) * 0.5}s`,
                animationDuration: `${1.9 + (idx % 3) * 0.45}s`,
              }}
              className="absolute text-base opacity-0 animate-ember"
            >
              {tier.emberEmojis[idx % tier.emberEmojis.length]}
            </span>
          ))}
        </div>
      )}

      {/* Level-Up Crit Pop */}
      {levelUpBanner && (
        <div
          key={levelUpBanner.key}
          className="pointer-events-none absolute top-3 right-4 z-20 rounded-full bg-amber-300 text-slate-950 px-3 py-1 text-xs font-extrabold shadow-lg animate-level-up"
        >
          {levelUpBanner.label}
        </div>
      )}

      {/* Top Row: Rank Badge + Date/Weight Controls */}
      <div className="relative flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-xs px-2.5 py-1 text-[11px] font-bold">
          <span>{tier.emoji}</span>
          <span>
            LV.{tier.level} {tier.title}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {date !== today && (
            <button
              type="button"
              onClick={() => onDateChange(today)}
              className="inline-flex items-center gap-1 rounded-full bg-amber-300 text-slate-950 px-2.5 py-1 text-[11px] font-bold shadow-xs active:scale-95 transition-transform"
            >
              <RotateCcw className="w-3 h-3" />
              回今天
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDatePicker(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-2.5 py-1 text-xs font-medium text-white border border-white/20 tabular-nums active:scale-95 transition-transform"
          >
            <Calendar className="w-3.5 h-3.5 opacity-85" />
            <span>
              {date === today
                ? `今天 ${date.slice(5).replace('-', '/')}`
                : date.slice(0, 4) === today.slice(0, 4)
                  ? date.slice(5).replace('-', '/')
                  : date.replace(/-/g, '/')}
            </span>
          </button>
        </div>
      </div>

      {/* Center Row: Unified Goal + Cardio/Strength Donut Ring + Food Burn */}
      <div className="relative mt-3 flex items-center gap-4">
        <div className="relative w-25 h-25 shrink-0 flex items-center justify-center">
          <svg className="w-25 h-25 -rotate-90" viewBox="0 0 100 100">
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="8.5"
            />
            {cardioLen > 0.5 && (
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="#fde047"
                strokeWidth="8.5"
                strokeDasharray={`${cardioLen} ${circumference}`}
                strokeDashoffset={0}
                style={{ transition: 'all 0.5s ease', filter: 'drop-shadow(0 0 4px rgba(253,224,71,0.6))' }}
              />
            )}
            {strengthLen > 0.5 && (
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="#a5b4fc"
                strokeWidth="8.5"
                strokeDasharray={`${strengthLen} ${circumference}`}
                strokeDashoffset={-cardioLen}
                style={{ transition: 'all 0.5s ease', filter: 'drop-shadow(0 0 4px rgba(165,180,252,0.6))' }}
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-extrabold tracking-tight tabular-nums leading-none">
              {animatedKcal}
            </span>
            <span className="text-[10px] text-white/80 mt-0.5 tabular-nums">
              {reachedGoal ? '100%+ 🎉' : `${goalPct}%`}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="rounded-2xl bg-black/20 backdrop-blur-xs px-3 py-2 text-xs font-medium text-white/95 leading-snug">
            {getFoodBurnText(targetKcal)}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-white/85 tabular-nums min-w-0">
              {reachedGoal ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 border border-emerald-300/40 px-2 py-0.5 font-bold text-emerald-100 whitespace-nowrap">
                  🏆 已达标 ({targetKcal}/{safeGoal})
                </span>
              ) : (
                `目标 ${targetKcal}/${safeGoal} kcal`
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                setWeightInput(String(todayWeight?.weightKg ?? profile.weightKg));
                setShowWeightBox((v) => !v);
              }}
              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-0.5 font-medium tabular-nums"
            >
              <Scale className="w-3 h-3 text-emerald-300" />
              {todayWeight ? `${todayWeight.weightKg}kg` : '体重'}
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-white/80 tabular-nums">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-300" />
              有氧 {todayCardio}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-300" />
              力量 {todayStrength}
            </span>
          </div>
        </div>
      </div>

      {/* Fixed Top Check-In Status Pill */}
      {todaySplitLog && (
        <div className="relative mt-3 flex items-center justify-between rounded-2xl bg-emerald-500/25 border border-emerald-300/40 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <span className="w-4 h-4 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center">
              <Check className="w-3 h-3" strokeWidth={3} />
            </span>
            已打卡 · {todaySplitLog.planDayName || '三分化'}
            {(todaySplitLog.missedSets ?? 0) > 0 && (
              <span className="text-amber-200 tabular-nums">（缺 {todaySplitLog.missedSets} 组）</span>
            )}
          </span>
          <button
            type="button"
            onClick={onToggleEditSplit}
            className="rounded-lg bg-white/90 text-slate-900 px-2.5 py-0.5 font-semibold text-[11px]"
          >
            {editingSplitCheckin ? '收起' : '修改'}
          </button>
        </div>
      )}

      {/* Goal Reached Celebration Toast */}
      {goalBanner && (
        <div className="relative mt-2.5 rounded-2xl bg-amber-300 text-slate-950 px-3 py-2 text-xs font-extrabold text-center shadow-md animate-bounce">
          {goalBanner}
        </div>
      )}

      {/* Compact Yesterday Daily Brief */}
      <div className="relative mt-3 rounded-2xl bg-black/15 px-3 py-2 text-[11px] font-medium text-white/90 leading-snug">
        {briefText}
      </div>

      {/* Mobile-Friendly Weight & Body Fat Stepper Drawer */}
      {showWeightBox && (
        <div className="relative mt-3 rounded-2xl bg-black/25 backdrop-blur-sm border border-white/15 p-3 space-y-2.5">
          {/* Row 1: Weight */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/85 shrink-0 w-16">体重 (kg)</span>
            <div className="flex items-center gap-1.5 flex-1 justify-end">
              <button
                type="button"
                onClick={() => {
                  const base = Number(weightInput) || profile.weightKg;
                  setWeightInput(Math.max(25, base - 0.1).toFixed(1));
                }}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold active:scale-95 transition-transform shrink-0 tabular-nums"
              >
                -0.1
              </button>
              <input
                type="number"
                step="0.1"
                inputMode="decimal"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder="70.0"
                className="w-20 rounded-xl bg-white/15 border border-white/25 py-1.5 text-center text-base font-extrabold text-white placeholder:text-white/40 focus:bg-white/20 focus:outline-none tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const base = Number(weightInput) || profile.weightKg;
                  setWeightInput(Math.min(250, base + 0.1).toFixed(1));
                }}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold active:scale-95 transition-transform shrink-0 tabular-nums"
              >
                +0.1
              </button>
            </div>
          </div>

          {/* Row 2: Body Fat % */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/85 shrink-0 w-16">
              体脂 (%)
            </span>
            <div className="flex items-center gap-1.5 flex-1 justify-end">
              <button
                type="button"
                onClick={() => {
                  const base =
                    bodyFatInput.trim() !== '' && Number.isFinite(Number(bodyFatInput))
                      ? Number(bodyFatInput)
                      : profile.bodyFatPct ?? 20.0;
                  setBodyFatInput(Math.max(3, base - 0.1).toFixed(1));
                }}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold active:scale-95 transition-transform shrink-0 tabular-nums"
              >
                -0.1
              </button>
              <input
                type="number"
                step="0.1"
                inputMode="decimal"
                value={bodyFatInput}
                onChange={(e) => setBodyFatInput(e.target.value)}
                placeholder="选填"
                className="w-20 rounded-xl bg-white/15 border border-white/25 py-1.5 text-center text-base font-extrabold text-white placeholder:text-white/40 focus:bg-white/20 focus:outline-none tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const base =
                    bodyFatInput.trim() !== '' && Number.isFinite(Number(bodyFatInput))
                      ? Number(bodyFatInput)
                      : profile.bodyFatPct ?? 20.0;
                  setBodyFatInput(Math.min(60, base + 0.1).toFixed(1));
                }}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold active:scale-95 transition-transform shrink-0 tabular-nums"
              >
                +0.1
              </button>
            </div>
          </div>

          {/* Row 3: Full-Width Save Button */}
          <button
            type="button"
            onClick={async () => {
              const val = Number(weightInput);
              if (!Number.isFinite(val) || val < 25 || val > 250) return;
              const bfRaw = bodyFatInput.trim();
              const bfVal = bfRaw !== '' ? Number(bfRaw) : undefined;
              const validBf =
                bfVal !== undefined && Number.isFinite(bfVal) && bfVal >= 3 && bfVal <= 60
                  ? Number(bfVal.toFixed(1))
                  : undefined;
              await onSaveWeight({
                date,
                weightKg: Number(val.toFixed(1)),
                ...(validBf !== undefined ? { bodyFatPct: validBf } : {}),
                source: 'manual',
                updatedAt: Date.now(),
              });
              setShowWeightBox(false);
            }}
            className="w-full rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold py-2.5 text-sm active:scale-[0.98] transition-all"
          >
            保存今日体征
          </button>
        </div>
      )}
    </section>
    <DatePickerModal
      open={showDatePicker}
      value={date}
      today={today}
      onSelect={onDateChange}
      onClose={() => setShowDatePicker(false)}
    />
    </>
  );
}
