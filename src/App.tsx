import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomNav, type TabId } from './components/BottomNav';
import { SyncToast } from './components/SyncToast';
import {
  DEFAULT_PROFILE,
  DEFAULT_SPLIT_PLAN,
  deleteWeight,
  deleteWorkout,
  getAllWeights,
  getAllWorkouts,
  getCustomExercises,
  getOrInitPlan,
  getOrInitProfile,
  saveCustomExercise,
  savePlan,
  saveWorkout,
  todayDateStr,
  updateProfile,
  upsertWeight,
} from './db/database';
import type { CustomExercise, UserProfile, WeightLog, WorkoutLog, WorkoutPlan } from './db/types';
import { parseSyncHash } from './engine/huaweiSync';
import { resolveScheduleForDate } from './engine/planParser';
import { HistoryPage } from './pages/HistoryPage';
import { LogPage } from './pages/LogPage';
import { SettingsPage } from './pages/SettingsPage';
import { TrendsPage } from './pages/TrendsPage';

export function App() {
  const [tab, setTab] = useState<TabId>('log');
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [workouts, setWorkouts] = useState<WorkoutLog[]>([]);
  const [weights, setWeights] = useState<WeightLog[]>([]);
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  const [plan, setPlan] = useState<WorkoutPlan>(DEFAULT_SPLIT_PLAN);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setSyncMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setSyncMessage(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshAll = useCallback(async () => {
    const [p, w, wt, ce, pl] = await Promise.all([
      getOrInitProfile(),
      getAllWorkouts(),
      getAllWeights(),
      getCustomExercises(),
      getOrInitPlan(),
    ]);
    setProfile(p);
    setWorkouts(w);
    setWeights(wt);
    setCustomExercises(ce);
    setPlan(pl);
    return p;
  }, []);

  const handleHashSync = useCallback(
    async (activeProfile: UserProfile) => {
      if (!window.location.hash.startsWith('#sync')) return;
      const result = parseSyncHash(window.location.hash, activeProfile);
      // Clear hash right away so refresh doesn't re-import
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (!result) return;

      for (const wt of result.weights) {
        await upsertWeight(wt);
      }
      for (const wk of result.workouts) {
        await saveWorkout(wk);
      }
      await refreshAll();
      setSyncMessage(result.summaryText);
    },
    [refreshAll],
  );

  useEffect(() => {
    void (async () => {
      const p = await refreshAll();
      setReady(true);
      await handleHashSync(p);
    })();
  }, [refreshAll, handleHashSync]);

  useEffect(() => {
    const onHash = () => {
      void handleHashSync(profile);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [handleHashSync, profile]);

  const handleSaveWorkout = async (log: WorkoutLog) => {
    await saveWorkout(log);
    await refreshAll();
    showToast(`训练已保存（${log.totalKcal} kcal）`);
  };

  const handleDeleteWorkout = async (id: string) => {
    await deleteWorkout(id);
    await refreshAll();
    showToast('已删除训练记录');
  };

  const handleSaveWeight = async (weight: WeightLog) => {
    await upsertWeight(weight);
    await refreshAll();
    showToast(`体重已保存（${weight.weightKg} kg）`);
  };

  const handleDeleteWeight = async (date: string) => {
    await deleteWeight(date);
    await refreshAll();
    showToast('已删除体重记录');
  };

  const handleSaveCustomExercise = async (ex: CustomExercise) => {
    await saveCustomExercise(ex);
    await refreshAll();
    showToast(`已保存动作：${ex.name}`);
  };

  const handleUpdateProfile = async (patch: Partial<UserProfile>, toastMsg?: string) => {
    await updateProfile(patch);
    if (
      typeof patch.weightKg === 'number' &&
      Number.isFinite(patch.weightKg) &&
      patch.weightKg >= 25 &&
      patch.weightKg <= 250 &&
      (patch.weightKg !== profile.weightKg || weights.length === 0)
    ) {
      await upsertWeight({
        date: todayDateStr(),
        weightKg: Number(patch.weightKg.toFixed(1)),
        source: 'manual',
        updatedAt: Date.now(),
      });
    }
    await refreshAll();
    showToast(toastMsg || '设置已保存');
  };

  const today = todayDateStr();
  const todayHasWorkout = workouts.some((w) => w.date === today && w.totalKcal > 0);
  const todaySchedule = resolveScheduleForDate(today, plan);
  const todayDayType: 'train' | 'rest' =
    !todayHasWorkout && todaySchedule.status === 'rest' ? 'rest' : 'train';

  const d14 = new Date();
  d14.setDate(d14.getDate() - 13);
  const start14 = `${d14.getFullYear()}-${String(d14.getMonth() + 1).padStart(2, '0')}-${String(d14.getDate()).padStart(2, '0')}`;
  const recentWorkouts14 = workouts.filter((w) => w.date >= start14 && w.date <= today && w.totalKcal > 0);
  const recentActiveDays = new Set(recentWorkouts14.map((w) => w.date)).size;
  const recentAvgBurnKcal = Math.round(
    recentWorkouts14.reduce((sum, w) => sum + w.totalKcal, 0) / 14,
  );

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <SyncToast message={syncMessage} onDismiss={() => setSyncMessage(null)} />

      <main className="max-w-lg mx-auto px-4 pt-3 pb-24 safe-top">
        {!ready ? (
          <div className="py-20 text-center text-sm text-slate-400">正在加载本地训练数据...</div>
        ) : (
          <>
            {tab === 'log' && (
              <LogPage
                profile={profile}
                plan={plan}
                workouts={workouts}
                weights={weights}
                customExercises={customExercises}
                onSaveWorkout={handleSaveWorkout}
                onDeleteWorkout={handleDeleteWorkout}
                onSaveWeight={handleSaveWeight}
                onSaveCustomExercise={handleSaveCustomExercise}
                onUpdateProfile={handleUpdateProfile}
                onSavePlan={async (nextPlan) => {
                  await savePlan(nextPlan);
                  await refreshAll();
                  showToast('三分化计划已保存');
                }}
              />
            )}
            {tab === 'trends' && <TrendsPage profile={profile} workouts={workouts} weights={weights} />}
            {tab === 'history' && (
              <HistoryPage
                workouts={workouts}
                weights={weights}
                onDeleteWorkout={handleDeleteWorkout}
                onDeleteWeight={handleDeleteWeight}
              />
            )}
            {tab === 'settings' && (
              <SettingsPage
                profile={profile}
                todayDayType={todayDayType}
                recentAvgBurnKcal={recentAvgBurnKcal}
                recentActiveDays={recentActiveDays}
                onUpdateProfile={handleUpdateProfile}
                onNotify={showToast}
                onRefreshAll={async () => {
                  await refreshAll();
                }}
              />
            )}
          </>
        )}
      </main>

      <BottomNav active={tab} onChange={setTab} />
    </div>
  );
}

export default App;
