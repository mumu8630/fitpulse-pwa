import { describe, expect, it } from 'vitest';
import type { WeightLog, WorkoutLog } from '../../db/types';
import { buildPeriodSummary, getAvailableYears } from '../periodSummary';

function makeWorkout(partial: Partial<WorkoutLog> & Pick<WorkoutLog, 'id' | 'date'>): WorkoutLog {
  return {
    timestamp: Date.now(),
    rawText: '训练记录',
    items: [],
    cardioKcal: 0,
    strengthKcal: 0,
    totalKcal: 0,
    source: 'manual',
    ...partial,
  };
}

describe('periodSummary', () => {
  const sampleWorkouts: WorkoutLog[] = [
    makeWorkout({
      id: 'w1',
      date: '2026-03-05',
      strengthKcal: 260,
      cardioKcal: 180,
      totalKcal: 440,
      durationMin: 45,
      items: [
        {
          id: 'i1',
          type: 'strength',
          exerciseId: 'row',
          name: '单臂划船',
          muscleGroup: '背',
          sets: 6,
          reps: 15,
          estimatedKcal: 260,
          estimationNote: '力量',
        },
        {
          id: 'i2',
          type: 'cardio',
          exerciseId: 'run',
          name: '慢跑',
          muscleGroup: '有氧',
          distanceKm: 3.2,
          durationMin: 20,
          estimatedKcal: 180,
          estimationNote: '有氧',
        },
      ],
    }),
    makeWorkout({
      id: 'w2',
      date: '2026-12-01',
      strengthKcal: 320,
      cardioKcal: 0,
      totalKcal: 320,
      items: [
        {
          id: 'i3',
          type: 'strength',
          exerciseId: 'row',
          name: '单臂划船',
          muscleGroup: '背',
          sets: 8,
          reps: 15,
          estimatedKcal: 200,
          estimationNote: '力量',
        },
        {
          id: 'i4',
          type: 'strength',
          exerciseId: 'curl',
          name: '正手弯举',
          muscleGroup: '手臂',
          sets: 5,
          reps: 15,
          durationMin: 30,
          estimatedKcal: 120,
          estimationNote: '力量',
        },
      ],
    }),
    makeWorkout({
      id: 'w3',
      date: '2025-11-20',
      cardioKcal: 250,
      totalKcal: 250,
      durationMin: 25,
    }),
  ];

  const sampleWeights: WeightLog[] = [
    { date: '2026-03-01', weightKg: 72.5, source: 'manual', updatedAt: 1 },
    { date: '2026-12-02', weightKg: 69.8, source: 'manual', updatedAt: 2 },
  ];

  it('extracts sorted available years including current year', () => {
    expect(getAvailableYears(sampleWorkouts, sampleWeights, 2026)).toEqual([2026, 2025]);
  });

  it('aggregates year summary totals, bars, category shares summing to 100%, and highlights', () => {
    const report = buildPeriodSummary(sampleWorkouts, sampleWeights, 'year', '2026-12-05');

    expect(report.totalKcal).toBe(760);
    expect(report.strengthKcal).toBe(580);
    expect(report.cardioKcal).toBe(180);
    expect(report.activeDays).toBe(2);
    expect(report.totalDurationMin).toBe(75);
    expect(report.totalStrengthSets).toBe(19);
    expect(report.totalCardioKm).toBe(3.2);
    expect(report.bestDay).toEqual({ date: '2026-03-05', totalKcal: 440 });
    expect(report.bestMonth).toEqual({ month: 3, totalKcal: 440, activeDays: 1 });
    expect(report.bars).toHaveLength(12);
    expect(report.bars[2].totalKcal).toBe(440);
    expect(report.bars[11].totalKcal).toBe(320);

    const pctSum = report.categoryShares.reduce((s, c) => s + c.pct, 0);
    expect(pctSum).toBe(100);
    expect(report.categoryShares.find((c) => c.id === 'strength')?.kcal).toBe(580);
    expect(report.categoryShares.find((c) => c.id === 'running')?.kcal).toBe(180);
  });

  it('builds week and day mode bars accurately', () => {
    // 2026-12-05 is Saturday; week is 2026-11-30 (Mon) to 2026-12-06 (Sun)
    const week = buildPeriodSummary(sampleWorkouts, sampleWeights, 'week', '2026-12-05');
    expect(week.bars).toHaveLength(7);
    expect(week.bars[1].date).toBe('2026-12-01');
    expect(week.bars[1].totalKcal).toBe(320);
    expect(week.totalKcal).toBe(320);

    const day = buildPeriodSummary(sampleWorkouts, sampleWeights, 'day', '2026-12-01');
    expect(day.bars).toHaveLength(2);
    expect(day.bars[0].detailLabel).toBe('单臂划船');
    expect(day.bars[0].totalKcal).toBe(200);
    expect(day.dayWorkouts).toHaveLength(1);
  });

  it('builds Monday-first calendar grid in month mode and handles empty months safely', () => {
    const dec = buildPeriodSummary(sampleWorkouts, sampleWeights, 'month', '2026-12-05');
    expect(dec.calendarCells).toHaveLength(35);
    expect(dec.bars).toHaveLength(31);

    const emptyMonth = buildPeriodSummary(sampleWorkouts, sampleWeights, 'month', '2026-01-15');
    expect(emptyMonth.totalKcal).toBe(0);
    expect(emptyMonth.activeDays).toBe(0);
    expect(emptyMonth.bestDay).toBeNull();
    expect(emptyMonth.categoryShares.every((c) => c.pct === 0)).toBe(true);
  });
});
