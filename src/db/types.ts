export type MuscleGroup = '胸' | '背' | '腿' | '肩' | '手臂' | '核心' | '全身' | '有氧';

export type ExerciseType = 'cardio' | 'strength';

export type DataSource = 'manual' | 'shortcut' | 'huawei_import';

export interface WorkoutItem {
  id: string;
  type: ExerciseType;
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  sets?: number;
  reps?: number;
  totalReps?: number;
  weightKg?: number;
  distanceKm?: number;
  durationMin?: number;
  explicitKcal?: number;
  estimatedKcal: number;
  estimationNote: string;
  unmatched?: boolean;
}

export interface WorkoutLog {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: number;
  rawText: string;
  items: WorkoutItem[];
  cardioKcal: number;
  strengthKcal: number;
  totalKcal: number;
  durationMin?: number;
  source: DataSource;
  planDayId?: string;
  planDayName?: string;
  missedSets?: number;
}

export interface WeightLog {
  date: string; // YYYY-MM-DD (primary key)
  weightKg: number;
  bodyFatPct?: number;
  source: DataSource;
  updatedAt: number;
}

export interface AiConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface SttConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export type FitnessGoal = 'cut' | 'maintain' | 'bulk';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate';
export type DietMode = 'dual' | 'cycle112113';

export interface CheatMealLog {
  id: string;
  date: string; // YYYY-MM-DD
  extraKcal: number;
  label?: string;
  createdAt: number;
}

export interface UserProfile {
  id: 'default';
  weightKg: number;
  dumbbellWeightKg: number;
  heightCm: number;
  age: number;
  sex: 'male' | 'female';
  fitnessGoal?: FitnessGoal;
  activityLevel?: ActivityLevel;
  dietMode?: DietMode;
  cycleStartDate?: string;
  cheatMeals?: CheatMealLog[];
  waistCm?: number;
  neckCm?: number;
  hipCm?: number;
  bodyFatPct?: number;
  dailyKcalGoal: number;
  weeklyKcalGoal: number;
  weeklyDaysGoal: number;
  aiConfig: AiConfig;
  sttConfig?: SttConfig;
}

export interface PlanExercise {
  id: string;
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  targetSets: number;
  targetReps: number;
  restSeconds?: number;
  useDumbbell?: 'pair' | 'single';
  customWeightKg?: number;
}

export interface SplitDayPlan {
  id: string;
  name: string;
  exercises: PlanExercise[];
}

export type SplitCycleRule = '3on1off' | '3on0off' | '3on2off' | '2on1off';

export interface SplitSchedule {
  startDate: string; // YYYY-MM-DD
  trainDays: number; // 1..7
  restDays: number; // 0..4
  postponedDates?: string[]; // YYYY-MM-DD
  postponedReasons?: Record<string, string>; // YYYY-MM-DD -> reason note
  rule?: SplitCycleRule; // legacy compat
}

export interface SplitPlanPreset {
  id: string;
  name: string;
  days: SplitDayPlan[];
  updatedAt: number;
}

export interface WorkoutPlan {
  id: 'default_split';
  name: string;
  sourceUrl?: string;
  days: SplitDayPlan[];
  schedule?: SplitSchedule;
  activePresetId?: string;
  presets?: SplitPlanPreset[];
  updatedAt: number;
}

export interface CustomExercise {
  id: string;
  name: string;
  aliases: string[];
  type: ExerciseType;
  muscleGroup: MuscleGroup;
  baseMet: number;
  secPerRep: number;
  kcalPerRepPerKgBW: number;
  loadFactor: number;
  isDurationBased?: boolean;
}

export interface CustomRingtone {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
  updatedAt: number;
}

export type DietWeightMode = 'dry' | 'cooked' | 'raw' | 'serving';

export interface DietEntry {
  id: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  name: string;
  weightMode: DietWeightMode;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  source?: 'local' | 'ai' | 'recipe' | 'manual';
}

export interface DietDayLog {
  date: string; // YYYY-MM-DD
  entries: DietEntry[];
  totalKcal: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  updatedAt: number;
}

export interface DietCloudPayload {
  days: Record<string, DietDayLog>;
  updatedAt: number;
}
