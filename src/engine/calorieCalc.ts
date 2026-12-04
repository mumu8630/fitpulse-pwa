import type { UserProfile, WorkoutItem } from '../db/types';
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
