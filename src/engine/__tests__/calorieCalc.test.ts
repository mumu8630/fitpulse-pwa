import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../db/database';
import { calculateItemCalories, recommendCalorieGoals } from '../calorieCalc';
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
});
