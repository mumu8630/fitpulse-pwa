import {
  BatteryCharging,
  Calendar,
  Check,
  Dumbbell,
  Edit3,
  Minus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createId, todayDateStr } from '../db/database';
import type {
  CustomExercise,
  MuscleGroup,
  PlanExercise,
  UserProfile,
  WorkoutItem,
  WorkoutLog,
  WorkoutPlan,
} from '../db/types';
import {
  buildCheckinSummary,
  parseSplitPlanWithAi,
  resolvePlanExerciseWeight,
  resolveScheduleForDate,
  type CheckinState,
} from '../engine/planParser';
import { toCheckinStates } from '../engine/workoutSession';
import { CelebrationBurst } from './CelebrationBurst';
import { DatePickerModal } from './DatePickerModal';
import { ExtraWorkoutSheet, type ExtraWorkoutLaunchConfig } from './ExtraWorkoutSheet';
import { WorkoutModeModal } from './WorkoutModeModal';

export interface CheckinMeta {
  existingId?: string;
  planDayId?: string;
  planDayName: string;
  missedSets: number;
  durationMin?: number;
}

interface SplitCheckinPanelProps {
  date: string;
  plan: WorkoutPlan;
  profile: UserProfile;
  customExercises: CustomExercise[];
  todaySplitLog?: WorkoutLog;
  editingCheckin?: boolean;
  onEditingChange?: (editing: boolean) => void;
  onSavePlan: (plan: WorkoutPlan) => Promise<void>;
  onSaveCheckinWorkout: (items: WorkoutItem[], rawText: string, meta: CheckinMeta) => Promise<void>;
}

const MUSCLES: MuscleGroup[] = ['胸', '背', '腿', '肩', '手臂', '核心', '全身'];

function shiftDate(baseDate: string, deltaDays: number): string {
  const [y, m, d] = baseDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function SplitCheckinPanel({
  date,
  plan,
  profile,
  customExercises,
  todaySplitLog,
  editingCheckin: controlledEditing,
  onEditingChange,
  onSavePlan,
  onSaveCheckinWorkout,
}: SplitCheckinPanelProps) {
  const today = todayDateStr();
  const schedule = {
    startDate: plan.schedule?.startDate || today,
    trainDays: plan.schedule?.trainDays ?? 3,
    restDays: plan.schedule?.restDays ?? 1,
  };
  const resolved = useMemo(() => resolveScheduleForDate(date, plan), [date, plan]);

  const [selectedDayId, setSelectedDayId] = useState(
    todaySplitLog?.planDayId ?? (resolved.status === 'train' ? resolved.day.id : plan.days[0]?.id ?? ''),
  );
  const [forceTrain, setForceTrain] = useState(false);
  const [states, setStates] = useState<Record<string, CheckinState>>({});
  const [localEditing, setLocalEditing] = useState(false);
  const editingCheckin = controlledEditing ?? localEditing;
  const setEditingCheckin = (val: boolean) => {
    setLocalEditing(val);
    onEditingChange?.(val);
  };
  const [showSchedule, setShowSchedule] = useState(false);
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [showImporter, setShowImporter] = useState(false);
  const [workoutModeOpen, setWorkoutModeOpen] = useState(false);
  const [sessionProgressByDay, setSessionProgressByDay] = useState<
    Record<string, Record<string, number>>
  >({});
  const [elapsedSecByDay, setElapsedSecByDay] = useState<Record<string, number>>({});
  const [showExtraSheet, setShowExtraSheet] = useState(false);
  const [extraSession, setExtraSession] = useState<ExtraWorkoutLaunchConfig | null>(null);
  const [extraProgress, setExtraProgress] = useState<Record<string, number>>({});
  const [extraElapsedSec, setExtraElapsedSec] = useState(0);

  // Celebration & Rest-day playful state
  const [burstKey, setBurstKey] = useState(0);
  const [burstEmojis, setBurstEmojis] = useState<string[]>(['🎉', '🔥', '💪', '✨', '🏆']);
  const [restChargeCount, setRestChargeCount] = useState(0);

  // Importer states
  const [importText, setImportText] = useState('');
  const [importNote, setImportNote] = useState<string | null>(null);
  const [parsingPlan, setParsingPlan] = useState(false);
  const [draftPlan, setDraftPlan] = useState<WorkoutPlan | null>(null);
  const [planNumDrafts, setPlanNumDrafts] = useState<Record<string, string>>({});

  // Auto-jump to scheduled day whenever date or schedule changes
  useEffect(() => {
    setForceTrain(false);
    if (todaySplitLog?.planDayId) {
      setSelectedDayId(todaySplitLog.planDayId);
    } else if (resolved.status === 'train') {
      setSelectedDayId(resolved.day.id);
    }
  }, [date, schedule.startDate, schedule.trainDays, schedule.restDays, resolved, todaySplitLog?.planDayId]);

  const activeDay = useMemo(
    () => plan.days.find((d) => d.id === selectedDayId) ?? plan.days[0],
    [plan.days, selectedDayId],
  );

  useEffect(() => {
    if (!activeDay) return;
    setStates((prev) => {
      const next = { ...prev };
      for (const ex of activeDay.exercises) {
        if (!next[ex.id]) {
          next[ex.id] = { completedSets: ex.targetSets, skipped: false };
        }
      }
      return next;
    });
  }, [activeDay]);

  const summary = useMemo(() => {
    if (!activeDay) return null;
    return buildCheckinSummary(activeDay, states, profile);
  }, [activeDay, states, profile]);

  const setExerciseState = (ex: PlanExercise, patch: Partial<CheckinState>) => {
    setStates((prev) => {
      const curr = prev[ex.id] ?? { completedSets: ex.targetSets, skipped: false };
      return { ...prev, [ex.id]: { ...curr, ...patch } };
    });
  };

  const handleUpdateSchedule = async (patch: Partial<typeof schedule>) => {
    await onSavePlan({
      ...plan,
      schedule: { ...schedule, ...patch },
    });
  };

  const handleStartEditCompleted = () => {
    if (!todaySplitLog) return;
    const day = plan.days.find((d) => d.id === todaySplitLog.planDayId) ?? plan.days[0];
    if (day) {
      setSelectedDayId(day.id);
      const hydrated: Record<string, CheckinState> = {};
      for (const ex of day.exercises) {
        const loggedItem = todaySplitLog.items.find(
          (i) => i.exerciseId === ex.exerciseId || i.name === ex.name,
        );
        if (loggedItem) {
          hydrated[ex.id] = {
            completedSets: loggedItem.sets ?? ex.targetSets,
            skipped: false,
          };
        } else {
          hydrated[ex.id] = { completedSets: 0, skipped: true };
        }
      }
      setStates(hydrated);
    }
    setEditingCheckin(true);
  };

  const handleParseImport = async () => {
    if (!importText.trim()) return;
    setParsingPlan(true);
    setImportNote(null);
    const res = await parseSplitPlanWithAi(importText, profile, customExercises);
    setParsingPlan(false);
    if (res.plan.days.length === 0) {
      setImportNote('未识别到动作');
      return;
    }
    setDraftPlan({ ...res.plan, schedule });
    setImportNote(`已解析 ${res.plan.days.length} 天分化`);
  };

  const handleSaveDraftPlan = async () => {
    if (!draftPlan || draftPlan.days.length === 0) return;
    await onSavePlan({ ...draftPlan, schedule });
    setDraftPlan(null);
    setShowImporter(false);
    setImportText('');
    setImportNote(null);
  };

  const partialProgress = activeDay ? sessionProgressByDay[activeDay.id] : undefined;
  const partialDoneSets = Object.values(partialProgress ?? {}).reduce((a, b) => a + b, 0);
  const hasPartialProgress = partialDoneSets > 0;

  const clearDaySession = (dayId: string) => {
    setSessionProgressByDay((prev) => {
      const copy = { ...prev };
      delete copy[dayId];
      return copy;
    });
    setElapsedSecByDay((prev) => {
      const copy = { ...prev };
      delete copy[dayId];
      return copy;
    });
  };

  const handleConfirmCheckin = async () => {
    if (!activeDay || !summary || summary.items.length === 0) return;
    setBurstEmojis(['🎉', '🔥', '💪', '✨', '🏆']);
    setBurstKey((k) => k + 1);
    const missedDesc = summary.missedSets > 0 ? `（缺 ${summary.missedSets} 组）` : '（全部完成）';
    const recordedSec = elapsedSecByDay[activeDay.id] ?? 0;
    const preservedDurationMin =
      recordedSec > 0
        ? Math.max(1, Math.round(recordedSec / 60))
        : editingCheckin
          ? todaySplitLog?.durationMin
          : undefined;
    await onSaveCheckinWorkout(summary.items, `${activeDay.name} 打卡${missedDesc}`, {
      existingId: editingCheckin ? todaySplitLog?.id : undefined,
      planDayId: activeDay.id,
      planDayName: activeDay.name,
      missedSets: summary.missedSets,
      ...(preservedDurationMin ? { durationMin: preservedDurationMin } : {}),
    });
    clearDaySession(activeDay.id);
    setEditingCheckin(false);
  };

  const handlePartialCheckin = async () => {
    if (!activeDay || !partialProgress) return;
    const partialStates = toCheckinStates(activeDay.exercises, partialProgress);
    const partialSummary = buildCheckinSummary(activeDay, partialStates, profile);
    if (partialSummary.items.length === 0) return;
    setStates(partialStates);
    setBurstEmojis(['🎉', '🔥', '💪', '✨', '🏆']);
    setBurstKey((k) => k + 1);
    const missedDesc =
      partialSummary.missedSets > 0 ? `（缺 ${partialSummary.missedSets} 组）` : '（全部完成）';
    const recordedSec = elapsedSecByDay[activeDay.id] ?? 0;
    const preservedDurationMin =
      recordedSec > 0
        ? Math.max(1, Math.round(recordedSec / 60))
        : editingCheckin
          ? todaySplitLog?.durationMin
          : undefined;
    await onSaveCheckinWorkout(
      partialSummary.items,
      `${activeDay.name} 跟练打卡${missedDesc}`,
      {
        existingId: editingCheckin ? todaySplitLog?.id : undefined,
        planDayId: activeDay.id,
        planDayName: activeDay.name,
        missedSets: partialSummary.missedSets,
        ...(preservedDurationMin ? { durationMin: preservedDurationMin } : {}),
      },
    );
    clearDaySession(activeDay.id);
    setEditingCheckin(false);
  };

  const editingPlan = draftPlan ?? plan;
  const scheduleSummary = `练${schedule.trainDays}休${schedule.restDays} · ${schedule.startDate.slice(5)} 起`;

  return (
    <div className="space-y-3">
      <CelebrationBurst triggerKey={burstKey} emojis={burstEmojis} />

      {/* Top Schedule + Edit Bar */}
      <div className="rounded-3xl bg-white border border-slate-200/80 p-3.5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setShowSchedule((v) => !v);
              setShowImporter(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 tabular-nums"
          >
            <Calendar className="w-3.5 h-3.5 text-indigo-600" />
            <span>{scheduleSummary}</span>
          </button>

          <div className="flex items-center gap-1.5">
            {editingCheckin && (
              <button
                type="button"
                onClick={() => setEditingCheckin(false)}
                className="rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-600"
              >
                取消
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDraftPlan(showImporter ? null : structuredClone(plan));
                setShowImporter((v) => !v);
                setShowSchedule(false);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {showImporter ? '收起' : '改计划'}
            </button>
          </div>
        </div>

        {/* Schedule Config Drawer */}
        {showSchedule && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-slate-500 font-medium shrink-0">开始日期</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    ['昨天', shiftDate(today, -1)],
                    ['今天', today],
                    ['明天', shiftDate(today, 1)],
                  ] as const
                ).map(([label, dVal]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => void handleUpdateSchedule({ startDate: dVal })}
                    className={`rounded-lg px-2 py-1 font-medium ${
                      schedule.startDate === dVal
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowStartDatePicker(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 tabular-nums"
                >
                  <Calendar className="w-3 h-3 text-indigo-600" />
                  {schedule.startDate.slice(5).replace('-', '/')}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-slate-500 font-medium shrink-0">循环规则</span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      [3, 1],
                      [2, 1],
                      [3, 0],
                    ] as const
                  ).map(([t, r]) => (
                    <button
                      key={`${t}-${r}`}
                      type="button"
                      onClick={() => void handleUpdateSchedule({ trainDays: t, restDays: r })}
                      className={`rounded-lg px-2 py-1 font-medium ${
                        schedule.trainDays === t && schedule.restDays === r
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      练{t}休{r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-2.5 py-1.5">
                  <span className="text-slate-500">连练</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSchedule({ trainDays: Math.max(1, schedule.trainDays - 1) })
                      }
                      className="w-5 h-5 rounded bg-slate-100 flex items-center justify-center font-bold"
                    >
                      -
                    </button>
                    <span className="font-bold text-slate-900 tabular-nums">{schedule.trainDays}天</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSchedule({ trainDays: Math.min(7, schedule.trainDays + 1) })
                      }
                      className="w-5 h-5 rounded bg-slate-100 flex items-center justify-center font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-2.5 py-1.5">
                  <span className="text-slate-500">休息</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSchedule({ restDays: Math.max(0, schedule.restDays - 1) })
                      }
                      className="w-5 h-5 rounded bg-slate-100 flex items-center justify-center font-bold"
                    >
                      -
                    </button>
                    <span className="font-bold text-slate-900 tabular-nums">{schedule.restDays}天</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSchedule({ restDays: Math.min(4, schedule.restDays + 1) })
                      }
                      className="w-5 h-5 rounded bg-slate-100 flex items-center justify-center font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Importer & Plan Editor Drawer */}
        {showImporter && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-3">
            <div className="space-y-1.5">
              <textarea
                rows={3}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="粘贴训练文案（如：Day1 胸+三头：反握飞鸟 15×5...）"
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs resize-none"
              />
              <button
                type="button"
                disabled={parsingPlan || !importText.trim()}
                onClick={() => void handleParseImport()}
                className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 disabled:bg-slate-300 text-white py-2 text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {parsingPlan ? '解析中...' : '解析计划'}
              </button>
              {importNote && <p className="text-[11px] text-indigo-700 font-medium">{importNote}</p>}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">计划明细</span>
                <button
                  type="button"
                  onClick={() => {
                    const base = structuredClone(editingPlan);
                    base.days.push({
                      id: createId('day'),
                      name: `Day${base.days.length + 1}`,
                      exercises: [
                        {
                          id: createId('pe'),
                          exerciseId: 'push_up',
                          name: '俯卧撑',
                          muscleGroup: '胸',
                          targetSets: 4,
                          targetReps: 15,
                        },
                      ],
                    });
                    setDraftPlan(base);
                  }}
                  className="text-[11px] text-indigo-600 font-medium"
                >
                  + 加一天
                </button>
              </div>

              {editingPlan.days.map((d, dIdx) => (
                <div key={d.id} className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={d.name}
                      onChange={(e) => {
                        const next = structuredClone(editingPlan);
                        next.days[dIdx].name = e.target.value;
                        setDraftPlan(next);
                      }}
                      className="text-xs font-semibold text-slate-900 border-b border-transparent focus:border-indigo-400 focus:outline-none flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = structuredClone(editingPlan);
                        next.days[dIdx].exercises.push({
                          id: createId('pe'),
                          exerciseId: 'flat_chest_press',
                          name: '平板推胸',
                          muscleGroup: '胸',
                          targetSets: 4,
                          targetReps: 15,
                          useDumbbell: 'pair',
                        });
                        setDraftPlan(next);
                      }}
                      className="text-[11px] text-indigo-600"
                    >
                      + 动作
                    </button>
                  </div>

                  {d.exercises.map((ex, eIdx) => (
                    <div key={ex.id} className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-2 space-y-1.5 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={ex.name}
                          onChange={(e) => {
                            const next = structuredClone(editingPlan);
                            next.days[dIdx].exercises[eIdx].name = e.target.value;
                            setDraftPlan(next);
                          }}
                          className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-800"
                        />
                        <select
                          value={ex.muscleGroup}
                          onChange={(e) => {
                            const next = structuredClone(editingPlan);
                            next.days[dIdx].exercises[eIdx].muscleGroup = e.target.value as MuscleGroup;
                            setDraftPlan(next);
                          }}
                          className="w-16 rounded-lg border border-slate-200 bg-white px-1 py-1 text-slate-700"
                        >
                          {MUSCLES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const next = structuredClone(editingPlan);
                            next.days[dIdx].exercises.splice(eIdx, 1);
                            setDraftPlan(next);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-500"
                          aria-label="删除动作"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-500">
                          <span className="shrink-0">次数</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={planNumDrafts[`${ex.id}:reps`] ?? String(ex.targetReps)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const key = `${ex.id}:reps`;
                              setPlanNumDrafts((prev) => ({ ...prev, [key]: raw }));
                              const parsed = Number(raw);
                              if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
                                const next = structuredClone(editingPlan);
                                next.days[dIdx].exercises[eIdx].targetReps = Math.round(parsed);
                                setDraftPlan(next);
                              }
                            }}
                            onBlur={() => {
                              const key = `${ex.id}:reps`;
                              const raw = planNumDrafts[key];
                              if (raw !== undefined) {
                                const parsed = Number(raw);
                                const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : 1;
                                const next = structuredClone(editingPlan);
                                next.days[dIdx].exercises[eIdx].targetReps = safe;
                                setDraftPlan(next);
                                setPlanNumDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[key];
                                  return copy;
                                });
                              }
                            }}
                            className="w-full min-w-0 text-right font-semibold text-slate-800 tabular-nums focus:outline-none"
                          />
                        </label>
                        <label className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-500">
                          <span className="shrink-0">组数</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={planNumDrafts[`${ex.id}:sets`] ?? String(ex.targetSets)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const key = `${ex.id}:sets`;
                              setPlanNumDrafts((prev) => ({ ...prev, [key]: raw }));
                              const parsed = Number(raw);
                              if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
                                const next = structuredClone(editingPlan);
                                next.days[dIdx].exercises[eIdx].targetSets = Math.round(parsed);
                                setDraftPlan(next);
                              }
                            }}
                            onBlur={() => {
                              const key = `${ex.id}:sets`;
                              const raw = planNumDrafts[key];
                              if (raw !== undefined) {
                                const parsed = Number(raw);
                                const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : 1;
                                const next = structuredClone(editingPlan);
                                next.days[dIdx].exercises[eIdx].targetSets = safe;
                                setDraftPlan(next);
                                setPlanNumDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[key];
                                  return copy;
                                });
                              }
                            }}
                            className="w-full min-w-0 text-right font-semibold text-slate-800 tabular-nums focus:outline-none"
                          />
                        </label>
                        <label className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-500">
                          <span className="shrink-0">休</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={5}
                            max={600}
                            placeholder="60"
                            value={
                              planNumDrafts[`${ex.id}:rest`] ??
                              (ex.restSeconds !== undefined ? String(ex.restSeconds) : '')
                            }
                            onChange={(e) => {
                              const raw = e.target.value;
                              const key = `${ex.id}:rest`;
                              setPlanNumDrafts((prev) => ({ ...prev, [key]: raw }));
                              const next = structuredClone(editingPlan);
                              if (raw.trim() === '') {
                                next.days[dIdx].exercises[eIdx].restSeconds = undefined;
                                setDraftPlan(next);
                              } else {
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 600) {
                                  next.days[dIdx].exercises[eIdx].restSeconds = Math.round(parsed);
                                  setDraftPlan(next);
                                }
                              }
                            }}
                            onBlur={() => {
                              const key = `${ex.id}:rest`;
                              const raw = planNumDrafts[key];
                              if (raw !== undefined) {
                                const next = structuredClone(editingPlan);
                                if (raw.trim() === '') {
                                  next.days[dIdx].exercises[eIdx].restSeconds = undefined;
                                } else {
                                  const parsed = Number(raw);
                                  next.days[dIdx].exercises[eIdx].restSeconds = Number.isFinite(parsed)
                                    ? Math.min(600, Math.max(5, Math.round(parsed)))
                                    : 60;
                                }
                                setDraftPlan(next);
                                setPlanNumDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[key];
                                  return copy;
                                });
                              }
                            }}
                            className="w-full min-w-0 text-right font-semibold text-indigo-600 tabular-nums focus:outline-none"
                          />
                          <span className="shrink-0">秒</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              ))}

              <button
                type="button"
                onClick={() => void handleSaveDraftPlan()}
                className="w-full rounded-xl bg-emerald-600 text-white py-2 text-xs font-semibold"
              >
                保存计划
              </button>
            </div>
          </div>
        )}

        {/* Main Content: Completed Stamp | Rest Day | Upcoming | Active Check-in */}
        {todaySplitLog && !editingCheckin ? (
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3.5 py-3 flex items-center justify-between gap-2">
            <div className="text-xs text-slate-600 tabular-nums min-w-0 truncate">
              <span className="font-semibold text-slate-800">{todaySplitLog.planDayName}</span>
              <span className="ml-1.5 text-slate-400">完成 {todaySplitLog.items.length} 项</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleStartEditCompleted}
                className="rounded-xl bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700"
              >
                调整组数
              </button>
              <button
                type="button"
                onClick={() => setShowExtraSheet(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-xs active:scale-95 transition-transform"
              >
                <Plus className="w-3.5 h-3.5" />
                加练
              </button>
            </div>
          </div>
        ) : resolved.status === 'rest' && !forceTrain ? (
          <div className="rounded-3xl bg-gradient-to-br from-indigo-50 via-purple-50 to-amber-50 border border-indigo-100 p-6 text-center space-y-4">
            <div className="flex justify-center gap-4 text-3xl select-none">
              <span className="animate-float-bob">🛋️</span>
              <span className="animate-float-bob" style={{ animationDelay: '0.35s' }}>
                💤
              </span>
              <span className="animate-float-bob" style={{ animationDelay: '0.7s' }}>
                🔋
              </span>
            </div>

            <div>
              <h3 className="text-lg font-bold text-slate-900">今日休息日 · 合法摸鱼</h3>
              <p className="mt-1 text-xs text-slate-500">
                第 {resolved.cycleNumber} 轮恢复中 · 肌肉正在悄悄长大 ✨
              </p>
            </div>

            <div className="flex flex-col items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRestChargeCount((c) => c + 1);
                  setBurstEmojis(['🫧', '🍌', '💤', '🔋', '✨']);
                  setBurstKey((k) => k + 1);
                }}
                className="w-28 h-28 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
              >
                <BatteryCharging className="w-8 h-8" />
                <span className="text-xs font-bold">摸鱼充电</span>
                {restChargeCount > 0 && (
                  <span className="text-[10px] opacity-90 tabular-nums">+{restChargeCount * 20}%</span>
                )}
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setForceTrain(true)}
                  className="text-xs font-medium text-indigo-600 py-1 px-3 rounded-full hover:bg-white/60"
                >
                  今天想加练
                </button>
                <button
                  type="button"
                  onClick={() => setShowExtraSheet(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500 text-white px-3 py-1 text-xs font-semibold shadow-xs"
                >
                  <Plus className="w-3 h-3" />
                  自由加练
                </button>
              </div>
            </div>
          </div>
        ) : resolved.status === 'upcoming' && !forceTrain ? (
          <div className="rounded-3xl bg-slate-50 border border-slate-200 p-6 text-center space-y-3">
            <p className="text-3xl">🗓️</p>
            <p className="text-sm font-bold text-slate-800">距离计划开始还有 {resolved.daysUntil} 天</p>
            <button
              type="button"
              onClick={() => setForceTrain(true)}
              className="rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-semibold"
            >
              提前开练
            </button>
          </div>
        ) : (
          <>
            {/* Day Selector Tabs */}
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {plan.days.map((day) => {
                const active = activeDay?.id === day.id;
                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => setSelectedDayId(day.id)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                      active ? 'bg-indigo-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {day.name}
                  </button>
                );
              })}
            </div>

            {/* Center Primary Workout Mode Circle + Direct Check-in Option */}
            {summary && (
              <div className="py-3 flex flex-col items-center justify-center">
                <div className="relative flex items-center justify-center">
                  <span className="absolute w-32 h-32 rounded-full bg-[#24C789]/30 animate-ring-pulse pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setWorkoutModeOpen(true)}
                    className="relative w-32 h-32 rounded-full bg-[#24C789] hover:bg-[#20b57c] text-white shadow-[0_10px_30px_rgba(36,199,137,0.35)] flex flex-col items-center justify-center active:scale-95 transition-transform"
                  >
                    <span className="text-5xl font-black italic tracking-tighter leading-none select-none">
                      GO!
                    </span>
                    {activeDay &&
                      Object.values(sessionProgressByDay[activeDay.id] ?? {}).some((v) => v > 0) && (
                        <span className="mt-1 text-[11px] font-bold text-white/85 tabular-nums">
                          继续 · {Object.values(sessionProgressByDay[activeDay.id] ?? {}).reduce((a, b) => a + b, 0)}组
                        </span>
                      )}
                  </button>
                </div>

                {hasPartialProgress ? (
                  <div className="mt-3.5 flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handlePartialCheckin()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 active:scale-95 transition-all tabular-nums"
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
                      按已练打卡 ({partialDoneSets}组)
                    </button>
                    <button
                      type="button"
                      disabled={summary.items.length === 0}
                      onClick={() => void handleConfirmCheckin()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 px-3.5 py-1.5 text-xs font-semibold text-slate-600 active:scale-95 transition-all"
                    >
                      全部直接打卡
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={summary.items.length === 0}
                    onClick={() => void handleConfirmCheckin()}
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-slate-600 active:scale-95 transition-all tabular-nums"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-600" strokeWidth={2.6} />
                    {editingCheckin ? `更新打卡 (+${summary.totalKcal} kcal)` : `已锻炼，直接打卡`}
                  </button>
                )}
              </div>
            )}

            {/* Exercise Checklist (adjustable) */}
            {activeDay && (
              <div className="space-y-2">
                {activeDay.exercises.map((ex) => {
                  const st = states[ex.id] ?? { completedSets: ex.targetSets, skipped: false };
                  const actualSets = st.skipped ? 0 : st.completedSets;
                  const missed = Math.max(0, ex.targetSets - actualSets);
                  const resolvedWeight = resolvePlanExerciseWeight(ex, profile);

                  return (
                    <div
                      key={ex.id}
                      className={`rounded-2xl border p-3 transition-all ${
                        st.skipped || actualSets === 0
                          ? 'border-slate-200 bg-slate-50/70 opacity-70'
                          : missed > 0
                            ? 'border-amber-300 bg-amber-50/30'
                            : 'border-slate-200/90 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExerciseState(ex, {
                              skipped: !st.skipped,
                              completedSets: st.skipped ? ex.targetSets : st.completedSets,
                            })
                          }
                          className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                              !st.skipped && actualSets > 0
                                ? 'bg-emerald-500 text-white'
                                : 'border-2 border-slate-300 bg-white'
                            }`}
                          >
                            {!st.skipped && actualSets > 0 && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-sm text-slate-900">{ex.name}</span>
                              {ex.useDumbbell && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                                  <Dumbbell className="w-2.5 h-2.5" />
                                  {ex.useDumbbell === 'pair'
                                    ? `${profile.dumbbellWeightKg}kg×2`
                                    : `${profile.dumbbellWeightKg}kg`}
                                </span>
                              )}
                              {!ex.useDumbbell && resolvedWeight && (
                                <span className="text-[11px] text-slate-500 tabular-nums">{resolvedWeight}kg</span>
                              )}
                              {(partialProgress?.[ex.id] ?? 0) > 0 && (
                                <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                                  已跟练 {partialProgress?.[ex.id]}/{ex.targetSets}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {ex.targetReps}个 × {ex.targetSets}组 · 休{ex.restSeconds ?? 60}s
                              {missed > 0 && (
                                <span className="ml-1.5 font-semibold text-amber-600">
                                  · 缺 {actualSets === 0 ? ex.targetSets : missed} 组
                                </span>
                              )}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const nextSets = Math.max(0, actualSets - 1);
                              setExerciseState(ex, {
                                completedSets: nextSets,
                                skipped: nextSets === 0,
                              });
                            }}
                            className="w-7 h-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-600 active:bg-slate-100"
                            aria-label="减少一组"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-10 text-center text-xs font-bold text-slate-800 tabular-nums">
                            {actualSets}/{ex.targetSets}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextSets = Math.min(ex.targetSets + 2, actualSets + 1);
                              setExerciseState(ex, {
                                completedSets: nextSets,
                                skipped: false,
                              });
                            }}
                            className="w-7 h-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-600 active:bg-slate-100"
                            aria-label="增加一组"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <DatePickerModal
        open={showStartDatePicker}
        value={schedule.startDate}
        today={today}
        onSelect={(ymd) => void handleUpdateSchedule({ startDate: ymd })}
        onClose={() => setShowStartDatePicker(false)}
      />

      {activeDay && (
        <WorkoutModeModal
          open={workoutModeOpen}
          day={activeDay}
          profile={profile}
          initialProgress={sessionProgressByDay[activeDay.id] ?? {}}
          initialElapsedSec={elapsedSecByDay[activeDay.id] ?? 0}
          onElapsedChange={(sec) => {
            setElapsedSecByDay((prev) => ({ ...prev, [activeDay.id]: sec }));
          }}
          onUpdateExerciseRest={async (exerciseId, seconds) => {
            const nextPlan = structuredClone(plan);
            const targetDay = nextPlan.days.find((d) => d.id === activeDay.id);
            if (!targetDay) return;
            if (exerciseId === '__ALL__') {
              for (const item of targetDay.exercises) {
                item.restSeconds = seconds;
              }
            } else {
              const targetEx = targetDay.exercises.find((e) => e.id === exerciseId);
              if (targetEx) targetEx.restSeconds = seconds;
            }
            await onSavePlan(nextPlan);
          }}
          onProgressChange={(nextProgress) => {
            setSessionProgressByDay((prev) => ({
              ...prev,
              [activeDay.id]: nextProgress,
            }));
          }}
          onFinishCheckin={async (finalProgress, durationMin) => {
            const nextStates = toCheckinStates(activeDay.exercises, finalProgress);
            setStates(nextStates);
            const finalSummary = buildCheckinSummary(
              activeDay,
              nextStates,
              profile,
            );
            if (finalSummary.items.length > 0) {
              setBurstEmojis(['🎉', '🔥', '💪', '✨', '🏆']);
              setBurstKey((k) => k + 1);
              const missedDesc =
                finalSummary.missedSets > 0
                  ? `（缺 ${finalSummary.missedSets} 组）`
                  : '（全部完成）';
              await onSaveCheckinWorkout(
                finalSummary.items,
                `${activeDay.name} 跟练打卡${missedDesc}`,
                {
                  existingId: editingCheckin ? todaySplitLog?.id : undefined,
                  planDayId: activeDay.id,
                  planDayName: activeDay.name,
                  missedSets: finalSummary.missedSets,
                  durationMin,
                },
              );
              setEditingCheckin(false);
            }
            setSessionProgressByDay((prev) => {
              const copy = { ...prev };
              delete copy[activeDay.id];
              return copy;
            });
            setElapsedSecByDay((prev) => {
              const copy = { ...prev };
              delete copy[activeDay.id];
              return copy;
            });
            setWorkoutModeOpen(false);
          }}
          onClose={() => setWorkoutModeOpen(false)}
        />
      )}

      <ExtraWorkoutSheet
        open={showExtraSheet}
        plan={plan}
        profile={profile}
        customExercises={customExercises}
        onStart={(config) => {
          setShowExtraSheet(false);
          setExtraProgress({});
          setExtraElapsedSec(0);
          setExtraSession(config);
        }}
        onClose={() => setShowExtraSheet(false)}
      />

      {extraSession && (
        <WorkoutModeModal
          open={Boolean(extraSession)}
          day={extraSession.day}
          profile={profile}
          isExtraMode
          isPureCounter={extraSession.isPureCounter}
          customExercises={customExercises}
          initialProgress={extraProgress}
          initialElapsedSec={extraElapsedSec}
          onElapsedChange={setExtraElapsedSec}
          onProgressChange={setExtraProgress}
          onFinishCheckin={async (finalProgress, durationMin, overrideDay) => {
            const targetDay = overrideDay ?? extraSession.day;
            const nextStates = toCheckinStates(targetDay.exercises, finalProgress);
            const finalSummary = buildCheckinSummary(targetDay, nextStates, profile);
            if (finalSummary.items.length > 0) {
              setBurstEmojis(['🎉', '🔥', '💪', '✨', '🏆']);
              setBurstKey((k) => k + 1);
              await onSaveCheckinWorkout(
                finalSummary.items,
                `加练打卡：${targetDay.name}`,
                {
                  planDayId: undefined,
                  planDayName: targetDay.name,
                  missedSets: finalSummary.missedSets,
                  durationMin,
                },
              );
            }
            setExtraProgress({});
            setExtraElapsedSec(0);
            setExtraSession(null);
          }}
          onClose={() => {
            setExtraProgress({});
            setExtraElapsedSec(0);
            setExtraSession(null);
          }}
        />
      )}
    </div>
  );
}
