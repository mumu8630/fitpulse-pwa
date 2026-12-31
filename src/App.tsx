import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomNav, type TabId } from './components/BottomNav';
import { SyncToast } from './components/SyncToast';
import { WeightMilestoneModal, type WeightMilestoneInfo } from './components/WeightMilestoneModal';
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
  renameWorkoutItems,
  saveCustomExercise,
  savePlan,
  saveWorkout,
  todayDateStr,
  updateProfile,
  upsertWeight,
} from './db/database';
import type { CustomExercise, DietCloudPayload, UserProfile, WeightLog, WorkoutLog, WorkoutPlan } from './db/types';
import { loadCachedDietData, loadCloudSyncConfig, pullDietCloudData, pushCloudBackup } from './engine/cloudSync';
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
  const [dietData, setDietData] = useState<DietCloudPayload>(() => loadCachedDietData());
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [weightMilestone, setWeightMilestone] = useState<WeightMilestoneInfo | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [tab]);
  const [ready, setReady] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const autoSyncTimerRef = useRef<number | null>(null);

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
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, []);

  const scheduleAutoCloudSync = useCallback(() => {
    const cfg = loadCloudSyncConfig();
    if (!cfg.autoSync || cfg.syncKey.trim().length < 4) return;
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      const latest = loadCloudSyncConfig();
      if (latest.autoSync && latest.syncKey.trim().length >= 4) {
        void pushCloudBackup(latest.syncKey);
      }
    }, 2000);
  }, []);

  const checkWeightMilestone = useCallback((prevWeights: WeightLog[], newWeightKg: number) => {
    if (prevWeights.length === 0) return;
    const sorted = [...prevWeights].sort((a, b) => a.date.localeCompare(b.date));
    const startKg = sorted[0].weightKg;
    const prevMinKg = Math.min(...sorted.map((w) => w.weightKg));
    const prevLostJin = Math.floor(Math.max(0, startKg - prevMinKg) * 2 + 1e-6);
    const newLostJin = Math.floor(Math.max(0, startKg - newWeightKg) * 2 + 1e-6);
    if (newLostJin >= 1 && newLostJin > prevLostJin) {
      setWeightMilestone({
        lostJin: newLostJin,
        exactLostJin: Number(((startKg - newWeightKg) * 2).toFixed(1)),
        startKg,
        currentKg: Number(newWeightKg.toFixed(1)),
      });
    }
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

  const refreshDiet = useCallback(async (notify = false) => {
    const cfg = loadCloudSyncConfig();
    if (cfg.syncKey.trim().length < 4) return;
    const res = await pullDietCloudData(cfg.syncKey);
    if (res.ok && res.data) {
      setDietData(res.data);
      if (notify) showToast(res.message);
    } else if (notify) {
      showToast(res.message);
    }
  }, [showToast]);

  useEffect(() => {
    void (async () => {
      const p = await refreshAll();
      setReady(true);
      await handleHashSync(p);
      await refreshDiet(false);
    })();
  }, [refreshAll, handleHashSync, refreshDiet]);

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
    scheduleAutoCloudSync();
  };

  const handleDeleteWorkout = async (id: string) => {
    await deleteWorkout(id);
    await refreshAll();
    showToast('已删除训练记录');
    scheduleAutoCloudSync();
  };

  const handleRenameWorkoutItem = async (params: {
    workoutId: string;
    itemId: string;
    oldName: string;
    newName: string;
    applyToAll: boolean;
  }) => {
    const count = await renameWorkoutItems(params);
    if (count > 0) {
      await refreshAll();
      showToast(
        params.applyToAll && count > 1
          ? `已批量将 ${count} 条「${params.oldName}」改为「${params.newName.trim()}」`
          : `已改为「${params.newName.trim()}」`,
      );
      scheduleAutoCloudSync();
    }
  };

  const handleSaveWeight = async (weight: WeightLog) => {
    checkWeightMilestone(weights, weight.weightKg);
    await upsertWeight(weight);
    await refreshAll();
    showToast(
      weight.bodyFatPct !== undefined
        ? `已保存（${weight.weightKg} kg · 体脂 ${weight.bodyFatPct}%）`
        : `体重已保存（${weight.weightKg} kg）`,
    );
    scheduleAutoCloudSync();
  };

  const handleDeleteWeight = async (date: string) => {
    await deleteWeight(date);
    await refreshAll();
    showToast('已删除体重记录');
    scheduleAutoCloudSync();
  };

  const handleSaveCustomExercise = async (ex: CustomExercise) => {
    await saveCustomExercise(ex);
    await refreshAll();
    showToast(`已保存动作：${ex.name}`);
    scheduleAutoCloudSync();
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
      checkWeightMilestone(weights, patch.weightKg);
      await upsertWeight({
        date: todayDateStr(),
        weightKg: Number(patch.weightKg.toFixed(1)),
        source: 'manual',
        updatedAt: Date.now(),
      });
    }
    await refreshAll();
    showToast(toastMsg || '设置已保存');
    scheduleAutoCloudSync();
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
  let recentSpanDays = 14;
  if (recentWorkouts14.length > 0) {
    const earliestDate14 = recentWorkouts14.map((w) => w.date).sort()[0];
    const [ey, em, ed] = earliestDate14.split('-').map(Number);
    const [ty, tm, td] = today.split('-').map(Number);
    const diffDays =
      Math.round(
        (Date.UTC(ty, tm - 1, td) - Date.UTC(ey, em - 1, ed)) / 86400000,
      ) + 1;
    recentSpanDays = Math.min(14, Math.max(1, diffDays));
  }
  const recentAvgBurnKcal =
    recentWorkouts14.length > 0
      ? Math.round(recentWorkouts14.reduce((sum, w) => sum + w.totalKcal, 0) / recentSpanDays)
      : 0;

  const sortedWeightsAsc = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const latestWeightDate =
    sortedWeightsAsc.length > 0 ? sortedWeightsAsc[sortedWeightsAsc.length - 1].date : undefined;
  const anchorDateForBurn = latestWeightDate || today;
  const burnSinceWeightKcal = workouts
    .filter((w) => w.date >= anchorDateForBurn && w.date <= today && w.totalKcal > 0)
    .reduce((sum, w) => sum + w.totalKcal, 0);
  const cumulativeLostJin =
    sortedWeightsAsc.length >= 2
      ? Math.max(
          0,
          Number(
            (
              (sortedWeightsAsc[0].weightKg -
                sortedWeightsAsc[sortedWeightsAsc.length - 1].weightKg) *
              2
            ).toFixed(1),
          ),
        )
      : 0;

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-slate-50 text-slate-900">
      <SyncToast message={syncMessage} onDismiss={() => setSyncMessage(null)} />

      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]"
      >
        <main className="max-w-lg mx-auto px-4 pt-3 pb-6 safe-top">
          {!ready ? (
          <div className="py-20 text-center text-sm text-slate-400">正在加载本地训练数据...</div>
        ) : (
          <>
            <div className={tab === 'log' ? '' : 'hidden'}>
              <LogPage
                profile={profile}
                plan={plan}
                workouts={workouts}
                weights={weights}
                customExercises={customExercises}
                dietDays={dietData.days}
                onRefreshDiet={() => refreshDiet(true)}
                onSaveWorkout={handleSaveWorkout}
                onDeleteWorkout={handleDeleteWorkout}
                onSaveWeight={handleSaveWeight}
                onSaveCustomExercise={handleSaveCustomExercise}
                onUpdateProfile={handleUpdateProfile}
                onSavePlan={async (nextPlan) => {
                  await savePlan(nextPlan);
                  await refreshAll();
                  showToast('三分化计划已保存');
                  scheduleAutoCloudSync();
                }}
              />
            </div>
            {tab === 'trends' && (
              <TrendsPage
                profile={profile}
                plan={plan}
                workouts={workouts}
                weights={weights}
                onSavePlan={async (nextPlan) => {
                  await savePlan(nextPlan);
                  await refreshAll();
                  showToast('请假备注已保存');
                  scheduleAutoCloudSync();
                }}
              />
            )}
            {tab === 'history' && (
              <HistoryPage
                workouts={workouts}
                weights={weights}
                onDeleteWorkout={handleDeleteWorkout}
                onDeleteWeight={handleDeleteWeight}
                onRenameWorkoutItem={handleRenameWorkoutItem}
              />
            )}
            {tab === 'settings' && (
              <SettingsPage
                profile={profile}
                weights={weights}
                todayDayType={todayDayType}
                recentAvgBurnKcal={recentAvgBurnKcal}
                recentActiveDays={recentActiveDays}
                recentSpanDays={recentSpanDays}
                anchorWeightDate={latestWeightDate}
                burnSinceWeightKcal={burnSinceWeightKcal}
                cumulativeLostJin={cumulativeLostJin}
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
      </div>

      <BottomNav active={tab} onChange={setTab} />
      <WeightMilestoneModal
        milestone={weightMilestone}
        onClose={() => setWeightMilestone(null)}
      />
    </div>
  );
}

export default App;
