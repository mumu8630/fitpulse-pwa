import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Dumbbell,
  GripVertical,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createId } from '../db/database';
import type {
  CustomExercise,
  MuscleGroup,
  PlanExercise,
  SplitDayPlan,
  SplitPlanPreset,
  UserProfile,
  WorkoutPlan,
} from '../db/types';
import { parseSplitPlanWithAi } from '../engine/planParser';

const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

function bootstrapPresets(plan: WorkoutPlan): { presets: SplitPlanPreset[]; activeId: string } {
  const list =
    Array.isArray(plan.presets) && plan.presets.length > 0
      ? structuredClone(plan.presets)
      : [
          {
            id: 'preset_1',
            name: '方案一',
            days: structuredClone(plan.days),
            updatedAt: plan.updatedAt || Date.now(),
          },
        ];
  const activeId =
    list.find((p) => p.id === plan.activePresetId)?.id ?? list[0].id;
  return { presets: list, activeId };
}

function cloneDaysWithFreshIds(days: SplitDayPlan[]): SplitDayPlan[] {
  return days.map((d) => ({
    ...structuredClone(d),
    id: createId('day'),
    exercises: d.exercises.map((ex) => ({
      ...structuredClone(ex),
      id: createId('pe'),
    })),
  }));
}

interface SplitPlanEditorModalProps {
  open: boolean;
  plan: WorkoutPlan;
  profile: UserProfile;
  customExercises: CustomExercise[];
  initialDayIndex?: number;
  onClose: () => void;
  onSave: (nextPlan: WorkoutPlan) => Promise<void>;
}

const MUSCLES: MuscleGroup[] = ['胸', '背', '腿', '肩', '手臂', '核心', '全身'];

export function SplitPlanEditorModal({
  open,
  plan,
  profile,
  customExercises,
  initialDayIndex = 0,
  onClose,
  onSave,
}: SplitPlanEditorModalProps) {
  const [draftPlan, setDraftPlan] = useState<WorkoutPlan>(() => structuredClone(plan));
  const [draftPresets, setDraftPresets] = useState<SplitPlanPreset[]>(() => bootstrapPresets(plan).presets);
  const [activePresetId, setActivePresetId] = useState<string>(() => bootstrapPresets(plan).activeId);
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const [numDrafts, setNumDrafts] = useState<Record<string, string>>({});
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expandedExId, setExpandedExId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragStateRef = useRef<{ dayIdx: number; fromIdx: number; anchorY: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const { presets, activeId } = bootstrapPresets(plan);
    const activePreset = presets.find((p) => p.id === activeId) ?? presets[0];
    setDraftPresets(presets);
    setActivePresetId(activeId);
    setDraftPlan({
      ...structuredClone(plan),
      days: structuredClone(activePreset.days),
      activePresetId: activeId,
      presets,
    });
    const safeDay = Math.min(Math.max(0, initialDayIndex), Math.max(0, activePreset.days.length - 1));
    setActiveDayIdx(safeDay);
    setNumDrafts({});
    setShowImport(false);
    setImportText('');
    setImportNote(null);
    setExpandedExId(null);
    setDragIdx(null);
    setDragOffsetY(0);
    dragStateRef.current = null;
  }, [open, plan, initialDayIndex]);

  useEffect(() => {
    if (!open) return;
    const handlePointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      e.preventDefault();

      const pointerY = e.clientY;

      setDraftPlan((prev) => {
        const day = prev.days[ds.dayIdx];
        if (!day || day.exercises.length <= 1) return prev;

        let targetIdx = ds.fromIdx;

        for (let i = 0; i < day.exercises.length; i++) {
          if (i === ds.fromIdx) continue;
          const el = itemRefs.current[day.exercises[i].id];
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          const midY = rect.top + rect.height / 2;
          if (i < ds.fromIdx && pointerY < midY) {
            targetIdx = i;
            break;
          }
          if (i > ds.fromIdx && pointerY > midY) {
            targetIdx = i;
          }
        }

        if (targetIdx === ds.fromIdx) return prev;
        const swappedEl = itemRefs.current[day.exercises[targetIdx].id];
        const stepH = swappedEl ? swappedEl.getBoundingClientRect().height + 8 : 96;
        ds.anchorY += targetIdx > ds.fromIdx ? stepH : -stepH;

        const next = structuredClone(prev);
        const list = next.days[ds.dayIdx].exercises;
        const [moved] = list.splice(ds.fromIdx, 1);
        list.splice(targetIdx, 0, moved);
        ds.fromIdx = targetIdx;
        setDragIdx(targetIdx);
        return next;
      });

      setDragOffsetY(pointerY - ds.anchorY);
    };

    const handlePointerUp = () => {
      if (!dragStateRef.current) return;
      dragStateRef.current = null;
      setDragIdx(null);
      setDragOffsetY(0);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [open]);

  if (!open) return null;

  const safeDayIdx = Math.min(activeDayIdx, Math.max(0, draftPlan.days.length - 1));
  const activeDay = draftPlan.days[safeDayIdx];

  const handleParseImport = async () => {
    if (!importText.trim()) return;
    setParsing(true);
    setImportNote(null);
    const res = await parseSplitPlanWithAi(importText, profile, customExercises);
    setParsing(false);
    if (res.plan.days.length === 0) {
      setImportNote('未识别到动作，请检查文案格式');
      return;
    }
    setDraftPlan({ ...res.plan, schedule: draftPlan.schedule });
    setActiveDayIdx(0);
    setNumDrafts({});
    setImportNote(`已导入 ${res.plan.days.length} 天分化，可在下方调整重量与顺序`);
  };

  const handleAddDay = () => {
    const next = structuredClone(draftPlan);
    next.days.push({
      id: createId('day'),
      name: `Day${next.days.length + 1}`,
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
    setDraftPlan(next);
    setActiveDayIdx(next.days.length - 1);
  };

  const handleRemoveDay = (dayIdx: number) => {
    if (draftPlan.days.length <= 1) return;
    const next = structuredClone(draftPlan);
    next.days.splice(dayIdx, 1);
    setDraftPlan(next);
    setActiveDayIdx(Math.max(0, Math.min(safeDayIdx, next.days.length - 1)));
  };

  const handleAddExercise = (dayIdx: number) => {
    const next = structuredClone(draftPlan);
    const newId = createId('pe');
    next.days[dayIdx].exercises.push({
      id: newId,
      exerciseId: 'flat_chest_press',
      name: '平板推胸',
      muscleGroup: '胸',
      targetSets: 4,
      targetReps: 15,
      useDumbbell: 'pair',
    });
    setDraftPlan(next);
    setExpandedExId(newId);
  };

  const updateExercise = (dayIdx: number, exIdx: number, patch: Partial<PlanExercise>) => {
    const next = structuredClone(draftPlan);
    next.days[dayIdx].exercises[exIdx] = {
      ...next.days[dayIdx].exercises[exIdx],
      ...patch,
    };
    setDraftPlan(next);
  };

  const flushActivePreset = (
    currentPresets: SplitPlanPreset[],
    currentActiveId: string,
    currentDays: SplitDayPlan[],
  ): SplitPlanPreset[] =>
    currentPresets.map((p) =>
      p.id === currentActiveId
        ? { ...p, days: structuredClone(currentDays), updatedAt: Date.now() }
        : p,
    );

  const activePreset =
    draftPresets.find((p) => p.id === activePresetId) ?? draftPresets[0];

  const handleSwitchPreset = (nextId: string) => {
    if (nextId === activePresetId) return;
    const flushed = flushActivePreset(draftPresets, activePresetId, draftPlan.days);
    const target = flushed.find((p) => p.id === nextId);
    if (!target) return;
    setDraftPresets(flushed);
    setActivePresetId(nextId);
    setDraftPlan((prev) => ({
      ...prev,
      days: structuredClone(target.days),
      activePresetId: nextId,
      presets: flushed,
    }));
    setActiveDayIdx(0);
    setExpandedExId(null);
    setNumDrafts({});
  };

  const handleCloneCurrentPreset = () => {
    const flushed = flushActivePreset(draftPresets, activePresetId, draftPlan.days);
    const nextIdx = flushed.length;
    const defaultName = `方案${CN_NUMS[nextIdx] ?? String(nextIdx + 1)}`;
    const newPreset: SplitPlanPreset = {
      id: createId('preset'),
      name: defaultName,
      days: cloneDaysWithFreshIds(draftPlan.days),
      updatedAt: Date.now(),
    };
    const nextPresets = [...flushed, newPreset];
    setDraftPresets(nextPresets);
    setActivePresetId(newPreset.id);
    setDraftPlan((prev) => ({
      ...prev,
      days: structuredClone(newPreset.days),
      activePresetId: newPreset.id,
      presets: nextPresets,
    }));
    setActiveDayIdx(0);
    setExpandedExId(null);
    setNumDrafts({});
  };

  const handleRenameActivePreset = (nextName: string) => {
    setDraftPresets((prev) =>
      prev.map((p) => (p.id === activePresetId ? { ...p, name: nextName } : p)),
    );
  };

  const handleDeleteActivePreset = () => {
    if (draftPresets.length <= 1) return;
    const remaining = draftPresets.filter((p) => p.id !== activePresetId);
    const fallback = remaining[0];
    setDraftPresets(remaining);
    setActivePresetId(fallback.id);
    setDraftPlan((prev) => ({
      ...prev,
      days: structuredClone(fallback.days),
      activePresetId: fallback.id,
      presets: remaining,
    }));
    setActiveDayIdx(0);
    setExpandedExId(null);
    setNumDrafts({});
  };

  const handleSave = async () => {
    if (draftPlan.days.length === 0) return;
    setSaving(true);
    try {
      const flushed = flushActivePreset(draftPresets, activePresetId, draftPlan.days).map(
        (p, idx) => ({
          ...p,
          name: p.name.trim() || `方案${CN_NUMS[idx] ?? String(idx + 1)}`,
        }),
      );
      const chosen = flushed.find((p) => p.id === activePresetId) ?? flushed[0];
      await onSave({
        ...draftPlan,
        name: chosen.name,
        days: structuredClone(chosen.days),
        activePresetId: chosen.id,
        presets: flushed,
        updatedAt: Date.now(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg h-[78dvh] max-h-[680px] rounded-t-3xl sm:rounded-3xl bg-slate-50 flex flex-col overflow-hidden shadow-2xl border border-slate-200/80">
        {/* Sticky Top Bar */}
        <div className="bg-white border-b border-slate-200/80 px-4 py-3 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
          >
            取消
          </button>
          <h2 className="text-sm font-bold text-slate-900">编辑三分化计划</h2>
          <button
            type="button"
            disabled={saving || draftPlan.days.length === 0}
            onClick={() => void handleSave()}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white px-3.5 py-1.5 text-xs font-semibold shadow-xs"
          >
            {saving ? '保存中...' : '保存并启用'}
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {/* Multi-Preset Switcher & Clone Bar */}
          <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {draftPresets.map((preset) => {
                const isActive = preset.id === activePresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSwitchPreset(preset.id)}
                    className={`shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                      isActive
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {isActive && <Check className="w-3 h-3" strokeWidth={3} />}
                    <span>{preset.name || '未命名方案'}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleCloneCurrentPreset}
                className="shrink-0 inline-flex items-center gap-1 rounded-full border border-dashed border-indigo-300 bg-indigo-50/70 hover:bg-indigo-100/70 px-2.5 py-1 text-xs font-semibold text-indigo-600 transition-colors"
              >
                <Copy className="w-3 h-3" />
                复制当前新建
              </button>
            </div>

            {activePreset && (
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[11px] text-slate-400 shrink-0">方案名</span>
                <input
                  type="text"
                  maxLength={20}
                  value={activePreset.name}
                  onChange={(e) => handleRenameActivePreset(e.target.value)}
                  placeholder="如：方案一、居家哑铃版"
                  className="flex-1 min-w-0 rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-800 focus:bg-white focus:border-indigo-400 focus:outline-none"
                />
                {draftPresets.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeleteActivePreset}
                    title="删除当前方案"
                    className="shrink-0 inline-flex items-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    删除
                  </button>
                )}
              </div>
            )}
          </div>
          {/* Collapsible Text Import */}
          <div className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowImport((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                从文案粘贴导入 / 覆盖计划
              </span>
              {showImport ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {showImport && (
              <div className="px-3.5 pb-3 pt-1 border-t border-slate-100 space-y-2">
                <textarea
                  rows={3}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="粘贴训练文案（如：Day1 胸+三头：反握飞鸟 15×5，窄距推肩 15×4...）"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs resize-none focus:bg-white focus:border-indigo-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={parsing || !importText.trim()}
                  onClick={() => void handleParseImport()}
                  className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 disabled:bg-slate-300 text-white py-2 text-xs font-semibold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {parsing ? '解析中...' : '解析并填入下方'}
                </button>
                {importNote && (
                  <p className="text-[11px] text-indigo-700 font-medium">{importNote}</p>
                )}
              </div>
            )}
          </div>

          {/* Day Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {draftPlan.days.map((d, idx) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setActiveDayIdx(idx);
                  setExpandedExId(null);
                }}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                  safeDayIdx === idx
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {d.name || `Day${idx + 1}`}
              </button>
            ))}
            <button
              type="button"
              onClick={handleAddDay}
              className="shrink-0 inline-flex items-center gap-0.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-100"
            >
              <Plus className="w-3.5 h-3.5" />
              加一天
            </button>
          </div>

          {/* Active Day Editor */}
          {activeDay && (
            <div className="space-y-2.5">
              <div className="rounded-2xl bg-white border border-slate-200/80 px-3 py-2.5 flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={activeDay.name}
                  onChange={(e) => {
                    const next = structuredClone(draftPlan);
                    next.days[safeDayIdx].name = e.target.value;
                    setDraftPlan(next);
                  }}
                  placeholder="当天名称（如 Day1 胸+三头）"
                  className="flex-1 min-w-0 text-sm font-bold text-slate-900 focus:outline-none border-b border-transparent focus:border-indigo-400"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAddExercise(safeDayIdx)}
                    className="inline-flex items-center gap-0.5 rounded-lg bg-indigo-50 text-indigo-600 px-2.5 py-1 text-xs font-semibold hover:bg-indigo-100"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    加动作
                  </button>
                  {draftPlan.days.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDay(safeDayIdx)}
                      className="p-1 text-slate-400 hover:text-rose-500"
                      title="删除这一天"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
                <span>按住左侧 ⋮⋮ 可上下拖拽调序 · 动作 {activeDay.exercises.length} 项</span>
                <span>全局单只哑铃 {profile.dumbbellWeightKg}kg</span>
              </div>

              {/* Exercises List (Draggable) */}
              <div className="space-y-2">
                {activeDay.exercises.map((ex, eIdx) => {
                  const isDragging = dragIdx === eIdx;
                  const isExpanded = expandedExId === ex.id && !isDragging;
                  const unitWeight =
                    ex.customWeightKg && ex.customWeightKg > 0
                      ? ex.customWeightKg
                      : profile.dumbbellWeightKg;
                  const weightBadge =
                    ex.useDumbbell === 'pair'
                      ? `${unitWeight}kg×2`
                      : ex.useDumbbell === 'single'
                        ? `${unitWeight}kg`
                        : null;
                  const totalLabel =
                    ex.useDumbbell === 'pair'
                      ? `共 ${Number((unitWeight * 2).toFixed(1))}kg`
                      : ex.useDumbbell === 'single'
                        ? `单只 ${unitWeight}kg`
                        : ex.customWeightKg && ex.customWeightKg > 0
                          ? `负重 ${ex.customWeightKg}kg`
                          : '自重';

                  return (
                    <div
                      key={ex.id}
                      ref={(el) => {
                        itemRefs.current[ex.id] = el;
                      }}
                      style={
                        isDragging
                          ? { transform: `translateY(${dragOffsetY}px) scale(1.02)` }
                          : undefined
                      }
                      className={`rounded-2xl border px-3 py-2 ${
                        isDragging
                          ? 'relative z-20 border-indigo-500 ring-2 ring-indigo-400/70 shadow-xl bg-indigo-50/90'
                          : dragIdx !== null
                            ? 'bg-white border-slate-200/80 opacity-60 transition-opacity'
                            : isExpanded
                              ? 'bg-white border-indigo-200 shadow-xs'
                              : 'bg-white border-slate-200/80 shadow-xs transition-shadow'
                      }`}
                    >
                      {/* Compact Single-Line Accordion Header */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.preventDefault();
                            setExpandedExId(null);
                            dragStateRef.current = {
                              dayIdx: safeDayIdx,
                              fromIdx: eIdx,
                              anchorY: e.clientY,
                            };
                            setDragIdx(eIdx);
                            setDragOffsetY(0);
                          }}
                          className={`p-1 -ml-1 rounded-lg touch-none cursor-grab active:cursor-grabbing shrink-0 transition-colors ${
                            isDragging
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-300 hover:text-slate-600'
                          }`}
                          aria-label="拖拽排序"
                          title="按住上下拖拽排序"
                        >
                          <GripVertical className="w-4 h-4" />
                        </button>
                        {isDragging && (
                          <span className="shrink-0 rounded-md bg-indigo-600 text-white px-1.5 py-0.5 text-[10px] font-semibold">
                            拖动中
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedExId((prev) => (prev === ex.id ? null : ex.id))
                          }
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 py-0.5 text-left"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {ex.name || '未命名动作'}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {ex.muscleGroup}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-slate-500 tabular-nums">
                            <span>
                              {ex.targetReps}×{ex.targetSets}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span>{ex.restSeconds ?? 60}s</span>
                            {weightBadge && (
                              <span className="rounded-md bg-indigo-50 text-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold">
                                {weightBadge}
                              </span>
                            )}
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </div>
                        </button>
                      </div>

                      {/* Expanded Edit Body */}
                      {isExpanded && (
                        <div className="mt-2 pt-2.5 border-t border-slate-100 space-y-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={ex.name}
                              onChange={(e) =>
                                updateExercise(safeDayIdx, eIdx, { name: e.target.value })
                              }
                              className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:bg-white focus:border-indigo-400 focus:outline-none"
                            />
                            <select
                              value={ex.muscleGroup}
                              onChange={(e) =>
                                updateExercise(safeDayIdx, eIdx, {
                                  muscleGroup: e.target.value as MuscleGroup,
                                })
                              }
                              className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1.5 text-xs text-slate-700"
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
                                const next = structuredClone(draftPlan);
                                next.days[safeDayIdx].exercises.splice(eIdx, 1);
                                setDraftPlan(next);
                                setExpandedExId(null);
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-500 shrink-0"
                              aria-label="删除动作"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                      {/* Row 2: Reps / Sets / Rest */}
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <label className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-500">
                          <span className="shrink-0">次数</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={numDrafts[`${ex.id}:reps`] ?? String(ex.targetReps)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const key = `${ex.id}:reps`;
                              setNumDrafts((prev) => ({ ...prev, [key]: raw }));
                              const parsed = Number(raw);
                              if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
                                updateExercise(safeDayIdx, eIdx, { targetReps: Math.round(parsed) });
                              }
                            }}
                            onBlur={() => {
                              const key = `${ex.id}:reps`;
                              const raw = numDrafts[key];
                              if (raw !== undefined) {
                                const parsed = Number(raw);
                                const safe =
                                  Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : 1;
                                updateExercise(safeDayIdx, eIdx, { targetReps: safe });
                                setNumDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[key];
                                  return copy;
                                });
                              }
                            }}
                            className="w-full min-w-0 bg-transparent text-right font-semibold text-slate-800 tabular-nums focus:outline-none"
                          />
                        </label>
                        <label className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-500">
                          <span className="shrink-0">组数</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={numDrafts[`${ex.id}:sets`] ?? String(ex.targetSets)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const key = `${ex.id}:sets`;
                              setNumDrafts((prev) => ({ ...prev, [key]: raw }));
                              const parsed = Number(raw);
                              if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
                                updateExercise(safeDayIdx, eIdx, { targetSets: Math.round(parsed) });
                              }
                            }}
                            onBlur={() => {
                              const key = `${ex.id}:sets`;
                              const raw = numDrafts[key];
                              if (raw !== undefined) {
                                const parsed = Number(raw);
                                const safe =
                                  Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : 1;
                                updateExercise(safeDayIdx, eIdx, { targetSets: safe });
                                setNumDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[key];
                                  return copy;
                                });
                              }
                            }}
                            className="w-full min-w-0 bg-transparent text-right font-semibold text-slate-800 tabular-nums focus:outline-none"
                          />
                        </label>
                        <label className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-500">
                          <span className="shrink-0">休</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={5}
                            max={600}
                            placeholder="60"
                            value={
                              numDrafts[`${ex.id}:rest`] ??
                              (ex.restSeconds !== undefined ? String(ex.restSeconds) : '')
                            }
                            onChange={(e) => {
                              const raw = e.target.value;
                              const key = `${ex.id}:rest`;
                              setNumDrafts((prev) => ({ ...prev, [key]: raw }));
                              if (raw.trim() === '') {
                                updateExercise(safeDayIdx, eIdx, { restSeconds: undefined });
                              } else {
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 600) {
                                  updateExercise(safeDayIdx, eIdx, {
                                    restSeconds: Math.round(parsed),
                                  });
                                }
                              }
                            }}
                            onBlur={() => {
                              const key = `${ex.id}:rest`;
                              const raw = numDrafts[key];
                              if (raw !== undefined) {
                                if (raw.trim() === '') {
                                  updateExercise(safeDayIdx, eIdx, { restSeconds: undefined });
                                } else {
                                  const parsed = Number(raw);
                                  updateExercise(safeDayIdx, eIdx, {
                                    restSeconds: Number.isFinite(parsed)
                                      ? Math.min(600, Math.max(5, Math.round(parsed)))
                                      : 60,
                                  });
                                }
                                setNumDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[key];
                                  return copy;
                                });
                              }
                            }}
                            className="w-full min-w-0 bg-transparent text-right font-semibold text-indigo-600 tabular-nums focus:outline-none"
                          />
                          <span className="shrink-0">秒</span>
                        </label>
                      </div>

                      {/* Row 3: Per-Exercise Custom Dumbbell Weight & Mode */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                        <div className="inline-flex rounded-xl bg-slate-100 p-0.5 shrink-0">
                          {(
                            [
                              ['pair', '双只'],
                              ['single', '单只'],
                              ['none', '自重'],
                            ] as const
                          ).map(([mode, label]) => {
                            const active =
                              mode === 'none' ? !ex.useDumbbell : ex.useDumbbell === mode;
                            return (
                              <button
                                key={mode}
                                type="button"
                                onClick={() =>
                                  updateExercise(safeDayIdx, eIdx, {
                                    useDumbbell: mode === 'none' ? undefined : mode,
                                    ...(mode === 'none' ? { customWeightKg: undefined } : {}),
                                  })
                                }
                                className={`px-2 py-1 rounded-lg font-medium transition-colors ${
                                  active
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-500 hover:text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>

                        {ex.useDumbbell ? (
                          <label className="flex-1 min-w-0 flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-500">
                            <Dumbbell className="w-3 h-3 text-indigo-500 shrink-0" />
                            <span className="shrink-0">单只</span>
                            <input
                              type="number"
                              step="0.5"
                              min={0.5}
                              max={100}
                              inputMode="decimal"
                              placeholder={String(profile.dumbbellWeightKg)}
                              value={
                                numDrafts[`${ex.id}:wt`] ??
                                (ex.customWeightKg !== undefined ? String(ex.customWeightKg) : '')
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                const key = `${ex.id}:wt`;
                                setNumDrafts((prev) => ({ ...prev, [key]: raw }));
                                if (raw.trim() === '') {
                                  updateExercise(safeDayIdx, eIdx, { customWeightKg: undefined });
                                } else {
                                  const parsed = Number(raw);
                                  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 100) {
                                    updateExercise(safeDayIdx, eIdx, {
                                      customWeightKg: Number(parsed.toFixed(1)),
                                    });
                                  }
                                }
                              }}
                              onBlur={() => {
                                const key = `${ex.id}:wt`;
                                const raw = numDrafts[key];
                                if (raw !== undefined) {
                                  if (raw.trim() === '') {
                                    updateExercise(safeDayIdx, eIdx, { customWeightKg: undefined });
                                  } else {
                                    const parsed = Number(raw);
                                    updateExercise(safeDayIdx, eIdx, {
                                      customWeightKg:
                                        Number.isFinite(parsed) && parsed > 0
                                          ? Math.min(100, Number(parsed.toFixed(1)))
                                          : undefined,
                                    });
                                  }
                                  setNumDrafts((prev) => {
                                    const copy = { ...prev };
                                    delete copy[key];
                                    return copy;
                                  });
                                }
                              }}
                              className="w-full min-w-0 bg-transparent text-right font-semibold text-indigo-600 tabular-nums focus:outline-none"
                            />
                            <span className="shrink-0">kg</span>
                            <span className="text-[10px] text-slate-400 shrink-0 hidden sm:inline">
                              ({totalLabel})
                            </span>
                          </label>
                        ) : (
                          <span className="text-[11px] text-slate-400 pr-1">
                            不计哑铃重量（自重动作）
                          </span>
                        )}
                      </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
