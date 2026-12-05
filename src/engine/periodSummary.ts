import { todayDateStr } from '../db/database';
import type { WeightLog, WorkoutItem, WorkoutLog } from '../db/types';

export type SummaryMode = 'day' | 'week' | 'month' | 'year';

export interface SummaryBarPoint {
  key: string;
  label: string;
  detailLabel: string;
  totalKcal: number;
  activeDays: number;
  avgKcal: number;
  durationMin: number;
  month?: number;
  date?: string;
}

export interface CategoryShareItem {
  id: 'strength' | 'running' | 'walking' | 'cycling' | 'other';
  label: string;
  kcal: number;
  pct: number;
}

export interface MonthBreakdownItem {
  month: number;
  label: string;
  totalKcal: number;
  strengthKcal: number;
  cardioKcal: number;
  activeDays: number;
  durationMin: number;
  ratio: number;
}

export interface CalendarDayCell {
  date: string;
  day: number;
  inMonth: boolean;
  totalKcal: number;
  strengthKcal: number;
  cardioKcal: number;
  durationMin: number;
  level: 0 | 1 | 2 | 3 | 4;
  workouts: WorkoutLog[];
}

export interface TopExerciseStat {
  name: string;
  sessions: number;
  totalSets: number;
  totalKcal: number;
  kind: 'strength' | 'cardio';
}

export interface PeriodSummaryReport {
  mode: SummaryMode;
  year: number;
  month: number;
  day: number;
  startDate: string;
  endDate: string;
  periodLabel: string;
  totalKcal: number;
  strengthKcal: number;
  cardioKcal: number;
  activeDays: number;
  totalSessions: number;
  daysInPeriod: number;
  avgDailyKcal: number;
  avgActiveDayKcal: number;
  totalDurationMin: number;
  totalStrengthSets: number;
  totalCardioKm: number;
  fatJin: number;
  hotpotCount: number;
  bestDay: { date: string; totalKcal: number } | null;
  bestMonth: { month: number; totalKcal: number; activeDays: number } | null;
  topExercises: TopExerciseStat[];
  weightSummary: { startKg: number; endKg: number; deltaKg: number; count: number } | null;
  bars: SummaryBarPoint[];
  categoryShares: CategoryShareItem[];
  monthlyBreakdown: MonthBreakdownItem[];
  calendarCells: CalendarDayCell[];
  dayWorkouts: WorkoutLog[];
}

function getWorkoutDurationMin(w: WorkoutLog): number {
  if (typeof w.durationMin === 'number' && w.durationMin > 0) {
    return w.durationMin;
  }
  return w.items.reduce((sum, item) => sum + (item.durationMin ?? 0), 0);
}

function kcalToLevel(kcal: number): 0 | 1 | 2 | 3 | 4 {
  if (kcal <= 0) return 0;
  if (kcal < 150) return 1;
  if (kcal < 300) return 2;
  if (kcal < 500) return 3;
  return 4;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addDaysToDateKey(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return formatDateKey(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

function diffDaysInclusive(startDate: string, endDate: string): number {
  const [y1, m1, d1] = startDate.split('-').map(Number);
  const [y2, m2, d2] = endDate.split('-').map(Number);
  const t1 = new Date(y1, m1 - 1, d1).getTime();
  const t2 = new Date(y2, m2 - 1, d2).getTime();
  if (t2 < t1) return 1;
  return Math.round((t2 - t1) / 86400000) + 1;
}

function classifyItemCategory(item: WorkoutItem): CategoryShareItem['id'] {
  if (item.type === 'strength') return 'strength';
  const text = `${item.name} ${item.exerciseId}`;
  if (/跑|run|jog/i.test(text)) return 'running';
  if (/走|步|walk|爬/i.test(text)) return 'walking';
  if (/骑|单车|bike|cycl/i.test(text)) return 'cycling';
  return 'other';
}

export function getAvailableYears(
  workouts: WorkoutLog[],
  weights: WeightLog[],
  currentYear?: number,
): number[] {
  const years = new Set<number>();
  const fallbackYear = currentYear ?? Number(todayDateStr().slice(0, 4));
  years.add(fallbackYear);

  for (const w of workouts) {
    const y = Number(w.date.slice(0, 4));
    if (Number.isFinite(y) && y > 1900) years.add(y);
  }
  for (const wt of weights) {
    const y = Number(wt.date.slice(0, 4));
    if (Number.isFinite(y) && y > 1900) years.add(y);
  }

  return Array.from(years).sort((a, b) => b - a);
}

const WEEKDAY_NAMES = ['一', '二', '三', '四', '五', '六', '日'];

export function buildPeriodSummary(
  workouts: WorkoutLog[],
  weights: WeightLog[],
  mode: SummaryMode,
  anchorDateInput?: string,
): PeriodSummaryReport {
  const today = todayDateStr();
  const anchorDate = anchorDateInput || today;
  const [year, month, day] = anchorDate.split('-').map(Number);

  let startDate = anchorDate;
  let endDate = anchorDate;
  let daysInPeriod = 1;
  let periodLabel = `${year}年${month}月${day}日`;

  if (mode === 'year') {
    startDate = `${year}-01-01`;
    endDate = `${year}-12-31`;
    daysInPeriod = isLeapYear(year) ? 366 : 365;
    periodLabel = `${year}年`;
  } else if (mode === 'month') {
    daysInPeriod = getDaysInMonth(year, month);
    startDate = formatDateKey(year, month, 1);
    endDate = formatDateKey(year, month, daysInPeriod);
    periodLabel = `${year}年${month}月`;
  } else if (mode === 'week') {
    const dt = new Date(year, month - 1, day);
    const mondayOffset = (dt.getDay() + 6) % 7;
    startDate = addDaysToDateKey(anchorDate, -mondayOffset);
    endDate = addDaysToDateKey(startDate, 6);
    daysInPeriod = 7;
    const [, sm, sd] = startDate.split('-').map(Number);
    const [, em, ed] = endDate.split('-').map(Number);
    periodLabel = `${sm}月${sd}日 - ${em}月${ed}日`;
  }

  const periodWorkouts = workouts.filter((w) => w.date >= startDate && w.date <= endDate);
  const periodWeights = weights
    .filter((w) => w.date >= startDate && w.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  let totalKcal = 0;
  let strengthKcal = 0;
  let cardioKcal = 0;
  let totalDurationMin = 0;
  let totalStrengthSets = 0;
  let totalCardioKmRaw = 0;

  const categoryTotals: Record<CategoryShareItem['id'], number> = {
    strength: 0,
    running: 0,
    walking: 0,
    cycling: 0,
    other: 0,
  };

  const dayMap = new Map<
    string,
    {
      totalKcal: number;
      strengthKcal: number;
      cardioKcal: number;
      durationMin: number;
      workouts: WorkoutLog[];
    }
  >();

  const exerciseMap = new Map<
    string,
    {
      name: string;
      sessions: number;
      totalSets: number;
      totalKcal: number;
      kind: 'strength' | 'cardio';
    }
  >();

  for (const w of periodWorkouts) {
    const durationMin = getWorkoutDurationMin(w);
    totalKcal += w.totalKcal;
    strengthKcal += w.strengthKcal;
    cardioKcal += w.cardioKcal;
    totalDurationMin += durationMin;

    const existingDay = dayMap.get(w.date) ?? {
      totalKcal: 0,
      strengthKcal: 0,
      cardioKcal: 0,
      durationMin: 0,
      workouts: [],
    };
    existingDay.totalKcal += w.totalKcal;
    existingDay.strengthKcal += w.strengthKcal;
    existingDay.cardioKcal += w.cardioKcal;
    existingDay.durationMin += durationMin;
    existingDay.workouts.push(w);
    dayMap.set(w.date, existingDay);

    if (w.items.length === 0 && w.totalKcal > 0) {
      categoryTotals.strength += w.strengthKcal;
      categoryTotals.other += w.cardioKcal;
    }

    const seenInWorkout = new Set<string>();
    for (const item of w.items) {
      const cat = classifyItemCategory(item);
      categoryTotals[cat] += item.estimatedKcal ?? 0;

      if (item.type === 'strength') {
        totalStrengthSets += item.sets ?? 1;
      } else if (item.type === 'cardio') {
        totalCardioKmRaw += item.distanceKm ?? 0;
      }

      const name = item.name.trim();
      if (!name) continue;
      const key = `${item.type}:${name}`;
      const prev = exerciseMap.get(key) ?? {
        name,
        sessions: 0,
        totalSets: 0,
        totalKcal: 0,
        kind: item.type,
      };
      if (!seenInWorkout.has(key)) {
        prev.sessions += 1;
        seenInWorkout.add(key);
      }
      prev.totalSets += item.type === 'strength' ? (item.sets ?? 1) : 1;
      prev.totalKcal += item.estimatedKcal ?? 0;
      exerciseMap.set(key, prev);
    }
  }

  let activeDays = 0;
  let bestDay: { date: string; totalKcal: number } | null = null;
  for (const [date, info] of dayMap.entries()) {
    if (info.totalKcal > 0) {
      activeDays += 1;
      if (!bestDay || info.totalKcal > bestDay.totalKcal) {
        bestDay = { date, totalKcal: info.totalKcal };
      }
    }
  }

  const totalSessions = periodWorkouts.length;
  const elapsedEnd = today >= startDate && today <= endDate ? today : endDate;
  const elapsedDays = Math.min(daysInPeriod, Math.max(1, diffDaysInclusive(startDate, elapsedEnd)));
  const avgDailyKcal = totalKcal > 0 ? Math.round(totalKcal / elapsedDays) : 0;
  const avgActiveDayKcal = activeDays > 0 ? Math.round(totalKcal / activeDays) : 0;
  const totalCardioKm = Number(totalCardioKmRaw.toFixed(1));
  const fatJin = Number(((totalKcal / 7700) * 2).toFixed(1));
  const hotpotCount = Number((totalKcal / 1200).toFixed(1));

  const topExercises = Array.from(exerciseMap.values())
    .sort((a, b) => {
      if (b.totalSets !== a.totalSets) return b.totalSets - a.totalSets;
      if (b.sessions !== a.sessions) return b.sessions - a.sessions;
      return b.totalKcal - a.totalKcal;
    })
    .slice(0, 3);

  const weightSummary =
    periodWeights.length >= 1
      ? {
          startKg: periodWeights[0].weightKg,
          endKg: periodWeights[periodWeights.length - 1].weightKg,
          deltaKg: Number(
            (periodWeights[periodWeights.length - 1].weightKg - periodWeights[0].weightKg).toFixed(1),
          ),
          count: periodWeights.length,
        }
      : null;

  // Build categoryShares summing to 100% when totalKcal > 0
  const catDefs: Array<{ id: CategoryShareItem['id']; label: string }> = [
    { id: 'strength', label: '力量' },
    { id: 'running', label: '跑步' },
    { id: 'walking', label: '步行' },
    { id: 'cycling', label: '骑行' },
    { id: 'other', label: '其他' },
  ];
  const catSum = Object.values(categoryTotals).reduce((s, v) => s + v, 0);
  const categoryShares: CategoryShareItem[] = catDefs.map((def) => {
    const kcal = Math.round(categoryTotals[def.id]);
    const pct = catSum > 0 ? Math.round((categoryTotals[def.id] / catSum) * 100) : 0;
    return { id: def.id, label: def.label, kcal, pct };
  });
  if (catSum > 0) {
    const pctSum = categoryShares.reduce((s, c) => s + c.pct, 0);
    if (pctSum !== 100) {
      let maxIdx = 0;
      for (let i = 1; i < categoryShares.length; i++) {
        if (categoryShares[i].kcal > categoryShares[maxIdx].kcal) maxIdx = i;
      }
      categoryShares[maxIdx].pct = Math.max(0, categoryShares[maxIdx].pct + (100 - pctSum));
    }
  }

  // Always compute 12-month breakdown for the selected year
  const yearPrefix = `${year}-`;
  const yearWorkouts = workouts.filter((w) => w.date.startsWith(yearPrefix));
  const monthBuckets = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    totalKcal: 0,
    strengthKcal: 0,
    cardioKcal: 0,
    durationMin: 0,
    activeDateSet: new Set<string>(),
  }));

  for (const w of yearWorkouts) {
    const m = Number(w.date.slice(5, 7));
    if (m >= 1 && m <= 12) {
      const bucket = monthBuckets[m - 1];
      bucket.totalKcal += w.totalKcal;
      bucket.strengthKcal += w.strengthKcal;
      bucket.cardioKcal += w.cardioKcal;
      bucket.durationMin += getWorkoutDurationMin(w);
      if (w.totalKcal > 0) bucket.activeDateSet.add(w.date);
    }
  }

  const maxMonthKcal = monthBuckets.reduce((max, b) => Math.max(max, b.totalKcal), 0);
  const monthlyBreakdown: MonthBreakdownItem[] = monthBuckets.map((b) => ({
    month: b.month,
    label: `${b.month}月`,
    totalKcal: b.totalKcal,
    strengthKcal: b.strengthKcal,
    cardioKcal: b.cardioKcal,
    activeDays: b.activeDateSet.size,
    durationMin: b.durationMin,
    ratio: maxMonthKcal > 0 ? Number((b.totalKcal / maxMonthKcal).toFixed(2)) : 0,
  }));

  let bestMonth: { month: number; totalKcal: number; activeDays: number } | null = null;
  if (mode === 'year') {
    for (const m of monthlyBreakdown) {
      if (m.totalKcal > 0 && (!bestMonth || m.totalKcal > bestMonth.totalKcal)) {
        bestMonth = { month: m.month, totalKcal: m.totalKcal, activeDays: m.activeDays };
      }
    }
  }

  // Build bars according to mode
  const bars: SummaryBarPoint[] = [];
  if (mode === 'year') {
    for (const m of monthlyBreakdown) {
      bars.push({
        key: `m-${m.month}`,
        label: String(m.month),
        detailLabel: `${m.month}月`,
        totalKcal: m.totalKcal,
        activeDays: m.activeDays,
        avgKcal: m.activeDays > 0 ? Math.round(m.totalKcal / m.activeDays) : 0,
        durationMin: m.durationMin,
        month: m.month,
      });
    }
  } else if (mode === 'month') {
    const dim = getDaysInMonth(year, month);
    for (let d = 1; d <= dim; d++) {
      const date = formatDateKey(year, month, d);
      const info = dayMap.get(date);
      const kcal = info?.totalKcal ?? 0;
      bars.push({
        key: date,
        label: String(d),
        detailLabel: `${month}月${d}日`,
        totalKcal: kcal,
        activeDays: kcal > 0 ? 1 : 0,
        avgKcal: kcal,
        durationMin: info?.durationMin ?? 0,
        date,
      });
    }
  } else if (mode === 'week') {
    for (let i = 0; i < 7; i++) {
      const date = addDaysToDateKey(startDate, i);
      const [, wm, wd] = date.split('-').map(Number);
      const info = dayMap.get(date);
      const kcal = info?.totalKcal ?? 0;
      bars.push({
        key: date,
        label: WEEKDAY_NAMES[i],
        detailLabel: `周${WEEKDAY_NAMES[i]} (${wm}/${wd})`,
        totalKcal: kcal,
        activeDays: kcal > 0 ? 1 : 0,
        avgKcal: kcal,
        durationMin: info?.durationMin ?? 0,
        date,
      });
    }
  } else {
    // day mode: one bar per workout item on that day
    let idx = 0;
    for (const w of periodWorkouts) {
      for (const item of w.items) {
        idx += 1;
        const shortName = item.name.length > 4 ? `${item.name.slice(0, 4)}…` : item.name;
        bars.push({
          key: `${w.id}-${item.id}-${idx}`,
          label: shortName,
          detailLabel: item.name,
          totalKcal: item.estimatedKcal ?? 0,
          activeDays: 1,
          avgKcal: item.estimatedKcal ?? 0,
          durationMin: item.durationMin ?? 0,
          date: w.date,
        });
      }
    }
  }

  // Build Monday-first 7-column calendar cells when in month mode
  const calendarCells: CalendarDayCell[] = [];
  if (mode === 'month') {
    const daysInMonth = getDaysInMonth(year, month);
    const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;

    for (let i = 0; i < firstWeekday; i++) {
      calendarCells.push({
        date: `pad-start-${i}`,
        day: 0,
        inMonth: false,
        totalKcal: 0,
        strengthKcal: 0,
        cardioKcal: 0,
        durationMin: 0,
        level: 0,
        workouts: [],
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const date = formatDateKey(year, month, d);
      const info = dayMap.get(date);
      const dayKcal = info?.totalKcal ?? 0;
      calendarCells.push({
        date,
        day: d,
        inMonth: true,
        totalKcal: dayKcal,
        strengthKcal: info?.strengthKcal ?? 0,
        cardioKcal: info?.cardioKcal ?? 0,
        durationMin: info?.durationMin ?? 0,
        level: kcalToLevel(dayKcal),
        workouts: info?.workouts ?? [],
      });
    }

    const remainder = calendarCells.length % 7;
    if (remainder > 0) {
      const trailing = 7 - remainder;
      for (let i = 0; i < trailing; i++) {
        calendarCells.push({
          date: `pad-end-${i}`,
          day: 0,
          inMonth: false,
          totalKcal: 0,
          strengthKcal: 0,
          cardioKcal: 0,
          durationMin: 0,
          level: 0,
          workouts: [],
        });
      }
    }
  }

  return {
    mode,
    year,
    month,
    day,
    startDate,
    endDate,
    periodLabel,
    totalKcal,
    strengthKcal,
    cardioKcal,
    activeDays,
    totalSessions,
    daysInPeriod,
    avgDailyKcal,
    avgActiveDayKcal,
    totalDurationMin,
    totalStrengthSets,
    totalCardioKm,
    fatJin,
    hotpotCount,
    bestDay,
    bestMonth,
    topExercises,
    weightSummary,
    bars,
    categoryShares,
    monthlyBreakdown,
    calendarCells,
    dayWorkouts: mode === 'day' ? periodWorkouts : [],
  };
}
