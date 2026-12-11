import { Flame, Mic, MicOff, Plus, RefreshCw, Sparkles, Trash2, Utensils, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CalorieHeroCard } from '../components/CalorieHeroCard';
import { EditableItemCard } from '../components/EditableItemCard';
import { SplitCheckinPanel } from '../components/SplitCheckinPanel';
import { createId, todayDateStr } from '../db/database';
import type { CustomExercise, DietDayLog, UserProfile, WeightLog, WorkoutItem, WorkoutLog, WorkoutPlan } from '../db/types';
import { parseWorkoutWithAi } from '../engine/aiParser';
import { calculateItemCalories } from '../engine/calorieCalc';
import { buildFoodJumpUrl } from '../engine/cloudSync';
import { defaultDefForMuscleGroup } from '../engine/exercises';
import { parseWorkoutText } from '../engine/nlParser';
import { useSpeechInput } from '../hooks/useSpeechInput';

interface LogPageProps {
  profile: UserProfile;
  plan: WorkoutPlan;
  workouts: WorkoutLog[];
  weights: WeightLog[];
  customExercises: CustomExercise[];
  dietDays?: Record<string, DietDayLog>;
  onRefreshDiet?: () => Promise<void> | void;
  onSaveWorkout: (log: WorkoutLog) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onSaveWeight: (weight: WeightLog) => Promise<void>;
  onSaveCustomExercise: (ex: CustomExercise) => Promise<void>;
  onUpdateProfile: (patch: Partial<UserProfile>, toastMsg?: string) => Promise<void>;
  onSavePlan: (plan: WorkoutPlan) => Promise<void>;
}

const QUICK_EXAMPLES: string[] = [];

export function LogPage({
  profile,
  plan,
  workouts,
  weights,
  customExercises,
  dietDays = {},
  onRefreshDiet,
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
  const [editingSplitCheckin, setEditingSplitCheckin] = useState(false);
  const [rawText, setRawText] = useState('');
  const [draftItems, setDraftItems] = useState<WorkoutItem[]>([]);
  const [parsing, setParsing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const todayWeight = weights.find((w) => w.date === today);

  const speech = useSpeechInput((finalChunk) => {
    setRawText((prev) => (prev.trim() ? `${prev.trim()}，${finalChunk}` : finalChunk));
  }, profile.sttConfig);

  const [voiceHoldMode, setVoiceHoldMode] = useState<'idle' | 'holding' | 'locked'>('idle');
  const voicePressStartRef = useRef<number>(0);
  const voiceStartedOnPressRef = useRef<boolean>(false);

  useEffect(() => {
    if (!speech.listening && voiceHoldMode !== 'idle') {
      setVoiceHoldMode('idle');
      voiceStartedOnPressRef.current = false;
    }
  }, [speech.listening, voiceHoldMode]);

  const todayLogs = workouts.filter((w) => w.date === date);
  const todaySplitLog = todayLogs.find((w) => Boolean(w.planDayId));
  const todayCardio = todayLogs.reduce((s, w) => s + w.cardioKcal, 0);
  const todayStrength = todayLogs.reduce((s, w) => s + w.strengthKcal, 0);
  const todayTotal = todayCardio + todayStrength;

  const [y, m, d] = date.split('-').map(Number);
  const prevDt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - 1));
  const yesterdayDate = `${prevDt.getUTCFullYear()}-${String(prevDt.getUTCMonth() + 1).padStart(2, '0')}-${String(prevDt.getUTCDate()).padStart(2, '0')}`;
  const yesterdayTotal = workouts
    .filter((w) => w.date === yesterdayDate)
    .reduce((s, w) => s + w.totalKcal, 0);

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

  const draftTotal = draftItems.reduce((s, i) => s + i.estimatedKcal, 0);

  return (
    <div className="space-y-4">
      <CalorieHeroCard
        date={date}
        today={today}
        profile={profile}
        todayWeight={todayWeight}
        todaySplitLog={todaySplitLog}
        editingSplitCheckin={editingSplitCheckin}
        todayCardio={todayCardio}
        todayStrength={todayStrength}
        todayTotal={todayTotal}
        dailyGoal={profile.dailyKcalGoal}
        yesterdayTotal={yesterdayTotal}
        onDateChange={(nextDate) => {
          setDate(nextDate);
          setEditingSplitCheckin(false);
        }}
        onToggleEditSplit={() => {
          setMode('split');
          setEditingSplitCheckin((v) => !v);
        }}
        onSaveWeight={onSaveWeight}
        onUpdateDumbbell={async (w) => {
          await onUpdateProfile({ dumbbellWeightKg: w }, `单只哑铃重量已更新为 ${w} kg`);
          setStatusNote(`已更新单只哑铃重量为 ${w} kg`);
        }}
      />

      {/* 轻食厨房饮食联动条（含今日真实热量缺口 + 一键隐式跳转 food.zovoel.me） */}
      {(() => {
        const dayDiet = dietDays[date];
        const hasDiet = Boolean(dayDiet && dayDiet.entries && dayDiet.entries.length > 0);
        const jumpUrl = buildFoodJumpUrl(date);
        // 计算今日预计总消耗（基础代谢 * 日常系数 + 今日训练消耗）与真实热量缺口
        const w = profile.weightKg || 70;
        const h = profile.heightCm || 175;
        const age = profile.age || 28;
        const bmr = profile.sex === 'female' ? 10 * w + 6.25 * h - 5 * age - 161 : 10 * w + 6.25 * h - 5 * age + 5;
        const actFactor = profile.activityLevel === 'moderate' ? 1.45 : profile.activityLevel === 'light' ? 1.35 : 1.25;
        const estDailyBurn = Math.round(bmr * actFactor + todayTotal);
        const realDeficit = hasDiet ? Math.round(estDailyBurn - dayDiet.totalKcal) : 0;

        return (
          <section className="rounded-2xl bg-emerald-50/75 border border-emerald-200/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <a href={jumpUrl} className="min-w-0 flex-1 block">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 flex-wrap">
                <Utensils className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  {hasDiet
                    ? `今日摄入 ${Math.round(dayDiet.totalKcal)} kcal · ${realDeficit >= 0 ? `真实缺口 ${realDeficit}` : `热量盈余 +${Math.abs(realDeficit)}`} kcal`
                    : '轻食厨房 · 去记录今日饮食 / 按预算排下周菜谱'}
                </span>
              </div>
              <div className="text-[11px] text-emerald-700/90 mt-0.5 truncate">
                {hasDiet
                  ? `蛋白 ${Math.round(dayDiet.totalProtein)}g · 碳水 ${Math.round(dayDiet.totalCarbs)}g · 脂肪 ${Math.round(dayDiet.totalFat)}g · 点击进 food.zovoel.me →`
                  : '同一 4 位口令无痛同步 · 点击直达 food.zovoel.me →'}
              </div>
            </a>
            {onRefreshDiet && (
              <button
                type="button"
                onClick={() => void onRefreshDiet()}
                className="shrink-0 p-1.5 rounded-xl bg-white/80 text-emerald-700 hover:bg-white border border-emerald-200/70"
                title="刷新轻食厨房饮食记录"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
          </section>
        );
      })()}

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
          date={date}
          plan={plan}
          profile={profile}
          workouts={workouts}
          customExercises={customExercises}
          todaySplitLog={todaySplitLog}
          editingCheckin={editingSplitCheckin}
          onEditingChange={setEditingSplitCheckin}
          onSavePlan={onSavePlan}
          onSaveCheckinWorkout={async (items, summaryText, meta) => {
            const cardioKcal = items.filter((i) => i.type === 'cardio').reduce((s, i) => s + i.estimatedKcal, 0);
            const strengthKcal = items.filter((i) => i.type === 'strength').reduce((s, i) => s + i.estimatedKcal, 0);
            await onSaveWorkout({
              id: meta.existingId ?? createId('wk'),
              date,
              timestamp: Date.now(),
              rawText: summaryText,
              items,
              cardioKcal,
              strengthKcal,
              totalKcal: cardioKcal + strengthKcal,
              source: 'manual',
              planDayId: meta.planDayId,
              planDayName: meta.planDayName,
              missedSets: meta.missedSets,
              durationMin: meta.durationMin,
            });
            setStatusNote(null);
          }}
        />
      ) : (
        /* Quick Natural Language + Live Voice Input */
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
              <Mic className="w-4 h-4 text-indigo-600" />
              快录
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
              {speech.mode === 'cloud' ? '云语音 · ' : ''}
              {profile.aiConfig.enabled && profile.aiConfig.apiKey ? 'AI' : '本地'}
            </span>
          </div>

          <div className="relative">
            <textarea
              rows={3}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="例如：跑步5公里，俯卧撑50个"
              className={`w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-400 focus:outline-none resize-none ${
                rawText.length > 0 ? 'pb-9' : ''
              }`}
            />
            {rawText.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  setDraftItems([]);
                  setStatusNote(null);
                }}
                className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-slate-200/90 hover:bg-slate-300 text-slate-600 px-2.5 py-1 text-[11px] font-medium transition-colors"
              >
                <X className="w-3 h-3" />
                清空
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={speech.transcribing}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              if (speech.transcribing) return;
              if (speech.listening) {
                speech.stop();
                voiceStartedOnPressRef.current = false;
                setVoiceHoldMode('idle');
                return;
              }
              voicePressStartRef.current = Date.now();
              voiceStartedOnPressRef.current = true;
              setVoiceHoldMode('holding');
              speech.start();
            }}
            onPointerUp={() => {
              if (!voiceStartedOnPressRef.current) return;
              voiceStartedOnPressRef.current = false;
              const elapsed = Date.now() - voicePressStartRef.current;
              if (elapsed >= 260) {
                speech.stop();
                setVoiceHoldMode('idle');
              } else {
                setVoiceHoldMode('locked');
              }
            }}
            onPointerCancel={() => {
              if (!voiceStartedOnPressRef.current) return;
              voiceStartedOnPressRef.current = false;
              const elapsed = Date.now() - voicePressStartRef.current;
              if (elapsed >= 260) {
                speech.stop();
                setVoiceHoldMode('idle');
              }
            }}
            style={{
              WebkitTouchCallout: 'none',
              WebkitUserSelect: 'none',
              userSelect: 'none',
            }}
            className={`w-full select-none touch-none inline-flex items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold transition-all ${
              speech.transcribing
                ? 'bg-indigo-600 text-white opacity-90'
                : speech.listening
                  ? 'bg-rose-600 text-white shadow-sm animate-pulse'
                  : 'bg-slate-900 text-white active:scale-[0.98]'
            }`}
          >
            {speech.transcribing ? (
              <>
                <Sparkles className="w-4 h-4 animate-spin" />
                正在转文字...
              </>
            ) : speech.listening ? (
              <>
                <MicOff className="w-4 h-4" />
                {voiceHoldMode === 'holding' ? '松开结束录音' : '录音中 · 点此停止'}
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 text-orange-400" />
                按住说话（松开结束）
              </>
            )}
          </button>

          {speech.interimText && (
            <p className="rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
              {speech.interimText}
            </p>
          )}
          {speech.error && <p className="text-xs text-rose-600">{speech.error}</p>}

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
                  {typeof log.durationMin === 'number' && log.durationMin > 0 && (
                    <span className="text-[11px] rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 font-medium tabular-nums">
                      ⏱ {log.durationMin}分钟
                    </span>
                  )}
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
