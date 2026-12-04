import { Award, Flame, Footprints, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import type { UserProfile, WeightLog, WorkoutLog } from '../db/types';
import {
  buildCalorieTrend,
  buildCardioMileageTrend,
  buildConsistencyHeatmap,
  buildStrengthProgress,
  buildWeightCalorieSeries,
  getStrengthExerciseNames,
  type TimeRange,
} from '../engine/analytics';

interface TrendsPageProps {
  profile: UserProfile;
  workouts: WorkoutLog[];
  weights: WeightLog[];
}

const RANGES: Array<{ id: TimeRange; label: string }> = [
  { id: '7d', label: '7天' },
  { id: '30d', label: '30天' },
  { id: '90d', label: '90天' },
  { id: 'all', label: '全部' },
];

export function TrendsPage({ profile, workouts, weights }: TrendsPageProps) {
  const [range, setRange] = useState<TimeRange>('30d');
  const [strengthMetric, setStrengthMetric] = useState<'totalReps' | 'totalVolume'>('totalReps');

  const strengthNames = useMemo(() => getStrengthExerciseNames(workouts), [workouts]);
  const [selectedEx, setSelectedEx] = useState<string>('');

  useEffect(() => {
    if (!selectedEx && strengthNames.length > 0) {
      setSelectedEx(strengthNames[0]);
    }
  }, [strengthNames, selectedEx]);

  const calorieTrend = useMemo(() => buildCalorieTrend(workouts, range), [workouts, range]);
  const heatmap = useMemo(() => buildConsistencyHeatmap(workouts, 84), [workouts]);
  const strengthProg = useMemo(
    () => (selectedEx ? buildStrengthProgress(workouts, selectedEx) : null),
    [workouts, selectedEx],
  );
  const cardioMileage = useMemo(() => buildCardioMileageTrend(workouts, range), [workouts, range]);
  const weightSeries = useMemo(() => buildWeightCalorieSeries(workouts, weights, range), [workouts, weights, range]);

  const weekKcalPct = Math.min(100, Math.round((heatmap.thisWeekKcal / Math.max(1, profile.weeklyKcalGoal)) * 100));
  const weekDaysPct = Math.min(100, Math.round((heatmap.thisWeekDays / Math.max(1, profile.weeklyDaysGoal)) * 100));

  return (
    <div className="space-y-4">
      {/* Range Selector */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-slate-900">变化与趋势</h1>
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
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-xs text-slate-400">周期总消耗</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {calorieTrend.totalKcal} <span className="text-xs font-normal text-slate-400">kcal</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">日均 {calorieTrend.avgDailyKcal} kcal</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-xs text-slate-400">本周环比 / 连续打卡</p>
          <div className="mt-1 flex items-baseline gap-2">
            {calorieTrend.wowDeltaPct !== null ? (
              <span
                className={`inline-flex items-center gap-0.5 text-xl font-bold tabular-nums ${
                  calorieTrend.wowDeltaPct >= 0 ? 'text-emerald-600' : 'text-rose-500'
                }`}
              >
                {calorieTrend.wowDeltaPct >= 0 ? (
                  <TrendingUp className="w-4 h-4" />
                ) : (
                  <TrendingDown className="w-4 h-4" />
                )}
                {calorieTrend.wowDeltaPct > 0 ? `+${calorieTrend.wowDeltaPct}%` : `${calorieTrend.wowDeltaPct}%`}
              </span>
            ) : (
              <span className="text-xl font-bold text-slate-400">--</span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">连续打卡 {heatmap.currentStreak} 天</p>
        </div>
      </div>

      {/* 1. Stacked Cardio vs Strength Calories */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-orange-500" />
            每日热量消耗（有氧 vs 力量）
          </h2>
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-orange-400" />
              有氧
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-indigo-500" />
              力量
            </span>
          </div>
        </div>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={calorieTrend.points} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                formatter={(val, name) => [
                  `${val} kcal`,
                  name === 'cardioKcal' ? '有氧' : '力量',
                ]}
              />
              <Bar dataKey="cardioKcal" stackId="a" fill="#fb923c" radius={[0, 0, 0, 0]} />
              <Bar dataKey="strengthKcal" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 2. Consistency Heatmap & Weekly Goals */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800">近 12 周打卡热力图</h2>
          <span className="text-xs text-emerald-600 font-semibold tabular-nums">
            本周 {heatmap.thisWeekDays}/{profile.weeklyDaysGoal} 天
          </span>
        </div>

        <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1">
          {heatmap.cells.map((cell) => {
            const bg =
              cell.level === 0
                ? 'bg-slate-100'
                : cell.level === 1
                  ? 'bg-emerald-200'
                  : cell.level === 2
                    ? 'bg-emerald-300'
                    : cell.level === 3
                      ? 'bg-emerald-500'
                      : 'bg-emerald-700';
            return (
              <div
                key={cell.date}
                title={`${cell.date}: ${cell.kcal} kcal`}
                className={`w-3.5 h-3.5 rounded-[4px] ${bg}`}
              />
            );
          })}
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

      {/* 3. Strength Progress Curve */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-indigo-600" />
            力量动作进步曲线
          </h2>
          {strengthNames.length > 0 && (
            <select
              value={selectedEx}
              onChange={(e) => setSelectedEx(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
            >
              {strengthNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>

        {strengthProg && strengthProg.points.length > 0 ? (
          <>
            <div className="flex items-center justify-between">
              <div className="flex gap-2 text-[11px] tabular-nums">
                <span className="rounded-lg bg-indigo-50 text-indigo-700 px-2 py-0.5 font-medium">
                  最高次数 {strengthProg.prReps} 个
                </span>
                {strengthProg.prWeight > 0 && (
                  <span className="rounded-lg bg-amber-50 text-amber-700 px-2 py-0.5 font-medium">
                    最大负重 {strengthProg.prWeight} kg
                  </span>
                )}
              </div>
              {strengthProg.prVolume > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setStrengthMetric((m) => (m === 'totalReps' ? 'totalVolume' : 'totalReps'))
                  }
                  className="text-[11px] text-indigo-600 font-medium"
                >
                  切换：{strengthMetric === 'totalReps' ? '总次数' : '总容量(kg)'}
                </button>
              )}
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={strengthProg.points} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey={strengthMetric}
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#6366f1' }}
                    name={strengthMetric === 'totalReps' ? '总次数' : '容量(kg)'}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <p className="py-6 text-center text-xs text-slate-400">暂无力量训练记录</p>
        )}
      </section>

      {/* 4. Cardio Mileage */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <Footprints className="w-4 h-4 text-orange-500" />
            有氧里程周累计
          </h2>
          <span className="text-xs font-semibold text-orange-600 tabular-nums">
            共 {cardioMileage.totalKm} km
          </span>
        </div>
        {cardioMileage.points.length > 0 ? (
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cardioMileage.points} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Bar dataKey="distanceKm" fill="#fb923c" radius={[6, 6, 0, 0]} name="里程 (km)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-slate-400">暂无带公里数的有氧记录</p>
        )}
      </section>

      {/* 5. Weight vs Calorie Dual-Axis */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800">体重变化 × 训练消耗对比</h2>
          <span className="text-[11px] text-emerald-600 font-medium">绿线体重 · 灰柱消耗</span>
        </div>
        {weightSeries.length > 0 ? (
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={weightSeries} margin={{ top: 6, right: -16, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <YAxis yAxisId="kcal" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <YAxis
                  yAxisId="wt"
                  orientation="right"
                  domain={['dataMin - 1', 'dataMax + 1']}
                  tick={{ fontSize: 10, fill: '#10b981' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Bar yAxisId="kcal" dataKey="totalKcal" fill="#e2e8f0" radius={[4, 4, 0, 0]} name="消耗 (kcal)" />
                <Line
                  yAxisId="wt"
                  type="monotone"
                  dataKey="weightKg"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  connectNulls
                  dot={{ r: 3, fill: '#10b981' }}
                  name="体重 (kg)"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-slate-400">记录体重或同步华为数据后即可查看对比</p>
        )}
      </section>
    </div>
  );
}
