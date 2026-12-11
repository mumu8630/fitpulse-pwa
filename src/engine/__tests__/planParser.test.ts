import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, DEFAULT_SPLIT_PLAN } from '../../db/database';
import { buildCheckinSummary, parseSplitPlanText, resolvePlanExerciseWeight, resolveScheduleForDate, withPostponedDate } from '../planParser';

describe('planParser', () => {
  it('parses multi-day split text with dumbbell and bodyweight exercises', () => {
    const raw = `
Day 1 胸与三头
哑铃卧推 4组12个
俯卧撑 3组15个
Day 2 背与二头
哑铃划船 4组12个
引体向上 4组8个
Day 3 腿与肩
高脚杯深蹲 4组12个
侧平举 4组15个
    `;
    const plan = parseSplitPlanText(raw, DEFAULT_PROFILE);
    expect(plan.days).toHaveLength(3);
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0].useDumbbell).toBe('pair');
    expect(plan.days[1].exercises[0].useDumbbell).toBe('single');
    expect(plan.days[2].exercises[0].useDumbbell).toBe('single');
  });

  it('parses user inline 3-day split with reps x sets and preserves all exercises', () => {
    const raw = `Day1 胸+三头：反握飞鸟 15×5，窄距推肩 15×4，俯身提拉 15×4，西西里卷腹 15×4，仰卧蹬车 20×4，俯身侧提膝 20×4
Day2 背+二头：单臂划船 15×8，正手弯举 15×5
Day3 腿+肩：平板推胸 15×8，板凳臂屈伸 15×5`;
    const plan = parseSplitPlanText(raw, DEFAULT_PROFILE);
    expect(plan.days).toHaveLength(3);
    expect(plan.days[0].name).toBe('Day1 胸+三头');
    expect(plan.days[0].exercises).toHaveLength(6);
    expect(plan.days[0].exercises[0]).toMatchObject({
      name: '反握飞鸟',
      targetReps: 15,
      targetSets: 5,
      useDumbbell: 'pair',
    });
    expect(plan.days[1].exercises).toHaveLength(2);
    expect(plan.days[1].exercises[0]).toMatchObject({
      name: '哑铃划船',
      targetReps: 15,
      targetSets: 8,
      useDumbbell: 'single',
    });
    expect(plan.days[2].exercises).toHaveLength(2);
    expect(plan.days[2].exercises[0]).toMatchObject({
      name: '平板推胸',
      targetReps: 15,
      targetSets: 8,
      useDumbbell: 'pair',
    });
  });

  it('computes missed sets and applies global single dumbbell weight on check-in', () => {
    const profile = { ...DEFAULT_PROFILE, dumbbellWeightKg: 12.5 };
    const plan = parseSplitPlanText('Day 1 练胸\n哑铃卧推 4组12个\n俯卧撑 3组15个', profile);
    const day = plan.days[0];
    const summary = buildCheckinSummary(
      day,
      {
        [day.exercises[0].id]: { completedSets: 3, skipped: false }, // 缺 1 组
        [day.exercises[1].id]: { completedSets: 3, skipped: true },  // 跳过，缺 3 组
      },
      profile,
    );

    expect(summary.completedCount).toBe(1);
    expect(summary.totalCount).toBe(2);
    expect(summary.missedSets).toBe(4);
    expect(summary.items).toHaveLength(1);
    expect(summary.items[0].weightKg).toBe(25); // 12.5 * 2 (pair)
    expect(summary.totalKcal).toBeGreaterThanOrEqual(20);
  });

  it('resolves custom trainDays/restDays, legacy rules, upcoming, and rest days accurately', () => {
    const plan3on1off = {
      ...DEFAULT_SPLIT_PLAN,
      schedule: { startDate: '2026-12-04', trainDays: 3, restDays: 1 },
    };
    // Day 1 (startDate)
    expect(resolveScheduleForDate('2026-12-04', plan3on1off)).toMatchObject({ status: 'train', dayIndex: 0 });
    // Yesterday started -> today is Day 2
    expect(resolveScheduleForDate('2026-12-05', plan3on1off)).toMatchObject({ status: 'train', dayIndex: 1 });
    // Day 3
    expect(resolveScheduleForDate('2026-12-06', plan3on1off)).toMatchObject({ status: 'train', dayIndex: 2 });
    // Day 4 -> Rest!
    expect(resolveScheduleForDate('2026-12-07', plan3on1off)).toMatchObject({ status: 'rest', cycleNumber: 1 });
    // Day 5 -> Loops back to Day 1 of cycle 2
    expect(resolveScheduleForDate('2026-12-08', plan3on1off)).toMatchObject({
      status: 'train',
      dayIndex: 0,
      cycleNumber: 2,
    });
    // Future start date
    expect(resolveScheduleForDate('2026-12-02', plan3on1off)).toMatchObject({ status: 'upcoming', daysUntil: 2 });

    // Custom 4 train / 2 rest: Day 4 trains Day 1 (index 0), Day 5-6 rest
    const plan4on2off = {
      ...DEFAULT_SPLIT_PLAN,
      schedule: { startDate: '2026-12-04', trainDays: 4, restDays: 2 },
    };
    expect(resolveScheduleForDate('2026-12-07', plan4on2off)).toMatchObject({ status: 'train', dayIndex: 0 });
    expect(resolveScheduleForDate('2026-12-08', plan4on2off)).toMatchObject({ status: 'rest', restDayInCycle: 1 });
    expect(resolveScheduleForDate('2026-12-09', plan4on2off)).toMatchObject({ status: 'rest', restDayInCycle: 2 });

    // 2on1off: Day 3 is rest, Day 4 is Day 3 exercise (index 2)
    const plan2on1off = {
      ...DEFAULT_SPLIT_PLAN,
      schedule: { startDate: '2026-12-04', trainDays: 2, restDays: 1 },
    };
    expect(resolveScheduleForDate('2026-12-06', plan2on1off)).toMatchObject({ status: 'rest' });
    expect(resolveScheduleForDate('2026-12-07', plan2on1off)).toMatchObject({ status: 'train', dayIndex: 2 });
  });

  it('resolves per-exercise customWeightKg before falling back to global dumbbell weight', () => {
    const profile = { ...DEFAULT_PROFILE, dumbbellWeightKg: 10 };
    expect(
      resolvePlanExerciseWeight(
        {
          id: 'e1',
          exerciseId: 'flat_chest_press',
          name: '平板推胸',
          muscleGroup: '胸',
          targetSets: 4,
          targetReps: 15,
          useDumbbell: 'pair',
          customWeightKg: 15,
        },
        profile,
      ),
    ).toBe(30);

    expect(
      resolvePlanExerciseWeight(
        {
          id: 'e2',
          exerciseId: 'one_arm_row',
          name: '单臂划船',
          muscleGroup: '背',
          targetSets: 4,
          targetReps: 15,
          useDumbbell: 'single',
          customWeightKg: 12.5,
        },
        profile,
      ),
    ).toBe(12.5);

    expect(
      resolvePlanExerciseWeight(
        {
          id: 'e3',
          exerciseId: 'push_up',
          name: '俯卧撑',
          muscleGroup: '胸',
          targetSets: 4,
          targetReps: 15,
        },
        profile,
      ),
    ).toBeUndefined();
  });

  it('shifts subsequent training and rest days when postponedDates are present', () => {
    const basePlan = {
      ...DEFAULT_SPLIT_PLAN,
      schedule: {
        startDate: '2026-12-04',
        trainDays: 3,
        restDays: 1,
        postponedDates: ['2026-12-05', '2026-12-01'],
      },
    };
    expect(resolveScheduleForDate('2026-12-04', basePlan)).toMatchObject({ status: 'train', dayIndex: 0 });
    expect(resolveScheduleForDate('2026-12-05', basePlan)).toMatchObject({
      status: 'rest',
      isPostponed: true,
      postponedDayName: DEFAULT_SPLIT_PLAN.days[1].name,
    });
    expect(resolveScheduleForDate('2026-12-06', basePlan)).toMatchObject({ status: 'train', dayIndex: 1 });
    expect(resolveScheduleForDate('2026-12-07', basePlan)).toMatchObject({ status: 'train', dayIndex: 2 });
    expect(resolveScheduleForDate('2026-12-08', basePlan)).toMatchObject({ status: 'rest', cycleNumber: 1 });
    expect(resolveScheduleForDate('2026-12-09', basePlan)).toMatchObject({
      status: 'train',
      dayIndex: 0,
      cycleNumber: 2,
    });

    const twoDayPlan = {
      ...DEFAULT_SPLIT_PLAN,
      schedule: {
        startDate: '2026-12-04',
        trainDays: 3,
        restDays: 1,
        postponedDates: ['2026-12-05', '2026-12-06'],
      },
    };
    expect(resolveScheduleForDate('2026-12-07', twoDayPlan)).toMatchObject({ status: 'train', dayIndex: 1 });
    expect(resolveScheduleForDate('2026-12-08', twoDayPlan)).toMatchObject({ status: 'train', dayIndex: 2 });
    expect(resolveScheduleForDate('2026-12-09', twoDayPlan)).toMatchObject({ status: 'rest' });

    const added = withPostponedDate({ startDate: '2026-12-04', trainDays: 3, restDays: 1 }, '2026-12-05', true);
    expect(added.postponedDates).toEqual(['2026-12-05']);
    const addedDup = withPostponedDate(added, '2026-12-05', true);
    expect(addedDup.postponedDates).toEqual(['2026-12-05']);
    const removed = withPostponedDate(addedDup, '2026-12-05', false);
    expect(removed.postponedDates).toBeUndefined();
  });
});
