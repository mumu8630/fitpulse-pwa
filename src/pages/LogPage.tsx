import { Flame, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CalorieHeroCard } from '../components/CalorieHeroCard';
import { CardioBubbleLogger } from '../components/CardioBubbleLogger';
import { SplitCheckinPanel } from '../components/SplitCheckinPanel';
import { createId, todayDateStr } from '../db/database';
import type { CustomExercise, DietDayLog, UserProfile, WeightLog, WorkoutLog, WorkoutPlan } from '../db/types';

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

export function LogPage({
  profile,
  plan,
  workouts,
  weights,
  customExercises,
  onSaveWorkout,
  onDeleteWorkout,
  onSaveWeight,
  onSavePlan,
}: LogPageProps) {
  const today = todayDateStr();
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<'split' | 'cardio'>('split');
  const [editingSplitCheckin, setEditingSplitCheckin] = useState(false);

  const todayWeight = weights.find((w) => w.date === today);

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
      />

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
          onClick={() => setMode('cardio')}
          className={`rounded-xl py-2 text-xs font-semibold transition-all ${
            mode === 'cardio' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
          }`}
        >
          🫧 有氧记录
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
          }}
        />
      ) : (
        <CardioBubbleLogger
          profile={profile}
          onSaveCardio={async (item, summaryText, durationMin) => {
            await onSaveWorkout({
              id: createId('wk'),
              date,
              timestamp: Date.now(),
              rawText: summaryText,
              items: [item],
              cardioKcal: item.estimatedKcal,
              strengthKcal: 0,
              totalKcal: item.estimatedKcal,
              durationMin,
              source: 'manual',
            });
          }}
        />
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
                      {item.type === 'cardio'
                        ? [
                            item.distanceKm ? `${item.distanceKm}km` : null,
                            item.durationMin ? `${item.durationMin}分` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || `${item.estimatedKcal}kcal`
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
