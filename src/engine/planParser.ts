import { createId, todayDateStr } from '../db/database';
import type {
  CustomExercise,
  MuscleGroup,
  PlanExercise,
  SplitCycleRule,
  SplitDayPlan,
  SplitSchedule,
  UserProfile,
  WorkoutItem,
  WorkoutPlan,
} from '../db/types';
import { calculateItemCalories } from './calorieCalc';
import { findExerciseByText } from './exercises';

const DAY_HEADER_RE =
  /^(?:第[一二三四五六七1-7]天|Day\s*[1-7]|分化[一二三A-Ca-c1-3]|周[一二三四五六日]|(?:练)?(?:胸|背|腿|肩|手臂|推|拉|推日|拉日|腿日|上肢|下肢|全身)(?:日|训练)?)(?:[^：:\n]*?)(?:[：:]|$)/i;

function parseSetsReps(line: string): { sets: number; reps: number; weightKg?: number } {
  let weightKg: number | undefined;
  const kgMatch = line.match(/(\d+(?:\.\d+)?)\s*(?:kg|公斤|千克)/i);
  if (kgMatch) weightKg = Number(kgMatch[1]);

  const explicitSetsReps = line.match(/(\d+)\s*组\s*(?:每组)?\s*(\d+)\s*(?:个|次|下)?/);
  if (explicitSetsReps) {
    return {
      sets: Math.max(1, Number(explicitSetsReps[1])),
      reps: Math.max(1, Number(explicitSetsReps[2])),
      weightKg,
    };
  }

  const mulMatch = line.match(/(\d+)\s*[xX×*]\s*(\d+)/);
  if (mulMatch) {
    const a = Math.max(1, Number(mulMatch[1]));
    const b = Math.max(1, Number(mulMatch[2]));
    // e.g. "15×5", "20×4", "15×8" -> reps × sets; "4×12" -> sets × reps
    if (a > b && a >= 8) {
      return { sets: b, reps: a, weightKg };
    }
    return { sets: a, reps: b, weightKg };
  }

  const repsOnly = line.match(/(\d+)\s*(?:个|次|下)/);
  if (repsOnly) {
    return { sets: 1, reps: Math.max(1, Number(repsOnly[1])), weightKg };
  }

  return { sets: 4, reps: 12, weightKg };
}

function inferMuscleAndDumbbell(name: string): { muscleGroup: MuscleGroup; useDumbbell?: 'pair' | 'single' } {
  if (/飞鸟|推胸|卧推|夹胸|俯卧撑/.test(name)) {
    return { muscleGroup: '胸', useDumbbell: /俯卧撑/.test(name) ? undefined : 'pair' };
  }
  if (/划船|下拉|引体|硬拉/.test(name)) {
    return { muscleGroup: '背', useDumbbell: /单臂/.test(name) ? 'single' : /哑铃/.test(name) ? 'pair' : undefined };
  }
  if (/深蹲|箭步|腿|提踵|臀/.test(name)) {
    return { muscleGroup: '腿', useDumbbell: /高脚杯/.test(name) ? 'single' : /哑铃/.test(name) ? 'pair' : undefined };
  }
  if (/推肩|推举|侧平举|提拉|面拉|肩/.test(name)) {
    return { muscleGroup: '肩', useDumbbell: /面拉/.test(name) ? undefined : 'pair' };
  }
  if (/弯举|臂屈伸|下压|二头|三头/.test(name)) {
    return { muscleGroup: '手臂', useDumbbell: /板凳|双杠/.test(name) ? undefined : 'pair' };
  }
  if (/卷腹|蹬车|提膝|平板|核心|转体|举腿/.test(name)) {
    return { muscleGroup: '核心' };
  }
  return { muscleGroup: '全身' };
}

function cleanPlanExerciseName(seg: string): string {
  return seg
    .replace(/(\d+(?:\.\d+)?)\s*(?:kg|公斤|千克)/gi, '')
    .replace(/(\d+)\s*组\s*(?:每组)?\s*(\d+)\s*(?:个|次|下)?/gi, '')
    .replace(/(\d+)\s*[xX×*]\s*(\d+)/g, '')
    .replace(/(\d+)\s*(?:个|次|下)/g, '')
    .trim();
}

export function parseSplitPlanText(
  rawText: string,
  _profile: UserProfile,
  customExercises: CustomExercise[] = [],
  sourceUrl?: string,
): WorkoutPlan {
  const lines = rawText
    .split(/[\r\n]+/)
    .map((l) => l.trim().replace(/^[-•·*\d.、]+\s*/, ''))
    .filter(Boolean);

  const days: SplitDayPlan[] = [];
  let currentDay: SplitDayPlan | null = null;

  const ensureDay = (name?: string) => {
    if (!currentDay || name) {
      currentDay = {
        id: createId('day'),
        name: name || `分化 ${days.length + 1}`,
        exercises: [],
      };
      days.push(currentDay);
    }
    return currentDay;
  };

  for (const line of lines) {
    let bodyLine = line;
    // Check if line starts with a day header (with optional ":" / "：" followed by exercises on the same line)
    const colonIdx = line.search(/[：:]/);
    if (colonIdx !== -1) {
      const prefix = line.slice(0, colonIdx).trim();
      const rest = line.slice(colonIdx + 1).trim();
      if (/^(?:第[一二三四五六七1-7]天|Day\s*[1-7]|分化|周[一二三四五六日]|胸|背|腿|肩|推|拉|上肢|下肢|全身)/i.test(prefix)) {
        ensureDay(prefix);
        if (!rest) continue;
        bodyLine = rest;
      }
    } else if (DAY_HEADER_RE.test(line) && !/(\d+\s*组|\d+\s*[xX×*]\s*\d+|\d+\s*(?:个|次))/.test(line)) {
      ensureDay(line.replace(/[：:]+$/, ''));
      continue;
    }

    const segments = bodyLine.split(/[，,、;；]+/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      const matched = findExerciseByText(seg, customExercises);
      const { sets, reps, weightKg } = parseSetsReps(seg);
      const day = ensureDay();

      if (matched) {
        const { def } = matched;
        day.exercises.push({
          id: createId('pe'),
          exerciseId: def.id,
          name: def.name,
          muscleGroup: def.muscleGroup,
          targetSets: sets,
          targetReps: reps,
          useDumbbell: def.dumbbellMode,
          customWeightKg: weightKg,
        });
      } else {
        const cleanedName = cleanPlanExerciseName(seg);
        if (!cleanedName) continue;
        const inferred = inferMuscleAndDumbbell(cleanedName);
        day.exercises.push({
          id: createId('pe'),
          exerciseId: `custom_${cleanedName}`,
          name: cleanedName,
          muscleGroup: inferred.muscleGroup,
          targetSets: sets,
          targetReps: reps,
          useDumbbell: inferred.useDumbbell,
          customWeightKg: weightKg,
        });
      }
    }
  }

  const nonEmptyDays = days.filter((d) => d.exercises.length > 0);
  return {
    id: 'default_split',
    name: sourceUrl ? '抖音导入三分化计划' : '我的三分化计划',
    sourceUrl,
    days: nonEmptyDays,
    updatedAt: Date.now(),
  };
}

export async function parseSplitPlanWithAi(
  rawText: string,
  profile: UserProfile,
  customExercises: CustomExercise[] = [],
  sourceUrl?: string,
): Promise<{ plan: WorkoutPlan; usedAi: boolean }> {
  const { aiConfig } = profile;
  if (!aiConfig.enabled || !aiConfig.apiKey.trim() || !aiConfig.baseUrl.trim()) {
    return { plan: parseSplitPlanText(rawText, profile, customExercises, sourceUrl), usedAi: false };
  }

  const endpoint = `${aiConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const systemPrompt = `你是健身训练计划解析助手。请将用户的三分化/多分化训练文案整理为严格 JSON：
{"days":[{"name":"分化 A · 胸与三头","exercises":[{"name":"哑铃卧推","muscleGroup":"胸"|"背"|"腿"|"肩"|"手臂"|"核心"|"全身","targetSets":4,"targetReps":12,"useDumbbell":"pair"|"single"|null}]}]}
只输出合法 JSON，不要额外解释。`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aiConfig.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: aiConfig.model.trim() || 'deepseek-chat',
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: rawText },
        ],
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content ?? '';
    const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const parsed = JSON.parse((fenced ? fenced[1] : content).trim()) as {
      days?: Array<{
        name?: string;
        exercises?: Array<{
          name?: string;
          muscleGroup?: MuscleGroup;
          targetSets?: number;
          targetReps?: number;
          useDumbbell?: 'pair' | 'single' | null;
        }>;
      }>;
    };

    if (!Array.isArray(parsed.days) || parsed.days.length === 0) {
      throw new Error('Empty days');
    }

    const days: SplitDayPlan[] = parsed.days
      .map((d, idx) => ({
        id: createId('day'),
        name: d.name?.trim() || `分化 ${idx + 1}`,
        exercises: (d.exercises ?? []).map((ex) => {
          const exName = (ex.name || '训练动作').trim();
          const matched = findExerciseByText(exName, customExercises);
          return {
            id: createId('pe'),
            exerciseId: matched?.def.id ?? `plan_${exName}`,
            name: exName,
            muscleGroup: ex.muscleGroup ?? matched?.def.muscleGroup ?? '全身',
            targetSets: Math.max(1, ex.targetSets || 4),
            targetReps: Math.max(1, ex.targetReps || 12),
            useDumbbell: ex.useDumbbell ?? matched?.def.dumbbellMode,
          } satisfies PlanExercise;
        }),
      }))
      .filter((d) => d.exercises.length > 0);

    if (days.length === 0) throw new Error('No exercises');

    return {
      plan: {
        id: 'default_split',
        name: sourceUrl ? '抖音导入三分化计划' : '我的三分化计划',
        sourceUrl,
        days,
        updatedAt: Date.now(),
      },
      usedAi: true,
    };
  } catch {
    return { plan: parseSplitPlanText(rawText, profile, customExercises, sourceUrl), usedAi: false };
  }
}

export interface CheckinState {
  completedSets: number;
  skipped: boolean;
}

export function resolvePlanExerciseWeight(ex: PlanExercise, profile: UserProfile): number | undefined {
  if (ex.customWeightKg && ex.customWeightKg > 0) {
    if (ex.useDumbbell === 'pair') {
      return Number((ex.customWeightKg * 2).toFixed(1));
    }
    return ex.customWeightKg;
  }
  if (ex.useDumbbell === 'pair' && profile.dumbbellWeightKg > 0) {
    return Number((profile.dumbbellWeightKg * 2).toFixed(1));
  }
  if (ex.useDumbbell === 'single' && profile.dumbbellWeightKg > 0) {
    return profile.dumbbellWeightKg;
  }
  return undefined;
}

export function buildCheckinSummary(
  day: SplitDayPlan,
  states: Record<string, CheckinState>,
  profile: UserProfile,
): {
  completedCount: number;
  totalCount: number;
  missedSets: number;
  totalKcal: number;
  items: WorkoutItem[];
} {
  const items: WorkoutItem[] = [];
  let completedCount = 0;
  let missedSets = 0;

  for (const ex of day.exercises) {
    const st = states[ex.id] ?? { completedSets: ex.targetSets, skipped: false };
    const actualSets = st.skipped ? 0 : Math.max(0, st.completedSets);
    if (actualSets < ex.targetSets) {
      missedSets += ex.targetSets - actualSets;
    }
    if (actualSets <= 0) continue;

    completedCount++;
    const weightKg = resolvePlanExerciseWeight(ex, profile);
    const totalReps = actualSets * ex.targetReps;
    const baseItem = {
      id: createId('chk'),
      type: 'strength' as const,
      exerciseId: ex.exerciseId,
      name: ex.name,
      muscleGroup: ex.muscleGroup,
      sets: actualSets,
      reps: ex.targetReps,
      totalReps,
      weightKg,
    };
    const calc = calculateItemCalories(baseItem, profile);
    items.push({
      ...baseItem,
      estimatedKcal: calc.kcal,
      estimationNote: calc.note,
    });
  }

  const totalKcal = items.reduce((s, i) => s + i.estimatedKcal, 0);
  return {
    completedCount,
    totalCount: day.exercises.length,
    missedSets,
    totalKcal,
    items,
  };
}

export type ScheduleResolution =
  | { status: 'upcoming'; daysUntil: number; cycleNumber: 0 }
  | {
      status: 'rest';
      restDayInCycle: number;
      cycleNumber: number;
      isPostponed?: boolean;
      postponedDayName?: string;
    }
  | { status: 'train'; dayIndex: number; day: SplitDayPlan; cycleNumber: number };

function parseUtcDayMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function withPostponedDate(
  schedule: SplitSchedule,
  dateStr: string,
  postpone: boolean,
  reason?: string,
): SplitSchedule {
  const existing = Array.isArray(schedule.postponedDates) ? schedule.postponedDates : [];
  const nextSet = new Set(existing.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
  const nextReasons: Record<string, string> = { ...(schedule.postponedReasons ?? {}) };
  if (postpone) {
    nextSet.add(dateStr);
    if (reason && reason.trim()) {
      nextReasons[dateStr] = reason.trim();
    }
  } else {
    nextSet.delete(dateStr);
    delete nextReasons[dateStr];
  }
  const nextList = Array.from(nextSet).sort();
  return {
    ...schedule,
    postponedDates: nextList.length > 0 ? nextList : undefined,
    postponedReasons: Object.keys(nextReasons).length > 0 ? nextReasons : undefined,
  };
}

export function withPostponedReason(
  schedule: SplitSchedule,
  dateStr: string,
  reason: string,
): SplitSchedule {
  const clean = reason.trim();
  const nextReasons: Record<string, string> = { ...(schedule.postponedReasons ?? {}) };
  if (clean) {
    nextReasons[dateStr] = clean;
  } else {
    delete nextReasons[dateStr];
  }
  return {
    ...schedule,
    postponedReasons: Object.keys(nextReasons).length > 0 ? nextReasons : undefined,
  };
}

export function resolveScheduleForDate(dateStr: string, plan: WorkoutPlan): ScheduleResolution {
  const days = plan.days;
  const n = Math.max(1, days.length);
  const startDate = plan.schedule?.startDate || todayDateStr();

  let trainDays = 3;
  let restDays = 1;
  if (plan.schedule && typeof plan.schedule.trainDays === 'number' && typeof plan.schedule.restDays === 'number') {
    trainDays = Math.max(1, Math.min(7, plan.schedule.trainDays));
    restDays = Math.max(0, Math.min(4, plan.schedule.restDays));
  } else if (plan.schedule?.rule) {
    const legacy: Record<SplitCycleRule, [number, number]> = {
      '3on1off': [3, 1],
      '3on0off': [3, 0],
      '3on2off': [3, 2],
      '2on1off': [2, 1],
    };
    [trainDays, restDays] = legacy[plan.schedule.rule] ?? [3, 1];
  }

  const diffDays = Math.round((parseUtcDayMs(dateStr) - parseUtcDayMs(startDate)) / 86400000);
  if (diffDays < 0) {
    return { status: 'upcoming', daysUntil: -diffDays, cycleNumber: 0 };
  }

  const postponedDates = Array.from(
    new Set((plan.schedule?.postponedDates ?? []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
  ).sort();
  const skippedBefore = postponedDates.filter((d) => d >= startDate && d < dateStr).length;
  const effectiveDiffDays = Math.max(0, diffDays - skippedBefore);

  const cycleLen = trainDays + restDays;
  const pos = effectiveDiffDays % cycleLen;
  const completedCycles = Math.floor(effectiveDiffDays / cycleLen);
  const cycleNumber = completedCycles + 1;

  if (postponedDates.includes(dateStr)) {
    const postponedDayName =
      pos < trainDays ? (days[(completedCycles * trainDays + pos) % n] ?? days[0])?.name : undefined;
    return {
      status: 'rest',
      restDayInCycle: 0,
      cycleNumber,
      isPostponed: true,
      postponedDayName,
    };
  }

  if (pos >= trainDays) {
    return {
      status: 'rest',
      restDayInCycle: pos - trainDays + 1,
      cycleNumber,
    };
  }

  const totalTrainSeq = completedCycles * trainDays + pos;
  const dayIndex = totalTrainSeq % n;
  return {
    status: 'train',
    dayIndex,
    day: days[dayIndex] ?? days[0],
    cycleNumber,
  };
}
