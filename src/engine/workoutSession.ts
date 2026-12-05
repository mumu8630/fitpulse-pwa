import type { PlanExercise } from '../db/types';
import type { CheckinState } from './planParser';

export function initSessionProgress(
  exercises: PlanExercise[],
  existing?: Record<string, number>,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const ex of exercises) {
    const prev = existing?.[ex.id] ?? 0;
    next[ex.id] = Math.max(0, Math.floor(prev));
  }
  return next;
}

export interface CompleteSetResult {
  nextProgress: Record<string, number>;
  completedSets: number;
  targetSets: number;
  isLastSetOfExercise: boolean;
  nextUnfinishedExerciseId: string | null;
  isAllCompleted: boolean;
}

export function completeOneSet(
  exercises: PlanExercise[],
  progress: Record<string, number>,
  exerciseId: string,
): CompleteSetResult {
  const ex = exercises.find((e) => e.id === exerciseId);
  const targetSets = ex?.targetSets ?? 1;
  const current = Math.max(0, progress[exerciseId] ?? 0);
  const completedSets = Math.min(targetSets + 5, current + 1);
  const nextProgress: Record<string, number> = {
    ...progress,
    [exerciseId]: completedSets,
  };

  const isLastSetOfExercise = completedSets >= targetSets;

  const currentIdx = exercises.findIndex((e) => e.id === exerciseId);
  let nextUnfinishedExerciseId: string | null = null;
  for (let offset = 1; offset <= exercises.length; offset++) {
    const candidate = exercises[(Math.max(0, currentIdx) + offset) % exercises.length];
    if (candidate && candidate.id !== exerciseId) {
      const done = nextProgress[candidate.id] ?? 0;
      if (done < candidate.targetSets) {
        nextUnfinishedExerciseId = candidate.id;
        break;
      }
    }
  }

  const isAllCompleted =
    exercises.length > 0 && exercises.every((item) => (nextProgress[item.id] ?? 0) >= item.targetSets);

  return {
    nextProgress,
    completedSets,
    targetSets,
    isLastSetOfExercise,
    nextUnfinishedExerciseId,
    isAllCompleted,
  };
}

export function undoOneSet(
  progress: Record<string, number>,
  exerciseId: string,
): Record<string, number> {
  const current = Math.max(0, progress[exerciseId] ?? 0);
  return {
    ...progress,
    [exerciseId]: Math.max(0, current - 1),
  };
}

export function toCheckinStates(
  exercises: PlanExercise[],
  progress: Record<string, number>,
): Record<string, CheckinState> {
  const result: Record<string, CheckinState> = {};
  for (const ex of exercises) {
    const completed = Math.max(0, progress[ex.id] ?? 0);
    result[ex.id] = {
      completedSets: completed,
      skipped: completed === 0,
    };
  }
  return result;
}
