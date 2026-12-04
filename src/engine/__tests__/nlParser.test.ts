import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../db/database';
import { parseWorkoutText } from '../nlParser';

describe('nlParser', () => {
  it('parses mixed cardio km, weighted setsxreps, and bodyweight reps', () => {
    const items = parseWorkoutText('跑步5公里，卧推60kg 4组10个，俯卧撑50个', DEFAULT_PROFILE);
    expect(items).toHaveLength(3);

    expect(items[0].type).toBe('cardio');
    expect(items[0].name).toBe('跑步');
    expect(items[0].distanceKm).toBe(5);
    expect(items[0].estimatedKcal).toBeGreaterThan(300);

    expect(items[1].type).toBe('strength');
    expect(items[1].name).toBe('杠铃卧推');
    expect(items[1].weightKg).toBe(60);
    expect(items[1].sets).toBe(4);
    expect(items[1].reps).toBe(10);
    expect(items[1].totalReps).toBe(40);
    expect(items[1].estimatedKcal).toBeGreaterThan(30);

    expect(items[2].type).toBe('strength');
    expect(items[2].name).toBe('俯卧撑');
    expect(items[2].totalReps).toBe(50);
    expect(items[2].estimatedKcal).toBeGreaterThan(15);
  });

  it('respects explicit kcal for cardio and converts lbs to kg', () => {
    const items = parseWorkoutText('跳绳消耗320大卡，哑铃卧推100磅 3x12', DEFAULT_PROFILE);
    expect(items).toHaveLength(2);

    expect(items[0].explicitKcal).toBe(320);
    expect(items[0].estimatedKcal).toBe(320);

    expect(items[1].weightKg).toBeCloseTo(45.4, 1);
    expect(items[1].sets).toBe(3);
    expect(items[1].reps).toBe(12);
    expect(items[1].totalReps).toBe(36);
  });

  it('keeps unmatched exercise with numeric metrics as editable fallback', () => {
    const items = parseWorkoutText('战绳甩动 40个', DEFAULT_PROFILE);
    expect(items).toHaveLength(1);
    expect(items[0].unmatched).toBe(true);
    expect(items[0].name).toBe('战绳甩动');
    expect(items[0].totalReps).toBe(40);
    expect(items[0].estimatedKcal).toBeGreaterThan(0);
  });

  it('auto-fills global single dumbbell weight when weight is omitted', () => {
    const profile = { ...DEFAULT_PROFILE, dumbbellWeightKg: 12.5 };
    const items = parseWorkoutText('哑铃卧推 4组10个，哑铃划船 3组12个', profile);
    expect(items).toHaveLength(2);
    expect(items[0].weightKg).toBe(25);
    expect(items[1].weightKg).toBe(12.5);
  });
});
