import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../db/database';
import {
  calculateItemCalories,
  evaluateCarbCycleAdvice,
  formatBurnSpeedup,
  getToday112113Slot,
  recommendCalorieGoals,
  resolveCardioTriad,
  simulateTargetWeightPlan,
} from '../calorieCalc';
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
    expect(trainDay.projectionText).toContain('瘦 1 斤');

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

    const realDropNotPlateau = evaluateCarbCycleAdvice({
      ...common,
      weights: [
        { date: '2026-12-07', weightKg: 78.5 },
        { date: '2026-12-08', weightKg: 77.8 },
        { date: '2026-12-15', weightKg: 77.9 },
        { date: '2026-12-28', weightKg: 77.8 },
      ],
    });
    expect(realDropNotPlateau?.stage).toBe('steady');
    expect(realDropNotPlateau?.shouldSwitch).toBe(false);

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

  it('computes anchor-based speedup and cheat-meal offset since latest weight date', () => {
    expect(formatBurnSpeedup(0, 500)).toBeNull();
    const subDay = formatBurnSpeedup(250, 500);
    expect(subDay).toMatchObject({ days: 0.5, hours: 12, shortLabel: '提速 12 小时', compactLabel: '提速 12h' });
    const multiDay = formatBurnSpeedup(1000, 500);
    expect(multiDay).toMatchObject({ days: 2, hours: 48, shortLabel: '提速 2 天（48 小时）', compactLabel: '提速 2天' });

    const withBurn = recommendCalorieGoals({
      weightKg: 78.2,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      todayStr: '2026-12-11',
      anchorWeightDate: '2026-12-07',
      burnSinceWeightKcal: 1200,
      cheatSinceWeightKcal: 0,
    });
    expect(withBurn.projection.speedup?.elapsedDays).toBe(4);
    expect(withBurn.projection.speedup?.savedSeconds).toBeGreaterThan(0);
    expect(withBurn.projection.speedup?.savedDurationText).toMatch(/[天时分秒]/);
    expect(withBurn.projection.badge).toContain('还剩');

    const withCheat = recommendCalorieGoals({
      weightKg: 78.2,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      todayStr: '2026-12-11',
      anchorWeightDate: '2026-12-07',
      burnSinceWeightKcal: 1200,
      cheatSinceWeightKcal: 600,
    });
    expect(withCheat.projection.speedup!.savedSeconds).toBeLessThan(
      withBurn.projection.speedup!.savedSeconds,
    );

    const netDelay = recommendCalorieGoals({
      weightKg: 78.2,
      heightCm: 173,
      sex: 'male',
      age: 26,
      weeklyDaysGoal: 6,
      fitnessGoal: 'cut',
      todayStr: '2026-12-11',
      anchorWeightDate: '2026-12-07',
      burnSinceWeightKcal: 300,
      cheatSinceWeightKcal: 900,
    });
    expect(netDelay.projection.speedup!.savedSeconds).toBeLessThan(0);
    expect(netDelay.projection.badge).toContain('+');
  });

  it('auto-completes cardio triad (duration, distance, kcal) for slow_jog cadences and manual overrides', () => {
    const fromKcalOnly = resolveCardioTriad({
      exerciseId: 'slow_jog',
      weightKg: 78,
      cadence: 190,
      manualKcal: 269,
    });
    expect(fromKcalOnly.kcal).toBe(269);
    expect(fromKcalOnly.kcalEstimated).toBe(false);
    expect(fromKcalOnly.durationEstimated).toBe(true);
    expect(fromKcalOnly.distanceEstimated).toBe(true);
    expect(fromKcalOnly.durationMin).toBeGreaterThan(20);
    expect(fromKcalOnly.distanceKm).toBeGreaterThan(2);

    const c180 = resolveCardioTriad({
      exerciseId: 'slow_jog',
      weightKg: 78,
      cadence: 180,
      manualDurationMin: 30,
    });
    const c200 = resolveCardioTriad({
      exerciseId: 'slow_jog',
      weightKg: 78,
      cadence: 200,
      manualDurationMin: 30,
    });
    expect(c200.kcal).toBeGreaterThan(c180.kcal);
    expect(c200.distanceKm!).toBeGreaterThan(c180.distanceKm!);

    const allManual = resolveCardioTriad({
      exerciseId: 'slow_jog',
      weightKg: 78,
      cadence: 190,
      manualDurationMin: 35,
      manualDistanceKm: 4.1,
      manualKcal: 280,
    });
    expect(allManual).toMatchObject({
      durationMin: 35,
      distanceKm: 4.1,
      kcal: 280,
      durationEstimated: false,
      distanceEstimated: false,
      kcalEstimated: false,
    });

    const ropeFromKcal = resolveCardioTriad({
      exerciseId: 'jump_rope',
      weightKg: 78,
      manualKcal: 200,
    });
    expect(ropeFromKcal.distanceKm).toBeUndefined();
    expect(ropeFromKcal.durationMin).toBeGreaterThan(10);

    const customOnlyKcal = resolveCardioTriad({
      exerciseId: 'custom_cardio',
      weightKg: 78,
      manualKcal: 180,
    });
    expect(customOnlyKcal).toMatchObject({
      kcal: 180,
      durationMin: 0,
      distanceKm: undefined,
      supportsDistance: false,
      kcalEstimated: false,
    });

    const customWithDur = resolveCardioTriad({
      exerciseId: 'custom_cardio',
      weightKg: 78,
      manualKcal: 220,
      manualDurationMin: 35,
    });
    expect(customWithDur).toMatchObject({
      kcal: 220,
      durationMin: 35,
      distanceKm: undefined,
      supportsDistance: false,
    });
  });

  it('prefers manual bodyFatPct and simulates target weight days & projected body fat', () => {
    const manualRec = recommendCalorieGoals({
      weightKg: 78,
      heightCm: 175,
      sex: 'male',
      age: 28,
      weeklyDaysGoal: 5,
      fitnessGoal: 'cut',
      bodyFatPct: 19.5,
    });
    expect(manualRec.bodyFatPct).toBe(19.5);
    expect(manualRec.bodyFatMethod).toBe('manual');

    const sim = simulateTargetWeightPlan({
      currentWeightKg: 78,
      targetWeightKg: 70,
      currentBodyFatPct: 19.5,
      heightCm: 175,
      age: 28,
      sex: 'male',
      weeklyDaysGoal: 5,
      dailyDeficitKcal: 650,
    });
    expect(sim.mode).toBe('cut');
    expect(sim.weightDiffKg).toBe(-8);
    expect(sim.estimatedDays).toBeGreaterThan(60);
    expect(sim.projectedBodyFatPct).toBeLessThan(19.5);
    expect(sim.projectedLeanMassKg).toBeGreaterThan(55);
    expect(sim.targetBmi).toBeLessThan(24);
  });
});
