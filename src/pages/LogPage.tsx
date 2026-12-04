import { Dumbbell, Flame, Mic, MicOff, Plus, Scale, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { EditableItemCard } from '../components/EditableItemCard';
import { SplitCheckinPanel } from '../components/SplitCheckinPanel';
import { createId, todayDateStr } from '../db/database';
import type { CustomExercise, UserProfile, WeightLog, WorkoutItem, WorkoutLog, WorkoutPlan } from '../db/types';
import { parseWorkoutWithAi } from '../engine/aiParser';
import { calculateItemCalories } from '../engine/calorieCalc';
import { defaultDefForMuscleGroup } from '../engine/exercises';
import { parseWorkoutText } from '../engine/nlParser';
import { useSpeechInput } from '../hooks/useSpeechInput';

interface LogPageProps {
  profile: UserProfile;
  plan: WorkoutPlan;
  workouts: WorkoutLog[];
  weights: WeightLog[];
  customExercises: CustomExercise[];
  onSaveWorkout: (log: WorkoutLog) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onSaveWeight: (weight: WeightLog) => Promise<void>;
  onSaveCustomExercise: (ex: CustomExercise) => Promise<void>;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onSavePlan: (plan: WorkoutPlan) => Promise<void>;
}

const QUICK_EXAMPLES = [
  '跑步5公里，俯卧撑50个',
  '卧推60kg 4组10个，引体向上30个',
  '跳绳消耗320大卡，卷腹60个',
];

export function LogPage({
  profile,
  plan,
  workouts,
  weights,
  customExercises,
  onSaveWorkout,
  onDeleteWorkout,
  onSaveWeight,
  onSaveCustomExercise,
  onUpdateProfile,
  onSavePlan,
}: LogPageProps) {
  const today = todayDateStr();
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<'split' | 'quick'>('split');
  const [rawText, setRawText] = useState('');
  const [draftItems, setDraftItems] = useState<WorkoutItem[]>([]);
  const [parsing, setParsing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [showWeightBox, setShowWeightBox] = useState(false);
  const [showDumbbellBox, setShowDumbbellBox] = useState(false);
  const todayWeight = weights.find((w) => w.date === today);
  const [weightInput, setWeightInput] = useState(String(todayWeight?.weightKg ?? profile.weightKg));
  const [dumbbellInput, setDumbbellInput] = useState(String(profile.dumbbellWeightKg));

  const speech = useSpeechInput((finalChunk) => {
    setRawText((prev) => (prev.trim() ? `${prev.trim()}，${finalChunk}` : finalChunk));
  });

  const todayLogs = workouts.filter((w) => w.date === date);
  const todayCardio = todayLogs.reduce((s, w) => s + w.cardioKcal, 0);
  const todayStrength = todayLogs.reduce((s, w) => s + w.strengthKcal, 0);
  const todayTotal = todayCardio + todayStrength;
  const cardioPct = todayTotal > 0 ? Math.round((todayCardio / todayTotal) * 100) : 0;

  const handleParse = async (textOverride?: string) => {
    const text = (textOverride ?? rawText).trim();
    if (!text) return;
    setStatusNote(null);

    if (profile.aiConfig.enabled && profile.aiConfig.apiKey.trim()) {
      setParsing(true);
      const res = await parseWorkoutWithAi(text, profile, customExercises);
      setDraftItems(res.items);
      setParsing(false);
      if (res.fallbackReason) setStatusNote(res.fallbackReason);
      else if (res.usedAi) setStatusNote('已使用 AI 智能解析与估算');
    } else {
      const items = parseWorkoutText(text, profile, customExercises);
      setDraftItems(items);
      if (items.length === 0) {
        setStatusNote('未识别到运动数据，请加上公里数、大卡或个数（如“俯卧撑 50个”）');
      }
    }
  };

  const handleAddEmptyItem = () => {
    const item: WorkoutItem = {
      id: createId('item'),
      type: 'strength',
      exerciseId: 'custom_manual',
      name: '俯卧撑',
      muscleGroup: '胸',
      totalReps: 30,
      estimatedKcal: 13,
      estimationNote: '手动添加',
    };
    const calc = calculateItemCalories(item, profile);
    setDraftItems((prev) => [...prev, { ...item, estimatedKcal: calc.kcal, estimationNote: calc.note }]);
  };

  const handleConfirmSave = async () => {
    if (draftItems.length === 0) return;
    const cardioKcal = draftItems.filter((i) => i.type === 'cardio').reduce((s, i) => s + i.estimatedKcal, 0);
    const strengthKcal = draftItems.filter((i) => i.type === 'strength').reduce((s, i) => s + i.estimatedKcal, 0);

    await onSaveWorkout({
      id: createId('wk'),
      date,
      timestamp: Date.now(),
      rawText: rawText.trim() || draftItems.map((i) => i.name).join(' + '),
      items: draftItems,
      cardioKcal,
      strengthKcal,
      totalKcal: cardioKcal + strengthKcal,
      source: 'manual',
    });
    setRawText('');
    setDraftItems([]);
    setStatusNote('已保存本次训练记录！');
  };

  const handleSaveCustom = async (item: WorkoutItem) => {
    const base = defaultDefForMuscleGroup(item.type, item.muscleGroup);
    const ex: CustomExercise = {
      id: `custom_${Date.now()}`,
      name: item.name,
      aliases: [item.name],
      type: item.type,
      muscleGroup: item.muscleGroup,
      ...base,
    };
    await onSaveCustomExercise(ex);
    setDraftItems((prev) =>
      prev.map((d) => (d.id === item.id ? { ...d, unmatched: false, exerciseId: ex.id } : d)),
    );
    setStatusNote(`已将“${item.name}”保存到个人动作库`);
  };

  const handleSaveTodayWeight = async () => {
    const val = Number(weightInput);
    if (!Number.isFinite(val) || val < 25 || val > 250) return;
    await onSaveWeight({
      date,
      weightKg: Number(val.toFixed(1)),
      source: 'manual',
      updatedAt: Date.now(),
    });
    setShowWeightBox(false);
    setStatusNote(`已记录 ${date} 体重 ${val.toFixed(1)} kg`);
  };

  const draftTotal = draftItems.reduce((s, i) => s + i.estimatedKcal, 0);

  return (
    <div className="space-y-4">
      {/* Today Summary Card */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-5 shadow-md">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-300 font-medium">{date === today ? '今日总消耗' : `${date} 总消耗`}</p>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-4xl font-bold tracking-tight tabular-nums">{todayTotal}</span>
              <span className="text-sm text-slate-300">kcal</span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value || today)}
              className="rounded-xl bg-white/10 px-2.5 py-1 text-xs text-white border border-white/15 focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDumbbellInput(String(profile.dumbbellWeightKg));
                  setShowDumbbellBox((v) => !v);
                  setShowWeightBox(false);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/20 px-2.5 py-1 text-xs font-medium tabular-nums"
              >
                <Dumbbell className="w-3.5 h-3.5 text-indigo-300" />
                {profile.dumbbellWeightKg}kg
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowWeightBox((v) => !v);
                  setShowDumbbellBox(false);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/20 px-2.5 py-1 text-xs font-medium"
              >
                <Scale className="w-3.5 h-3.5 text-emerald-400" />
                {todayWeight ? `${todayWeight.weightKg} kg` : '记体重'}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden flex">
            {todayTotal > 0 && (
              <>
                <div className="bg-orange-400 h-full transition-all" style={{ width: `${cardioPct}%` }} />
                <div className="bg-indigo-400 h-full transition-all" style={{ width: `${100 - cardioPct}%` }} />
              </>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-300 tabular-nums">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-orange-400" />
              有氧 {todayCardio} kcal
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-400" />
              力量 {todayStrength} kcal
            </span>
          </div>
        </div>

        {showWeightBox && (
          <div className="mt-3 pt-3 border-t border-white/10 flex items-center gap-2">
            <input
              type="number"
              step="0.1"
              inputMode="decimal"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder="体重 kg"
              className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSaveTodayWeight}
              className="rounded-xl bg-emerald-500 text-slate-950 font-semibold px-4 py-2 text-sm"
            >
              保存体重
            </button>
          </div>
        )}
        {showDumbbellBox && (
          <div className="mt-3 pt-3 border-t border-white/10 flex items-center gap-2">
            <input
              type="number"
              step="0.5"
              inputMode="decimal"
              value={dumbbellInput}
              onChange={(e) => setDumbbellInput(e.target.value)}
              placeholder="单只哑铃 kg"
              className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                const val = Number(dumbbellInput);
                if (!Number.isFinite(val) || val <= 0 || val > 100) return;
                await onUpdateProfile({ dumbbellWeightKg: Number(val.toFixed(1)) });
                setShowDumbbellBox(false);
                setStatusNote(`已更新单只哑铃重量为 ${val.toFixed(1)} kg`);
              }}
              className="rounded-xl bg-indigo-500 text-white font-semibold px-4 py-2 text-sm"
            >
              更新单只重量
            </button>
          </div>
        )}
      </section>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setMode('split')}
          className={`rounded-xl py-2 text-xs font-semibold transition-all ${
            mode === 'split' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
          }`}
        >
          三分化核实打卡
        </button>
        <button
          type="button"
          onClick={() => setMode('quick')}
          className={`rounded-xl py-2 text-xs font-semibold transition-all ${
            mode === 'quick' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
          }`}
        >
          实时录音 / 一句话快录
        </button>
      </div>

      {mode === 'split' ? (
        <SplitCheckinPanel
          plan={plan}
          profile={profile}
          customExercises={customExercises}
          onSavePlan={onSavePlan}
          onSaveCheckinWorkout={async (items, summaryText) => {
            const cardioKcal = items.filter((i) => i.type === 'cardio').reduce((s, i) => s + i.estimatedKcal, 0);
            const strengthKcal = items.filter((i) => i.type === 'strength').reduce((s, i) => s + i.estimatedKcal, 0);
            await onSaveWorkout({
              id: createId('wk'),
              date,
              timestamp: Date.now(),
              rawText: summaryText,
              items,
              cardioKcal,
              strengthKcal,
              totalKcal: cardioKcal + strengthKcal,
              source: 'manual',
            });
            setStatusNote(`已记录 ${summaryText} (+${cardioKcal + strengthKcal} kcal)`);
          }}
        />
      ) : (
        /* Quick Natural Language + Live Voice Input */
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
              <Mic className="w-4 h-4 text-indigo-600" />
              实时录音 / 一句话快录
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
              {profile.aiConfig.enabled && profile.aiConfig.apiKey ? 'AI 增强' : '本地秒算'}
            </span>
          </div>

          <button
            type="button"
            onClick={speech.toggle}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold transition-all ${
              speech.listening
                ? 'bg-rose-600 text-white shadow-sm animate-pulse'
                : 'bg-slate-900 text-white active:scale-[0.99]'
            }`}
          >
            {speech.listening ? (
              <>
                <MicOff className="w-4 h-4" />
                正在实时录音（点击停止）
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 text-orange-400" />
                点击实时录音说话（如“跑步5公里，卧推4组10个”）
              </>
            )}
          </button>

          {speech.interimText && (
            <p className="rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
              正在识别：{speech.interimText}
            </p>
          )}
          {speech.error && <p className="text-xs text-rose-600">{speech.error}</p>}

          <textarea
            rows={3}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="例如：跑步5公里，哑铃卧推4组10个，俯卧撑50个，跳绳消耗280大卡"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-400 focus:outline-none resize-none"
          />

        <div className="flex flex-wrap gap-1.5">
          {QUICK_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setRawText(ex);
                void handleParse(ex);
              }}
              className="text-[11px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 px-2.5 py-1 transition-colors"
            >
              {ex}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={parsing || !rawText.trim()}
            onClick={() => void handleParse()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold py-2.5 text-sm shadow-xs active:scale-[0.99] transition-all"
          >
            <Sparkles className="w-4 h-4" />
            {parsing ? 'AI 解析中...' : '智能拆解并算热量'}
          </button>
          <button
            type="button"
            onClick={handleAddEmptyItem}
            className="inline-flex items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 active:bg-slate-50"
          >
            <Plus className="w-4 h-4" />
            手添
          </button>
        </div>

        {statusNote && <p className="text-xs text-indigo-600 font-medium px-1">{statusNote}</p>}
      </section>
      )}

      {mode === 'split' && statusNote && (
        <p className="text-xs text-emerald-600 font-medium px-1">{statusNote}</p>
      )}

      {/* Editable Draft Cards */}
      {draftItems.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              待确认项目 ({draftItems.length} 项 · 预计 {draftTotal} kcal)
            </h3>
            <button
              type="button"
              onClick={() => setDraftItems([])}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              清空草稿
            </button>
          </div>

          {draftItems.map((item) => (
            <EditableItemCard
              key={item.id}
              item={item}
              profile={profile}
              onChange={(next) => setDraftItems((prev) => prev.map((d) => (d.id === item.id ? next : d)))}
              onDelete={() => setDraftItems((prev) => prev.filter((d) => d.id !== item.id))}
              onSaveCustom={handleSaveCustom}
            />
          ))}

          <button
            type="button"
            onClick={() => void handleConfirmSave()}
            className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 text-sm shadow-sm active:scale-[0.99] transition-all"
          >
            确认保存本次训练 (+{draftTotal} kcal)
          </button>
        </section>
      )}

      {/* Today's Timeline */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
          {date === today ? '今日已记录' : `${date} 已记录`} ({todayLogs.length})
        </h3>
        {todayLogs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 py-8 text-center text-xs text-slate-400">
            今天还没有训练记录，在上方输入一句开始吧
          </div>
        ) : (
          todayLogs.map((log) => (
            <div key={log.id} className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900 tabular-nums">
                    <Flame className="w-4 h-4 text-orange-500" />
                    {log.totalKcal} kcal
                  </span>
                  {log.source !== 'manual' && (
                    <span className="text-[10px] rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 font-medium">
                      {log.source === 'shortcut' ? '快捷指令' : '华为导入'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteWorkout(log.id)}
                  className="text-slate-300 hover:text-rose-500 p-1"
                  aria-label="删除记录"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {log.items.map((item) => (
                  <span
                    key={item.id}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-medium ${
                      item.type === 'cardio'
                        ? 'bg-orange-50 text-orange-800'
                        : 'bg-indigo-50 text-indigo-800'
                    }`}
                  >
                    <span>{item.name}</span>
                    <span className="opacity-75 tabular-nums">
                      {item.distanceKm
                        ? `${item.distanceKm}km`
                        : item.sets && item.reps
                          ? `${item.weightKg ? `${item.weightKg}kg ` : ''}${item.sets}×${item.reps}`
                          : item.totalReps
                            ? `${item.weightKg ? `${item.weightKg}kg ` : ''}${item.totalReps}个`
                            : `${item.estimatedKcal}kcal`}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
