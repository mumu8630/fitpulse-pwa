import Dexie, { type Table } from 'dexie';
import { findExerciseByText } from '../engine/exercises';
import type {
  CustomExercise,
  CustomRingtone,
  UserProfile,
  WeightLog,
  WorkoutItem,
  WorkoutLog,
  WorkoutPlan,
  SplitPlanPreset,
} from './types';

export class FitPulseDB extends Dexie {
  workouts!: Table<WorkoutLog, string>;
  weights!: Table<WeightLog, string>;
  profile!: Table<UserProfile, string>;
  customExercises!: Table<CustomExercise, string>;
  plans!: Table<WorkoutPlan, string>;
  ringtones!: Table<CustomRingtone, string>;

  constructor() {
    super('fitpulse_db');
    this.version(1).stores({
      workouts: 'id, date, timestamp, source',
      weights: 'date, updatedAt, source',
      profile: 'id',
      customExercises: 'id, name',
    });
    this.version(2).stores({
      workouts: 'id, date, timestamp, source',
      weights: 'date, updatedAt, source',
      profile: 'id',
      customExercises: 'id, name',
      plans: 'id',
    });
    this.version(3).stores({
      workouts: 'id, date, timestamp, source',
      weights: 'date, updatedAt, source',
      profile: 'id',
      customExercises: 'id, name',
      plans: 'id',
      ringtones: 'id',
    });
  }
}

export const db = new FitPulseDB();

export const DEFAULT_PROFILE: UserProfile = {
  id: 'default',
  weightKg: 70,
  dumbbellWeightKg: 10,
  heightCm: 175,
  age: 28,
  sex: 'male',
  fitnessGoal: 'maintain',
  activityLevel: 'light',
  dailyKcalGoal: 350,
  weeklyKcalGoal: 2200,
  weeklyDaysGoal: 4,
  aiConfig: {
    enabled: false,
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
  },
  sttConfig: {
    enabled: false,
    baseUrl: 'https://api.siliconflow.cn/v1',
    apiKey: '',
    model: 'FunAudioLLM/SenseVoiceSmall',
  },
};

export const DEFAULT_SPLIT_PLAN: WorkoutPlan = {
  id: 'default_split',
  name: '我的三分化计划',
  days: [
    {
      id: 'day_1',
      name: 'Day1 胸+三头',
      exercises: [
        { id: 'p1', exerciseId: 'reverse_fly', name: '反握飞鸟', muscleGroup: '胸', targetSets: 5, targetReps: 15, useDumbbell: 'pair' },
        { id: 'p2', exerciseId: 'close_shoulder_press', name: '窄距推肩', muscleGroup: '肩', targetSets: 4, targetReps: 15, useDumbbell: 'pair' },
        { id: 'p3', exerciseId: 'bent_over_upright_row', name: '俯身提拉', muscleGroup: '肩', targetSets: 4, targetReps: 15, useDumbbell: 'pair' },
        { id: 'p4', exerciseId: 'sicilian_crunch', name: '西西里卷腹', muscleGroup: '核心', targetSets: 4, targetReps: 15 },
        { id: 'p5', exerciseId: 'bicycle_crunch', name: '仰卧蹬车', muscleGroup: '核心', targetSets: 4, targetReps: 20 },
        { id: 'p6', exerciseId: 'plank_side_knee', name: '俯身侧提膝', muscleGroup: '核心', targetSets: 4, targetReps: 20 },
      ],
    },
    {
      id: 'day_2',
      name: 'Day2 背+二头',
      exercises: [
        { id: 'p7', exerciseId: 'dumbbell_row', name: '单臂划船', muscleGroup: '背', targetSets: 8, targetReps: 15, useDumbbell: 'single' },
        { id: 'p8', exerciseId: 'overhand_curl', name: '正手弯举', muscleGroup: '手臂', targetSets: 5, targetReps: 15, useDumbbell: 'pair' },
      ],
    },
    {
      id: 'day_3',
      name: 'Day3 腿+肩',
      exercises: [
        { id: 'p9', exerciseId: 'flat_chest_press', name: '平板推胸', muscleGroup: '胸', targetSets: 8, targetReps: 15, useDumbbell: 'pair' },
        { id: 'p10', exerciseId: 'bench_dip', name: '板凳臂屈伸', muscleGroup: '手臂', targetSets: 5, targetReps: 15 },
      ],
    },
  ],
  schedule: {
    startDate: todayDateStr(),
    trainDays: 3,
    restDays: 1,
  },
  updatedAt: Date.now(),
};

function normalizePostponedDates(dates?: unknown): string[] | undefined {
  if (!Array.isArray(dates)) return undefined;
  const cleaned = Array.from(
    new Set(dates.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))),
  ).sort();
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizePostponedReasons(reasons?: unknown): Record<string, string> | undefined {
  if (!reasons || typeof reasons !== 'object') return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(reasons as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string' && v.trim()) {
      out[k] = v.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeSchedule(s?: WorkoutPlan['schedule']): {
  startDate: string;
  trainDays: number;
  restDays: number;
  postponedDates?: string[];
  postponedReasons?: Record<string, string>;
} {
  if (!s) return { startDate: todayDateStr(), trainDays: 3, restDays: 1 };
  const postponedDates = normalizePostponedDates(s.postponedDates);
  const postponedReasons = normalizePostponedReasons(s.postponedReasons);
  if (typeof s.trainDays === 'number' && typeof s.restDays === 'number') {
    return {
      startDate: s.startDate || todayDateStr(),
      trainDays: Math.max(1, Math.min(7, s.trainDays)),
      restDays: Math.max(0, Math.min(4, s.restDays)),
      ...(postponedDates ? { postponedDates } : {}),
      ...(postponedReasons ? { postponedReasons } : {}),
    };
  }
  const map: Record<string, { trainDays: number; restDays: number }> = {
    '3on1off': { trainDays: 3, restDays: 1 },
    '3on0off': { trainDays: 3, restDays: 0 },
    '3on2off': { trainDays: 3, restDays: 2 },
    '2on1off': { trainDays: 2, restDays: 1 },
  };
  const mapped = (s.rule && map[s.rule]) || { trainDays: 3, restDays: 1 };
  return {
    startDate: s.startDate || todayDateStr(),
    ...mapped,
    ...(postponedDates ? { postponedDates } : {}),
    ...(postponedReasons ? { postponedReasons } : {}),
  };
}

function normalizePlanPresets(plan: WorkoutPlan): WorkoutPlan {
  const validPresets: SplitPlanPreset[] = Array.isArray(plan.presets)
    ? plan.presets.filter(
        (p): p is SplitPlanPreset =>
          Boolean(p) &&
          typeof p.id === 'string' &&
          p.id.trim().length > 0 &&
          Array.isArray(p.days) &&
          p.days.length > 0,
      )
    : [];

  if (validPresets.length === 0) {
    const defaultPreset: SplitPlanPreset = {
      id: 'preset_1',
      name: '方案一',
      days: structuredClone(plan.days),
      updatedAt: plan.updatedAt || Date.now(),
    };
    return {
      ...plan,
      activePresetId: defaultPreset.id,
      presets: [defaultPreset],
    };
  }

  const active =
    validPresets.find((p) => p.id === plan.activePresetId) ?? validPresets[0];
  return {
    ...plan,
    days: active.days,
    activePresetId: active.id,
    presets: validPresets,
  };
}

export async function getOrInitPlan(): Promise<WorkoutPlan> {
  const existing = await db.plans.get('default_split');
  if (
    existing &&
    Array.isArray(existing.days) &&
    existing.days.length > 0 &&
    existing.name !== '居家哑铃三分化示例（可随时替换导入）'
  ) {
    const normalizedSchedule = normalizeSchedule(existing.schedule);
    const withPresets = normalizePlanPresets({
      ...existing,
      schedule: normalizedSchedule,
    });
    if (
      !existing.schedule ||
      typeof existing.schedule.trainDays !== 'number' ||
      typeof existing.schedule.restDays !== 'number' ||
      !existing.presets ||
      existing.presets.length === 0
    ) {
      await db.plans.put(withPresets);
    }
    return withPresets;
  }
  const initPlan = normalizePlanPresets(DEFAULT_SPLIT_PLAN);
  await db.plans.put(initPlan);
  return initPlan;
}

export async function savePlan(plan: WorkoutPlan): Promise<void> {
  const normalized = normalizePlanPresets({
    ...plan,
    id: 'default_split',
    updatedAt: Date.now(),
  });
  await db.plans.put(normalized);
}

export function todayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function summarizeItems(items: WorkoutItem[]) {
  let cardioKcal = 0;
  let strengthKcal = 0;
  for (const item of items) {
    const kcal = Math.max(0, Math.round(item.estimatedKcal || 0));
    if (item.type === 'cardio') {
      cardioKcal += kcal;
    } else {
      strengthKcal += kcal;
    }
  }
  return {
    cardioKcal,
    strengthKcal,
    totalKcal: cardioKcal + strengthKcal,
  };
}

export async function getOrInitProfile(): Promise<UserProfile> {
  const existing = await db.profile.get('default');
  if (existing) {
    return {
      ...DEFAULT_PROFILE,
      ...existing,
      aiConfig: {
        ...DEFAULT_PROFILE.aiConfig,
        ...(existing.aiConfig ?? {}),
      },
      sttConfig: {
        ...DEFAULT_PROFILE.sttConfig!,
        ...(existing.sttConfig ?? {}),
      },
    };
  }
  await db.profile.put(DEFAULT_PROFILE);
  return DEFAULT_PROFILE;
}

export async function updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
  const current = await getOrInitProfile();
  const next: UserProfile = {
    ...current,
    ...patch,
    id: 'default',
    aiConfig: {
      ...current.aiConfig,
      ...(patch.aiConfig ?? {}),
    },
    sttConfig: {
      ...DEFAULT_PROFILE.sttConfig!,
      ...(current.sttConfig ?? {}),
      ...(patch.sttConfig ?? {}),
    },
  };
  await db.profile.put(next);
  return next;
}

export async function getAllWorkouts(): Promise<WorkoutLog[]> {
  const list = await db.workouts.toArray();
  return list.sort((a, b) => (a.date === b.date ? b.timestamp - a.timestamp : b.date.localeCompare(a.date)));
}

export async function saveWorkout(log: WorkoutLog): Promise<void> {
  const summary = summarizeItems(log.items);
  const derivedDurationMin = log.items.reduce((s, item) => s + (item.durationMin ?? 0), 0);
  const durationMin =
    typeof log.durationMin === 'number' && log.durationMin > 0
      ? Math.round(log.durationMin)
      : derivedDurationMin > 0
        ? Math.round(derivedDurationMin)
        : undefined;
  await db.workouts.put({
    ...log,
    ...summary,
    ...(durationMin !== undefined ? { durationMin } : {}),
  });
}

export async function deleteWorkout(id: string): Promise<void> {
  await db.workouts.delete(id);
}

export async function renameWorkoutItems(params: {
  workoutId: string;
  itemId: string;
  oldName: string;
  newName: string;
  applyToAll: boolean;
}): Promise<number> {
  const cleanNew = params.newName.trim();
  const cleanOld = params.oldName.trim();
  if (!cleanNew || !cleanOld) return 0;

  const customExercises = await db.customExercises.toArray();
  const matched = findExerciseByText(cleanNew, customExercises);
  const allWorkouts = await db.workouts.toArray();
  let updatedCount = 0;

  for (const log of allWorkouts) {
    if (!params.applyToAll && log.id !== params.workoutId) continue;

    let changed = false;
    const nextItems = log.items.map((item) => {
      const shouldRename = params.applyToAll
        ? item.type === 'strength' && item.name.trim() === cleanOld
        : item.id === params.itemId;
      if (!shouldRename) return item;

      changed = true;
      updatedCount += 1;
      return {
        ...item,
        name: cleanNew,
        exerciseId: matched?.def.id ?? item.exerciseId,
        muscleGroup: matched?.def.muscleGroup ?? item.muscleGroup,
      };
    });

    if (changed) {
      const nextRawText = log.rawText.includes(cleanOld)
        ? log.rawText.split(cleanOld).join(cleanNew)
        : log.rawText;
      const nextPlanDayName =
        log.planDayName && log.planDayName.includes(cleanOld)
          ? log.planDayName.split(cleanOld).join(cleanNew)
          : log.planDayName;
      await db.workouts.put({
        ...log,
        items: nextItems,
        rawText: nextRawText,
        planDayName: nextPlanDayName,
      });
    }
  }

  return updatedCount;
}

export async function getAllWeights(): Promise<WeightLog[]> {
  const list = await db.weights.toArray();
  return list.sort((a, b) => b.date.localeCompare(a.date));
}

export async function upsertWeight(weightLog: WeightLog): Promise<void> {
  await db.workouts; // keep db initialized
  await db.weights.put(weightLog);
  const all = await db.weights.toArray();
  const latest = all.sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!latest || weightLog.date >= latest.date || weightLog.date === todayDateStr()) {
    const patch: Partial<UserProfile> = { weightKg: weightLog.weightKg };
    if (
      typeof weightLog.bodyFatPct === 'number' &&
      Number.isFinite(weightLog.bodyFatPct) &&
      weightLog.bodyFatPct >= 3 &&
      weightLog.bodyFatPct <= 60
    ) {
      patch.bodyFatPct = Number(weightLog.bodyFatPct.toFixed(1));
    }
    await updateProfile(patch);
  }
}

export async function deleteWeight(date: string): Promise<void> {
  await db.weights.delete(date);
}

export async function getCustomExercises(): Promise<CustomExercise[]> {
  return db.customExercises.toArray();
}

export async function saveCustomExercise(ex: CustomExercise): Promise<void> {
  await db.customExercises.put(ex);
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  profile: UserProfile;
  workouts: WorkoutLog[];
  weights: WeightLog[];
  customExercises: CustomExercise[];
  plans?: WorkoutPlan[];
}

export async function exportBackupJson(): Promise<string> {
  const [profile, workouts, weights, customExercises, plans] = await Promise.all([
    getOrInitProfile(),
    getAllWorkouts(),
    getAllWeights(),
    getCustomExercises(),
    db.plans.toArray(),
  ]);
  const payload: BackupPayload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    profile,
    workouts,
    weights,
    customExercises,
    plans,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(jsonText: string): Promise<{ workouts: number; weights: number }> {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (!parsed || !Array.isArray(parsed.workouts)) {
    throw new Error('无效的备份文件格式');
  }
  await db.transaction('rw', db.workouts, db.weights, db.profile, db.customExercises, db.plans, async () => {
    if (parsed.profile) {
      await db.profile.put({
        ...DEFAULT_PROFILE,
        ...parsed.profile,
        id: 'default',
      });
    }
    if (parsed.workouts?.length) {
      await db.workouts.bulkPut(parsed.workouts);
    }
    if (parsed.weights?.length) {
      await db.weights.bulkPut(parsed.weights);
    }
    if (parsed.customExercises?.length) {
      await db.customExercises.bulkPut(parsed.customExercises);
    }
    if (parsed.plans?.length) {
      await db.plans.bulkPut(parsed.plans);
    }
  });
  return {
    workouts: parsed.workouts.length,
    weights: parsed.weights?.length ?? 0,
  };
}

export async function exportWorkoutsCsv(): Promise<string> {
  const workouts = await getAllWorkouts();
  const header = ['日期', '来源', '项目类型', '动作名称', '肌群', '组数', '每组次数', '总次数', '负重(kg)', '距离(km)', '时长(分钟)', '估算热量(kcal)', '原始记录'].join(',');
  const rows: string[] = [header];
  for (const w of workouts) {
    for (const item of w.items) {
      const cells = [
        w.date,
        w.source,
        item.type === 'cardio' ? '有氧' : '力量',
        item.name,
        item.muscleGroup,
        item.sets ?? '',
        item.reps ?? '',
        item.totalReps ?? '',
        item.weightKg ?? '',
        item.distanceKm ?? '',
        item.durationMin ?? '',
        item.estimatedKcal,
        `"${(w.rawText || '').replace(/"/g, '""')}"`,
      ];
      rows.push(cells.join(','));
    }
  }
  return '\uFEFF' + rows.join('\n');
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', db.workouts, db.weights, db.customExercises, async () => {
    await db.workouts.clear();
    await db.weights.clear();
    await db.customExercises.clear();
  });
}

export async function loadDemoData(): Promise<void> {
  const now = Date.now();
  const dayMs = 86400000;
  const demoWorkouts: WorkoutLog[] = [];
  const demoWeights: WeightLog[] = [];

  for (let i = 20; i >= 0; i--) {
    const d = new Date(now - i * dayMs);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const wVal = Number((71.6 - (20 - i) * 0.08 + Math.sin(i) * 0.18).toFixed(1));
    const bfVal = Number((21.8 - (20 - i) * 0.11 + Math.cos(i) * 0.15).toFixed(1));
    if (i % 2 === 0 || i === 0) {
      demoWeights.push({
        date,
        weightKg: wVal,
        bodyFatPct: bfVal,
        source: i % 4 === 0 ? 'shortcut' : 'manual',
        updatedAt: d.getTime(),
      });
    }

    if (i % 3 === 1) continue; // rest day

    const items: WorkoutItem[] = [];
    if (i % 2 === 0) {
      const km = Number((3.8 + ((20 - i) % 4) * 0.6).toFixed(1));
      items.push({
        id: createId('demo'),
        type: 'cardio',
        exerciseId: 'running',
        name: '跑步',
        muscleGroup: '有氧',
        distanceKm: km,
        durationMin: Math.round(km * 6.2),
        estimatedKcal: Math.round(wVal * km * 1.036),
        estimationNote: `体重${wVal}kg · ${km}公里跑步`,
      });
    }
    if (i % 2 === 1 || i % 4 === 0) {
      const pushups = 40 + Math.floor((20 - i) * 1.5);
      items.push({
        id: createId('demo'),
        type: 'strength',
        exerciseId: 'push_up',
        name: '俯卧撑',
        muscleGroup: '胸',
        totalReps: pushups,
        estimatedKcal: Math.round(pushups * 0.42),
        estimationNote: `体重${wVal}kg · 胸 · ${pushups}次`,
      });
      const benchWeight = 55 + Math.floor((20 - i) / 5) * 2.5;
      items.push({
        id: createId('demo'),
        type: 'strength',
        exerciseId: 'bench_press',
        name: '杠铃卧推',
        muscleGroup: '胸',
        sets: 4,
        reps: 10,
        totalReps: 40,
        weightKg: benchWeight,
        estimatedKcal: Math.round(48 + benchWeight * 0.38),
        estimationNote: `体重${wVal}kg · 胸 · ${benchWeight}kg×40次`,
      });
    } else {
      const pullups = 20 + Math.floor((20 - i) * 0.8);
      items.push({
        id: createId('demo'),
        type: 'strength',
        exerciseId: 'pull_up',
        name: '引体向上',
        muscleGroup: '背',
        totalReps: pullups,
        estimatedKcal: Math.round(pullups * 0.95),
        estimationNote: `体重${wVal}kg · 背 · ${pullups}次`,
      });
    }

    const summary = summarizeItems(items);
    demoWorkouts.push({
      id: createId('demo_w'),
      date,
      timestamp: d.getTime(),
      rawText: '示例训练记录',
      items,
      ...summary,
      durationMin: 28 + ((20 - i) % 5) * 7,
      source: i % 5 === 0 ? 'shortcut' : 'manual',
    });
  }

  await db.transaction('rw', db.workouts, db.weights, async () => {
    await db.workouts.bulkPut(demoWorkouts);
    await db.weights.bulkPut(demoWeights);
  });

  const latestWeight = demoWeights[demoWeights.length - 1];
  if (latestWeight) {
    await updateProfile({
      weightKg: latestWeight.weightKg,
      ...(latestWeight.bodyFatPct !== undefined ? { bodyFatPct: latestWeight.bodyFatPct } : {}),
    });
  }
}

const DEFAULT_RINGTONE_ID = 'default_ringtone';

export async function saveCustomRingtone(file: File): Promise<CustomRingtone> {
  const record: CustomRingtone = {
    id: DEFAULT_RINGTONE_ID,
    name: file.name,
    mimeType: file.type || 'audio/mpeg',
    blob: file,
    updatedAt: Date.now(),
  };
  await db.ringtones.put(record);
  return record;
}

export async function getCustomRingtone(): Promise<CustomRingtone | null> {
  return (await db.ringtones.get(DEFAULT_RINGTONE_ID)) ?? null;
}

export async function deleteCustomRingtone(): Promise<void> {
  await db.ringtones.delete(DEFAULT_RINGTONE_ID);
}
