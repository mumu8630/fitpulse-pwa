import { todayDateStr } from '../db/database';
import type { WeightLog, WorkoutLog } from '../db/types';

export type TimeRange = '7d' | '30d' | '90d' | 'all';

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getStartDateForRange(range: TimeRange, allDates: string[]): string {
  const today = todayDateStr();
  if (range === '7d') return addDays(today, -6);
  if (range === '30d') return addDays(today, -29);
  if (range === '90d') return addDays(today, -89);
  if (allDates.length === 0) return addDays(today, -29);
  return [...allDates].sort()[0];
}

export interface CalorieTrendPoint {
  dateKey: string;
  label: string;
  cardioKcal: number;
  strengthKcal: number;
  totalKcal: number;
}

export function buildCalorieTrend(
  workouts: WorkoutLog[],
  range: TimeRange,
): { points: CalorieTrendPoint[]; totalKcal: number; avgDailyKcal: number; wowDeltaPct: number | null } {
  const today = todayDateStr();
  const startDate = getStartDateForRange(
    range,
    workouts.map((w) => w.date),
  );

  const byDate = new Map<string, { cardio: number; strength: number }>();
  for (const w of workouts) {
    if (w.date < startDate || w.date > today) continue;
    const prev = byDate.get(w.date) ?? { cardio: 0, strength: 0 };
    byDate.set(w.date, {
      cardio: prev.cardio + w.cardioKcal,
      strength: prev.strength + w.strengthKcal,
    });
  }

  const points: CalorieTrendPoint[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= today && guard < 400) {
    const val = byDate.get(cursor) ?? { cardio: 0, strength: 0 };
    points.push({
      dateKey: cursor,
      label: cursor.slice(5),
      cardioKcal: val.cardio,
      strengthKcal: val.strength,
      totalKcal: val.cardio + val.strength,
    });
    cursor = addDays(cursor, 1);
    guard++;
  }

  const totalKcal = points.reduce((s, p) => s + p.totalKcal, 0);
  const avgDailyKcal = points.length > 0 ? Math.round(totalKcal / points.length) : 0;

  // Week-over-week delta (last 7 days vs prior 7 days)
  const thisWeekStart = addDays(today, -6);
  const lastWeekStart = addDays(today, -13);
  const lastWeekEnd = addDays(today, -7);
  let thisWeekSum = 0;
  let lastWeekSum = 0;
  for (const w of workouts) {
    if (w.date >= thisWeekStart && w.date <= today) thisWeekSum += w.totalKcal;
    else if (w.date >= lastWeekStart && w.date <= lastWeekEnd) lastWeekSum += w.totalKcal;
  }
  const wowDeltaPct =
    lastWeekSum > 0 ? Math.round(((thisWeekSum - lastWeekSum) / lastWeekSum) * 100) : null;

  return { points, totalKcal, avgDailyKcal, wowDeltaPct };
}

export interface HeatmapCell {
  date: string;
  kcal: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export function buildConsistencyHeatmap(
  workouts: WorkoutLog[],
  days = 84,
): {
  cells: HeatmapCell[];
  currentStreak: number;
  thisWeekDays: number;
  thisWeekKcal: number;
  totalActiveDays: number;
} {
  const today = todayDateStr();
  const byDate = new Map<string, number>();
  for (const w of workouts) {
    byDate.set(w.date, (byDate.get(w.date) ?? 0) + w.totalKcal);
  }

  const cells: HeatmapCell[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const kcal = byDate.get(date) ?? 0;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (kcal >= 500) level = 4;
    else if (kcal >= 300) level = 3;
    else if (kcal >= 150) level = 2;
    else if (kcal > 0) level = 1;
    cells.push({ date, kcal, level });
  }

  // Current streak (allowing today not yet logged if yesterday was logged)
  let currentStreak = 0;
  let checkDate = byDate.has(today) ? today : addDays(today, -1);
  while ((byDate.get(checkDate) ?? 0) > 0) {
    currentStreak++;
    checkDate = addDays(checkDate, -1);
  }

  // This week (Mon-Sun or rolling last 7 days — let's use ISO week Monday to today)
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = (dt.getDay() + 6) % 7; // Monday = 0
  const monday = addDays(today, -dow);
  let thisWeekDays = 0;
  let thisWeekKcal = 0;
  let totalActiveDays = 0;
  for (const [date, kcal] of byDate.entries()) {
    if (kcal > 0) totalActiveDays++;
    if (date >= monday && date <= today && kcal > 0) {
      thisWeekDays++;
      thisWeekKcal += kcal;
    }
  }

  return { cells, currentStreak, thisWeekDays, thisWeekKcal, totalActiveDays };
}

export function getStrengthExerciseNames(workouts: WorkoutLog[]): string[] {
  const counts = new Map<string, number>();
  for (const w of workouts) {
    for (const item of w.items) {
      if (item.type === 'strength') {
        counts.set(item.name, (counts.get(item.name) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

export interface StrengthProgressPoint {
  date: string;
  label: string;
  totalReps: number;
  totalVolume: number;
  maxWeightKg: number;
  estimatedKcal: number;
}

export function buildStrengthProgress(
  workouts: WorkoutLog[],
  exerciseName: string,
): {
  points: StrengthProgressPoint[];
  prReps: number;
  prVolume: number;
  prWeight: number;
} {
  const byDate = new Map<string, StrengthProgressPoint>();
  for (const w of workouts) {
    for (const item of w.items) {
      if (item.type !== 'strength' || item.name !== exerciseName) continue;
      const reps = item.totalReps ?? (item.sets && item.reps ? item.sets * item.reps : 0);
      const weight = item.weightKg ?? 0;
      const volume = weight > 0 ? Math.round(reps * weight) : 0;

      const prev = byDate.get(w.date) ?? {
        date: w.date,
        label: w.date.slice(5),
        totalReps: 0,
        totalVolume: 0,
        maxWeightKg: 0,
        estimatedKcal: 0,
      };
      byDate.set(w.date, {
        ...prev,
        totalReps: prev.totalReps + reps,
        totalVolume: prev.totalVolume + volume,
        maxWeightKg: Math.max(prev.maxWeightKg, weight),
        estimatedKcal: prev.estimatedKcal + item.estimatedKcal,
      });
    }
  }

  const points = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const prReps = points.reduce((m, p) => Math.max(m, p.totalReps), 0);
  const prVolume = points.reduce((m, p) => Math.max(m, p.totalVolume), 0);
  const prWeight = points.reduce((m, p) => Math.max(m, p.maxWeightKg), 0);

  return { points, prReps, prVolume, prWeight };
}

export function buildCardioMileageTrend(
  workouts: WorkoutLog[],
  range: TimeRange,
): { points: Array<{ label: string; distanceKm: number; sessions: number }>; totalKm: number } {
  const today = todayDateStr();
  const startDate = getStartDateForRange(
    range,
    workouts.map((w) => w.date),
  );

  const byWeek = new Map<string, { distanceKm: number; sessions: number }>();
  let totalKm = 0;

  for (const w of workouts) {
    if (w.date < startDate || w.date > today) continue;
    let dayKm = 0;
    for (const item of w.items) {
      if (item.type === 'cardio' && item.distanceKm && item.distanceKm > 0) {
        dayKm += item.distanceKm;
      }
    }
    if (dayKm <= 0) continue;
    totalKm += dayKm;

    const [y, m, d] = w.date.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const dow = (dt.getDay() + 6) % 7;
    const weekStart = addDays(w.date, -dow);
    const prev = byWeek.get(weekStart) ?? { distanceKm: 0, sessions: 0 };
    byWeek.set(weekStart, {
      distanceKm: Number((prev.distanceKm + dayKm).toFixed(1)),
      sessions: prev.sessions + 1,
    });
  }

  const points = [...byWeek.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([weekStart, val]) => ({
      label: `${weekStart.slice(5)}周`,
      distanceKm: val.distanceKm,
      sessions: val.sessions,
    }));

  return { points, totalKm: Number(totalKm.toFixed(1)) };
}

export function buildWeightCalorieSeries(
  workouts: WorkoutLog[],
  weights: WeightLog[],
  range: TimeRange,
): Array<{ date: string; label: string; weightKg?: number; bodyFatPct?: number; totalKcal: number }> {
  const today = todayDateStr();
  const allDates = [...workouts.map((w) => w.date), ...weights.map((w) => w.date)];
  const startDate = getStartDateForRange(range, allDates);

  const kcalMap = new Map<string, number>();
  for (const w of workouts) {
    if (w.date >= startDate && w.date <= today) {
      kcalMap.set(w.date, (kcalMap.get(w.date) ?? 0) + w.totalKcal);
    }
  }

  const weightMap = new Map<string, WeightLog>();
  for (const wt of weights) {
    if (wt.date >= startDate && wt.date <= today) {
      weightMap.set(wt.date, wt);
    }
  }

  const mergedDates = new Set<string>([...kcalMap.keys(), ...weightMap.keys()]);
  return [...mergedDates]
    .sort()
    .map((date) => {
      const wt = weightMap.get(date);
      return {
        date,
        label: date.slice(5),
        weightKg: wt?.weightKg,
        bodyFatPct: wt?.bodyFatPct,
        totalKcal: kcalMap.get(date) ?? 0,
      };
    });
}

export interface DurationTrendPoint {
  date: string;
  label: string;
  totalMin: number;
  cardioMin: number;
  strengthMin: number;
}

export function buildDurationTrend(
  workouts: WorkoutLog[],
  range: TimeRange,
): { points: DurationTrendPoint[]; totalMin: number; avgMinPerDay: number; activeDays: number } {
  const today = todayDateStr();
  const startDate = getStartDateForRange(
    range,
    workouts.map((w) => w.date),
  );

  const byDate = new Map<string, { cardioMin: number; strengthMin: number }>();

  for (const w of workouts) {
    if (w.date < startDate || w.date > today) continue;
    const itemDurSum = w.items.reduce((s, item) => s + (item.durationMin ?? 0), 0);
    const totalLogMin =
      typeof w.durationMin === 'number' && w.durationMin > 0
        ? Math.round(w.durationMin)
        : Math.round(itemDurSum);
    if (totalLogMin <= 0) continue;

    let cardioAdd = 0;
    let strengthAdd = 0;
    if (itemDurSum > 0 && w.durationMin === undefined) {
      for (const item of w.items) {
        if (!item.durationMin || item.durationMin <= 0) continue;
        if (item.type === 'cardio') cardioAdd += item.durationMin;
        else strengthAdd += item.durationMin;
      }
    } else if (w.planDayId || w.strengthKcal >= w.cardioKcal) {
      strengthAdd = totalLogMin;
    } else {
      cardioAdd = totalLogMin;
    }

    const prev = byDate.get(w.date) ?? { cardioMin: 0, strengthMin: 0 };
    byDate.set(w.date, {
      cardioMin: prev.cardioMin + Math.round(cardioAdd),
      strengthMin: prev.strengthMin + Math.round(strengthAdd),
    });
  }

  const points: DurationTrendPoint[] = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, val]) => ({
      date,
      label: date.slice(5),
      totalMin: val.cardioMin + val.strengthMin,
      cardioMin: val.cardioMin,
      strengthMin: val.strengthMin,
    }));

  const totalMin = points.reduce((s, p) => s + p.totalMin, 0);
  const activeDays = points.length;
  const avgMinPerDay = activeDays > 0 ? Math.round(totalMin / activeDays) : 0;

  return { points, totalMin, avgMinPerDay, activeDays };
}
