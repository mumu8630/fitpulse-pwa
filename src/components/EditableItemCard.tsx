import { BookmarkPlus, CheckCircle2, Flame, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MuscleGroup, UserProfile, WorkoutItem } from '../db/types';
import { calculateItemCalories } from '../engine/calorieCalc';

interface EditableItemCardProps {
  item: WorkoutItem;
  profile: UserProfile;
  onChange: (next: WorkoutItem) => void;
  onDelete: () => void;
  onSaveCustom?: (item: WorkoutItem) => void;
}

const MUSCLE_GROUPS: MuscleGroup[] = ['胸', '背', '腿', '肩', '手臂', '核心', '全身', '有氧'];

export function EditableItemCard({ item, profile, onChange, onDelete, onSaveCustom }: EditableItemCardProps) {
  const [kcalDraft, setKcalDraft] = useState<string>(String(item.estimatedKcal));
  const [kcalFocused, setKcalFocused] = useState(false);

  useEffect(() => {
    if (!kcalFocused) {
      setKcalDraft(String(item.estimatedKcal));
    }
  }, [item.estimatedKcal, kcalFocused]);

  const recalc = (patch: Partial<WorkoutItem>) => {
    const merged: WorkoutItem = { ...item, ...patch };
    if (patch.sets !== undefined || patch.reps !== undefined) {
      if (merged.sets && merged.reps) {
        merged.totalReps = merged.sets * merged.reps;
      }
    }
    // If user manually edited estimatedKcal directly, keep it
    if (patch.estimatedKcal !== undefined && patch.estimatedKcal !== item.estimatedKcal) {
      onChange({
        ...merged,
        explicitKcal: patch.estimatedKcal,
        estimationNote: '手动微调热量',
      });
      return;
    }
    const calc = calculateItemCalories(merged, profile);
    onChange({
      ...merged,
      estimatedKcal: calc.kcal,
      estimationNote: calc.note,
    });
  };

  const isCardio = item.type === 'cardio';

  return (
    <div
      className={`rounded-2xl border p-3.5 bg-white shadow-xs transition-all ${
        item.unmatched ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200/90'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <button
            type="button"
            onClick={() =>
              recalc({
                type: isCardio ? 'strength' : 'cardio',
                muscleGroup: isCardio ? '全身' : '有氧',
                explicitKcal: undefined,
              })
            }
            className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold ${
              isCardio ? 'bg-orange-100 text-orange-700' : 'bg-indigo-100 text-indigo-700'
            }`}
          >
            {isCardio ? '有氧' : '力量'}
          </button>
          <input
            type="text"
            value={item.name}
            onChange={(e) => onChange({ ...item, name: e.target.value })}
            className="font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-indigo-400 focus:outline-none w-full min-w-0"
          />
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label="删除此项"
          className="text-slate-400 hover:text-rose-500 p-1 -mr-1"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {item.unmatched && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-100/70 px-2.5 py-1.5 text-xs text-amber-900">
          <span>未匹配到内置词典，可指定肌群：</span>
          <div className="flex items-center gap-1.5">
            <select
              value={item.muscleGroup}
              onChange={(e) => recalc({ muscleGroup: e.target.value as MuscleGroup })}
              className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-xs"
            >
              {MUSCLE_GROUPS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            {onSaveCustom && (
              <button
                type="button"
                onClick={() => onSaveCustom(item)}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 text-white px-2 py-0.5 font-medium"
              >
                <BookmarkPlus className="w-3 h-3" />
                记住
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        {isCardio ? (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">距离 (km)</span>
              <input
                type="number"
                step="0.1"
                inputMode="decimal"
                placeholder="-"
                value={item.distanceKm ?? ''}
                onChange={(e) =>
                  recalc({
                    distanceKm: e.target.value ? Number(e.target.value) : undefined,
                    explicitKcal: undefined,
                  })
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900 tabular-nums focus:bg-white focus:border-indigo-400 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">时长 (分)</span>
              <input
                type="number"
                inputMode="numeric"
                placeholder="-"
                value={item.durationMin ?? ''}
                onChange={(e) =>
                  recalc({
                    durationMin: e.target.value ? Number(e.target.value) : undefined,
                    explicitKcal: undefined,
                  })
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900 tabular-nums focus:bg-white focus:border-indigo-400 focus:outline-none"
              />
            </label>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">负重 (kg)</span>
              <input
                type="number"
                step="0.5"
                inputMode="decimal"
                placeholder="徒手"
                value={item.weightKg ?? ''}
                onChange={(e) =>
                  recalc({
                    weightKg: e.target.value ? Number(e.target.value) : undefined,
                    explicitKcal: undefined,
                  })
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900 tabular-nums focus:bg-white focus:border-indigo-400 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">总个数</span>
              <input
                type="number"
                inputMode="numeric"
                placeholder="个数"
                value={item.totalReps ?? ''}
                onChange={(e) =>
                  recalc({
                    totalReps: e.target.value ? Number(e.target.value) : undefined,
                    sets: undefined,
                    reps: undefined,
                    explicitKcal: undefined,
                  })
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900 tabular-nums focus:bg-white focus:border-indigo-400 focus:outline-none"
              />
            </label>
          </>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-slate-400 flex items-center gap-1">
            <Flame className="w-3 h-3 text-orange-500" />
            热量 (kcal)
          </span>
          <input
            type="number"
            inputMode="numeric"
            value={kcalDraft}
            onFocus={() => setKcalFocused(true)}
            onChange={(e) => {
              const raw = e.target.value;
              setKcalDraft(raw);
              if (raw.trim() === '') {
                recalc({ estimatedKcal: 0 });
                return;
              }
              const parsed = Number(raw);
              if (Number.isFinite(parsed) && parsed >= 0) {
                recalc({ estimatedKcal: Math.round(parsed) });
              }
            }}
            onBlur={() => {
              setKcalFocused(false);
              const trimmed = kcalDraft.trim();
              const parsed = Number(trimmed);
              const safe = trimmed !== '' && Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
              setKcalDraft(String(safe));
              if (safe !== item.estimatedKcal) {
                recalc({ estimatedKcal: safe });
              }
            }}
            className="rounded-xl border border-orange-200 bg-orange-50/50 px-2.5 py-1.5 font-semibold text-orange-700 tabular-nums focus:bg-white focus:border-orange-400 focus:outline-none"
          />
        </label>
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
        <span className="truncate flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
          {item.estimationNote}
        </span>
        {item.sets && item.reps ? (
          <span className="shrink-0 ml-2 font-medium text-slate-500 tabular-nums">
            {item.sets}组 × {item.reps}次
          </span>
        ) : null}
      </div>
    </div>
  );
}
