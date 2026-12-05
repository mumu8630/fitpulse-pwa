import { describe, expect, it } from 'vitest';
import type { PlanExercise } from '../../db/types';
import {
  completeOneSet,
  initSessionProgress,
  toCheckinStates,
  undoOneSet,
} from '../workoutSession';

const SAMPLE_EXERCISES: PlanExercise[] = [
  {
    id: 'ex_1',
    exerciseId: 'dumbbell_row',
    name: '单臂划船',
    muscleGroup: '背',
    targetSets: 4,
    targetReps: 15,
    useDumbbell: 'single',
  },
  {
    id: 'ex_2',
    exerciseId: 'overhand_curl',
    name: '正手弯举',
    muscleGroup: '手臂',
    targetSets: 2,
    targetReps: 15,
    useDumbbell: 'pair',
  },
];

describe('workoutSession', () => {
  it('increments sets step by step and detects last set of exercise', () => {
    let progress = initSessionProgress(SAMPLE_EXERCISES);

    // Complete 3 sets out of 4 -> next is the 4th set
    for (let i = 0; i < 3; i++) {
      const res = completeOneSet(SAMPLE_EXERCISES, progress, 'ex_1');
      progress = res.nextProgress;
      expect(res.isLastSetOfExercise).toBe(false);
      expect(res.isAllCompleted).toBe(false);
    }
    expect(progress.ex_1).toBe(3);

    // 4th click completes ex_1 and points to ex_2
    const fourth = completeOneSet(SAMPLE_EXERCISES, progress, 'ex_1');
    expect(fourth.completedSets).toBe(4);
    expect(fourth.isLastSetOfExercise).toBe(true);
    expect(fourth.nextUnfinishedExerciseId).toBe('ex_2');
    expect(fourth.isAllCompleted).toBe(false);
  });

  it('marks isAllCompleted true when all exercises reach target sets', () => {
    let progress = initSessionProgress(SAMPLE_EXERCISES, { ex_1: 4, ex_2: 1 });
    const res = completeOneSet(SAMPLE_EXERCISES, progress, 'ex_2');
    progress = res.nextProgress;

    expect(res.completedSets).toBe(2);
    expect(res.isLastSetOfExercise).toBe(true);
    expect(res.nextUnfinishedExerciseId).toBeNull();
    expect(res.isAllCompleted).toBe(true);
  });

  it('floors undoOneSet at 0 and maps partial progress to CheckinState', () => {
    let progress = initSessionProgress(SAMPLE_EXERCISES, { ex_1: 2, ex_2: 0 });
    progress = undoOneSet(progress, 'ex_1');
    progress = undoOneSet(progress, 'ex_2');

    expect(progress.ex_1).toBe(1);
    expect(progress.ex_2).toBe(0);

    const checkin = toCheckinStates(SAMPLE_EXERCISES, progress);
    expect(checkin.ex_1).toEqual({ completedSets: 1, skipped: false });
    expect(checkin.ex_2).toEqual({ completedSets: 0, skipped: true });
  });
});
