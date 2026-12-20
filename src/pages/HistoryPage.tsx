import { Check, Edit2, Flame, Scale, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MuscleGroup, WeightLog, WorkoutLog } from '../db/types';

interface HistoryPageProps {
  workouts: WorkoutLog[];
  weights: WeightLog[];
  onDeleteWorkout: (id: string) => Promise<void>;
  onDeleteWeight: (date: string) => Promise<void>;
  onRenameWorkoutItem?: (params: {
    workoutId: string;
    itemId: string;
    oldName: string;
    newName: string;
    applyToAll: boolean;
  }) => Promise<void>;
}

type FilterKind = 'all' | 'strength' | 'cardio' | `muscle:${MuscleGroup}`;

const MUSCLE_ORDER: MuscleGroup[] = ['腿', '胸', '背', '肩', '手臂', '核心', '全身'];

const MUSCLE_EMOJI: Partial<Record<MuscleGroup, string>> = {
  腿: '🦵',
  胸: '💪',
  背: '🦅',
  肩: '🏋️',
  手臂: '💥',
  核心: '🔥',
  全身: '⚡',
};

interface EditingItemState {
  workoutId: string;
  itemId: string;
  oldName: string;
  draft: string;
}

export function HistoryPage({
  workouts,
  weights,
  onDeleteWorkout,
  onDeleteWeight,
  onRenameWorkoutItem,
}: HistoryPageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [editing, setEditing] = useState<EditingItemState | null>(null);
  const [renaming, setRenaming] = useState(false);

  const weightByDate = useMemo(() => {
    const m = new Map<string, WeightLog>();
    for (const w of weights) m.set(w.date, w);
    return m;
  }, [weights]);

  // Count training days per muscle group for quick stats & filtering
  const muscleDayCounts = useMemo(() => {
    const daySets = new Map<MuscleGroup, Set<string>>();
    for (const m of MUSCLE_ORDER) daySets.set(m, new Set());
    for (const w of workouts) {
      for (const item of w.items) {
        if (item.type === 'strength' && daySets.has(item.muscleGroup)) {
          daySets.get(item.muscleGroup)!.add(w.date);
        }
      }
    }
    return MUSCLE_ORDER.map((m) => ({
      muscle: m,
      days: daySets.get(m)?.size ?? 0,
    })).filter((entry) => entry.days > 0 || entry.muscle === '腿');
  }, [workouts]);

  const activeMuscle: MuscleGroup | null = filter.startsWith('muscle:')
    ? (filter.slice('muscle:'.length) as MuscleGroup)
    : null;

  // Detailed summary when a muscle group (e.g., 腿) is selected
  const activeMuscleSummary = useMemo(() => {
    if (!activeMuscle) return null;
    const dates = new Set<string>();
    let totalSets = 0;
    let totalKcal = 0;
    let latestDate: string | null = null;
    const exCounts = new Map<string, { name: string; count: number; sets: number }>();

    for (const w of workouts) {
      let hit = false;
      for (const item of w.items) {
        if (item.type === 'strength' && item.muscleGroup === activeMuscle) {
          hit = true;
          const sets = item.sets ?? (item.totalReps ? 1 : 0);
          totalSets += sets;
          totalKcal += item.estimatedKcal;
          const prev = exCounts.get(item.name);
          if (prev) {
            prev.count += 1;
            prev.sets += sets;
          } else {
            exCounts.set(item.name, { name: item.name, count: 1, sets });
          }
        }
      }
      if (hit) {
        dates.add(w.date);
        if (!latestDate || w.date > latestDate) latestDate = w.date;
      }
    }

    const topExercises = Array.from(exCounts.values()).sort(
      (a, b) => b.count - a.count || b.sets - a.sets,
    );

    return {
      muscle: activeMuscle,
      days: dates.size,
      totalSets,
      totalKcal: Math.round(totalKcal),
      latestDate,
      topExercises,
    };
  }, [activeMuscle, workouts]);

  const sameNameMatchCount = useMemo(() => {
    if (!editing) return 0;
    const target = editing.oldName.trim();
    let count = 0;
    for (const w of workouts) {
      for (const item of w.items) {
        if (item.type === 'strength' && item.name.trim() === target) {
          count += 1;
        }
      }
    }
    return count;
  }, [editing, workouts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workouts.filter((w) => {
      if (filter === 'strength' && w.strengthKcal <= 0) return false;
      if (filter === 'cardio' && w.cardioKcal <= 0) return false;
      if (activeMuscle) {
        const hasMuscle = w.items.some(
          (i) => i.type === 'strength' && i.muscleGroup === activeMuscle,
        );
        if (!hasMuscle) return false;
      }
      if (!q) return true;
      return (
        w.date.includes(q) ||
        w.rawText.toLowerCase().includes(q) ||
        w.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [workouts, filter, activeMuscle, query]);

  const handleConfirmRename = async (applyToAll: boolean) => {
    if (!editing || !onRenameWorkoutItem || renaming) return;
    const nextName = editing.draft.trim();
    if (!nextName || nextName === editing.oldName.trim()) {
      setEditing(null);
      return;
    }
    setRenaming(true);
    try {
      await onRenameWorkoutItem({
        workoutId: editing.workoutId,
        itemId: editing.itemId,
        oldName: editing.oldName,
        newName: nextName,
        applyToAll,
      });
      setEditing(null);
    } finally {
      setRenaming(false);
    }
  };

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
            placeholder="搜索动作名或日期（如 保加利亚深蹲、2026-12）"
            className="w-full rounded-2xl border border-slate-200 bg-white pl-9 pr-4 py-2.5 text-sm focus:border-indigo-400 focus:outline-none"
          />
        </div>

        {/* Filter Pills: General + Muscle Groups (Legs first) */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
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
              className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                filter === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}

          {muscleDayCounts.map(({ muscle, days }) => {
            const fid: FilterKind = `muscle:${muscle}`;
            const active = filter === fid;
            return (
              <button
                key={muscle}
                type="button"
                onClick={() => setFilter(active ? 'all' : fid)}
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium tabular-nums transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {MUSCLE_EMOJI[muscle] ? `${MUSCLE_EMOJI[muscle]} ` : ''}
                练{muscle} {days}天
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Muscle Group Summary Card (e.g., 练腿统计) */}
      {activeMuscleSummary && (
        <section className="rounded-2xl bg-gradient-to-br from-emerald-50 via-white to-teal-50/60 border border-emerald-200/80 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              {MUSCLE_EMOJI[activeMuscleSummary.muscle] ?? '💪'} 练{activeMuscleSummary.muscle}统计
            </h2>
            {activeMuscleSummary.latestDate && (
              <span className="text-[11px] text-emerald-700 bg-emerald-100/70 rounded-full px-2 py-0.5 font-medium tabular-nums">
                最近一次 {activeMuscleSummary.latestDate.slice(5)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div className="rounded-xl bg-white/90 border border-emerald-100 py-2 px-1">
              <p className="text-[10px] text-slate-500">累计天数</p>
              <p className="text-base font-extrabold text-slate-900">{activeMuscleSummary.days} 天</p>
            </div>
            <div className="rounded-xl bg-white/90 border border-emerald-100 py-2 px-1">
              <p className="text-[10px] text-slate-500">累计组数</p>
              <p className="text-base font-extrabold text-emerald-600">{activeMuscleSummary.totalSets} 组</p>
            </div>
            <div className="rounded-xl bg-white/90 border border-emerald-100 py-2 px-1">
              <p className="text-[10px] text-slate-500">累计消耗</p>
              <p className="text-base font-extrabold text-orange-600">{activeMuscleSummary.totalKcal} kcal</p>
            </div>
          </div>

          {activeMuscleSummary.topExercises.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              {activeMuscleSummary.topExercises.slice(0, 6).map((ex) => (
                <span
                  key={ex.name}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums"
                >
                  <span>{ex.name}</span>
                  <span className="text-emerald-600 font-bold">{ex.count}次</span>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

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

                <div className="space-y-1.5">
                  {w.items.map((item) => {
                    const isEditingThis =
                      editing?.workoutId === w.id && editing?.itemId === item.id;
                    const isHighlightedMuscle =
                      activeMuscle !== null &&
                      item.type === 'strength' &&
                      item.muscleGroup === activeMuscle;

                    return (
                      <div key={item.id} className="space-y-1.5">
                        <div
                          className={`flex items-center justify-between text-xs ${
                            isHighlightedMuscle
                              ? 'text-emerald-800 bg-emerald-50/70 -mx-1.5 px-1.5 py-0.5 rounded-lg'
                              : 'text-slate-700'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                item.type === 'cardio' ? 'bg-orange-400' : 'bg-indigo-500'
                              }`}
                            />
                            <span className="font-medium truncate">{item.name}</span>
                            <span className="text-slate-400 tabular-nums shrink-0">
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
                            {item.type === 'strength' && onRenameWorkoutItem && (
                              <button
                                type="button"
                                title="修改动作名称"
                                onClick={() =>
                                  setEditing(
                                    isEditingThis
                                      ? null
                                      : {
                                          workoutId: w.id,
                                          itemId: item.id,
                                          oldName: item.name,
                                          draft: item.name,
                                        },
                                  )
                                }
                                className="text-slate-300 hover:text-indigo-500 p-0.5 shrink-0"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                          <span className="text-slate-500 tabular-nums shrink-0 ml-2">
                            {item.estimatedKcal} kcal
                          </span>
                        </div>

                        {isEditingThis && editing && (
                          <div className="rounded-xl bg-slate-50 border border-indigo-200/80 p-2 space-y-2">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editing.draft}
                                onChange={(e) =>
                                  setEditing({ ...editing, draft: e.target.value })
                                }
                                placeholder="输入正确动作名"
                                className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-indigo-400 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setEditing(null)}
                                className="p-1 text-slate-400 hover:text-slate-600"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {editing.oldName.includes('深蹲') &&
                              editing.draft.trim() !== '保加利亚深蹲' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditing({ ...editing, draft: '保加利亚深蹲' })
                                  }
                                  className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"
                                >
                                  快捷填入：保加利亚深蹲
                                </button>
                              )}

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                disabled={renaming || !editing.draft.trim()}
                                onClick={() => void handleConfirmRename(false)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 text-white px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40"
                              >
                                <Check className="w-3 h-3" />
                                仅改这条
                              </button>
                              {sameNameMatchCount > 1 && (
                                <button
                                  type="button"
                                  disabled={renaming || !editing.draft.trim()}
                                  onClick={() => void handleConfirmRename(true)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 tabular-nums"
                                >
                                  全部同名一起改 ({sameNameMatchCount}条)
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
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
