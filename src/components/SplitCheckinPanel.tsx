import { Check, CheckCircle2, Dumbbell, Edit3, Link2, Minus, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createId } from '../db/database';
import type { CustomExercise, MuscleGroup, PlanExercise, UserProfile, WorkoutItem, WorkoutPlan } from '../db/types';
import {
  buildCheckinSummary,
  fetchDouyinCaption,
  parseSplitPlanWithAi,
  resolvePlanExerciseWeight,
  type CheckinState,
} from '../engine/planParser';

interface SplitCheckinPanelProps {
  plan: WorkoutPlan;
  profile: UserProfile;
  customExercises: CustomExercise[];
  onSavePlan: (plan: WorkoutPlan) => Promise<void>;
  onSaveCheckinWorkout: (items: WorkoutItem[], rawText: string) => Promise<void>;
}

const MUSCLES: MuscleGroup[] = ['胸', '背', '腿', '肩', '手臂', '核心', '全身'];

export function SplitCheckinPanel({
  plan,
  profile,
  customExercises,
  onSavePlan,
  onSaveCheckinWorkout,
}: SplitCheckinPanelProps) {
  const [selectedDayId, setSelectedDayId] = useState(plan.days[0]?.id ?? '');
  const [states, setStates] = useState<Record<string, CheckinState>>({});
  const [showImporter, setShowImporter] = useState(false);

  // Import/Edit states
  const [douyinUrl, setDouyinUrl] = useState(plan.sourceUrl ?? '');
  const [extracting, setExtracting] = useState(false);
  const [importText, setImportText] = useState('');
  const [importNote, setImportNote] = useState<string | null>(null);
  const [parsingPlan, setParsingPlan] = useState(false);
  const [draftPlan, setDraftPlan] = useState<WorkoutPlan | null>(null);

  const activeDay = useMemo(
    () => plan.days.find((d) => d.id === selectedDayId) ?? plan.days[0],
    [plan.days, selectedDayId],
  );

  // Initialize default checked states whenever activeDay changes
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

  const handleExtractDouyin = async () => {
    if (!douyinUrl.trim()) return;
    setExtracting(true);
    setImportNote(null);
    const res = await fetchDouyinCaption(douyinUrl);
    setExtracting(false);
    if (res.ok && res.text) {
      setImportText(res.text);
      setImportNote('已提取文案，点击下方「解析生成计划」即可');
    } else {
      setImportNote(res.error || '未能提取到文案，请直接复制视频文案粘贴到下方');
    }
  };

  const handleParseImport = async () => {
    if (!importText.trim()) return;
    setParsingPlan(true);
    setImportNote(null);
    const res = await parseSplitPlanWithAi(importText, profile, customExercises, douyinUrl.trim() || undefined);
    setParsingPlan(false);
    if (res.plan.days.length === 0) {
      setImportNote('未识别到训练动作，请按“第一天：哑铃卧推 4组12个，俯卧撑 3组15个”格式输入');
      return;
    }
    setDraftPlan(res.plan);
    setImportNote(
      res.usedAi
        ? `AI 已整理出 ${res.plan.days.length} 天分化，核对无误后点“保存为我的三分化”`
        : `已解析出 ${res.plan.days.length} 天分化，可微调后保存`,
    );
  };

  const handleSaveDraftPlan = async () => {
    if (!draftPlan || draftPlan.days.length === 0) return;
    await onSavePlan(draftPlan);
    setSelectedDayId(draftPlan.days[0].id);
    setDraftPlan(null);
    setShowImporter(false);
    setImportText('');
    setImportNote(null);
  };

  const handleConfirmCheckin = async () => {
    if (!activeDay || !summary || summary.items.length === 0) return;
    const missedDesc = summary.missedSets > 0 ? `（缺 ${summary.missedSets} 组）` : '（全部完成）';
    await onSaveCheckinWorkout(summary.items, `${activeDay.name} 核实打卡${missedDesc}`);
  };

  const editingPlan = draftPlan ?? plan;

  return (
    <div className="space-y-3">
      {/* Header + Day Tabs */}
      <div className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 truncate">{plan.name}</h2>
            <p className="text-[11px] text-slate-400">
              默认全选已完成 · 只需对没做完的点 <span className="font-semibold text-slate-600">-1 组</span> 或跳过
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraftPlan(showImporter ? null : structuredClone(plan));
              setShowImporter((v) => !v);
            }}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <Edit3 className="w-3.5 h-3.5" />
            {showImporter ? '收起编辑' : '导入/改计划'}
          </button>
        </div>

        {/* Day Selector */}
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

        {/* Importer & Plan Editor Drawer */}
        {showImporter && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                从抖音链接提取或直接粘贴文案
              </label>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={douyinUrl}
                  onChange={(e) => setDouyinUrl(e.target.value)}
                  placeholder="粘贴抖音分享链接（如 https://v.douyin.com/...）"
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={extracting || !douyinUrl.trim()}
                  onClick={() => void handleExtractDouyin()}
                  className="shrink-0 rounded-xl bg-slate-900 disabled:bg-slate-300 text-white px-3 py-1.5 text-xs font-medium"
                >
                  {extracting ? '提取中' : '提取文案'}
                </button>
              </div>
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'粘贴视频文案或动作清单，例如：\nDay1 胸+三头：哑铃卧推 4组12个，上斜卧推 3组12个，俯卧撑 3组15个\nDay2 背+二头：哑铃划船 4组12个，引体向上 4组8个，哑铃弯举 4组12个'}
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs resize-none"
              />
              <button
                type="button"
                disabled={parsingPlan || !importText.trim()}
                onClick={() => void handleParseImport()}
                className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 disabled:bg-slate-300 text-white py-2 text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {parsingPlan ? '解析中...' : '解析生成三分化计划'}
              </button>
              {importNote && <p className="text-[11px] text-indigo-700 font-medium">{importNote}</p>}
            </div>

            {/* Editable Days Preview */}
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">当前计划明细（可直接微调）</span>
                <button
                  type="button"
                  onClick={() => {
                    const base = structuredClone(editingPlan);
                    base.days.push({
                      id: createId('day'),
                      name: `分化 ${base.days.length + 1}`,
                      exercises: [
                        {
                          id: createId('pe'),
                          exerciseId: 'push_up',
                          name: '俯卧撑',
                          muscleGroup: '胸',
                          targetSets: 4,
                          targetReps: 12,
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
                          exerciseId: 'dumbbell_bench',
                          name: '哑铃卧推',
                          muscleGroup: '胸',
                          targetSets: 4,
                          targetReps: 12,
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
                    <div key={ex.id} className="grid grid-cols-12 gap-1 items-center text-[11px]">
                      <input
                        type="text"
                        value={ex.name}
                        onChange={(e) => {
                          const next = structuredClone(editingPlan);
                          next.days[dIdx].exercises[eIdx].name = e.target.value;
                          setDraftPlan(next);
                        }}
                        className="col-span-4 rounded-lg border border-slate-200 px-1.5 py-1"
                      />
                      <select
                        value={ex.muscleGroup}
                        onChange={(e) => {
                          const next = structuredClone(editingPlan);
                          next.days[dIdx].exercises[eIdx].muscleGroup = e.target.value as MuscleGroup;
                          setDraftPlan(next);
                        }}
                        className="col-span-2 rounded-lg border border-slate-200 px-1 py-1"
                      >
                        {MUSCLES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={ex.targetSets}
                        onChange={(e) => {
                          const next = structuredClone(editingPlan);
                          next.days[dIdx].exercises[eIdx].targetSets = Math.max(1, Number(e.target.value) || 1);
                          setDraftPlan(next);
                        }}
                        className="col-span-2 rounded-lg border border-slate-200 px-1.5 py-1 text-center tabular-nums"
                        title="组数"
                      />
                      <input
                        type="number"
                        min={1}
                        value={ex.targetReps}
                        onChange={(e) => {
                          const next = structuredClone(editingPlan);
                          next.days[dIdx].exercises[eIdx].targetReps = Math.max(1, Number(e.target.value) || 1);
                          setDraftPlan(next);
                        }}
                        className="col-span-2 rounded-lg border border-slate-200 px-1.5 py-1 text-center tabular-nums"
                        title="每组个数"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = structuredClone(editingPlan);
                          next.days[dIdx].exercises.splice(eIdx, 1);
                          setDraftPlan(next);
                        }}
                        className="col-span-2 flex justify-center text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ))}

              <button
                type="button"
                onClick={() => void handleSaveDraftPlan()}
                className="w-full rounded-xl bg-emerald-600 text-white py-2 text-xs font-semibold"
              >
                保存为我的三分化计划
              </button>
            </div>
          </div>
        )}

        {/* Active Day Check-in List */}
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
                      ? 'border-slate-200 bg-slate-50/70 opacity-75'
                      : missed > 0
                        ? 'border-amber-300 bg-amber-50/30'
                        : 'border-emerald-200 bg-emerald-50/20'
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
                                ? `单只${profile.dumbbellWeightKg}kg×2`
                                : `单只${profile.dumbbellWeightKg}kg`}
                            </span>
                          )}
                          {!ex.useDumbbell && resolvedWeight && (
                            <span className="text-[11px] text-slate-500 tabular-nums">{resolvedWeight}kg</span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          目标 {ex.targetSets}组 × {ex.targetReps}个
                          {missed > 0 && (
                            <span className="ml-1.5 font-semibold text-amber-600">
                              · {actualSets === 0 ? `已跳过（缺 ${ex.targetSets} 组）` : `缺 ${missed} 组`}
                            </span>
                          )}
                        </p>
                      </div>
                    </button>

                    {/* Set Stepper */}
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

        {/* Summary + Save */}
        {summary && (
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 px-1 tabular-nums">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                已完成 {summary.completedCount}/{summary.totalCount} 项
                {summary.missedSets > 0 ? `（共缺 ${summary.missedSets} 组）` : '（全部达标）'}
              </span>
              <span className="font-bold text-orange-600">预计 {summary.totalKcal} kcal</span>
            </div>
            <button
              type="button"
              disabled={summary.items.length === 0}
              onClick={() => void handleConfirmCheckin()}
              className="w-full rounded-2xl bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold py-2.5 text-sm shadow-xs active:scale-[0.99] transition-all"
            >
              确认核实并记录今日训练 (+{summary.totalKcal} kcal)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
