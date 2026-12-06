import { Check, Dumbbell, Flame, Minus, Plus, Timer, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CustomExercise,
  MuscleGroup,
  PlanExercise,
  SplitDayPlan,
  UserProfile,
  WorkoutPlan,
} from '../db/types';
import { findExerciseByText } from '../engine/exercises';
import { buildCheckinSummary } from '../engine/planParser';
import { toCheckinStates } from '../engine/workoutSession';

export interface ExtraWorkoutLaunchConfig {
  day: SplitDayPlan;
  isPureCounter: boolean;
}

interface ExtraWorkoutSheetProps {
  open: boolean;
  plan: WorkoutPlan;
  profile: UserProfile;
  customExercises: CustomExercise[];
  onStart: (config: ExtraWorkoutLaunchConfig) => void;
  onClose: () => void;
}

const REST_OPTIONS = [60, 90, 120];

function inferMuscleGroup(name: string): MuscleGroup {
  if (/飞鸟|推胸|卧推|夹胸|俯卧撑/.test(name)) return '胸';
  if (/划船|下拉|引体|硬拉/.test(name)) return '背';
  if (/深蹲|箭步|腿|提踵|臀/.test(name)) return '腿';
  if (/推肩|推举|侧平举|提拉|面拉|肩/.test(name)) return '肩';
  if (/弯举|臂屈伸|下压|二头|三头/.test(name)) return '手臂';
  if (/卷腹|蹬车|提膝|平板|核心|转体|举腿/.test(name)) return '核心';
  return '全身';
}

export function buildExtraPlanExercise(
  name: string,
  reps: number,
  sets: number,
  restSeconds: number,
  customExercises: CustomExercise[],
): PlanExercise {
  const trimmed = name.trim();
  const matched = trimmed ? findExerciseByText(trimmed, customExercises) : undefined;
  return {
    id: 'extra_free_1',
    exerciseId: matched?.def.id ?? 'custom_extra',
    name: matched?.def.name ?? (trimmed || '自由计数'),
    muscleGroup: matched?.def.muscleGroup ?? inferMuscleGroup(trimmed),
    targetSets: Math.max(1, sets),
    targetReps: Math.max(1, reps),
    restSeconds,
  };
}

export function ExtraWorkoutSheet({
  open,
  plan,
  profile,
  customExercises,
  onStart,
  onClose,
}: ExtraWorkoutSheetProps) {
  const [tab, setTab] = useState<'counter' | 'split'>('counter');
  const [repsDraft, setRepsDraft] = useState('15');
  const [setsDraft, setSetsDraft] = useState('4');
  const [restSeconds, setRestSeconds] = useState(60);
  const [restDraft, setRestDraft] = useState('60');
  const [exerciseName, setExerciseName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const reps = Math.min(200, Math.max(1, Number(repsDraft) || 15));
  const sets = Math.min(50, Math.max(1, Number(setsDraft) || 4));
  const trimmedName = exerciseName.trim();

  const freePreviewSummary = useMemo(() => {
    if (!trimmedName) return null;
    const ex = buildExtraPlanExercise(trimmedName, reps, sets, restSeconds, customExercises);
    const day: SplitDayPlan = { id: 'extra_free', name: `加练 · ${ex.name}`, exercises: [ex] };
    const state = toCheckinStates([ex], { [ex.id]: ex.targetSets });
    return buildCheckinSummary(day, state, profile);
  }, [trimmedName, reps, sets, restSeconds, customExercises, profile]);

  const allExercisesFlat = useMemo(() => {
    const list: PlanExercise[] = [];
    for (const d of plan.days) {
      for (const ex of d.exercises) list.push(ex);
    }
    return list;
  }, [plan.days]);

  const selectedExercises = useMemo(() => {
    const idSet = new Set(selectedIds);
    return allExercisesFlat.filter((ex) => idSet.has(ex.id));
  }, [allExercisesFlat, selectedIds]);

  const splitPreviewSummary = useMemo(() => {
    if (selectedExercises.length === 0) return null;
    const day: SplitDayPlan = { id: 'extra_split', name: '加练', exercises: selectedExercises };
    const progress: Record<string, number> = {};
    for (const ex of selectedExercises) {
      progress[ex.id] = ex.targetSets;
    }
    return buildCheckinSummary(day, toCheckinStates(selectedExercises, progress), profile);
  }, [selectedExercises, profile]);

  if (!open) return null;

  const toggleSelectEx = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleStart = () => {
    if (tab === 'counter') {
      const ex = buildExtraPlanExercise(trimmedName, reps, sets, restSeconds, customExercises);
      onStart({
        day: {
          id: 'extra_free',
          name: trimmedName ? `加练 · ${ex.name}` : '自由加练',
          exercises: [ex],
        },
        isPureCounter: trimmedName.length === 0,
      });
      return;
    }

    if (selectedExercises.length === 0) return;
    const titleNames = selectedExercises
      .map((e) => e.name)
      .slice(0, 2)
      .join('、');
    const suffix = selectedExercises.length > 2 ? `等${selectedExercises.length}项` : '';
    onStart({
      day: {
        id: 'extra_split',
        name: `加练 · ${titleNames}${suffix}`,
        exercises: selectedExercises,
      },
      isPureCounter: false,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl p-5 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
            <Dumbbell className="w-4 h-4 text-emerald-500" />
            加练模式
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
          {(
            [
              ['counter', '自由计数'],
              ['split', '选三分化动作'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-2 rounded-xl text-xs font-semibold transition-all ${
                tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'counter' ? (
          <div className="space-y-4">
            {/* Two-column Reps x Sets Picker */}
            <div className="flex items-center gap-2">
              <div className="flex-1 rounded-2xl bg-slate-50 border border-slate-200/80 p-3 text-center space-y-2">
                <span className="text-[11px] font-semibold text-slate-500">每组几个</span>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setRepsDraft(String(Math.max(1, reps - 1)))}
                    className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={repsDraft}
                    onChange={(e) => setRepsDraft(e.target.value)}
                    onBlur={() => {
                      const n = Number(repsDraft);
                      if (!Number.isFinite(n) || n < 1) setRepsDraft('15');
                    }}
                    className="w-12 text-center text-2xl font-extrabold text-slate-900 bg-transparent tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setRepsDraft(String(Math.min(200, reps + 1)))}
                    className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <span className="text-2xl font-black text-slate-300 select-none">×</span>

              <div className="flex-1 rounded-2xl bg-slate-50 border border-slate-200/80 p-3 text-center space-y-2">
                <span className="text-[11px] font-semibold text-slate-500">共几组</span>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setSetsDraft(String(Math.max(1, sets - 1)))}
                    className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={setsDraft}
                    onChange={(e) => setSetsDraft(e.target.value)}
                    onBlur={() => {
                      const n = Number(setsDraft);
                      if (!Number.isFinite(n) || n < 1) setSetsDraft('4');
                    }}
                    className="w-12 text-center text-2xl font-extrabold text-slate-900 bg-transparent tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setSetsDraft(String(Math.min(50, sets + 1)))}
                    className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Rest Seconds Row */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 font-medium inline-flex items-center gap-1 shrink-0">
                <Timer className="w-3.5 h-3.5 text-emerald-500" />
                组间休息
              </span>
              <div className="flex items-center gap-1.5">
                {REST_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setRestSeconds(sec);
                      setRestDraft(String(sec));
                    }}
                    className={`rounded-xl px-2.5 py-1 text-xs font-semibold tabular-nums transition-all ${
                      restSeconds === sec
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-xs">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={restDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setRestDraft(raw);
                      const parsed = Number(raw);
                      if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 5 && parsed <= 600) {
                        setRestSeconds(Math.round(parsed));
                      }
                    }}
                    onBlur={() => {
                      const trimmed = restDraft.trim();
                      const parsed = Number(trimmed);
                      const safe =
                        trimmed !== '' && Number.isFinite(parsed)
                          ? Math.min(600, Math.max(5, Math.round(parsed)))
                          : restSeconds;
                      setRestSeconds(safe);
                      setRestDraft(String(safe));
                    }}
                    placeholder="自定"
                    className="w-10 text-center font-semibold text-slate-800 bg-transparent tabular-nums focus:outline-none"
                  />
                  <span className="text-slate-400">s</span>
                </div>
              </div>
            </div>

            {/* Optional Exercise Name for Calorie Calc */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600">
                  动作名称（选填，填写后自动算热量）
                </label>
                {freePreviewSummary && (
                  <span className="text-xs font-bold text-emerald-600 tabular-nums inline-flex items-center gap-0.5">
                    <Flame className="w-3.5 h-3.5 text-orange-500" />
                    约 {freePreviewSummary.totalKcal} kcal
                  </span>
                )}
              </div>
              <input
                type="text"
                value={exerciseName}
                onChange={(e) => setExerciseName(e.target.value)}
                placeholder="如：俯卧撑、西西里卷腹、哑铃侧平举"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="max-h-[42vh] overflow-y-auto space-y-3 pr-0.5">
              {plan.days.map((d) => (
                <div key={d.id} className="space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-400 px-1">{d.name}</p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {d.exercises.map((ex) => {
                      const selected = selectedIds.includes(ex.id);
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => toggleSelectEx(ex.id)}
                          className={`rounded-2xl border px-3 py-2.5 flex items-center justify-between text-left transition-all ${
                            selected
                              ? 'bg-emerald-50 border-emerald-400'
                              : 'bg-slate-50/80 border-slate-200/70 hover:bg-slate-100/70'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-white border border-slate-300 text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3" strokeWidth={3} />
                            </span>
                            <span className="text-sm font-semibold text-slate-800 truncate">
                              {ex.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums shrink-0">
                            <span>
                              {ex.targetReps}×{ex.targetSets}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              休{ex.restSeconds ?? 60}s
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs px-1 pt-1 border-t border-slate-100">
              <span className="text-slate-500 tabular-nums">
                已选 {selectedExercises.length} 项
              </span>
              {splitPreviewSummary ? (
                <span className="font-bold text-emerald-600 tabular-nums inline-flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-orange-500" />
                  预计消耗 {splitPreviewSummary.totalKcal} kcal
                </span>
              ) : (
                <span className="text-slate-400">请选择要加练的动作</span>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={tab === 'split' && selectedExercises.length === 0}
          onClick={handleStart}
          className="w-full rounded-full bg-[#24C789] hover:bg-[#20b57c] disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold py-3.5 text-sm shadow-sm active:scale-[0.98] transition-all"
        >
          开始加练 GO!
        </button>
      </div>
    </div>
  );
}
