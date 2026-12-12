import { Flame, Scale, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { WeightLog, WorkoutLog } from '../db/types';

interface HistoryPageProps {
  workouts: WorkoutLog[];
  weights: WeightLog[];
  onDeleteWorkout: (id: string) => Promise<void>;
  onDeleteWeight: (date: string) => Promise<void>;
}

type FilterKind = 'all' | 'strength' | 'cardio';

export function HistoryPage({ workouts, weights, onDeleteWorkout, onDeleteWeight }: HistoryPageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');

  const weightByDate = useMemo(() => {
    const m = new Map<string, WeightLog>();
    for (const w of weights) m.set(w.date, w);
    return m;
  }, [weights]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workouts.filter((w) => {
      if (filter === 'strength' && w.strengthKcal <= 0) return false;
      if (filter === 'cardio' && w.cardioKcal <= 0) return false;
      if (!q) return true;
      return (
        w.date.includes(q) ||
        w.rawText.toLowerCase().includes(q) ||
        w.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [workouts, filter, query]);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-slate-900">历史记录</h1>

      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索动作名或日期（如 卧推、2026-12）"
            className="w-full rounded-2xl border border-slate-200 bg-white pl-9 pr-4 py-2.5 text-sm focus:border-indigo-400 focus:outline-none"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto">
          {(
            [
              ['all', '全部'],
              ['strength', '含力量'],
              ['cardio', '含有氧'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium ${
                filter === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 py-10 text-center text-xs text-slate-400">
          暂无匹配的训练记录
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((w) => {
            const wt = weightByDate.get(w.date);
            return (
              <div key={w.id} className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500 tabular-nums">{w.date}</span>
                    {wt && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[11px] font-medium tabular-nums">
                        <Scale className="w-3 h-3" />
                        {wt.weightKg}kg
                      </span>
                    )}
                    {w.source !== 'manual' && (
                      <span className="rounded-full bg-sky-50 text-sky-700 px-2 py-0.5 text-[10px] font-medium">
                        {w.source === 'shortcut' ? '快捷指令' : '华为导入'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900 tabular-nums">
                      <Flame className="w-4 h-4 text-orange-500" />
                      {w.totalKcal} kcal
                    </span>
                    <button
                      type="button"
                      onClick={() => void onDeleteWorkout(w.id)}
                      className="text-slate-300 hover:text-rose-500 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {w.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs text-slate-700">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.type === 'cardio' ? 'bg-orange-400' : 'bg-indigo-500'
                          }`}
                        />
                        <span className="font-medium">{item.name}</span>
                        <span className="text-slate-400 tabular-nums">
                          {item.type === 'cardio'
                            ? [
                                item.distanceKm ? `${item.distanceKm}km` : null,
                                item.durationMin ? `${item.durationMin}分钟` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : item.sets && item.reps
                              ? `${item.weightKg ? `${item.weightKg}kg ` : ''}${item.sets}组×${item.reps}`
                              : item.totalReps
                                ? `${item.weightKg ? `${item.weightKg}kg ` : ''}${item.totalReps}个`
                                : ''}
                        </span>
                      </span>
                      <span className="text-slate-500 tabular-nums">{item.estimatedKcal} kcal</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {weights.length > 0 && (
        <section className="pt-2 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
            最近体重记录 ({weights.length})
          </h2>
          <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
            {weights.slice(0, 10).map((wt) => (
              <div key={wt.date} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 tabular-nums">{wt.date}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{wt.weightKg} kg</span>
                  {wt.source !== 'manual' && (
                    <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px]">
                      {wt.source === 'shortcut' ? '快捷指令' : '华为导入'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteWeight(wt.date)}
                  className="text-slate-300 hover:text-rose-500 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
