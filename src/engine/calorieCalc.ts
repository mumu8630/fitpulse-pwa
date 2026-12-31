import type { ActivityLevel, DietMode, FitnessGoal, UserProfile, WorkoutItem } from '../db/types';
import { BUILTIN_EXERCISES, defaultDefForMuscleGroup, type ExerciseDef } from './exercises';

export function calculateItemCalories(
  item: Omit<WorkoutItem, 'estimatedKcal' | 'estimationNote'> & {
    estimatedKcal?: number;
    estimationNote?: string;
  },
  profile: UserProfile,
  exerciseDef?: ExerciseDef | null,
): { kcal: number; note: string } {
  const bw = Math.max(35, Math.min(200, profile.weightKg || 70));
  const sexFactor = profile.sex === 'female' ? 0.92 : 1.0;

  if (item.explicitKcal && item.explicitKcal > 0) {
    return {
      kcal: Math.round(item.explicitKcal),
      note: '按填写大卡直接记录',
    };
  }

  const def =
    exerciseDef ??
    BUILTIN_EXERCISES.find((e) => e.id === item.exerciseId) ??
    ({
      id: item.exerciseId,
      name: item.name,
      aliases: [],
      type: item.type,
      muscleGroup: item.muscleGroup,
      ...defaultDefForMuscleGroup(item.type, item.muscleGroup),
    } satisfies ExerciseDef);

  if (item.type === 'cardio') {
    if (item.distanceKm && item.distanceKm > 0) {
      const kmFactor = def.cardioKcalPerKmPerKg ?? 0.9;
      const kcal = Math.max(1, Math.round(bw * item.distanceKm * kmFactor * sexFactor));
      return {
        kcal,
        note: `体重 ${bw}kg · ${item.distanceKm}km ${def.name}`,
      };
    }

    if (item.durationMin && item.durationMin > 0) {
      const kcal = Math.max(1, Math.round(((def.baseMet * 3.5 * bw) / 200) * item.durationMin * sexFactor));
      return {
        kcal,
        note: `体重 ${bw}kg · ${item.durationMin}分钟 (MET ${def.baseMet})`,
      };
    }

    const totalReps = item.totalReps ?? (item.sets && item.reps ? item.sets * item.reps : 0);
    if (totalReps > 0 && def.kcalPerRepPerKgBW > 0) {
      const kcal = Math.max(1, Math.round(totalReps * def.kcalPerRepPerKgBW * bw * sexFactor));
      return {
        kcal,
        note: `体重 ${bw}kg · ${totalReps}次${def.name}`,
      };
    }

    const fallbackMin = 20;
    const kcal = Math.round(((def.baseMet * 3.5 * bw) / 200) * fallbackMin * sexFactor);
    return {
      kcal,
      note: `默认按 ${fallbackMin}分钟 ${def.name} 估算`,
    };
  }

  // Strength calculation
  const totalReps = item.totalReps ?? (item.sets && item.reps ? item.sets * item.reps : 0);

  if (def.isDurationBased && item.durationMin && item.durationMin > 0) {
    const kcal = Math.max(1, Math.round(((def.baseMet * 3.5 * bw) / 200) * item.durationMin * sexFactor));
    return {
      kcal,
      note: `体重 ${bw}kg · ${item.durationMin}分钟静态支撑`,
    };
  }

  if (totalReps <= 0 && item.durationMin && item.durationMin > 0) {
    const kcal = Math.max(1, Math.round(((def.baseMet * 3.5 * bw) / 200) * item.durationMin * sexFactor));
    return {
      kcal,
      note: `体重 ${bw}kg · ${item.durationMin}分钟力量训练`,
    };
  }

  const effectiveReps = Math.max(1, totalReps || 12);
  const baseRepKcal = effectiveReps * def.kcalPerRepPerKgBW * bw * sexFactor;

  const activeMin = (effectiveReps * def.secPerRep) / 60;
  const setsEst = item.sets && item.sets > 0 ? item.sets : Math.max(1, Math.ceil(effectiveReps / 12));
  const restMin = Math.max(0, setsEst - 1) * 0.65;
  const metKcal = (def.baseMet * activeMin + 2.0 * restMin) * ((3.5 * bw) / 200) * sexFactor;

  let loadMultiplier = 1.0;
  if (item.weightKg && item.weightKg > 0) {
    const loadRatio = item.weightKg / Math.max(40, bw);
    loadMultiplier = 1 + Math.min(1.5, loadRatio * def.loadFactor);
  }

  const kcal = Math.max(1, Math.round((baseRepKcal * 0.55 + metKcal * 0.45) * loadMultiplier));
  const estMinutes = Math.max(1, Math.round(activeMin + restMin));
  const loadPart = item.weightKg && item.weightKg > 0 ? `${item.weightKg}kg × ` : '';

  return {
    kcal,
    note: `体重 ${bw}kg · ${def.muscleGroup} · ${loadPart}${effectiveReps}次 · 约 ${estMinutes}分钟`,
  };
}

export interface BurnSpeedup {
  days: number;
  hours: number;
  shortLabel: string;
  compactLabel: string;
}

export function formatBurnSpeedup(kcal: number, refDailyDeficitKcal = 500): BurnSpeedup | null {
  if (!Number.isFinite(kcal) || kcal <= 0) return null;
  const safeDeficit = Math.max(250, Math.abs(refDailyDeficitKcal) || 500);
  const rawDays = kcal / safeDeficit;
  const rawHours = rawDays * 24;
  const days = Number(rawDays.toFixed(1));
  const hours = rawHours >= 10 ? Math.round(rawHours) : Number(rawHours.toFixed(1));
  const shortLabel = rawDays < 1 ? `提速 ${hours} 小时` : `提速 ${days} 天（${hours} 小时）`;
  const compactLabel = rawDays < 1 ? `提速 ${hours}h` : `提速 ${days}天`;
  return { days, hours, shortLabel, compactLabel };
}

function localTodayIso(): string {
  const dt = new Date();
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function parseIsoUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y || 2026, (m || 1) - 1, d || 1);
}

function addDaysToIso(iso: string, deltaDays: number): string {
  const dt = new Date(parseIsoUtcMs(iso));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function diffIsoDays(a: string, b: string): number {
  return Math.round((parseIsoUtcMs(a) - parseIsoUtcMs(b)) / 86400000);
}

function formatIsoMonthDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${m || 1}月${d || 1}日`;
}

export function formatSavedDuration(savedDays: number): string {
  const totalSec = Math.max(0, Math.round(savedDays * 86400));
  if (totalSec <= 0) return '0秒';
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d >= 1) return `${d}天${h}时${m}分`;
  if (h >= 1) return `${h}时${m}分${s}秒`;
  if (m >= 1) return `${m}分${s}秒`;
  return `${s}秒`;
}

export interface ProjectionSpeedup {
  anchorDate: string;
  anchorLabel: string;
  hasWeightAnchor: boolean;
  elapsedDays: number;
  remainingDays: number;
  actualDaysInt: number;
  baseDays: number;
  baseTargetDateLabel: string;
  targetDateLabel: string;
  burnKcal: number;
  cheatKcal: number;
  netExtraKcal: number;
  savedDays: number;
  savedHours: number;
  savedSeconds: number;
  savedDurationText: string;
  burnDurationText: string;
  cheatDurationText: string;
  jinIn30Days: number;
  usedBurnKcal: number;
  isRealBurn: boolean;
  spanDays: number;
}

export function recommendCalorieGoals(input: {
  weightKg: number;
  heightCm: number;
  sex: 'male' | 'female';
  weeklyDaysGoal?: number;
  age?: number;
  fitnessGoal?: FitnessGoal;
  activityLevel?: ActivityLevel;
  dietStyle?: 'balanced' | 'lowcarb';
  dayType?: 'train' | 'rest';
  recentAvgBurnKcal?: number;
  recentActiveDays?: number;
  recentSpanDays?: number;
  recentAvgExtraIntakeKcal?: number;
  todayStr?: string;
  anchorWeightDate?: string;
  burnSinceWeightKcal?: number;
  cheatSinceWeightKcal?: number;
  waistCm?: number;
  neckCm?: number;
  hipCm?: number;
  bodyFatPct?: number;
}): {
  bmi: number;
  bmiLabel: '偏瘦' | '标准' | '偏胖' | '偏高';
  bmr: number;
  tdee: number;
  bodyFatPct: number;
  bodyFatMethod: 'manual' | 'navy' | 'bmi';
  whr?: number;
  leanMassKg: number;
  waterLiters: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  effectiveTdee: number;
  baseIntakeKcal: number;
  intakeKcal: number;
  dailyDeficitKcal: number;
  macroPct: { carbs: number; protein: number; fat: number };
  nutritionFormula: string;
  projectionText: string;
  projection: {
    badge: string;
    detail: string;
    tone: 'emerald' | 'indigo' | 'slate';
    sourceLabel: string;
    burnNote: string;
    speedup?: ProjectionSpeedup;
  };
  idealWeightMin: number;
  idealWeightMax: number;
  dailyKcalGoal: number;
  weeklyKcalGoal: number;
  formulaText: string;
  tip: string;
} {
  const w = Math.max(35, Math.min(200, input.weightKg || 70));
  const h = Math.max(130, Math.min(220, input.heightCm || 175));
  const age = Math.max(15, Math.min(80, input.age ?? 28));
  const days = Math.max(1, Math.min(7, input.weeklyDaysGoal ?? 4));
  const goal: FitnessGoal = input.fitnessGoal ?? 'maintain';
  const activity: ActivityLevel = input.activityLevel ?? 'light';
  const dayType = input.dayType;
  const dietStyle: 'balanced' | 'lowcarb' =
    dayType === 'rest' ? 'lowcarb' : dayType === 'train' ? 'balanced' : (input.dietStyle ?? 'balanced');
  const hm = h / 100;

  const bmi = Number((w / (hm * hm)).toFixed(1));
  const bmiLabel: '偏瘦' | '标准' | '偏胖' | '偏高' =
    bmi < 18.5 ? '偏瘦' : bmi < 24 ? '标准' : bmi < 28 ? '偏胖' : '偏高';

  const idealWeightMin = Number((18.5 * hm * hm).toFixed(1));
  const idealWeightMax = Number((23.9 * hm * hm).toFixed(1));

  // Mifflin-St Jeor BMR
  const bmr = Math.round(10 * w + 6.25 * h - 5 * age + (input.sex === 'male' ? 5 : -161));
  const actMult = activity === 'sedentary' ? 1.2 : activity === 'moderate' ? 1.55 : 1.375;
  const tdee = Math.round(bmr * actMult);

  // Body Fat %: Manual > US Navy formula > Deurenberg BMI estimate
  let bodyFatPct: number;
  let bodyFatMethod: 'manual' | 'navy' | 'bmi' = 'bmi';
  const waist = input.waistCm;
  const neck = input.neckCm;
  const hip = input.hipCm;

  if (
    typeof input.bodyFatPct === 'number' &&
    Number.isFinite(input.bodyFatPct) &&
    input.bodyFatPct >= 3 &&
    input.bodyFatPct <= 60
  ) {
    bodyFatPct = Number(input.bodyFatPct.toFixed(1));
    bodyFatMethod = 'manual';
  } else if (input.sex === 'male' && waist && neck && waist > neck + 2) {
    const raw =
      495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(h)) - 450;
    bodyFatPct = Number(Math.max(5, Math.min(48, raw)).toFixed(1));
    bodyFatMethod = 'navy';
  } else if (input.sex === 'female' && waist && neck && hip && waist + hip > neck + 2) {
    const raw =
      495 / (1.29579 - 0.35004 * Math.log10(waist + hip - neck) + 0.221 * Math.log10(h)) - 450;
    bodyFatPct = Number(Math.max(8, Math.min(52, raw)).toFixed(1));
    bodyFatMethod = 'navy';
  } else {
    bodyFatPct = Number(
      Math.max(5, Math.min(48, 1.2 * bmi + 0.23 * age - 10.8 * (input.sex === 'male' ? 1 : 0) - 5.4)).toFixed(1),
    );
  }

  const whr = waist && hip && hip > 40 ? Number((waist / hip).toFixed(2)) : undefined;
  const leanMassKg = Number((w * (1 - bodyFatPct / 100)).toFixed(1));
  const waterLiters = Number(((w * 33) / 1000).toFixed(1));
  const freqBonus = days >= 5 ? 0.1 : 0;
  const styleProteinBonus = dietStyle === 'lowcarb' ? 0.2 : 0;
  const proteinMult =
    (goal === 'bulk' ? 2.3 : goal === 'cut' ? 2.1 : 1.9) + freqBonus + styleProteinBonus;
  const proteinGrams = Math.round(leanMassKg * proteinMult);

  // Realistic daily workout burn: ~11%-21% of BMR depending on BMI + FitnessGoal
  const baseFactor = bmi >= 24 ? 0.18 : bmi < 18.5 ? 0.13 : 0.15;
  const goalAdj = goal === 'cut' ? 0.03 : goal === 'bulk' ? -0.02 : 0;
  const factor = Math.max(0.11, Math.min(0.22, baseFactor + goalAdj));
  const pct = Math.round(factor * 100);
  const dailyKcalGoal = Math.min(480, Math.max(150, Math.round((bmr * factor) / 10) * 10));
  const weeklyKcalGoal = dailyKcalGoal * days;

  // Daily intake & macro targets: amortize 50% of workout burn to avoid NEAT overestimation
  const avgWorkoutKcal = Math.round((dailyKcalGoal * days) / 7);
  const effectiveTdee = Math.round(tdee + avgWorkoutKcal * 0.5);
  const cutDeficit = bmi >= 24 ? 560 : 420;
  const cutFloor = Math.round(bmr * 0.92);
  const baseIntakeKcal =
    goal === 'cut'
      ? Math.max(cutFloor, Math.round((effectiveTdee - cutDeficit) / 10) * 10)
      : goal === 'bulk'
        ? Math.round((effectiveTdee + 250) / 10) * 10
        : Math.round(effectiveTdee / 10) * 10;

  const restFloor = Math.round(bmr * 0.88);
  const intakeKcal =
    dayType === 'train'
      ? baseIntakeKcal + 100
      : dayType === 'rest'
        ? Math.max(restFloor, baseIntakeKcal - 150)
        : baseIntakeKcal;

  const fatShare =
    dietStyle === 'lowcarb'
      ? goal === 'cut'
        ? 0.25
        : 0.28
      : goal === 'cut'
        ? 0.21
        : goal === 'bulk'
          ? 0.24
          : 0.25;
  const fatGrams = Math.max(
    38,
    Math.round(leanMassKg * 0.62),
    Math.round((intakeKcal * fatShare) / 9),
  );
  const carbsGrams = Math.max(80, Math.round((intakeKcal - proteinGrams * 4 - fatGrams * 9) / 4));
  const fiberGrams = Math.min(
    38,
    Math.max(24, Math.round((intakeKcal / 1000) * 15) + (dietStyle === 'lowcarb' ? 2 : 0)),
  );

  const carbsCal = carbsGrams * 4;
  const proteinCal = proteinGrams * 4;
  const fatCal = fatGrams * 9;
  const totalMacroCal = Math.max(1, carbsCal + proteinCal + fatCal);
  const carbsPct = Math.round((carbsCal / totalMacroCal) * 100);
  const proteinPct = Math.round((proteinCal / totalMacroCal) * 100);
  const fatPct = Math.max(0, 100 - carbsPct - proteinPct);

  const nutritionFormula =
    dayType === 'train'
      ? `训练日补能：基准 ${baseIntakeKcal} + 100 ≈ ${intakeKcal} kcal（中碳供能）`
      : dayType === 'rest'
        ? `休息日控碳：基准 ${baseIntakeKcal} - 150 ≈ ${intakeKcal} kcal（低碳刷脂）`
        : goal === 'cut'
          ? `日均总耗 ${effectiveTdee} - 减脂缺口 ${cutDeficit} ≈ ${intakeKcal} kcal`
          : goal === 'bulk'
            ? `日均总耗 ${effectiveTdee} + 增肌盈余 250 ≈ ${intakeKcal} kcal`
            : `日均总耗（含运动折算）≈ ${intakeKcal} kcal`;

  const formatFutureMonthDay = (daysFromNow: number): string => {
    const dt = new Date();
    dt.setDate(dt.getDate() + daysFromNow);
    return `${dt.getMonth() + 1}月${dt.getDate()}日`;
  };
  const hasRealBurn =
    typeof input.recentAvgBurnKcal === 'number' &&
    Number.isFinite(input.recentAvgBurnKcal) &&
    input.recentAvgBurnKcal >= 0 &&
    (input.recentActiveDays ?? 0) >= 3;
  const dailyTotalOut = hasRealBurn
    ? tdee + input.recentAvgBurnKcal!
    : tdee + (dailyKcalGoal * days) / 7;
  const spanDays = Math.min(14, Math.max(1, Math.round(input.recentSpanDays ?? 14)));
  const sourceLabel = hasRealBurn ? `近${spanDays}天实测` : '按计划估算';

  const trainIntake = baseIntakeKcal + 100;
  const restIntake = Math.max(restFloor, baseIntakeKcal - 150);
  const extraAvgIntake =
    typeof input.recentAvgExtraIntakeKcal === 'number' &&
    Number.isFinite(input.recentAvgExtraIntakeKcal) &&
    input.recentAvgExtraIntakeKcal > 0
      ? Math.round(input.recentAvgExtraIntakeKcal)
      : 0;
  const avgPlannedIntake =
    (trainIntake * days + restIntake * (7 - days)) / 7 + extraAvgIntake;
  const dailyNetDeficit = Math.round(dailyTotalOut - avgPlannedIntake);

  const usedBurnKcal = hasRealBurn
    ? Math.round(input.recentAvgBurnKcal!)
    : Math.round((dailyKcalGoal * days) / 7);
  const pureAvgIntake = (trainIntake * days + restIntake * (7 - days)) / 7;
  const pureDietDeficit = Math.max(180, Math.round(tdee - pureAvgIntake));

  let dailyDeficitKcal = dailyNetDeficit;
  let projectionText: string;
  let projection: {
    badge: string;
    detail: string;
    tone: 'emerald' | 'indigo' | 'slate';
    sourceLabel: string;
    burnNote: string;
    speedup?: ProjectionSpeedup;
  };
  if (goal === 'cut' || dailyNetDeficit >= 150) {
    const safeDeficit = Math.max(150, dailyNetDeficit);
    dailyDeficitKcal = safeDeficit;
    const jinIn30Days = Number(((safeDeficit * 30) / 3850).toFixed(1));
    const d30 = formatFutureMonthDay(30);

    const todayIso = input.todayStr || localTodayIso();
    const hasWeightAnchor = Boolean(input.anchorWeightDate);
    const anchorDate = input.anchorWeightDate || todayIso;
    const anchorLabel = formatIsoMonthDay(anchorDate);
    const elapsedDays = Math.max(0, diffIsoDays(todayIso, anchorDate));

    const burnKcal = Math.max(0, Math.round(input.burnSinceWeightKcal ?? 0));
    const cheatKcal = Math.max(0, Math.round(input.cheatSinceWeightKcal ?? 0));
    const netExtraKcal = burnKcal - cheatKcal;

    const rawBaseDays = 3850 / pureDietDeficit;
    const baseDays = Number(rawBaseDays.toFixed(1));
    const netDeltaDays = netExtraKcal / pureDietDeficit;
    const rawAdjustedTotalDays = Math.max(1, rawBaseDays - netDeltaDays);
    const adjustedTotalDaysInt = Math.max(1, Math.round(rawAdjustedTotalDays));
    const remainingDays = Math.max(0, adjustedTotalDaysInt - elapsedDays);

    const baseTargetDateLabel = formatIsoMonthDay(
      addDaysToIso(anchorDate, Math.max(1, Math.round(rawBaseDays))),
    );
    const targetDateLabel = formatIsoMonthDay(addDaysToIso(anchorDate, adjustedTotalDaysInt));

    const savedSeconds = Math.round(netDeltaDays * 86400);
    const savedDurationText = formatSavedDuration(Math.abs(netDeltaDays));
    const burnDurationText = formatSavedDuration(burnKcal / pureDietDeficit);
    const cheatDurationText = formatSavedDuration(cheatKcal / pureDietDeficit);
    const savedDays = Number(Math.abs(netDeltaDays).toFixed(1));
    const savedHours = Math.round(Math.abs(netDeltaDays) * 24);

    const speedup: ProjectionSpeedup = {
      anchorDate,
      anchorLabel,
      hasWeightAnchor,
      elapsedDays,
      remainingDays,
      actualDaysInt: adjustedTotalDaysInt,
      baseDays,
      baseTargetDateLabel,
      targetDateLabel,
      burnKcal,
      cheatKcal,
      netExtraKcal,
      savedDays,
      savedHours,
      savedSeconds,
      savedDurationText,
      burnDurationText,
      cheatDurationText,
      jinIn30Days,
      usedBurnKcal,
      isRealBurn: hasRealBurn,
      spanDays,
    };

    const prefix =
      remainingDays <= 0
        ? '预计已达标'
        : elapsedDays > 0
          ? `还剩 ${remainingDays} 天`
          : `预计 ${remainingDays} 天`;
    const deltaTag =
      savedSeconds > 0
        ? `-${savedDurationText}`
        : savedSeconds < 0
          ? `+${savedDurationText}`
          : '';
    const burnNote =
      netExtraKcal === 0
        ? `自${anchorLabel}起纯饮食原需 ${baseDays} 天瘦 1 斤`
        : `瘦1斤周期 原${baseDays}天${deltaTag}`;

    projectionText = `🎯 自${anchorLabel}起配合饮食与运动，预计 ${targetDateLabel} 瘦 1 斤，坚持 30 天（${d30}）预计可瘦约 ${jinIn30Days} 斤`;
    projection = {
      badge: `${prefix}（原${baseDays}天${deltaTag}）`,
      detail: `${targetDateLabel}瘦1斤 · 30天预计 -${jinIn30Days}斤`,
      tone: 'emerald',
      sourceLabel,
      burnNote,
      speedup,
    };
  } else if (goal === 'bulk') {
    const surplus = Math.max(120, Math.round(avgPlannedIntake - dailyTotalOut));
    dailyDeficitKcal = -surplus;
    const gainJinIn30 = Number(((surplus * 30) / 3850).toFixed(1));
    const d30 = formatFutureMonthDay(30);
    projectionText = `💪 按每周 ${days} 练配合增肌饮食，坚持 30 天（${d30}）预计稳步增重约 ${gainJinIn30} 斤`;
    projection = {
      badge: `30天预计增重 +${gainJinIn30} 斤`,
      detail: `目标日 ${d30} · 稳步增肌`,
      tone: 'indigo',
      sourceLabel,
      burnNote: `${hasRealBurn ? `已结合近${spanDays}天日均运动 ${usedBurnKcal} kcal` : `已结合计划日均运动 ${usedBurnKcal} kcal`} 共同推算`,
    };
  } else {
    const d30 = formatFutureMonthDay(30);
    projectionText = `✨ 按每周 ${days} 练维持节奏，到 ${d30} 体重保持稳定、线条更紧致`;
    projection = {
      badge: '体重保持稳定',
      detail: `至 ${d30} 线条更紧致`,
      tone: 'slate',
      sourceLabel,
      burnNote: `${hasRealBurn ? `已结合近${spanDays}天日均运动 ${usedBurnKcal} kcal` : `已结合计划日均运动 ${usedBurnKcal} kcal`} 共同推算`,
    };
  }

  const goalLabel = goal === 'cut' ? '减脂' : goal === 'bulk' ? '增肌' : '塑形';
  return {
    bmi,
    bmiLabel,
    bmr,
    tdee,
    bodyFatPct,
    bodyFatMethod,
    whr,
    leanMassKg,
    waterLiters,
    proteinGrams,
    carbsGrams,
    fatGrams,
    fiberGrams,
    effectiveTdee,
    baseIntakeKcal,
    intakeKcal,
    dailyDeficitKcal,
    macroPct: { carbs: carbsPct, protein: proteinPct, fat: fatPct },
    nutritionFormula,
    projectionText,
    projection,
    idealWeightMin,
    idealWeightMax,
    dailyKcalGoal,
    weeklyKcalGoal,
    formulaText: `BMR ${bmr} × ${pct}%（${bmiLabel}/${goalLabel}）≈ ${dailyKcalGoal} kcal`,
    tip: `BMI ${bmi}（${bmiLabel}）· 基础代谢 ${bmr} kcal · 推荐每日 ${dailyKcalGoal} kcal`,
  };
}

export interface CarbCycleTier {
  key: 'low' | 'mid' | 'high';
  label: '低碳日' | '中碳日' | '高碳日';
  daysLabel: string;
  kcal: number;
  carbsGrams: number;
  proteinGrams: number;
  fatGrams: number;
  fiberGrams: number;
  macroPct: { carbs: number; protein: number; fat: number };
}

export interface CarbCycleAdvice {
  stage: 'steady' | 'plateau' | 'low_bf' | 'fast_drop';
  shouldSwitch: boolean;
  shouldReturnToDual?: boolean;
  badge: string;
  headline: string;
  reason: string;
  tiers: CarbCycleTier[];
}

function daysBetweenDateStr(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

export function evaluateCarbCycleAdvice(input: {
  weights: Array<{ date: string; weightKg: number }>;
  weightKg: number;
  leanMassKg: number;
  bodyFatPct: number;
  sex: 'male' | 'female';
  fitnessGoal?: FitnessGoal;
  dietMode?: DietMode;
  cycleStartDate?: string;
  baseIntakeKcal: number;
  bmr: number;
}): CarbCycleAdvice | null {
  const goal = input.fitnessGoal ?? 'maintain';
  if (goal !== 'cut') return null;

  const lean = Math.max(30, input.leanMassKg);
  const lowKcal = Math.max(Math.round(input.bmr * 0.86), input.baseIntakeKcal - 180);
  const midKcal = input.baseIntakeKcal + 40;
  const highKcal = input.baseIntakeKcal + 260;

  const lowProtein = Math.round(lean * 2.35);
  const midProtein = Math.round(lean * 2.2);
  const highProtein = Math.round(lean * 2.15);

  const lowFat = Math.max(42, Math.round(lean * 0.85));
  const midFat = Math.max(38, Math.round(lean * 0.68));
  const highFat = Math.max(32, Math.round(lean * 0.52));

  const makeTier = (
    key: 'low' | 'mid' | 'high',
    label: '低碳日' | '中碳日' | '高碳日',
    daysLabel: string,
    kcal: number,
    carbsMin: number,
    proteinGrams: number,
    fatGrams: number,
  ): CarbCycleTier => {
    const carbsGrams = Math.max(carbsMin, Math.round((kcal - proteinGrams * 4 - fatGrams * 9) / 4));
    const cCal = carbsGrams * 4;
    const pCal = proteinGrams * 4;
    const fCal = fatGrams * 9;
    const tot = Math.max(1, cCal + pCal + fCal);
    const carbsPct = Math.round((cCal / tot) * 100);
    const proteinPct = Math.round((pCal / tot) * 100);
    const fatPct = Math.max(0, 100 - carbsPct - proteinPct);
    const fiberGrams = Math.min(38, Math.max(24, Math.round((kcal / 1000) * 15) + (key === 'low' ? 2 : 0)));
    return {
      key,
      label,
      daysLabel,
      kcal,
      carbsGrams,
      proteinGrams,
      fatGrams,
      fiberGrams,
      macroPct: { carbs: carbsPct, protein: proteinPct, fat: fatPct },
    };
  };

  const tiers: CarbCycleTier[] = [
    makeTier('low', '低碳日', '4天/轮 (1-1-·-1-1-·)', lowKcal, 70, lowProtein, lowFat),
    makeTier('mid', '中碳日', '1天/轮 (中强度力量)', midKcal, 90, midProtein, midFat),
    makeTier('high', '高碳日', '1天/轮 (练腿/回碳)', highKcal, 120, highProtein, highFat),
  ];

  const sorted = [...input.weights]
    .filter((w) => Number.isFinite(w.weightKg) && w.weightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (input.dietMode === 'cycle112113' && sorted.length >= 2) {
    const latest = sorted[sorted.length - 1];
    const cycleWeights = input.cycleStartDate
      ? sorted.filter((w) => w.date >= input.cycleStartDate!)
      : sorted.filter((w) => daysBetweenDateStr(w.date, latest.date) <= 21);
    if (cycleWeights.length >= 2) {
      const cycleSpan = daysBetweenDateStr(
        cycleWeights[0].date,
        cycleWeights[cycleWeights.length - 1].date,
      );
      const cycleDropKg =
        cycleWeights[0].weightKg - cycleWeights[cycleWeights.length - 1].weightKg;
      const cycleDropJin = Number((cycleDropKg * 2).toFixed(1));
      if (cycleSpan >= 6 && (cycleDropKg / cycleSpan) * 7 > 1.1) {
        return {
          stage: 'fast_drop',
          shouldSwitch: false,
          shouldReturnToDual: true,
          badge: '建议切回双日',
          headline: `112113 期间掉秤偏快（约 ${((cycleDropKg / cycleSpan) * 14).toFixed(1)} 斤/周），建议切回双日防掉肌`,
          reason: '每周掉重超过 2.2 斤容易流失肌肉与精力，切回双日循环保证训练日碳水更稳妥。',
          tiers,
        };
      }
      if (cycleSpan >= 12 && cycleDropKg >= 0.6) {
        return {
          stage: 'steady',
          shouldSwitch: false,
          shouldReturnToDual: true,
          badge: '破平台成功',
          headline: `已破平台瘦 ${cycleDropJin} 斤，可切回双日循环更轻松`,
          reason: `112113 已执行 ${cycleSpan} 天且体重重新稳步下降，平台期已打破，切回双日循环更好长期坚持。`,
          tiers,
        };
      }
    }
  }

  const lowBfThreshold = input.sex === 'male' ? 16 : 23;
  if (input.bodyFatPct <= lowBfThreshold) {
    return {
      stage: 'low_bf',
      shouldSwitch: true,
      badge: '体脂冲刺期',
      headline: '体脂已达精细塑形区，建议切到 112113 碳循环',
      reason: `当前体脂约 ${input.bodyFatPct}%（低于 ${lowBfThreshold}%），用 6 天高低碳波动循环（低-低-中-低-低-高）更能保住代谢与腹肌线条。`,
      tiers,
    };
  }

  if (sorted.length >= 2) {
    const latest = sorted[sorted.length - 1];
    const recent = sorted.filter((w) => daysBetweenDateStr(w.date, latest.date) <= 21);
    const spanDays = recent.length >= 2 ? daysBetweenDateStr(recent[0].date, latest.date) : 0;

    if (recent.length >= 3 && spanDays >= 12) {
      const midIdx = Math.floor(recent.length / 2);
      const earlySlice = recent.slice(0, midIdx);
      const lateSlice = recent.slice(midIdx);
      const earlyAvg = earlySlice.reduce((s, w) => s + w.weightKg, 0) / earlySlice.length;
      const lateAvg = lateSlice.reduce((s, w) => s + w.weightKg, 0) / lateSlice.length;
      const avgDropKg = earlyAvg - lateAvg;
      const netDropKg = recent[0].weightKg - latest.weightKg;
      const effectiveDropKg = Math.max(avgDropKg, netDropKg);
      const netDropJin = Number((netDropKg * 2).toFixed(1));

      if (effectiveDropKg < 0.3) {
        return {
          stage: 'plateau',
          shouldSwitch: true,
          badge: '检测到平台期',
          headline: `近 ${spanDays} 天体重停滞，建议切换 112113 碳循环破平台`,
          reason: `近 ${spanDays} 天体重从 ${recent[0].weightKg}kg 到 ${latest.weightKg}kg（净变化 ${netDropJin >= 0 ? `-${netDropJin}` : `+${Math.abs(netDropJin)}`} 斤，不足 0.6 斤），用 6 天高低碳波动重新拉升代谢。`,
          tiers,
        };
      }
    }

    if (recent.length >= 2 && spanDays >= 7) {
      const dropKg = recent[0].weightKg - latest.weightKg;
      const weeklyLossKg = (dropKg / spanDays) * 7;
      if (weeklyLossKg > 1.1) {
        return {
          stage: 'fast_drop',
          shouldSwitch: false,
          badge: '掉秤偏快',
          headline: `近期约掉 ${(weeklyLossKg * 2).toFixed(1)} 斤/周，可补 1 天高碳防掉肌`,
          reason: '每周掉重超过 2.2 斤容易流失肌肉与精力，练腿或高强度日可按右侧「高碳日」多补一碗主食稳住力量。',
          tiers,
        };
      }
    }

    if (recent.length >= 2 && spanDays >= 3 && recent[0].weightKg - latest.weightKg >= 0.2) {
      const lostJin = Number(((recent[0].weightKg - latest.weightKg) * 2).toFixed(1));
      return {
        stage: 'steady',
        shouldSwitch: false,
        badge: '监测正常',
        headline: `近 ${spanDays} 天稳步瘦 ${lostJin} 斤 · 当前双日循环最佳`,
        reason: `连续 12 天掉重不足 0.6 斤（平台期）或体脂降到 ${lowBfThreshold}% 以下时，会自动提醒切到 112113 碳循环。`,
        tiers,
      };
    }
  }

  return {
    stage: 'steady',
    shouldSwitch: false,
    badge: '监测中',
    headline: '体重自动监测中 · 当前双日循环最佳',
    reason: `连续 12 天掉重不足 0.6 斤（平台期）或体脂降到 ${lowBfThreshold}% 以下时，会自动提醒切到 112113 碳循环。`,
    tiers,
  };
}

const CYCLE_112113_SEQ: Array<'low' | 'mid' | 'high'> = ['low', 'low', 'mid', 'low', 'low', 'high'];
const CYCLE_112113_LABELS: Record<'low' | 'mid' | 'high', '低碳日' | '中碳日' | '高碳日'> = {
  low: '低碳日',
  mid: '中碳日',
  high: '高碳日',
};

export function getToday112113Slot(
  startDateStr?: string,
  todayStr?: string,
): { dayInCycle: number; key: 'low' | 'mid' | 'high'; label: '低碳日' | '中碳日' | '高碳日' } {
  if (!startDateStr || !todayStr) {
    return { dayInCycle: 1, key: 'low', label: '低碳日' };
  }
  const diff = Math.max(0, daysBetweenDateStr(startDateStr, todayStr));
  const idx = diff % 6;
  const key = CYCLE_112113_SEQ[idx];
  return { dayInCycle: idx + 1, key, label: CYCLE_112113_LABELS[key] };
}

export type SlowJogCadence = 180 | 190 | 200;

export interface CardioTriadResult {
  durationMin: number;
  distanceKm?: number;
  kcal: number;
  durationEstimated: boolean;
  distanceEstimated: boolean;
  kcalEstimated: boolean;
  supportsDistance: boolean;
  note: string;
}

interface CardioParamSpec {
  met: number;
  kmPerHour: number;
  kcalPerKmPerKg?: number;
  supportsDistance: boolean;
}

const CARDIO_TRIAD_SPECS: Record<string, CardioParamSpec> = {
  slow_walk: { met: 3.3, kmPerHour: 4.2, kcalPerKmPerKg: 0.62, supportsDistance: true },
  walking: { met: 4.3, kmPerHour: 5.5, kcalPerKmPerKg: 0.72, supportsDistance: true },
  running: { met: 8.8, kmPerHour: 9.0, kcalPerKmPerKg: 1.036, supportsDistance: true },
  cycling: { met: 7.5, kmPerHour: 18.0, kcalPerKmPerKg: 0.35, supportsDistance: true },
  jump_rope: { met: 10.5, kmPerHour: 0, supportsDistance: false },
  swimming: { met: 8.0, kmPerHour: 2.1, kcalPerKmPerKg: 3.8, supportsDistance: true },
  stair_climb: { met: 8.5, kmPerHour: 0, supportsDistance: false },
};

const SLOW_JOG_CADENCE_SPECS: Record<SlowJogCadence, CardioParamSpec> = {
  180: { met: 5.5, kmPerHour: 6.0, kcalPerKmPerKg: 0.9, supportsDistance: true },
  190: { met: 6.3, kmPerHour: 6.8, kcalPerKmPerKg: 0.94, supportsDistance: true },
  200: { met: 7.2, kmPerHour: 7.6, kcalPerKmPerKg: 0.98, supportsDistance: true },
};

export function resolveCardioTriad(input: {
  exerciseId: string;
  weightKg: number;
  cadence?: SlowJogCadence;
  manualDurationMin?: number;
  manualDistanceKm?: number;
  manualKcal?: number;
}): CardioTriadResult {
  const safeWeight = Math.max(35, Math.min(200, input.weightKg || 70));
  const cadence: SlowJogCadence = input.cadence ?? 180;
  const spec =
    input.exerciseId === 'slow_jog'
      ? SLOW_JOG_CADENCE_SPECS[cadence]
      : CARDIO_TRIAD_SPECS[input.exerciseId] ?? { met: 6.0, kmPerHour: 6.5, supportsDistance: true };

  const supportsDistance = spec.supportsDistance;
  const hasDur = typeof input.manualDurationMin === 'number' && Number.isFinite(input.manualDurationMin) && input.manualDurationMin > 0;
  const hasDist =
    supportsDistance &&
    typeof input.manualDistanceKm === 'number' &&
    Number.isFinite(input.manualDistanceKm) &&
    input.manualDistanceKm > 0;
  const hasKcal = typeof input.manualKcal === 'number' && Number.isFinite(input.manualKcal) && input.manualKcal > 0;

  if (input.exerciseId === 'custom_cardio') {
    if (!hasKcal && !hasDur) {
      return {
        durationMin: 0,
        distanceKm: undefined,
        kcal: 0,
        durationEstimated: false,
        distanceEstimated: false,
        kcalEstimated: true,
        supportsDistance: false,
        note: '输入额外消耗大卡（时长选填，不填不计入运动时长）',
      };
    }
    if (hasKcal) {
      const durationMin = hasDur ? Math.max(1, Math.round(input.manualDurationMin!)) : 0;
      return {
        durationMin,
        distanceKm: undefined,
        kcal: Math.max(1, Math.round(input.manualKcal!)),
        durationEstimated: false,
        distanceEstimated: false,
        kcalEstimated: false,
        supportsDistance: false,
        note: hasDur
          ? '已按手填大卡与时长记录额外消耗'
          : '已按手填大卡记录额外消耗（未填时长不影响时长趋势）',
      };
    }
    const durationMin = Math.max(1, Math.round(input.manualDurationMin!));
    const kcal = Math.max(1, Math.round(durationMin * ((5.0 * 3.5 * safeWeight) / 200)));
    return {
      durationMin,
      distanceKm: undefined,
      kcal,
      durationEstimated: false,
      distanceEstimated: false,
      kcalEstimated: true,
      supportsDistance: false,
      note: '已按时长估算额外消耗，建议直接填入大卡',
    };
  }

  if (!hasDur && !hasDist && !hasKcal) {
    return {
      durationMin: 0,
      distanceKm: supportsDistance ? 0 : undefined,
      kcal: 0,
      durationEstimated: true,
      distanceEstimated: supportsDistance,
      kcalEstimated: true,
      supportsDistance,
      note: '输入时长、公里或卡路里任意一项，其余项自动补全',
    };
  }

  const kcalPerMin = (spec.met * 3.5 * safeWeight) / 200;
  const kcalPerKm = spec.kcalPerKmPerKg ? spec.kcalPerKmPerKg * safeWeight : 0;

  let durationMin = hasDur ? Math.max(1, Math.round(input.manualDurationMin!)) : 0;
  let distanceKm = hasDist ? Number(input.manualDistanceKm!.toFixed(2)) : undefined;
  let kcal = hasKcal ? Math.max(1, Math.round(input.manualKcal!)) : 0;

  if (hasDur && hasDist && hasKcal) {
    // All 3 provided manually
  } else if (hasDur && hasDist) {
    kcal = Math.max(
      1,
      Math.round(kcalPerKm > 0 ? distanceKm! * kcalPerKm : durationMin * kcalPerMin),
    );
  } else if (hasDur && hasKcal) {
    distanceKm = supportsDistance
      ? Number(((durationMin / 60) * spec.kmPerHour).toFixed(2))
      : undefined;
  } else if (hasDist && hasKcal) {
    durationMin = Math.max(1, Math.round((distanceKm! / Math.max(0.5, spec.kmPerHour)) * 60));
  } else if (hasKcal) {
    durationMin = Math.max(1, Math.round(kcal / Math.max(0.5, kcalPerMin)));
    distanceKm = supportsDistance
      ? Number(
          (kcalPerKm > 0 ? kcal / kcalPerKm : (durationMin / 60) * spec.kmPerHour).toFixed(2),
        )
      : undefined;
  } else if (hasDur) {
    kcal = Math.max(1, Math.round(durationMin * kcalPerMin));
    distanceKm = supportsDistance
      ? Number(((durationMin / 60) * spec.kmPerHour).toFixed(2))
      : undefined;
  } else if (hasDist) {
    durationMin = Math.max(1, Math.round((distanceKm! / Math.max(0.5, spec.kmPerHour)) * 60));
    kcal = Math.max(
      1,
      Math.round(kcalPerKm > 0 ? distanceKm! * kcalPerKm : durationMin * kcalPerMin),
    );
  }

  const manualParts: string[] = [];
  if (hasDur) manualParts.push('时长');
  if (hasDist) manualParts.push('里程');
  if (hasKcal) manualParts.push('大卡');

  const estParts: string[] = [];
  if (!hasDur) estParts.push('时长');
  if (supportsDistance && !hasDist) estParts.push('里程');
  if (!hasKcal) estParts.push('大卡');

  const cadenceTag = input.exerciseId === 'slow_jog' ? `${cadence}步频` : '';
  const note =
    estParts.length === 0
      ? `已按手填${manualParts.join('·')}完整记录，趋势图表全部连贯`
      : `按手填${manualParts.join('·')}，已${cadenceTag ? `按${cadenceTag}` : ''}自动补全${estParts.join('·')}`;

  return {
    durationMin,
    distanceKm,
    kcal,
    durationEstimated: !hasDur,
    distanceEstimated: supportsDistance && !hasDist,
    kcalEstimated: !hasKcal,
    supportsDistance,
    note,
  };
}

export interface TargetWeightSimulation {
  mode: 'cut' | 'bulk' | 'same';
  currentWeightKg: number;
  targetWeightKg: number;
  weightDiffKg: number;
  weightDiffJin: number;
  estimatedDays: number;
  targetDateLabel: string;
  dailyEnergyDeltaKcal: number;
  totalEnergyKcal: number;
  currentBodyFatPct: number;
  projectedBodyFatPct: number;
  bodyFatDiffPct: number;
  bodyFatGrade: string;
  projectedFatKg: number;
  projectedLeanMassKg: number;
  targetBmi: number;
  targetBmiLabel: '偏瘦' | '标准' | '偏胖' | '偏高';
  targetBmr: number;
  targetTdee: number;
  targetIntakeKcal: number;
  targetProteinGrams: number;
  assumptionNote: string;
}

export function simulateTargetWeightPlan(input: {
  currentWeightKg: number;
  targetWeightKg: number;
  currentBodyFatPct: number;
  heightCm: number;
  age?: number;
  sex: 'male' | 'female';
  weeklyDaysGoal?: number;
  activityLevel?: ActivityLevel;
  dailyDeficitKcal: number;
  recentAvgBurnKcal?: number;
  plannedDailyBurnKcal?: number;
}): TargetWeightSimulation {
  const curW = Math.max(35, Math.min(200, input.currentWeightKg || 70));
  const tgtW = Math.max(35, Math.min(200, input.targetWeightKg || curW));
  const h = Math.max(130, Math.min(220, input.heightCm || 175));
  const age = Math.max(15, Math.min(80, input.age ?? 28));
  const daysPerWeek = Math.max(1, Math.min(7, input.weeklyDaysGoal ?? 4));
  const activity: ActivityLevel = input.activityLevel ?? 'light';
  const curBf = Math.max(4, Math.min(55, input.currentBodyFatPct));
  const hm = h / 100;

  const weightDiffKg = Number((tgtW - curW).toFixed(1));
  const weightDiffJin = Number((weightDiffKg * 2).toFixed(1));
  const mode: 'cut' | 'bulk' | 'same' =
    Math.abs(weightDiffKg) < 0.1 ? 'same' : weightDiffKg < 0 ? 'cut' : 'bulk';

  const curFatKg = curW * (curBf / 100);
  const minHealthyBf = input.sex === 'male' ? 6 : 13;
  let projectedFatKg = curFatKg;
  if (mode === 'cut') {
    // With >=3 strength sessions/wk, ~82% of weight lost comes from fat mass
    const fatLossShare = daysPerWeek >= 3 ? 0.82 : 0.72;
    projectedFatKg = Math.max(
      tgtW * (minHealthyBf / 100),
      curFatKg - Math.abs(weightDiffKg) * fatLossShare,
    );
  } else if (mode === 'bulk') {
    // Lean bulk with resistance training: ~45% fat / ~55% lean
    const fatGainShare = daysPerWeek >= 3 ? 0.45 : 0.6;
    projectedFatKg = Math.min(tgtW * 0.55, curFatKg + Math.abs(weightDiffKg) * fatGainShare);
  }

  const projectedBodyFatPct = Number(((projectedFatKg / tgtW) * 100).toFixed(1));
  const bodyFatDiffPct = Number((projectedBodyFatPct - curBf).toFixed(1));
  const projectedLeanMassKg = Number((tgtW - projectedFatKg).toFixed(1));

  const bodyFatGrade =
    input.sex === 'male'
      ? projectedBodyFatPct < 12
        ? '清晰腹肌'
        : projectedBodyFatPct < 16
          ? '运动精干'
          : projectedBodyFatPct < 21
            ? '健康标准'
            : '偏高待刷脂'
      : projectedBodyFatPct < 19
        ? '紧致马甲线'
        : projectedBodyFatPct < 24
          ? '运动纤细'
          : projectedBodyFatPct < 29
            ? '健康标准'
            : '偏高待刷脂';

  const targetBmi = Number((tgtW / (hm * hm)).toFixed(1));
  const targetBmiLabel: '偏瘦' | '标准' | '偏胖' | '偏高' =
    targetBmi < 18.5 ? '偏瘦' : targetBmi < 24 ? '标准' : targetBmi < 28 ? '偏胖' : '偏高';

  const targetBmr = Math.round(10 * tgtW + 6.25 * h - 5 * age + (input.sex === 'male' ? 5 : -161));
  const actMult = activity === 'sedentary' ? 1.2 : activity === 'moderate' ? 1.55 : 1.375;
  const targetTdee = Math.round(targetBmr * actMult);

  const avgWorkoutBurn =
    typeof input.recentAvgBurnKcal === 'number' && input.recentAvgBurnKcal > 0
      ? Math.round(input.recentAvgBurnKcal)
      : Math.round(input.plannedDailyBurnKcal ?? 260);

  // Account for slight metabolic adaptation toward target weight (~92% of current deficit)
  const rawDailyDelta =
    mode === 'cut'
      ? Math.max(250, Math.round(Math.max(300, input.dailyDeficitKcal) * 0.92))
      : mode === 'bulk'
        ? 280
        : 0;

  const totalEnergyKcal = Math.round(Math.abs(weightDiffKg) * 7700);
  const estimatedDays =
    mode === 'same' ? 0 : Math.max(1, Math.ceil(totalEnergyKcal / Math.max(150, rawDailyDelta)));

  const dt = new Date();
  dt.setDate(dt.getDate() + estimatedDays);
  const targetDateLabel =
    estimatedDays === 0
      ? '已达成'
      : dt.getFullYear() !== new Date().getFullYear()
        ? `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日`
        : `${dt.getMonth() + 1}月${dt.getDate()}日`;

  const targetEffectiveTdee = Math.round(targetTdee + avgWorkoutBurn * 0.5);
  const targetIntakeKcal =
    mode === 'cut'
      ? Math.max(Math.round(targetBmr * 0.92), Math.round((targetEffectiveTdee - 420) / 10) * 10)
      : mode === 'bulk'
        ? Math.round((targetEffectiveTdee + 250) / 10) * 10
        : Math.round(targetEffectiveTdee / 10) * 10;
  const targetProteinGrams = Math.round(projectedLeanMassKg * (mode === 'bulk' ? 2.3 : 2.1));

  const assumptionNote =
    mode === 'cut'
      ? `按每周 ${daysPerWeek} 练 · 综合日均缺口约 ${rawDailyDelta} kcal（含代谢微调）推算`
      : mode === 'bulk'
        ? `按每周 ${daysPerWeek} 练 · 干净增肌盈余约 +${rawDailyDelta} kcal/天 推算`
        : '目标体重与当前体重一致，保持当前训练节奏即可';

  return {
    mode,
    currentWeightKg: Number(curW.toFixed(1)),
    targetWeightKg: Number(tgtW.toFixed(1)),
    weightDiffKg,
    weightDiffJin,
    estimatedDays,
    targetDateLabel,
    dailyEnergyDeltaKcal: rawDailyDelta,
    totalEnergyKcal,
    currentBodyFatPct: curBf,
    projectedBodyFatPct,
    bodyFatDiffPct,
    bodyFatGrade,
    projectedFatKg: Number(projectedFatKg.toFixed(1)),
    projectedLeanMassKg,
    targetBmi,
    targetBmiLabel,
    targetBmr,
    targetTdee,
    targetIntakeKcal,
    targetProteinGrams,
    assumptionNote,
  };
}
