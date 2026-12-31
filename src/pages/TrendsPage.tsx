import {
  Clock,
  Eye,
  EyeOff,
  Flame,
  Footprints,
  GripVertical,
  Pin,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { UserProfile, WeightLog, WorkoutLog, WorkoutPlan } from '../db/types';
import { PeriodSummaryView } from '../components/PeriodSummaryView';
import { formatBurnSpeedup, recommendCalorieGoals } from '../engine/calorieCalc';
import { todayDateStr } from '../db/database';
import { withPostponedReason } from '../engine/planParser';
import {
  buildCalorieTrend,
  buildCardioMileageTrend,
  buildConsistencyHeatmap,
  buildDurationTrend,
  buildWeightCalorieSeries,
  type CalorieTrendPoint,
  type DurationTrendPoint,
  type HeatmapCell,
  type TimeRange,
} from '../engine/analytics';

interface TrendsPageProps {
  profile: UserProfile;
  plan?: WorkoutPlan;
  workouts: WorkoutLog[];
  weights: WeightLog[];
  onSavePlan?: (plan: WorkoutPlan) => Promise<void>;
}

const LEAVE_REASON_PRESETS = ['加班太晚', '聚餐应酬', '身体不适', '出差外出', '肌肉太酸'];
const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

type TrendCardId = 'calories' | 'heatmap' | 'duration' | 'cardio' | 'weight';

interface TrendCardConfig {
  id: TrendCardId;
  visible: boolean;
}

const CARD_LABELS: Record<TrendCardId, string> = {
  calories: '每日热量消耗',
  heatmap: '打卡热力图与目标',
  duration: '训练时长趋势',
  cardio: '有氧里程周累计',
  weight: '体重变化 × 训练消耗',
};

const DEFAULT_LAYOUT: TrendCardConfig[] = [
  { id: 'calories', visible: true },
  { id: 'duration', visible: true },
  { id: 'weight', visible: true },
  { id: 'heatmap', visible: true },
  { id: 'cardio', visible: true },
];

const LAYOUT_STORAGE_KEY = 'fitpulse_trends_layout_v2';

function loadSavedLayout(): TrendCardConfig[] {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as TrendCardConfig[];
    if (!Array.isArray(parsed) || parsed.length !== DEFAULT_LAYOUT.length) return DEFAULT_LAYOUT;
    return parsed;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

const RANGES: Array<{ id: TimeRange; label: string }> = [
  { id: '7d', label: '7天' },
  { id: '30d', label: '30天' },
  { id: '90d', label: '90天' },
  { id: 'all', label: '全部' },
];

function getTrendMotivation(wowDeltaPct: number | null, thisWeekDays: number, totalKcal: number) {
  if (wowDeltaPct !== null && wowDeltaPct >= 15) {
    return {
      gradient: 'from-orange-500 via-rose-500 to-amber-500',
      emoji: '🔥',
      headline: '火力全开，直接起飞！',
      subline: `比上周多烧了 ${wowDeltaPct}%，继续保持这股狠劲！`,
    };
  }
  if (wowDeltaPct !== null && wowDeltaPct >= 0) {
    return {
      gradient: 'from-emerald-500 via-teal-600 to-emerald-700',
      emoji: '✨',
      headline: '稳步上升，自律复利中',
      subline: `比上周稳涨 ${wowDeltaPct}%，每一滴汗都算数`,
    };
  }
  if (wowDeltaPct !== null && wowDeltaPct >= -25) {
    return {
      gradient: 'from-sky-500 via-indigo-500 to-indigo-600',
      emoji: '🌱',
      headline: '状态小幅回落很正常',
      subline: `比上周略降 ${Math.abs(wowDeltaPct)}%，劳逸结合才能走得更远，明天轻松反超！`,
    };
  }
  if (wowDeltaPct !== null && wowDeltaPct < -25) {
    return {
      gradient: 'from-violet-500 via-purple-600 to-indigo-600',
      emoji: '🫶',
      headline: '放慢脚步也没关系',
      subline: '能回来翻看趋势就已经很棒了，今天先动 10 分钟找回节奏！',
    };
  }
  if (totalKcal > 0 || thisWeekDays > 0) {
    return {
      gradient: 'from-indigo-600 via-slate-800 to-slate-900',
      emoji: '🚀',
      headline: '势头不错，正在积累数据',
      subline: '坚持记录满两周后，这里会自动对比你的周环比进步',
    };
  }
  return {
    gradient: 'from-slate-800 via-slate-800 to-indigo-950',
    emoji: '✨',
    headline: '新周期开启',
    subline: '每一次记录都在给未来的自己存能量，慢慢来比较快',
  };
}

function extractClickedPayload<T>(state: unknown): T | null {
  const s = state as { activePayload?: Array<{ payload?: T }> } | null | undefined;
  return s?.activePayload?.[0]?.payload ?? null;
}

interface StockDeltaBadgeProps {
  delta: number | null;
  unit: string;
  decimals?: number;
  extraNote?: string;
}

function StockDeltaBadge({
  delta,
  unit,
  decimals = 0,
  extraNote,
}: StockDeltaBadgeProps) {
  if (delta === null) {
    return (
      <span className="text-[11px] font-medium text-slate-400 tabular-nums">
        首次
      </span>
    );
  }
  const rounded = Number(delta.toFixed(decimals));
  if (rounded === 0) {
    return (
      <span className="text-[11px] font-medium text-slate-400 tabular-nums">
        持平
      </span>
    );
  }
  const isUp = rounded > 0;
  const sign = isUp ? '+' : '-';
  const absText = Math.abs(rounded).toFixed(decimals);
  // Light iOS-native subtle accent: warm orange for +, calm teal for -
  const colorCls = isUp ? 'text-orange-600' : 'text-teal-600';

  return (
    <span className={`inline-flex items-baseline gap-0.5 text-[11px] font-semibold tabular-nums ${colorCls}`}>
      <span>
        {sign}
        {absText}
        {unit}
      </span>
      {extraNote && <span className="text-[10px] opacity-80 font-normal">{extraNote}</span>}
    </span>
  );
}

type EnrichedCaloriePoint = CalorieTrendPoint & { deltaKcal: number | null };
type EnrichedDurationPoint = DurationTrendPoint & { deltaMin: number | null };
type EnrichedCardioPoint = {
  label: string;
  distanceKm: number;
  sessions: number;
  deltaKm: number | null;
};
type EnrichedWeightPoint = {
  date: string;
  label: string;
  weightKg?: number;
  bodyFatPct?: number;
  totalKcal: number;
  deltaWeightKg: number | null;
  deltaBodyFatPct: number | null;
  prevWeightDate?: string;
  deltaKcal: number | null;
};

export function TrendsPage({ profile, plan, workouts, weights, onSavePlan }: TrendsPageProps) {
  const [activeTab, setActiveTab] = useState<'trends' | 'summary'>('trends');
  const [range, setRange] = useState<TimeRange>('30d');

  const [layout, setLayout] = useState<TrendCardConfig[]>(loadSavedLayout);
  const [showCustomize, setShowCustomize] = useState(false);
  const [draggingId, setDraggingId] = useState<TrendCardId | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [showCardio, setShowCardio] = useState(true);
  const [showStrength, setShowStrength] = useState(true);
  const [weightChartMode, setWeightChartMode] = useState<'both' | 'weight' | 'bodyfat' | 'kcal'>('both');

  const [pinnedCalorie, setPinnedCalorie] = useState<EnrichedCaloriePoint | null>(null);
  const [pinnedHeatmap, setPinnedHeatmap] = useState<HeatmapCell | null>(null);
  const [leaveReasonDraft, setLeaveReasonDraft] = useState('');
  const [editingLeaveReason, setEditingLeaveReason] = useState(false);
  const [pinnedDuration, setPinnedDuration] = useState<EnrichedDurationPoint | null>(null);

  const refDailyDeficit = useMemo(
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
  const [pinnedCardio, setPinnedCardio] = useState<EnrichedCardioPoint | null>(null);
  const [pinnedWeight, setPinnedWeight] = useState<EnrichedWeightPoint | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // ignore storage quota errors
    }
  }, [layout]);

  const calorieTrend = useMemo(() => buildCalorieTrend(workouts, range), [workouts, range]);
  const heatmap = useMemo(() => buildConsistencyHeatmap(workouts, 84), [workouts]);
  const durationTrend = useMemo(() => buildDurationTrend(workouts, range), [workouts, range]);
  const cardioMileage = useMemo(() => buildCardioMileageTrend(workouts, range), [workouts, range]);
  const weightSeries = useMemo(() => buildWeightCalorieSeries(workouts, weights, range), [workouts, weights, range]);

  const postponedSet = useMemo(
    () => new Set(plan?.schedule?.postponedDates ?? []),
    [plan?.schedule?.postponedDates],
  );
  const postponedReasons = useMemo(
    () => plan?.schedule?.postponedReasons ?? {},
    [plan?.schedule?.postponedReasons],
  );

  const kcalByDate = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workouts) {
      m.set(w.date, (m.get(w.date) ?? 0) + w.totalKcal);
    }
    return m;
  }, [workouts]);

  const thisWeekAttendance = useMemo(() => {
    const todayStr = todayDateStr();
    const now = new Date();
    const jsDay = now.getDay(); // 0=Sun..6=Sat
    const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
    const days = Array.from({ length: 7 }).map((_, idx) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const kcal = kcalByDate.get(dateStr) ?? 0;
      const isPostponed = postponedSet.has(dateStr);
      const reason = postponedReasons[dateStr] ?? '';
      const isFuture = dateStr > todayStr;
      const isToday = dateStr === todayStr;
      const status: 'trained' | 'leave' | 'absent' | 'rest' | 'future' =
        kcal > 0
          ? 'trained'
          : isPostponed
            ? reason
              ? 'leave'
              : 'absent'
            : isFuture
              ? 'future'
              : 'rest';
      return {
        date: dateStr,
        dayNum: d.getDate(),
        weekday: WEEKDAY_LABELS[idx],
        kcal,
        isPostponed,
        reason,
        isToday,
        status,
      };
    });
    const trainedCount = days.filter((d) => d.status === 'trained').length;
    const leaveCount = days.filter((d) => d.status === 'leave').length;
    const absentCount = days.filter((d) => d.status === 'absent').length;
    const isFullAttendance =
      trainedCount >= profile.weeklyDaysGoal && leaveCount === 0 && absentCount === 0;
    return { days, trainedCount, leaveCount, absentCount, isFullAttendance };
  }, [kcalByDate, postponedSet, postponedReasons, profile.weeklyDaysGoal]);

  const selectAttendanceDate = (dateStr: string, kcal: number) => {
    setPinnedHeatmap({
      date: dateStr,
      kcal,
      level: kcal === 0 ? 0 : kcal < 180 ? 1 : kcal < 350 ? 2 : kcal < 520 ? 3 : 4,
    });
    const isPostponed = postponedSet.has(dateStr);
    const existing = postponedReasons[dateStr] ?? '';
    setLeaveReasonDraft(existing);
    setEditingLeaveReason(isPostponed && !existing);
  };

  const handleSaveAttendanceReason = async (targetDate: string, reason: string) => {
    if (!plan || !onSavePlan || !postponedSet.has(targetDate)) return;
    const baseSchedule = {
      startDate: plan.schedule?.startDate || todayDateStr(),
      trainDays: plan.schedule?.trainDays ?? 3,
      restDays: plan.schedule?.restDays ?? 1,
      postponedDates: plan.schedule?.postponedDates,
      postponedReasons: plan.schedule?.postponedReasons,
    };
    const nextSchedule = withPostponedReason(baseSchedule, targetDate, reason);
    await onSavePlan({
      ...plan,
      schedule: nextSchedule,
      updatedAt: Date.now(),
    });
    setEditingLeaveReason(false);
  };

  const enrichedCaloriePoints = useMemo<EnrichedCaloriePoint[]>(() => {
    let prevActiveKcal: number | null = null;
    return calorieTrend.points.map((pt) => {
      const deltaKcal = prevActiveKcal !== null ? pt.totalKcal - prevActiveKcal : null;
      if (pt.totalKcal > 0) prevActiveKcal = pt.totalKcal;
      return { ...pt, deltaKcal };
    });
  }, [calorieTrend.points]);

  const enrichedDurationPoints = useMemo<EnrichedDurationPoint[]>(() => {
    return durationTrend.points.map((pt, idx) => ({
      ...pt,
      deltaMin: idx > 0 ? pt.totalMin - durationTrend.points[idx - 1].totalMin : null,
    }));
  }, [durationTrend.points]);

  const enrichedCardioPoints = useMemo<EnrichedCardioPoint[]>(() => {
    return cardioMileage.points.map((pt, idx) => ({
      ...pt,
      deltaKm:
        idx > 0
          ? Number((pt.distanceKm - cardioMileage.points[idx - 1].distanceKm).toFixed(2))
          : null,
    }));
  }, [cardioMileage.points]);

  const enrichedWeightSeries = useMemo<EnrichedWeightPoint[]>(() => {
    let prevWeightKg: number | null = null;
    let prevBodyFatPct: number | null = null;
    let prevWeightDate: string | undefined;
    let prevKcal: number | null = null;
    return weightSeries.map((pt) => {
      const hasWt = typeof pt.weightKg === 'number';
      const hasBf = typeof pt.bodyFatPct === 'number';
      const deltaWeightKg =
        hasWt && prevWeightKg !== null
          ? Number((pt.weightKg! - prevWeightKg).toFixed(1))
          : null;
      const deltaBodyFatPct =
        hasBf && prevBodyFatPct !== null
          ? Number((pt.bodyFatPct! - prevBodyFatPct).toFixed(1))
          : null;
      const usedPrevDate = hasWt ? prevWeightDate : undefined;
      if (hasWt) {
        prevWeightKg = pt.weightKg!;
        prevWeightDate = pt.date;
      }
      if (hasBf) {
        prevBodyFatPct = pt.bodyFatPct!;
      }
      const deltaKcal = prevKcal !== null ? pt.totalKcal - prevKcal : null;
      if (pt.totalKcal > 0) prevKcal = pt.totalKcal;
      return {
        ...pt,
        deltaWeightKg,
        deltaBodyFatPct,
        prevWeightDate: usedPrevDate,
        deltaKcal,
      };
    });
  }, [weightSeries]);

  const bodyFatPointsOnly = useMemo(
    () => enrichedWeightSeries.filter((p) => typeof p.bodyFatPct === 'number'),
    [enrichedWeightSeries],
  );
  const bodyFatDelta =
    bodyFatPointsOnly.length >= 2
      ? Number(
          (
            (bodyFatPointsOnly[bodyFatPointsOnly.length - 1].bodyFatPct ?? 0) -
            (bodyFatPointsOnly[0].bodyFatPct ?? 0)
          ).toFixed(1),
        )
      : null;

  const weekKcalPct = Math.min(100, Math.round((heatmap.thisWeekKcal / Math.max(1, profile.weeklyKcalGoal)) * 100));
  const weekDaysPct = Math.min(100, Math.round((heatmap.thisWeekDays / Math.max(1, profile.weeklyDaysGoal)) * 100));
  const motivation = getTrendMotivation(calorieTrend.wowDeltaPct, heatmap.thisWeekDays, calorieTrend.totalKcal);

  const weightPointsOnly = weightSeries.filter((p) => typeof p.weightKg === 'number');
  const weightDelta =
    weightPointsOnly.length >= 2
      ? Number(
          ((weightPointsOnly[weightPointsOnly.length - 1].weightKg ?? 0) - (weightPointsOnly[0].weightKg ?? 0)).toFixed(
            1,
          ),
        )
      : null;

  const handleDragMove = (clientY: number) => {
    if (!draggingId) return;
    const fromIdx = layout.findIndex((c) => c.id === draggingId);
    if (fromIdx === -1) return;

    for (let i = 0; i < layout.length; i++) {
      if (i === fromIdx) continue;
      const el = rowRefs.current[layout[i].id];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if ((i < fromIdx && clientY < midY) || (i > fromIdx && clientY > midY)) {
        const next = [...layout];
        const [item] = next.splice(fromIdx, 1);
        next.splice(i, 0, item);
        setLayout(next);
        break;
      }
    }
  };

  const toggleCardVisible = (id: TrendCardId) => {
    setLayout((prev) => prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c)));
  };

  const renderCard = (id: TrendCardId): ReactNode => {
    switch (id) {
      case 'calories':
        return (
          <section
            key={id}
            className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-orange-500" />
                每日热量消耗
              </h2>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    if (showCardio && !showStrength) return;
                    setShowCardio((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-all ${
                    showCardio ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                  有氧
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showStrength && !showCardio) return;
                    setShowStrength((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-all ${
                    showStrength ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  力量
                </button>
              </div>
            </div>

            {pinnedCalorie && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-700 px-3 py-1.5 text-xs tabular-nums">
                <span className="flex items-center gap-1.5 flex-wrap">
                  <Pin className="w-3 h-3 text-orange-500 shrink-0" />
                  <span>
                    {pinnedCalorie.dateKey} · <b className="text-slate-900">{pinnedCalorie.totalKcal}</b> kcal（有氧{' '}
                    {pinnedCalorie.cardioKcal} / 力量 {pinnedCalorie.strengthKcal}）
                  </span>
                  <span className="text-slate-300">·</span>
                  <StockDeltaBadge delta={pinnedCalorie.deltaKcal} unit=" kcal" />
                </span>
                <button type="button" onClick={() => setPinnedCalorie(null)} className="text-slate-400 hover:text-slate-600 shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={enrichedCaloriePoints}
                  margin={{ top: 24, right: 4, left: -24, bottom: 0 }}
                  onClick={(state) => {
                    const pt = extractClickedPayload<EnrichedCaloriePoint>(state);
                    if (pt) setPinnedCalorie(pt);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                  <Tooltip
                    position={{ y: 0 }}
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as EnrichedCaloriePoint | undefined;
                      if (!pt) return null;
                      return (
                        <div className="inline-flex items-center gap-2 rounded-full bg-white/90 backdrop-blur-sm border border-slate-200/80 shadow-xs px-2.5 py-1 text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                          <span className="text-slate-400">{pt.label}</span>
                          <span className="font-bold text-slate-900">{pt.totalKcal} kcal</span>
                          <StockDeltaBadge delta={pt.deltaKcal} unit=" kcal" />
                        </div>
                      );
                    }}
                  />
                  {showCardio && (
                    <Bar
                      dataKey="cardioKcal"
                      stackId="a"
                      fill="#fb923c"
                      radius={showStrength ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                    />
                  )}
                  {showStrength && (
                    <Bar dataKey="strengthKcal" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-[10px] text-slate-400 text-right">点击柱子可固定查看当天数据</p>
          </section>
        );

      case 'weight':
        return (
          <section
            key={id}
            className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-slate-800">体重·体脂 × 训练消耗</h2>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                {(
                  [
                    ['both', '对比'],
                    ['weight', '体重'],
                    ['bodyfat', '体脂'],
                    ['kcal', '消耗'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setWeightChartMode(m)}
                    className={`px-2 py-0.5 rounded-md font-medium transition-all ${
                      weightChartMode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {weightChartMode === 'bodyfat' ? (
              bodyFatDelta !== null ? (
                <p className="rounded-xl bg-violet-50/70 border border-violet-200/60 px-3 py-1.5 text-xs text-violet-700 tabular-nums">
                  {bodyFatDelta <= -0.2
                    ? `🔥 周期体脂率降了 ${Math.abs(bodyFatDelta).toFixed(1)}%，刷脂效果肉眼可见！`
                    : bodyFatDelta > 0.2
                      ? `📊 周期体脂率波动 +${bodyFatDelta.toFixed(1)}%，体脂秤受水分影响较大，看长期趋势即可`
                      : '⚖️ 体脂率保持稳定，继续坚持！'}
                </p>
              ) : bodyFatPointsOnly.length === 1 ? (
                <p className="rounded-xl bg-violet-50/70 border border-violet-200/60 px-3 py-1.5 text-xs text-violet-700 tabular-nums">
                  📌 已记录体脂率 {bodyFatPointsOnly[0].bodyFatPct}%（再记录 1 天体脂率即可连成变化折线）
                </p>
              ) : (
                <p className="rounded-xl bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
                  暂无体脂率记录，可在首页顶卡点击「体重」同时填写体脂 % 后自动生成紫线
                </p>
              )
            ) : (
              <>
                {weightDelta !== null && weightChartMode !== 'kcal' && (
                  <p className="rounded-xl bg-slate-50 px-3 py-1.5 text-xs text-slate-600 tabular-nums">
                    {weightDelta <= -0.2
                      ? `🎉 周期轻了 ${Math.abs(weightDelta).toFixed(1)} kg，状态绝佳！`
                      : weightDelta > 0.2
                        ? `💪 略涨 ${weightDelta.toFixed(1)} kg 别焦虑，大概率是储水或长肌肉啦`
                        : '⚖️ 体重稳如老狗，继续保持'}
                    {bodyFatDelta !== null && (
                      <span className="ml-1.5 text-violet-600 font-medium">
                        · 体脂 {bodyFatDelta > 0 ? `+${bodyFatDelta}` : bodyFatDelta}%
                      </span>
                    )}
                  </p>
                )}
                {weightPointsOnly.length === 1 && weightChartMode !== 'kcal' && (
                  <p className="rounded-xl bg-emerald-50/70 border border-emerald-200/60 px-3 py-1.5 text-xs text-emerald-700 tabular-nums">
                    📌 已记录 {weightPointsOnly[0].weightKg} kg（再记录 1 天不同日期的体重即可连成变化折线）
                  </p>
                )}
                {weightPointsOnly.length === 0 && weightChartMode !== 'kcal' && (
                  <p className="rounded-xl bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
                    暂无体重记录，可在首页顶卡点击「体重」或在「我的」保存体重后自动生成绿线
                  </p>
                )}
              </>
            )}

            {pinnedWeight && (
              <div className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-700 px-3 py-2 text-xs tabular-nums">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Pin className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span className="font-semibold text-slate-800">{pinnedWeight.date}</span>
                    {typeof pinnedWeight.weightKg === 'number' &&
                      (weightChartMode === 'both' || weightChartMode === 'weight') && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span>
                            体重 <b className="text-slate-900">{pinnedWeight.weightKg}</b> kg
                          </span>
                          <StockDeltaBadge
                            delta={pinnedWeight.deltaWeightKg}
                            unit="kg"
                            decimals={1}
                            extraNote={
                              pinnedWeight.deltaWeightKg !== null && pinnedWeight.deltaWeightKg !== 0
                                ? `(${pinnedWeight.deltaWeightKg > 0 ? '+' : '-'}${Math.abs(pinnedWeight.deltaWeightKg * 2).toFixed(1)}斤)`
                                : undefined
                            }
                          />
                        </>
                      )}
                  </div>
                  {typeof pinnedWeight.bodyFatPct === 'number' && weightChartMode !== 'kcal' && (
                    <div className="flex items-center gap-1.5 pl-4 flex-wrap">
                      <span>
                        体脂 <b className="text-violet-700">{pinnedWeight.bodyFatPct}%</b>
                      </span>
                      <StockDeltaBadge delta={pinnedWeight.deltaBodyFatPct} unit="%" decimals={1} />
                    </div>
                  )}
                  {(weightChartMode === 'both' || weightChartMode === 'kcal') && (
                    <div className="flex items-center gap-1.5 pl-4 flex-wrap">
                      <span>
                        消耗 <b className="text-slate-900">{pinnedWeight.totalKcal}</b> kcal
                      </span>
                      <StockDeltaBadge delta={pinnedWeight.deltaKcal} unit=" kcal" />
                    </div>
                  )}
                </div>
                <button type="button" onClick={() => setPinnedWeight(null)} className="text-slate-400 hover:text-slate-600 shrink-0 mt-0.5">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {enrichedWeightSeries.length > 0 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={enrichedWeightSeries}
                    margin={{ top: weightChartMode === 'both' ? 46 : 26, right: weightChartMode === 'both' ? 0 : 8, left: -20, bottom: 0 }}
                    onClick={(state) => {
                      const pt = extractClickedPayload<EnrichedWeightPoint>(state);
                      if (pt) setPinnedWeight(pt);
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                    {(weightChartMode === 'both' || weightChartMode === 'kcal') && (
                      <YAxis yAxisId="kcal" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                    )}
                    {(weightChartMode === 'both' || weightChartMode === 'weight') && (
                      <YAxis
                        yAxisId="wt"
                        orientation={weightChartMode === 'both' ? 'right' : 'left'}
                        domain={['dataMin - 1', 'dataMax + 1']}
                        tick={{ fontSize: 10, fill: '#10b981' }}
                        tickLine={false}
                        axisLine={false}
                      />
                    )}
                    {(weightChartMode === 'bodyfat' || (weightChartMode === 'both' && bodyFatPointsOnly.length > 0)) && (
                      <YAxis
                        yAxisId="bf"
                        orientation="left"
                        hide={weightChartMode === 'both'}
                        domain={['dataMin - 1.5', 'dataMax + 1.5']}
                        tick={{ fontSize: 10, fill: '#7c3aed' }}
                        tickLine={false}
                        axisLine={false}
                      />
                    )}
                    <Tooltip
                      position={{ y: 0 }}
                      cursor={{ stroke: '#cbd5e1', strokeDasharray: '2 3', strokeWidth: 1.25 }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const pt = payload[0]?.payload as EnrichedWeightPoint | undefined;
                        if (!pt) return null;
                        return (
                          <div className="rounded-2xl bg-white/92 backdrop-blur-sm border border-slate-200/80 shadow-xs px-2.5 py-1.5 text-[11px] text-slate-700 tabular-nums space-y-0.5 whitespace-nowrap">
                            {(weightChartMode === 'both' || weightChartMode === 'weight') &&
                              typeof pt.weightKg === 'number' && (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-slate-400">{pt.label}</span>
                                  <span>
                                    体重 <b className="text-slate-900">{pt.weightKg}kg</b>
                                  </span>
                                  <StockDeltaBadge
                                    delta={pt.deltaWeightKg}
                                    unit="kg"
                                    decimals={1}
                                  />
                                </div>
                              )}
                            {weightChartMode !== 'kcal' && typeof pt.bodyFatPct === 'number' && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-400">
                                  {weightChartMode === 'bodyfat' || typeof pt.weightKg !== 'number'
                                    ? pt.label
                                    : '体脂'}
                                </span>
                                <b className="text-violet-700">{pt.bodyFatPct}%</b>
                                <StockDeltaBadge delta={pt.deltaBodyFatPct} unit="%" decimals={1} />
                              </div>
                            )}
                            {(weightChartMode === 'both' || weightChartMode === 'kcal') && (
                              <div className="flex items-center justify-between gap-2">
                                {weightChartMode === 'kcal' ||
                                (typeof pt.weightKg !== 'number' && typeof pt.bodyFatPct !== 'number') ? (
                                  <span className="text-slate-400">{pt.label}</span>
                                ) : (
                                  <span className="text-slate-400">消耗</span>
                                )}
                                <b className="text-slate-900">{pt.totalKcal}kcal</b>
                                <StockDeltaBadge delta={pt.deltaKcal} unit="kcal" />
                              </div>
                            )}
                          </div>
                        );
                      }}
                    />
                    {(weightChartMode === 'both' || weightChartMode === 'kcal') && (
                      <Bar
                        yAxisId="kcal"
                        dataKey="totalKcal"
                        fill={weightChartMode === 'kcal' ? '#fb923c' : '#cbd5e1'}
                        radius={[4, 4, 0, 0]}
                        name="消耗 (kcal)"
                      />
                    )}
                    {(weightChartMode === 'both' || weightChartMode === 'weight') && (
                      <Line
                        yAxisId="wt"
                        type="monotone"
                        dataKey="weightKg"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        connectNulls
                        dot={{ r: 4.5, fill: '#10b981', stroke: '#fff', strokeWidth: 1.5 }}
                        activeDot={{ r: 6 }}
                        name="体重 (kg)"
                      />
                    )}
                    {(weightChartMode === 'bodyfat' || (weightChartMode === 'both' && bodyFatPointsOnly.length > 0)) && (
                      <Line
                        yAxisId="bf"
                        type="monotone"
                        dataKey="bodyFatPct"
                        stroke="#7c3aed"
                        strokeWidth={weightChartMode === 'bodyfat' ? 2.5 : 2}
                        strokeDasharray={weightChartMode === 'both' ? '4 3' : undefined}
                        connectNulls
                        dot={{ r: 4, fill: '#7c3aed', stroke: '#fff', strokeWidth: 1.5 }}
                        activeDot={{ r: 5.5 }}
                        name="体脂率 (%)"
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-slate-400">记录体重或同步华为数据后即可查看</p>
            )}
            <p className="text-[10px] text-slate-400 text-right">点击任意数据点可一直固定在上方</p>
          </section>
        );

      case 'heatmap':
        return (
          <section
            key={id}
            className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-slate-800">全勤看板 & 近 12 周热力图</h2>
              {thisWeekAttendance.isFullAttendance ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2.5 py-0.5 text-[11px] font-bold">
                  🏆 本周全勤
                </span>
              ) : thisWeekAttendance.absentCount > 0 || thisWeekAttendance.leaveCount > 0 ? (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                  {thisWeekAttendance.absentCount > 0 && (
                    <span className="rounded-full bg-rose-50 border border-rose-200 text-rose-700 px-2 py-0.5">
                      缺勤 {thisWeekAttendance.absentCount}天
                    </span>
                  )}
                  {thisWeekAttendance.leaveCount > 0 && (
                    <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-700 px-2 py-0.5">
                      请假 {thisWeekAttendance.leaveCount}天
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-emerald-600 font-semibold tabular-nums">
                  本周 {heatmap.thisWeekDays}/{profile.weeklyDaysGoal} 天
                </span>
              )}
            </div>

            {/* Weekly 7-Day Attendance Strip */}
            <div className="grid grid-cols-7 gap-1.5">
              {thisWeekAttendance.days.map((d) => {
                const isSelected = pinnedHeatmap?.date === d.date;
                const boxCls =
                  d.status === 'trained'
                    ? 'bg-emerald-500 text-white border-emerald-500'
                    : d.status === 'leave'
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : d.status === 'absent'
                        ? 'bg-rose-100 text-rose-700 border-rose-300'
                        : d.isToday
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-slate-50 text-slate-400 border-slate-100';
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => selectAttendanceDate(d.date, d.kcal)}
                    className={`relative rounded-xl border py-1.5 flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${boxCls} ${
                      isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                    }`}
                  >
                    <span className="text-[10px] opacity-80">周{d.weekday}</span>
                    <span className="text-xs font-bold tabular-nums">{d.dayNum}</span>
                    <span className="text-[9px] leading-none font-medium">
                      {d.status === 'trained'
                        ? '正常'
                        : d.status === 'leave'
                          ? '请假'
                          : d.status === 'absent'
                            ? '缺勤'
                            : d.isToday
                              ? '今天'
                              : d.status === 'future'
                                ? '·'
                                : '休'}
                    </span>
                  </button>
                );
              })}
            </div>

            {pinnedHeatmap && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-700 p-3 text-xs space-y-2 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <Pin className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span className="font-semibold text-slate-900">{pinnedHeatmap.date}</span>
                    {pinnedHeatmap.kcal > 0 ? (
                      <span>
                        · 已打卡 <b>{pinnedHeatmap.kcal}</b> kcal
                      </span>
                    ) : postponedSet.has(pinnedHeatmap.date) ? (
                      postponedReasons[pinnedHeatmap.date] ? (
                        <span className="text-amber-700 font-semibold">
                          · 请假（{postponedReasons[pinnedHeatmap.date]}）
                        </span>
                      ) : (
                        <span className="text-rose-600 font-semibold">· 缺勤（未写请假原因）</span>
                      )
                    ) : (
                      <span className="text-slate-500">· 休息 / 未打卡</span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {postponedSet.has(pinnedHeatmap.date) &&
                      plan &&
                      onSavePlan &&
                      !editingLeaveReason && (
                        <button
                          type="button"
                          onClick={() => setEditingLeaveReason(true)}
                          className="text-[11px] font-semibold text-amber-700 hover:text-amber-900"
                        >
                          {postponedReasons[pinnedHeatmap.date] ? '修改' : '写备注'}
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => {
                        setPinnedHeatmap(null);
                        setEditingLeaveReason(false);
                      }}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {postponedSet.has(pinnedHeatmap.date) &&
                  plan &&
                  onSavePlan &&
                  editingLeaveReason && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                    <div className="flex items-center gap-1 flex-wrap">
                      {LEAVE_REASON_PRESETS.map((tag) => {
                        const active = leaveReasonDraft.trim() === tag;
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => {
                              setLeaveReasonDraft(tag);
                              void handleSaveAttendanceReason(pinnedHeatmap.date, tag);
                            }}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium border transition-colors ${
                              active
                                ? 'bg-amber-500 text-white border-amber-500'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-amber-50'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={40}
                        value={leaveReasonDraft}
                        onChange={(e) => setLeaveReasonDraft(e.target.value)}
                        placeholder="备注未锻炼原因（如：加班/出差/聚餐）"
                        className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleSaveAttendanceReason(pinnedHeatmap.date, leaveReasonDraft)
                        }
                        className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-xs font-semibold"
                      >
                        保存备注
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1">
              {heatmap.cells.map((cell) => {
                const isPostponed = postponedSet.has(cell.date);
                const hasReason = Boolean(postponedReasons[cell.date]);
                const bg =
                  cell.level > 0
                    ? cell.level === 1
                      ? 'bg-emerald-200'
                      : cell.level === 2
                        ? 'bg-emerald-300'
                        : cell.level === 3
                          ? 'bg-emerald-500'
                          : 'bg-emerald-700'
                    : isPostponed
                      ? hasReason
                        ? 'bg-amber-400'
                        : 'bg-rose-400'
                      : 'bg-slate-100';
                const isPinned = pinnedHeatmap?.date === cell.date;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => selectAttendanceDate(cell.date, cell.kcal)}
                    title={
                      isPostponed
                        ? hasReason
                          ? `${cell.date}: 请假（${postponedReasons[cell.date]}）`
                          : `${cell.date}: 缺勤（未写原因）`
                        : `${cell.date}: ${cell.kcal} kcal`
                    }
                    className={`w-3.5 h-3.5 rounded-[4px] ${bg} ${isPinned ? 'ring-2 ring-slate-900' : ''}`}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-emerald-500" />
                正常
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-amber-400" />
                请假
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-rose-400" />
                缺勤
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-slate-100 border border-slate-200" />
                休息
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1 tabular-nums">
                  <span>本周热量目标</span>
                  <span>
                    {heatmap.thisWeekKcal}/{profile.weeklyKcalGoal}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${weekKcalPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1 tabular-nums">
                  <span>本周天数目标</span>
                  <span>
                    {heatmap.thisWeekDays}/{profile.weeklyDaysGoal} 天
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${weekDaysPct}%` }} />
                </div>
              </div>
            </div>
          </section>
        );

      case 'duration':
        return (
          <section
            key={id}
            className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-indigo-600" />
                训练时长趋势
              </h2>
              {durationTrend.totalMin > 0 && (
                <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                  <span className="rounded-lg bg-indigo-50 text-indigo-700 px-2 py-0.5 font-medium">
                    累计 {durationTrend.totalMin} 分钟
                  </span>
                  <span className="rounded-lg bg-slate-100 text-slate-600 px-2 py-0.5 font-medium">
                    场均 {durationTrend.avgMinPerDay} 分钟
                  </span>
                </div>
              )}
            </div>

            {enrichedDurationPoints.length > 0 ? (
              <>
                {pinnedDuration && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-700 px-3 py-1.5 text-xs tabular-nums">
                    <span className="flex items-center gap-1.5 flex-wrap">
                      <Pin className="w-3 h-3 text-indigo-500 shrink-0" />
                      <span>
                        {pinnedDuration.date} · <b className="text-slate-900">{pinnedDuration.totalMin}</b> 分钟
                        {pinnedDuration.strengthMin > 0 && `（力量 ${pinnedDuration.strengthMin}分`}
                        {pinnedDuration.strengthMin > 0 && pinnedDuration.cardioMin > 0 && ` / 有氧 ${pinnedDuration.cardioMin}分）`}
                        {pinnedDuration.strengthMin > 0 && pinnedDuration.cardioMin === 0 && '）'}
                        {pinnedDuration.strengthMin === 0 && pinnedDuration.cardioMin > 0 && `（有氧 ${pinnedDuration.cardioMin}分）`}
                      </span>
                      <span className="text-slate-300">·</span>
                      <StockDeltaBadge delta={pinnedDuration.deltaMin} unit="分" />
                    </span>
                    <button
                      type="button"
                      onClick={() => setPinnedDuration(null)}
                      className="text-slate-400 hover:text-slate-600 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={enrichedDurationPoints}
                      margin={{ top: 24, right: 8, left: -24, bottom: 0 }}
                      onClick={(state) => {
                        const pt = extractClickedPayload<EnrichedDurationPoint>(state);
                        if (pt) setPinnedDuration(pt);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                      <Tooltip
                        position={{ y: 0 }}
                        cursor={{ stroke: '#cbd5e1', strokeDasharray: '2 3', strokeWidth: 1.25 }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const pt = payload[0]?.payload as EnrichedDurationPoint | undefined;
                          if (!pt) return null;
                          return (
                            <div className="inline-flex items-center gap-2 rounded-full bg-white/90 backdrop-blur-sm border border-slate-200/80 shadow-xs px-2.5 py-1 text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                              <span className="text-slate-400">{pt.label}</span>
                              <span className="font-bold text-slate-900">{pt.totalMin} 分钟</span>
                              <StockDeltaBadge delta={pt.deltaMin} unit="分" />
                            </div>
                          );
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="totalMin"
                        stroke="#6366f1"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: '#6366f1' }}
                        activeDot={{ r: 5 }}
                        name="训练时长 (分钟)"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <p className="py-6 text-center text-xs text-slate-400">
                暂无时长记录（使用「运动模式」跟练或输入“慢跑30分钟”即可自动统计）
              </p>
            )}
          </section>
        );

      case 'cardio':
        return (
          <section
            key={id}
            className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                <Footprints className="w-4 h-4 text-orange-500" />
                有氧里程周累计
              </h2>
              <span className="text-xs font-semibold text-orange-600 tabular-nums">
                共 {cardioMileage.totalKm} km
              </span>
            </div>

            {pinnedCardio && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-700 px-3 py-1.5 text-xs tabular-nums">
                <span className="flex items-center gap-1.5 flex-wrap">
                  <Pin className="w-3 h-3 text-orange-500 shrink-0" />
                  <span>
                    {pinnedCardio.label} · 跑量 <b className="text-slate-900">{pinnedCardio.distanceKm}</b> km（{pinnedCardio.sessions} 次）
                  </span>
                  <span className="text-slate-300">·</span>
                  <StockDeltaBadge delta={pinnedCardio.deltaKm} unit="km" decimals={1} />
                </span>
                <button type="button" onClick={() => setPinnedCardio(null)} className="text-slate-400 hover:text-slate-600 shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {enrichedCardioPoints.length > 0 ? (
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={enrichedCardioPoints}
                    margin={{ top: 24, right: 4, left: -24, bottom: 0 }}
                    onClick={(state) => {
                      const pt = extractClickedPayload<EnrichedCardioPoint>(state);
                      if (pt) setPinnedCardio(pt);
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                    <Tooltip
                      position={{ y: 0 }}
                      cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const pt = payload[0]?.payload as EnrichedCardioPoint | undefined;
                        if (!pt) return null;
                        return (
                          <div className="inline-flex items-center gap-2 rounded-full bg-white/90 backdrop-blur-sm border border-slate-200/80 shadow-xs px-2.5 py-1 text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                            <span className="text-slate-400">{pt.label}</span>
                            <span className="font-bold text-slate-900">{pt.distanceKm}km</span>
                            <StockDeltaBadge delta={pt.deltaKm} unit="km" decimals={1} />
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="distanceKm" fill="#fb923c" radius={[6, 6, 0, 0]} name="里程 (km)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-slate-400">暂无带公里数的有氧记录</p>
            )}
          </section>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Title + Top Tab Switcher */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">变化与趋势</h1>
        <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5">
          {(
            [
              ['trends', '日常趋势'],
              ['summary', '统计总结'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'summary' ? (
        <PeriodSummaryView workouts={workouts} weights={weights} dailyDeficitKcal={refDailyDeficit} />
      ) : (
        <>
          {/* Range Selector + Customize Button */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5">
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    range === r.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowCustomize((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-colors ${
                showCustomize
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>自定义</span>
            </button>
          </div>

      {/* Card Layout Customizer Drawer */}
      {showCustomize && (
        <div className="rounded-3xl bg-white border border-slate-200 p-3.5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">按住右侧手柄拖拽排序 · 点击眼睛显隐</span>
            <button
              type="button"
              onClick={() => setLayout(DEFAULT_LAYOUT)}
              className="text-[11px] text-indigo-600 font-medium"
            >
              恢复默认
            </button>
          </div>
          <div className="space-y-1.5 select-none">
            {layout.map((c) => {
              const isDragging = draggingId === c.id;
              return (
                <div
                  key={c.id}
                  ref={(el) => {
                    rowRefs.current[c.id] = el;
                  }}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs transition-all ${
                    isDragging
                      ? 'bg-indigo-50 ring-2 ring-indigo-400 shadow-sm scale-[1.01]'
                      : 'bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleCardVisible(c.id)}
                    className="flex items-center gap-2 font-medium text-slate-800"
                  >
                    {c.visible ? (
                      <Eye className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span className={c.visible ? '' : 'text-slate-400 line-through'}>
                      {CARD_LABELS[c.id]}
                    </span>
                  </button>
                  <div
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingId(c.id);
                    }}
                    onPointerMove={(e) => handleDragMove(e.clientY)}
                    onPointerUp={() => setDraggingId(null)}
                    onPointerCancel={() => setDraggingId(null)}
                    className="touch-none cursor-grab active:cursor-grabbing p-1.5 -mr-1 text-slate-400 hover:text-slate-700"
                    aria-label="拖拽排序"
                  >
                    <GripVertical className="w-4 h-4" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Motivation Banner */}
      <div
        className={`rounded-3xl bg-gradient-to-r ${motivation.gradient} text-white p-4 shadow-sm flex items-center gap-3`}
      >
        <span className="text-3xl select-none shrink-0">{motivation.emoji}</span>
        <div className="min-w-0">
          <p className="text-sm font-bold leading-snug">{motivation.headline}</p>
          <p className="text-xs text-white/85 mt-0.5 leading-snug">{motivation.subline}</p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-xs text-slate-400">周期总消耗</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {calorieTrend.totalKcal} <span className="text-xs font-normal text-slate-400">kcal</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            日均 {calorieTrend.avgDailyKcal} kcal · ≈ {(calorieTrend.totalKcal / 260).toFixed(1)}杯🧋
          </p>
          {(() => {
            const sp = formatBurnSpeedup(calorieTrend.totalKcal, refDailyDeficit);
            if (!sp) return null;
            return (
              <p className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                <Zap className="w-3 h-3 shrink-0" />
                减重{sp.shortLabel}
              </p>
            );
          })()}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-xs text-slate-400">本周打卡 / 近7天环比</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {heatmap.thisWeekDays}
              <span className="text-xs font-normal text-slate-400">/{profile.weeklyDaysGoal} 天</span>
            </span>
            {heatmap.thisWeekDays >= profile.weeklyDaysGoal && (
              <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-semibold">
                已达标 🎉
              </span>
            )}
          </div>
          {calorieTrend.wowDeltaPct !== null ? (
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums flex items-center gap-1.5 flex-wrap">
              <span>近7天环比</span>
              <span
                className={`inline-flex items-center gap-0.5 font-semibold ${
                  calorieTrend.wowDeltaPct >= 0 ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {calorieTrend.wowDeltaPct >= 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                {calorieTrend.wowDeltaPct > 0 ? `+${calorieTrend.wowDeltaPct}%` : `${calorieTrend.wowDeltaPct}%`}
              </span>
              <span className="text-slate-300">|</span>
              <span>累计 {heatmap.totalActiveDays} 天</span>
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              累计打卡 {heatmap.totalActiveDays} 天 · 本周 {heatmap.thisWeekKcal} kcal
            </p>
          )}
        </div>
      </div>

      {/* Customizable Cards */}
      {layout.filter((c) => c.visible).map((c) => renderCard(c.id))}
        </>
      )}
    </div>
  );
}
