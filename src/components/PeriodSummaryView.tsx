import {
  Award,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Footprints,
  Scale,
  Trophy,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { todayDateStr } from '../db/database';
import type { WeightLog, WorkoutLog } from '../db/types';
import { formatBurnSpeedup } from '../engine/calorieCalc';
import {
  addDaysToDateKey,
  buildPeriodSummary,
  getAvailableYears,
  type SummaryBarPoint,
  type SummaryMode,
} from '../engine/periodSummary';

interface PeriodSummaryViewProps {
  workouts: WorkoutLog[];
  weights: WeightLog[];
  dailyDeficitKcal?: number;
}

const MODES: Array<{ id: SummaryMode; label: string }> = [
  { id: 'day', label: '日' },
  { id: 'week', label: '周' },
  { id: 'month', label: '月' },
  { id: 'year', label: '年' },
];

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

const LEVEL_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-slate-50 text-slate-400 border-slate-100',
  1: 'bg-orange-100/80 text-orange-800 border-orange-200/70',
  2: 'bg-orange-200/90 text-orange-950 border-orange-300/70',
  3: 'bg-[#F69B84] text-white border-[#F69B84]',
  4: 'bg-[#EF5335] text-white border-[#EF5335] shadow-xs',
};

function getTrainingPersona(anaerobicPct: number, aerobicPct: number, totalKcal: number) {
  if (totalKcal <= 0) {
    return {
      emoji: '🌱',
      title: '蓄力待发中',
      desc: '开练一次，马上解锁你的有氧/无氧训练人格！',
    };
  }
  if (anaerobicPct >= 75) {
    return {
      emoji: '💪',
      title: '铁馆雕塑家',
      desc: '妥妥的举铁狂魔，肌肉线条正在疯狂雕刻中！',
    };
  }
  if (aerobicPct >= 75) {
    return {
      emoji: '💨',
      title: '追风燃脂侠',
      desc: '心肺拉满、一路生风，脂肪根本追不上你！',
    };
  }
  if (anaerobicPct >= 35 && aerobicPct >= 35) {
    return {
      emoji: '⚖️',
      title: '全能六边形战士',
      desc: '有氧刷脂 + 无氧塑形双修，最稳的高手节奏！',
    };
  }
  if (anaerobicPct > aerobicPct) {
    return {
      emoji: '🔥',
      title: '力量主导派',
      desc: '以撸铁为主、有氧收尾，力量和线条一起涨！',
    };
  }
  return {
    emoji: '⚡',
    title: '燃脂先锋队',
    desc: '有氧打底、无氧加码，耐力和爆发双向奔赴！',
  };
}

function formatDuration(minutes: number): string {
  if (minutes <= 0) return '0分钟';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}分钟`;
  if (mins === 0) return `${hrs}小时`;
  return `${hrs}小时${mins}分`;
}

function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}月${Number(d)}日`;
}

export function PeriodSummaryView({ workouts, weights, dailyDeficitKcal = 500 }: PeriodSummaryViewProps) {
  const today = todayDateStr();
  const currentYear = Number(today.slice(0, 4));

  const [mode, setMode] = useState<SummaryMode>('year');
  const [anchorDate, setAnchorDate] = useState<string>(today);
  const [selectedBarKey, setSelectedBarKey] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const report = useMemo(
    () => buildPeriodSummary(workouts, weights, mode, anchorDate),
    [workouts, weights, mode, anchorDate],
  );

  const availableYears = useMemo(() => {
    const base = getAvailableYears(workouts, weights, currentYear);
    if (!base.includes(report.year)) {
      return [...base, report.year].sort((a, b) => b - a);
    }
    return base;
  }, [workouts, weights, currentYear, report.year]);

  const activeBar: SummaryBarPoint | null = useMemo(() => {
    if (!selectedBarKey) return null;
    return report.bars.find((b) => b.key === selectedBarKey) ?? null;
  }, [report.bars, selectedBarKey]);

  const selectedCell = useMemo(
    () => report.calendarCells.find((c) => c.inMonth && c.date === selectedCalendarDate) ?? null,
    [report.calendarCells, selectedCalendarDate],
  );

  const handleStep = (delta: -1 | 1) => {
    setSelectedBarKey(null);
    setSelectedCalendarDate(null);

    if (mode === 'day') {
      setAnchorDate((d) => addDaysToDateKey(d, delta));
      return;
    }
    if (mode === 'week') {
      setAnchorDate((d) => addDaysToDateKey(d, delta * 7));
      return;
    }
    if (mode === 'month') {
      const next = new Date(report.year, report.month - 1 + delta, 1);
      setAnchorDate(
        `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`,
      );
      return;
    }
    setAnchorDate(`${report.year + delta}-${String(report.month).padStart(2, '0')}-01`);
  };

  const handleJumpToday = () => {
    setAnchorDate(today);
    setSelectedBarKey(null);
    setSelectedCalendarDate(null);
    setShowPicker(false);
  };

  const jumpLabel =
    mode === 'day'
      ? '回今天'
      : mode === 'week'
        ? '回本周'
        : mode === 'month'
          ? '回本月'
          : '回今年';

  const maxTopSets = report.topExercises[0]?.totalSets ?? 1;
  const anaerobicPct =
    report.totalKcal > 0 ? Math.round((report.strengthKcal / report.totalKcal) * 100) : 0;
  const aerobicPct = report.totalKcal > 0 ? Math.max(0, 100 - anaerobicPct) : 0;
  const persona = getTrainingPersona(anaerobicPct, aerobicPct, report.totalKcal);
  const reportSpeedup = formatBurnSpeedup(report.totalKcal, dailyDeficitKcal);
  const activeBarSpeedup = activeBar ? formatBurnSpeedup(activeBar.totalKcal, dailyDeficitKcal) : null;

  return (
    <div className="space-y-4">
      {/* Huawei-style 4-tab bar: 日 / 周 / 月 / 年 */}
      <div className="grid grid-cols-4 border-b border-slate-200/80">
        {MODES.map((item) => {
          const isActive = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                setSelectedBarKey(null);
                setSelectedCalendarDate(null);
              }}
              className="relative py-2.5 text-center text-sm transition-colors"
            >
              <span className={isActive ? 'font-bold text-[#EF5335]' : 'font-medium text-slate-400'}>
                {item.label}
              </span>
              {isActive && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[#EF5335]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Period Navigation Row (< 2026年 ▼ >) */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => handleStep(-1)}
          className="p-2 rounded-full text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
          aria-label="上一周期"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowPicker((v) => !v)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-semibold text-slate-800 hover:bg-slate-200/50 tabular-nums"
        >
          <span>{report.periodLabel}</span>
          <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${showPicker ? 'rotate-180' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => handleStep(1)}
          className="p-2 rounded-full text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
          aria-label="下一周期"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Year / Month Picker Drawer */}
      {showPicker && (
        <div className="rounded-3xl bg-white border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">快速跳转日期</span>
            <button
              type="button"
              onClick={handleJumpToday}
              className="rounded-full bg-orange-50 text-[#EF5335] px-2.5 py-1 text-[11px] font-semibold"
            >
              {jumpLabel}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {availableYears.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => {
                  setAnchorDate(`${y}-${String(report.month).padStart(2, '0')}-01`);
                  setSelectedBarKey(null);
                  setSelectedCalendarDate(null);
                  if (mode === 'year') setShowPicker(false);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold tabular-nums transition-all ${
                  y === report.year
                    ? 'bg-[#EF5335] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {y}年
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-100">
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setAnchorDate(`${report.year}-${String(m).padStart(2, '0')}-01`);
                  setMode('month');
                  setSelectedBarKey(null);
                  setSelectedCalendarDate(null);
                  setShowPicker(false);
                }}
                className={`py-2 rounded-xl text-xs font-semibold tabular-nums transition-all ${
                  mode === 'month' && m === report.month
                    ? 'bg-[#EF5335] text-white shadow-xs'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {m}月
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Huawei-Style Interactive Coral Bar Chart Card */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-2">
        {activeBar ? (
          <div className="text-center space-y-0.5">
            <div className="flex items-center justify-center gap-2">
              <p className="text-xs text-slate-400 font-medium">{activeBar.detailLabel}</p>
              <button
                type="button"
                onClick={() => setSelectedBarKey(null)}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-200/70"
              >
                返回累计
              </button>
            </div>
            <div className="flex items-baseline justify-center gap-1">
              {mode === 'year' && activeBar.activeDays > 0 && (
                <span className="text-xs text-slate-500 mr-0.5">总计</span>
              )}
              <span className="text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {activeBar.totalKcal.toLocaleString()}
              </span>
              <span className="text-xs font-medium text-slate-500">千卡</span>
            </div>
            {activeBarSpeedup && (
              <div className="pt-0.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-[10px] font-semibold tabular-nums">
                  <Zap className="w-3 h-3 shrink-0" />
                  减重{activeBarSpeedup.shortLabel}
                </span>
              </div>
            )}
            {mode === 'year' && activeBar.month && (
              <div className="flex items-center justify-center gap-2 pt-0.5">
                {activeBar.activeDays > 0 ? (
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    活跃 {activeBar.activeDays} 天 · 训练日均 {activeBar.avgKcal} 千卡
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">本月暂无运动记录</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(
                      `${report.year}-${String(activeBar.month).padStart(2, '0')}-01`,
                    );
                    setMode('month');
                    setSelectedBarKey(null);
                    setSelectedCalendarDate(null);
                  }}
                  className="text-[11px] font-semibold text-[#EF5335] hover:underline"
                >
                  查看该月 →
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center space-y-0.5">
            <p className="text-xs text-slate-400 font-medium">{report.periodLabel}</p>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-xs text-slate-500 mr-0.5">累计</span>
              <span className="text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {report.totalKcal.toLocaleString()}
              </span>
              <span className="text-xs font-medium text-slate-500">千卡</span>
            </div>
            <p className="text-[11px] text-slate-400 tabular-nums pt-0.5">
              {report.totalKcal <= 0
                ? '暂无运动消耗记录'
                : mode === 'day'
                  ? `共 ${report.totalSessions} 次训练 · ${formatDuration(report.totalDurationMin)}`
                  : `活跃 ${report.activeDays} 天 · 日均 ${report.avgDailyKcal} 千卡`}
            </p>
            {reportSpeedup && (
              <div className="pt-0.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-[10px] font-semibold tabular-nums">
                  <Zap className="w-3 h-3 shrink-0" />
                  减重{reportSpeedup.shortLabel}
                </span>
              </div>
            )}
          </div>
        )}

        {report.bars.length > 0 ? (
          <div className="h-48 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report.bars}
                margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
                onClick={(state) => {
                  const s = state as { activePayload?: Array<{ payload?: SummaryBarPoint }> } | null;
                  const clicked = s?.activePayload?.[0]?.payload;
                  if (clicked?.key) {
                    setSelectedBarKey((prev) => (prev === clicked.key ? null : clicked.key));
                  }
                }}
              >
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  interval={mode === 'month' ? 4 : 0}
                />
                <YAxis
                  orientation="right"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  width={34}
                />
                <Bar
                  dataKey="totalKcal"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={mode === 'month' ? 8 : 16}
                >
                  {report.bars.map((entry) => {
                    const isSelected = activeBar?.key === entry.key;
                    const fill =
                      entry.totalKcal <= 0
                        ? '#f1f5f9'
                        : !activeBar || isSelected
                          ? '#EF5335'
                          : '#F7B4A2';
                    return <Cell key={entry.key} fill={fill} cursor="pointer" />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-10 text-center text-xs text-slate-400">
            这一天没有运动消耗记录，好好休息也是恢复的一部分 ✨
          </div>
        )}
      </section>

      {/* Huawei-Style Two-Column Total & Average Card */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-2">
          <div className="pr-3 border-r border-slate-100">
            <p className="text-xs text-slate-400">累计</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
              {report.totalKcal.toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">千卡</span>
            </p>
          </div>
          <div className="pl-4">
            <p className="text-xs text-slate-400">{mode === 'day' ? '训练时长' : '日均'}</p>
            {mode === 'day' ? (
              <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatDuration(report.totalDurationMin)}
              </p>
            ) : (
              <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {report.avgDailyKcal.toLocaleString()}
                <span className="text-xs font-normal text-slate-500 ml-1">千卡</span>
              </p>
            )}
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span>活跃 {report.activeDays} 天</span>
            <span>时长 {formatDuration(report.totalDurationMin)}</span>
            <span>力量 {report.totalStrengthSets} 组</span>
            <span>有氧 {report.totalCardioKm} km</span>
          </div>
          {report.totalKcal > 0 && (
            <span className="font-semibold text-[#EF5335]">
              ≈ 燃脂 {report.fatJin} 斤
              {reportSpeedup && (
                <span className="text-emerald-600 ml-1.5">· ⚡ {reportSpeedup.compactLabel}</span>
              )}
            </span>
          )}
        </div>
      </section>

      {/* Playful Aerobic vs Anaerobic Split Card */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-slate-800">有氧 vs 无氧</h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#EF5335]">
            <span>{persona.emoji}</span>
            <span>{persona.title}</span>
          </span>
        </div>

        <div className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3.5">
          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5">
            {report.totalKcal > 0 ? (
              <>
                {anaerobicPct > 0 && (
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${anaerobicPct}%` }}
                  />
                )}
                {aerobicPct > 0 && (
                  <div
                    className="h-full bg-[#EF5335] transition-all"
                    style={{ width: `${aerobicPct}%` }}
                  />
                )}
              </>
            ) : (
              <div className="h-full w-full bg-slate-100" />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-indigo-50/60 border border-indigo-100 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700">
                  <Dumbbell className="w-3.5 h-3.5" />
                  无氧 · 力量
                </span>
                <span className="text-sm font-extrabold text-indigo-600 tabular-nums">
                  {anaerobicPct}%
                </span>
              </div>
              <p className="text-base font-bold text-slate-900 tabular-nums">
                {report.strengthKcal.toLocaleString()}
                <span className="text-[11px] font-normal text-slate-500 ml-1">千卡</span>
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                累计 {report.totalStrengthSets} 组
              </p>
            </div>

            <div className="rounded-2xl bg-orange-50/70 border border-orange-100 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#EF5335]">
                  <Footprints className="w-3.5 h-3.5" />
                  有氧 · 燃脂
                </span>
                <span className="text-sm font-extrabold text-[#EF5335] tabular-nums">
                  {aerobicPct}%
                </span>
              </div>
              <p className="text-base font-bold text-slate-900 tabular-nums">
                {report.cardioKcal.toLocaleString()}
                <span className="text-[11px] font-normal text-slate-500 ml-1">千卡</span>
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                累计 {report.totalCardioKm} km
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <p className="text-xs text-slate-600">{persona.desc}</p>
            {report.totalKcal > 0 && (
              <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                <span className="rounded-full bg-amber-50 text-amber-700 px-2 py-0.5 font-medium">
                  🔥 ≈ 燃脂 {report.fatJin} 斤
                </span>
                <span className="rounded-full bg-rose-50 text-rose-700 px-2 py-0.5 font-medium">
                  🍲 ≈ {report.hotpotCount} 顿火锅
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Day Mode Workout List */}
      {mode === 'day' && report.dayWorkouts.length > 0 && (
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-800">当日训练明细</h2>
          <div className="space-y-2">
            {report.dayWorkouts.map((w) => (
              <div
                key={w.id}
                className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    {w.planDayName ?? (w.strengthKcal > 0 ? '力量训练' : '有氧训练')}
                  </span>
                  <span className="font-bold text-[#EF5335] tabular-nums">
                    {w.durationMin ? `${w.durationMin}分钟 · ` : ''}
                    {w.totalKcal} 千卡
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {w.items.map((item) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center rounded-lg bg-white border border-slate-200/70 px-2 py-0.5 text-[11px] text-slate-700"
                    >
                      {item.name}
                      {item.type === 'strength' && item.sets && item.reps
                        ? ` ${item.reps}×${item.sets}`
                        : item.distanceKm
                          ? ` ${item.distanceKm}km`
                          : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Month Mode Calendar Heatmap */}
      {mode === 'month' && (
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">
              {report.year}年{report.month}月 打卡日历
            </h2>
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <span>少</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  className={`w-2.5 h-2.5 rounded-xs border ${LEVEL_STYLES[lvl]}`}
                />
              ))}
              <span>多</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="text-[11px] font-semibold text-slate-400 py-1">
                {wd}
              </div>
            ))}

            {report.calendarCells.map((cell) => {
              if (!cell.inMonth) {
                return <div key={cell.date} className="h-11 rounded-xl" />;
              }

              const isSelected = selectedCalendarDate === cell.date;
              const isToday = cell.date === today;

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() =>
                    setSelectedCalendarDate((prev) => (prev === cell.date ? null : cell.date))
                  }
                  className={`h-11 rounded-xl border flex flex-col items-center justify-center transition-all tabular-nums ${
                    LEVEL_STYLES[cell.level]
                  } ${isSelected ? 'ring-2 ring-slate-900 ring-offset-1 scale-[1.03]' : ''} ${
                    isToday && !isSelected ? 'ring-1 ring-[#EF5335]' : ''
                  }`}
                >
                  <span className="text-xs font-bold leading-none">{cell.day}</span>
                  {cell.totalKcal > 0 && (
                    <span
                      className={`mt-1 text-[9px] leading-none font-medium ${
                        cell.level >= 3 ? 'text-white/90' : 'text-orange-700'
                      }`}
                    >
                      {cell.totalKcal}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedCell && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 tabular-nums">
                  {formatShortDate(selectedCell.date)}
                </span>
                <span className="text-xs font-bold text-[#EF5335] tabular-nums">
                  {selectedCell.totalKcal > 0 ? `${selectedCell.totalKcal} 千卡` : '休息日'}
                </span>
              </div>

              {selectedCell.workouts.length === 0 ? (
                <p className="text-xs text-slate-400">这一天没有训练记录，好好休息也是训练的一部分。</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedCell.workouts.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-xl bg-white border border-slate-200/70 px-3 py-2 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{w.planDayName ?? (w.strengthKcal > 0 ? '力量训练' : '有氧训练')}</span>
                        <span className="tabular-nums font-semibold text-slate-700">
                          {w.durationMin ? `${w.durationMin}分钟 · ` : ''}
                          {w.totalKcal} 千卡
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {w.items.map((item) => (
                          <span
                            key={item.id}
                            className="inline-flex items-center rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                          >
                            {item.name}
                            {item.type === 'strength' && item.sets && item.reps
                              ? ` ${item.reps}×${item.sets}`
                              : item.distanceKm
                                ? ` ${item.distanceKm}km`
                                : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Highlights & Top Exercises Card */}
      {mode !== 'day' && (report.totalKcal > 0 || report.weightSummary !== null) && (
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-500" />
            高光时刻
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {report.bestDay && (
              <div className="rounded-2xl bg-orange-50/70 border border-orange-200/60 p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-orange-700 font-medium">单日最高消耗</p>
                  <p className="text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">
                    {formatShortDate(report.bestDay.date)}
                  </p>
                </div>
                <span className="text-base font-extrabold text-[#EF5335] tabular-nums">
                  {report.bestDay.totalKcal} 千卡
                </span>
              </div>
            )}

            {mode === 'year' && report.bestMonth && (
              <div className="rounded-2xl bg-amber-50/70 border border-amber-200/60 p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-amber-700 font-medium">最燃月份</p>
                  <p className="text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">
                    {report.bestMonth.month}月 · 活跃 {report.bestMonth.activeDays} 天
                  </p>
                </div>
                <span className="text-base font-extrabold text-amber-600 tabular-nums">
                  {report.bestMonth.totalKcal} 千卡
                </span>
              </div>
            )}

            {report.weightSummary && (
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/60 p-3 flex items-center justify-between sm:col-span-2">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      周期体重变化（共 {report.weightSummary.count} 次记录）
                    </p>
                    <p className="text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">
                      {report.weightSummary.startKg} kg → {report.weightSummary.endKg} kg
                    </p>
                  </div>
                </div>
                <span
                  className={`text-sm font-extrabold tabular-nums ${
                    report.weightSummary.deltaKg <= 0 ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {report.weightSummary.deltaKg > 0
                    ? `+${report.weightSummary.deltaKg}`
                    : report.weightSummary.deltaKg}{' '}
                  kg
                </span>
              </div>
            )}
          </div>

          {report.topExercises.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-[#EF5335]" />
                最常练动作 Top 3
              </p>
              <div className="space-y-2">
                {report.topExercises.map((ex, idx) => {
                  const widthPct = Math.max(
                    15,
                    Math.round((ex.totalSets / Math.max(1, maxTopSets)) * 100),
                  );
                  return (
                    <div key={`${ex.kind}-${ex.name}`} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {idx + 1}. {ex.name}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {ex.kind === 'strength'
                            ? `累计 ${ex.totalSets} 组 (${ex.sessions}次)`
                            : `累计 ${ex.sessions} 次`}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            ex.kind === 'strength' ? 'bg-indigo-500' : 'bg-[#EF5335]'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
