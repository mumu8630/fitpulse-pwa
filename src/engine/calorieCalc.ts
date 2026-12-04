import type { ActivityLevel, FitnessGoal, UserProfile, WorkoutItem } from '../db/types';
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

export function recommendCalorieGoals(input: {
  weightKg: number;
  heightCm: number;
  sex: 'male' | 'female';
  weeklyDaysGoal?: number;
  age?: number;
  fitnessGoal?: FitnessGoal;
  activityLevel?: ActivityLevel;
  waistCm?: number;
  neckCm?: number;
  hipCm?: number;
}): {
  bmi: number;
  bmiLabel: '偏瘦' | '标准' | '偏胖' | '偏高';
  bmr: number;
  tdee: number;
  bodyFatPct: number;
  bodyFatMethod: 'navy' | 'bmi';
  whr?: number;
  leanMassKg: number;
  waterLiters: number;
  proteinGrams: number;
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

  // Body Fat %: US Navy formula when valid circumferences provided, else Deurenberg BMI estimate
  let bodyFatPct: number;
  let bodyFatMethod: 'navy' | 'bmi' = 'bmi';
  const waist = input.waistCm;
  const neck = input.neckCm;
  const hip = input.hipCm;

  if (input.sex === 'male' && waist && neck && waist > neck + 2) {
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
  const proteinPerKg = goal === 'bulk' ? 2.0 : goal === 'cut' ? 1.8 : 1.5;
  const proteinGrams = Math.round(w * proteinPerKg);

  // Realistic daily workout burn: ~11%-21% of BMR depending on BMI + FitnessGoal
  const baseFactor = bmi >= 24 ? 0.18 : bmi < 18.5 ? 0.13 : 0.15;
  const goalAdj = goal === 'cut' ? 0.03 : goal === 'bulk' ? -0.02 : 0;
  const factor = Math.max(0.11, Math.min(0.22, baseFactor + goalAdj));
  const pct = Math.round(factor * 100);
  const dailyKcalGoal = Math.min(480, Math.max(150, Math.round((bmr * factor) / 10) * 10));
  const weeklyKcalGoal = dailyKcalGoal * days;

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
    idealWeightMin,
    idealWeightMax,
    dailyKcalGoal,
    weeklyKcalGoal,
    formulaText: `BMR ${bmr} × ${pct}%（${bmiLabel}/${goalLabel}）≈ ${dailyKcalGoal} kcal`,
    tip: `BMI ${bmi}（${bmiLabel}）· 基础代谢 ${bmr} kcal · 推荐每日 ${dailyKcalGoal} kcal`,
  };
}
