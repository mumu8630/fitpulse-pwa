import { createId } from '../db/database';
import type { CustomExercise, UserProfile, WorkoutItem } from '../db/types';
import { calculateItemCalories } from './calorieCalc';
import { findExerciseByText } from './exercises';

const CLAUSE_SPLIT_RE = /[，,、;；\n+]+|(?:\s*(?:然后|以及|加上|还有|并)\s*)/;

function cleanExerciseName(clause: string): string {
  return clause
    .replace(/(\d+(?:\.\d+)?)\s*(?:大卡|千卡|kcal|cal|卡路里|卡)/gi, '')
    .replace(/(\d+(?:\.\d+)?)\s*(?:公里|千米|km)/gi, '')
    .replace(/(\d+(?:\.\d+)?)\s*米/gi, '')
    .replace(/(\d+(?:\.\d+)?)\s*(?:分钟|分|min|小时)/gi, '')
    .replace(/半小时/g, '')
    .replace(/(\d+(?:\.\d+)?)\s*(?:kg|公斤|千克|磅|lbs?)/gi, '')
    .replace(/(\d+)\s*组\s*(?:每组)?\s*(\d+)\s*(?:个|次|下)?/gi, '')
    .replace(/(\d+)\s*[xX×*]\s*(\d+)/g, '')
    .replace(/(\d+)\s*(?:个|次|下|reps?)/gi, '')
    .replace(/(?:做了|练了|跑了|骑了|跳了|游了|消耗了|消耗|大约|约|一共|总共|共)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseWorkoutClause(
  clause: string,
  profile: UserProfile,
  customExercises: CustomExercise[] = [],
): WorkoutItem | null {
  const trimmed = clause.trim();
  if (!trimmed) return null;

  let explicitKcal: number | undefined;
  const kcalMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:大卡|千卡|kcal|cal|卡路里|卡)/i);
  if (kcalMatch) {
    explicitKcal = Number(kcalMatch[1]);
  }

  let distanceKm: number | undefined;
  const kmMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:公里|千米|km)/i);
  if (kmMatch) {
    distanceKm = Number(kmMatch[1]);
  } else {
    const meterMatch = trimmed.match(/(\d+)\s*米/);
    if (meterMatch && Number(meterMatch[1]) >= 200) {
      distanceKm = Number((Number(meterMatch[1]) / 1000).toFixed(2));
    }
  }

  let durationMin: number | undefined;
  if (trimmed.includes('半小时')) {
    durationMin = 30;
  } else {
    const hourMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*小时/);
    if (hourMatch) {
      durationMin = Math.round(Number(hourMatch[1]) * 60);
    } else {
      const minMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:分钟|分|min)/i);
      if (minMatch) {
        durationMin = Math.round(Number(minMatch[1]));
      }
    }
  }

  let weightKg: number | undefined;
  const kgMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:kg|公斤|千克)/i);
  if (kgMatch) {
    weightKg = Number(kgMatch[1]);
  } else {
    const lbMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:磅|lbs?)/i);
    if (lbMatch) {
      weightKg = Number((Number(lbMatch[1]) * 0.453592).toFixed(1));
    }
  }

  let sets: number | undefined;
  let reps: number | undefined;
  let totalReps: number | undefined;

  const setsRepsMatch =
    trimmed.match(/(\d+)\s*组\s*(?:每组)?\s*(\d+)\s*(?:个|次|下)?/) ??
    trimmed.match(/(\d+)\s*[xX×*]\s*(\d+)/);

  if (setsRepsMatch) {
    sets = Number(setsRepsMatch[1]);
    reps = Number(setsRepsMatch[2]);
    totalReps = sets * reps;
  } else {
    // Strip already-parsed units so we don't accidentally match numbers inside kg/km/kcal
    const strippedForReps = trimmed
      .replace(/(\d+(?:\.\d+)?)\s*(?:大卡|千卡|kcal|cal|卡路里|卡|公里|千米|km|米|分钟|分|min|小时|kg|公斤|千克|磅|lbs?)/gi, '');
    const repsMatch = strippedForReps.match(/(\d+)\s*(?:个|次|下|reps?)/i);
    if (repsMatch) {
      totalReps = Number(repsMatch[1]);
    }
  }

  const matched = findExerciseByText(trimmed, customExercises);

  if (!matched) {
    const hasMetrics =
      explicitKcal !== undefined ||
      distanceKm !== undefined ||
      durationMin !== undefined ||
      totalReps !== undefined;
    if (!hasMetrics) return null;

    const cleaned = cleanExerciseName(trimmed) || '自定义训练';
    const inferredType = distanceKm !== undefined || explicitKcal !== undefined ? 'cardio' : 'strength';
    const baseItem = {
      id: createId('item'),
      type: inferredType as 'cardio' | 'strength',
      exerciseId: `unmatched_${cleaned}`,
      name: cleaned,
      muscleGroup: (inferredType === 'cardio' ? '有氧' : '全身') as '有氧' | '全身',
      sets,
      reps,
      totalReps,
      weightKg,
      distanceKm,
      durationMin,
      explicitKcal,
      unmatched: true,
    };
    const { kcal, note } = calculateItemCalories(baseItem, profile, null);
    return {
      ...baseItem,
      estimatedKcal: kcal,
      estimationNote: note,
    };
  }

  const { def } = matched;
  let resolvedWeightKg = weightKg;
  if (resolvedWeightKg === undefined && def.dumbbellMode && profile.dumbbellWeightKg > 0) {
    resolvedWeightKg =
      def.dumbbellMode === 'pair'
        ? Number((profile.dumbbellWeightKg * 2).toFixed(1))
        : profile.dumbbellWeightKg;
  }

  const baseItem = {
    id: createId('item'),
    type: def.type,
    exerciseId: def.id,
    name: def.name,
    muscleGroup: def.muscleGroup,
    sets,
    reps,
    totalReps,
    weightKg: resolvedWeightKg,
    distanceKm,
    durationMin,
    explicitKcal,
    unmatched: false,
  };
  const { kcal, note } = calculateItemCalories(baseItem, profile, def);

  return {
    ...baseItem,
    estimatedKcal: kcal,
    estimationNote: note,
  };
}

export function parseWorkoutText(
  rawText: string,
  profile: UserProfile,
  customExercises: CustomExercise[] = [],
): WorkoutItem[] {
  const clauses = rawText
    .split(CLAUSE_SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: WorkoutItem[] = [];
  for (const clause of clauses) {
    const parsed = parseWorkoutClause(clause, profile, customExercises);
    if (parsed) {
      items.push(parsed);
    }
  }
  return items;
}
