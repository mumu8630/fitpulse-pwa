import { createId } from '../db/database';
import type {
  CustomExercise,
  MuscleGroup,
  PlanExercise,
  SplitDayPlan,
  UserProfile,
  WorkoutItem,
  WorkoutPlan,
} from '../db/types';
import { calculateItemCalories } from './calorieCalc';
import { findExerciseByText } from './exercises';

const DAY_HEADER_RE =
  /^(?:第[一二三四五六七1-7]天|Day\s*[1-7]|分化[一二三A-Ca-c1-3]|周[一二三四五六日]|(?:练)?(?:胸|背|腿|肩|手臂|推|拉|推日|拉日|腿日|上肢|下肢|全身)(?:日|训练)?(?:[：:\-·\s]|$))/i;

function parseSetsReps(line: string): { sets: number; reps: number; weightKg?: number } {
  let weightKg: number | undefined;
  const kgMatch = line.match(/(\d+(?:\.\d+)?)\s*(?:kg|公斤|千克)/i);
  if (kgMatch) weightKg = Number(kgMatch[1]);

  const sr =
    line.match(/(\d+)\s*组\s*(?:每组)?\s*(\d+)\s*(?:个|次|下)?/) ??
    line.match(/(\d+)\s*[xX×*]\s*(\d+)/);

  if (sr) {
    return {
      sets: Math.max(1, Number(sr[1])),
      reps: Math.max(1, Number(sr[2])),
      weightKg,
    };
  }

  const repsOnly = line.match(/(\d+)\s*(?:个|次|下)/);
  if (repsOnly) {
    return { sets: 1, reps: Math.max(1, Number(repsOnly[1])), weightKg };
  }

  return { sets: 4, reps: 12, weightKg };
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
    const isHeader = DAY_HEADER_RE.test(line) && !/(\d+\s*组|\d+\s*[xX×*]\s*\d+|\d+\s*(?:个|次))/.test(line);
    if (isHeader) {
      ensureDay(line.replace(/[：:]+$/, ''));
      continue;
    }

    // Split inline comma-separated exercises on the same line
    const segments = line.split(/[，,、;；]+/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      const matched = findExerciseByText(seg, customExercises);
      if (!matched) continue;

      const day = ensureDay();
      const { def } = matched;
      const { sets, reps, weightKg } = parseSetsReps(seg);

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

export async function fetchDouyinCaption(url: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  try {
    const res = await fetch(`/api/parse-douyin?url=${encodeURIComponent(url.trim())}`);
    const data = (await res.json()) as { ok: boolean; text?: string; error?: string };
    return data;
  } catch {
    return {
      ok: false,
      error: '当前环境不支持服务端抓取（需部署在 Cloudflare Pages），请直接复制视频文案粘贴到下方解析',
    };
  }
}

export interface CheckinState {
  completedSets: number;
  skipped: boolean;
}

export function resolvePlanExerciseWeight(ex: PlanExercise, profile: UserProfile): number | undefined {
  if (ex.customWeightKg && ex.customWeightKg > 0) return ex.customWeightKg;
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
