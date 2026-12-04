import Dexie, { type Table } from 'dexie';
import type { CustomExercise, UserProfile, WeightLog, WorkoutItem, WorkoutLog, WorkoutPlan } from './types';

export class FitPulseDB extends Dexie {
  workouts!: Table<WorkoutLog, string>;
  weights!: Table<WeightLog, string>;
  profile!: Table<UserProfile, string>;
  customExercises!: Table<CustomExercise, string>;
  plans!: Table<WorkoutPlan, string>;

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
  weeklyKcalGoal: 2200,
  weeklyDaysGoal: 4,
  aiConfig: {
    enabled: false,
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
  },
};

export const DEFAULT_SPLIT_PLAN: WorkoutPlan = {
  id: 'default_split',
  name: '居家哑铃三分化示例（可随时替换导入）',
  days: [
    {
      id: 'day_1',
      name: '分化 A · 胸与三头',
      exercises: [
        { id: 'p1', exerciseId: 'dumbbell_bench', name: '哑铃卧推', muscleGroup: '胸', targetSets: 4, targetReps: 12, useDumbbell: 'pair' },
        { id: 'p2', exerciseId: 'incline_press', name: '上斜卧推', muscleGroup: '胸', targetSets: 3, targetReps: 12, useDumbbell: 'pair' },
        { id: 'p3', exerciseId: 'push_up', name: '俯卧撑', muscleGroup: '胸', targetSets: 3, targetReps: 15 },
        { id: 'p4', exerciseId: 'tricep_extension_db', name: '哑铃颈后臂屈伸', muscleGroup: '手臂', targetSets: 3, targetReps: 12, useDumbbell: 'single' },
      ],
    },
    {
      id: 'day_2',
      name: '分化 B · 背与二头',
      exercises: [
        { id: 'p5', exerciseId: 'barbell_row', name: '哑铃划船', muscleGroup: '背', targetSets: 4, targetReps: 12, useDumbbell: 'pair' },
        { id: 'p6', exerciseId: 'pull_up', name: '引体向上', muscleGroup: '背', targetSets: 4, targetReps: 8 },
        { id: 'p7', exerciseId: 'bicep_curl', name: '哑铃弯举', muscleGroup: '手臂', targetSets: 4, targetReps: 12, useDumbbell: 'pair' },
      ],
    },
    {
      id: 'day_3',
      name: '分化 C · 腿与肩',
      exercises: [
        { id: 'p8', exerciseId: 'goblet_squat', name: '高脚杯深蹲', muscleGroup: '腿', targetSets: 4, targetReps: 12, useDumbbell: 'single' },
        { id: 'p9', exerciseId: 'dumbbell_lunge', name: '哑铃箭步蹲', muscleGroup: '腿', targetSets: 3, targetReps: 10, useDumbbell: 'pair' },
        { id: 'p10', exerciseId: 'shoulder_press', name: '哑铃推举', muscleGroup: '肩', targetSets: 4, targetReps: 12, useDumbbell: 'pair' },
        { id: 'p11', exerciseId: 'lateral_raise', name: '侧平举', muscleGroup: '肩', targetSets: 4, targetReps: 15, useDumbbell: 'pair' },
      ],
    },
  ],
  updatedAt: Date.now(),
};

export async function getOrInitPlan(): Promise<WorkoutPlan> {
  const existing = await db.plans.get('default_split');
  if (existing && Array.isArray(existing.days) && existing.days.length > 0) {
    return existing;
  }
  await db.plans.put(DEFAULT_SPLIT_PLAN);
  return DEFAULT_SPLIT_PLAN;
}

export async function savePlan(plan: WorkoutPlan): Promise<void> {
  await db.plans.put({ ...plan, id: 'default_split', updatedAt: Date.now() });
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
  await db.workouts.put({
    ...log,
    ...summary,
  });
}

export async function deleteWorkout(id: string): Promise<void> {
  await db.workouts.delete(id);
}

export async function getAllWeights(): Promise<WeightLog[]> {
  const list = await db.weights.toArray();
  return list.sort((a, b) => b.date.localeCompare(a.date));
}

export async function upsertWeight(weightLog: WeightLog): Promise<void> {
  await db.weights.put(weightLog);
  if (weightLog.date === todayDateStr()) {
    await updateProfile({ weightKg: weightLog.weightKg });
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
}

export async function exportBackupJson(): Promise<string> {
  const [profile, workouts, weights, customExercises] = await Promise.all([
    getOrInitProfile(),
    getAllWorkouts(),
    getAllWeights(),
    getCustomExercises(),
  ]);
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    workouts,
    weights,
    customExercises,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(jsonText: string): Promise<{ workouts: number; weights: number }> {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (!parsed || !Array.isArray(parsed.workouts)) {
    throw new Error('无效的备份文件格式');
  }
  await db.transaction('rw', db.workouts, db.weights, db.profile, db.customExercises, async () => {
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
    if (i % 2 === 0 || i === 0) {
      demoWeights.push({
        date,
        weightKg: wVal,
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
      source: i % 5 === 0 ? 'shortcut' : 'manual',
    });
  }

  await db.transaction('rw', db.workouts, db.weights, async () => {
    await db.workouts.bulkPut(demoWorkouts);
    await db.weights.bulkPut(demoWeights);
  });
}
