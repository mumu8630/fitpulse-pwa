import { useCallback, useEffect, useState } from 'react';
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
  updateProfile,
  upsertWeight,
} from './db/database';
import type { CustomExercise, UserProfile, WeightLog, WorkoutLog, WorkoutPlan } from './db/types';
import { parseSyncHash } from './engine/huaweiSync';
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
  };

  const handleDeleteWorkout = async (id: string) => {
    await deleteWorkout(id);
    await refreshAll();
  };

  const handleSaveWeight = async (weight: WeightLog) => {
    await upsertWeight(weight);
    await refreshAll();
  };

  const handleDeleteWeight = async (date: string) => {
    await deleteWeight(date);
    await refreshAll();
  };

  const handleSaveCustomExercise = async (ex: CustomExercise) => {
    await saveCustomExercise(ex);
    await refreshAll();
  };

  const handleUpdateProfile = async (patch: Partial<UserProfile>) => {
    await updateProfile(patch);
    await refreshAll();
  };

  const handleBatchImport = async (newWeights: WeightLog[], newWorkouts: WorkoutLog[]) => {
    for (const wt of newWeights) await upsertWeight(wt);
    for (const wk of newWorkouts) await saveWorkout(wk);
    await refreshAll();
  };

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
                onUpdateProfile={handleUpdateProfile}
                onBatchImport={handleBatchImport}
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
