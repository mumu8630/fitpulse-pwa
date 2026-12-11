import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../db/database';
import { calculateItemCalories, evaluateCarbCycleAdvice, formatBurnSpeedup, getToday112113Slot, recommendCalorieGoals } from '../calorieCalc';
import { BUILTIN_EXERCISES } from '../exercises';

describe('calorieCalc', () => {
  it('computes running calories accurately by body weight and distance', () => {
    const runDef = BUILTIN_EXERCISES.find((e) => e.id === 'running')!;
    const res = calculateItemCalories(
      {
        id: '1',
        type: 'cardio',
        exerciseId: 'running',
        name: '跑步',
        muscleGroup: '有氧',
        distanceKm: 5,
      },
      { ...DEFAULT_PROFILE, weightKg: 70 },
      runDef,
    );
    expect(res.kcal).toBe(Math.round(70 * 5 * 1.036));
  });

  it('scales strength calories upward with heavier external load and compound exercises', () => {
    const bench = BUILTIN_EXERCISES.find((e) => e.id === 'bench_press')!;
    const light = calculateItemCalories(
      {
        id: '2',
        type: 'strength',
        exerciseId: 'bench_press',
        name: '杠铃卧推',
        muscleGroup: '胸',
        sets: 4,
        reps: 10,
        totalReps: 40,
        weightKg: 30,
      },
      DEFAULT_PROFILE,
      bench,
    );
    const heavy = calculateItemCalories(
      {
        id: '3',
        type: 'strength',
        exerciseId: 'bench_press',
        name: '杠铃卧推',
        muscleGroup: '胸',
        sets: 4,
        reps: 10,
        totalReps: 40,
        weightKg: 80,
      },
      DEFAULT_PROFILE,
      bench,
    );
    expect(heavy.kcal).toBeGreaterThan(light.kcal);

    const burpee = BUILTIN_EXERCISES.find((e) => e.id === 'burpee')!;
    const crunch = BUILTIN_EXERCISES.find((e) => e.id === 'crunch')!;
    const burpeeKcal = calculateItemCalories(
      { id: '4', type: 'strength', exerciseId: 'burpee', name: '波比跳', muscleGroup: '全身', totalReps: 30 },
      DEFAULT_PROFILE,
      burpee,
    );
    const crunchKcal = calculateItemCalories(
      { id: '5', type: 'strength', exerciseId: 'crunch', name: '卷腹', muscleGroup: '核心', totalReps: 30 },
      DEFAULT_PROFILE,
      crunch,
    );
    expect(burpeeKcal.kcal).toBeGreaterThan(crunchKcal.kcal);
  });

  it('recommends realistic daily and weekly calorie goals from height, weight, and sex', () => {
    const male = recommendCalorieGoals({ weightKg: 75, heightCm: 178, sex: 'male', weeklyDaysGoal: 4 });
    const female = recommendCalorieGoals({ weightKg: 55, heightCm: 163, sex: 'female', weeklyDaysGoal: 4 });
    expect(male.dailyKcalGoal).toBeGreaterThanOrEqual(200);
    expect(male.dailyKcalGoal).toBeLessThanOrEqual(450);
    expect(male.dailyKcalGoal).toBeGreaterThan(female.dailyKcalGoal);
    expect(male.weeklyKcalGoal).toBe(male.dailyKcalGoal * 4);
    expect(male.bmiLabel).toBe('标准');
    expect(male.idealWeightMax).toBeGreaterThan(male.idealWeightMin);
  });

  it('computes US Navy body fat, WHR, and adjusts protein/burn by fitnessGoal', () => {
    const cut = recommendCalorieGoals({
      weightKg: 75,
      heightCm: 178,
      sex: 'male',
      fitnessGoal: 'cut',
      activityLevel: 'moderate',
      waistCm: 80,
      neckCm: 38,
      hipCm: 95,
    });
    const bulk = recommendCalorieGoals({
      weightKg: 75,
      heightCm: 178,
      sex: 'male',
      fitnessGoal: 'bulk',
      activityLevel: 'sedentary',
    });
    expect(cut.bodyFatMethod).toBe('navy');
    expect(cut.whr).toBeCloseTo(0.84, 2);
    expect(cut.tdee).toBeGreaterThan(bulk.tdee);
    expect(cut.dailyKcalGoal).toBeGreaterThan(bulk.dailyKcalGoal);
    expect(bulk.proteinGrams).toBeGreaterThan(cut.proteinGrams);
  });

  it('computes daily intake calories and macro targets (carbs, protein, fat, fiber) by goal & frequency', () => {
    const base = { weightKg: 70, heightCm: 175, sex: 'male' as const, age: 28, weeklyDaysGoal: 4 };
    const cut = recommendCalorieGoals({ ...base, fitnessGoal: 'cut' });
    const maintain = recommendCalorieGoals({ ...base, fitnessGoal: 'maintain' });
    const bulk = recommendCalorieGoals({ ...base, fitnessGoal: 'bulk' });
    const highFreq = recommendCalorieGoals({ ...base, fitnessGoal: 'maintain', weeklyDaysGoal: 6 });
    const lowcarbCut = recommendCalorieGoals({
      weightKg: 78.4,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      activityLevel: 'sedentary',
      dietStyle: 'lowcarb',
    });
    const balancedCut = recommendCalorieGoals({
      weightKg: 78.4,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      activityLevel: 'sedentary',
      dietStyle: 'balanced',
    });

    expect(cut.intakeKcal).toBeLessThan(maintain.intakeKcal);
    expect(maintain.intakeKcal).toBeLessThan(bulk.intakeKcal);
    expect(highFreq.effectiveTdee).toBeGreaterThan(maintain.effectiveTdee);
    expect(highFreq.proteinGrams).toBeGreaterThan(maintain.proteinGrams);
    expect(balancedCut.intakeKcal).toBeLessThanOrEqual(1800);
    expect(balancedCut.fatGrams).toBeLessThanOrEqual(45);
    expect(lowcarbCut.carbsGrams).toBeLessThan(balancedCut.carbsGrams);
    expect(lowcarbCut.proteinGrams).toBeGreaterThan(balancedCut.proteinGrams);
    expect(maintain.fiberGrams).toBeGreaterThanOrEqual(24);
    expect(maintain.macroPct.carbs + maintain.macroPct.protein + maintain.macroPct.fat).toBe(100);

    const trainDay = recommendCalorieGoals({ ...base, fitnessGoal: 'cut', dayType: 'train' });
    const restDay = recommendCalorieGoals({ ...base, fitnessGoal: 'cut', dayType: 'rest' });
    expect(trainDay.intakeKcal).toBeGreaterThan(restDay.intakeKcal);
    expect(trainDay.carbsGrams).toBeGreaterThan(restDay.carbsGrams);
    expect(trainDay.projectionText).toContain('预计瘦 1 斤');

    const realHigh = recommendCalorieGoals({
      ...base,
      fitnessGoal: 'cut',
      dayType: 'train',
      recentAvgBurnKcal: 450,
      recentActiveDays: 6,
    });
    const realLow = recommendCalorieGoals({
      ...base,
      fitnessGoal: 'cut',
      dayType: 'train',
      recentAvgBurnKcal: 120,
      recentActiveDays: 6,
    });
    expect(realHigh.projection.sourceLabel).toBe('近14天实测');
    expect(realHigh.projection.detail).not.toBe(realLow.projection.detail);
  });

  it('monitors weight trend and recommends 112113 carb cycling on plateau or low body fat', () => {
    const common = {
      weightKg: 78.2,
      leanMassKg: 61.5,
      bodyFatPct: 21.4,
      sex: 'male' as const,
      fitnessGoal: 'cut' as const,
      baseIntakeKcal: 1690,
      bmr: 1710,
    };

    const steady = evaluateCarbCycleAdvice({
      ...common,
      weights: [
        { date: '2026-12-01', weightKg: 78.8 },
        { date: '2026-12-08', weightKg: 78.2 },
      ],
    });
    expect(steady?.stage).toBe('steady');
    expect(steady?.shouldSwitch).toBe(false);

    const plateau = evaluateCarbCycleAdvice({
      ...common,
      weights: [
        { date: '2026-11-24', weightKg: 78.3 },
        { date: '2026-12-01', weightKg: 78.2 },
        { date: '2026-12-08', weightKg: 78.2 },
      ],
    });
    expect(plateau?.stage).toBe('plateau');
    expect(plateau?.shouldSwitch).toBe(true);
    expect(plateau?.tiers).toHaveLength(3);

    const lowBf = evaluateCarbCycleAdvice({
      ...common,
      bodyFatPct: 15.2,
      weights: [{ date: '2026-12-08', weightKg: 68 }],
    });
    expect(lowBf?.stage).toBe('low_bf');
    expect(lowBf?.shouldSwitch).toBe(true);

    expect(getToday112113Slot('2026-12-01', '2026-12-01').key).toBe('low');
    expect(getToday112113Slot('2026-12-01', '2026-12-03').key).toBe('mid');
    expect(getToday112113Slot('2026-12-01', '2026-12-06').key).toBe('high');
    expect(getToday112113Slot('2026-12-01', '2026-12-07').dayInCycle).toBe(1);

    const brokenPlateau = evaluateCarbCycleAdvice({
      ...common,
      dietMode: 'cycle112113',
      cycleStartDate: '2026-11-24',
      weights: [
        { date: '2026-11-24', weightKg: 78.2 },
        { date: '2026-12-08', weightKg: 77.3 },
      ],
    });
    expect(brokenPlateau?.shouldReturnToDual).toBe(true);
    expect(brokenPlateau?.badge).toBe('破平台成功');

    const fastIn112113 = evaluateCarbCycleAdvice({
      ...common,
      dietMode: 'cycle112113',
      cycleStartDate: '2026-12-01',
      weights: [
        { date: '2026-12-01', weightKg: 78.2 },
        { date: '2026-12-08', weightKg: 76.7 },
      ],
    });
    expect(fastIn112113?.shouldReturnToDual).toBe(true);
    expect(fastIn112113?.stage).toBe('fast_drop');
  });

  it('explains exercise burn speedup in projection.speedup and formatBurnSpeedup', () => {
    expect(formatBurnSpeedup(0, 500)).toBeNull();
    const subDay = formatBurnSpeedup(250, 500);
    expect(subDay).toMatchObject({ days: 0.5, hours: 12, shortLabel: '提速 12 小时', compactLabel: '提速 12h' });
    const multiDay = formatBurnSpeedup(1000, 500);
    expect(multiDay).toMatchObject({ days: 2, hours: 48, shortLabel: '提速 2 天（48 小时）', compactLabel: '提速 2天' });

    const planned = recommendCalorieGoals({
      weightKg: 78.2,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      recentActiveDays: 1,
      recentAvgBurnKcal: 120,
    });
    expect(planned.projection.speedup?.savedDays).toBeGreaterThan(0);
    expect(planned.projection.speedup?.savedHours).toBeGreaterThan(0);
    expect(planned.projection.burnNote).toContain('瘦1斤周期');

    const real = recommendCalorieGoals({
      weightKg: 78.2,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      recentActiveDays: 6,
      recentSpanDays: 10,
      recentAvgBurnKcal: 260,
    });
    expect(real.projection.speedup?.isRealBurn).toBe(true);
    expect(real.projection.speedup?.usedBurnKcal).toBe(260);
    expect(real.projection.speedup?.savedSeconds).toBeGreaterThan(0);
    expect(real.projection.speedup?.savedDurationText).toMatch(/[天时分秒]/);
    expect(real.projection.badge).toContain('预计');
    expect(real.projection.detail).toContain('瘦1斤');

    const withCheat = recommendCalorieGoals({
      weightKg: 78.2,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      recentActiveDays: 6,
      recentSpanDays: 10,
      recentAvgBurnKcal: 260,
      recentAvgExtraIntakeKcal: 100,
    });
    expect(withCheat.dailyDeficitKcal).toBeLessThan(real.dailyDeficitKcal);
    expect(withCheat.projection.speedup!.actualDaysInt).toBeGreaterThanOrEqual(
      real.projection.speedup!.actualDaysInt,
    );
  });
});
