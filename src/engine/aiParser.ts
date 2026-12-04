import { createId } from '../db/database';
import type { AiConfig, CustomExercise, MuscleGroup, UserProfile, WorkoutItem } from '../db/types';
import { calculateItemCalories } from './calorieCalc';
import { findExerciseByText } from './exercises';
import { parseWorkoutText } from './nlParser';

interface AiRawItem {
  type?: 'cardio' | 'strength';
  name?: string;
  muscleGroup?: MuscleGroup;
  sets?: number;
  reps?: number;
  totalReps?: number;
  weightKg?: number;
  distanceKm?: number;
  durationMin?: number;
  explicitKcal?: number;
  estimatedKcal?: number;
  estimationNote?: string;
}

const VALID_MUSCLES: MuscleGroup[] = ['胸', '背', '腿', '肩', '手臂', '核心', '全身', '有氧'];

function extractJsonObject(text: string): { items?: AiRawItem[] } {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  return JSON.parse(candidate.trim()) as { items?: AiRawItem[] };
}

export async function parseWorkoutWithAi(
  rawText: string,
  profile: UserProfile,
  customExercises: CustomExercise[] = [],
): Promise<{ items: WorkoutItem[]; usedAi: boolean; fallbackReason?: string }> {
  const { aiConfig } = profile;
  if (!aiConfig.enabled || !aiConfig.apiKey.trim() || !aiConfig.baseUrl.trim()) {
    return { items: parseWorkoutText(rawText, profile, customExercises), usedAi: false };
  }

  const endpoint = `${aiConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const systemPrompt = `你是一个专业运动生理学与训练记录解析助手。
请把用户的训练描述拆解为结构化 JSON，格式严格为：
{"items":[{"type":"cardio"|"strength","name":"动作中文名","muscleGroup":"胸"|"背"|"腿"|"肩"|"手臂"|"核心"|"全身"|"有氧","sets":数字或null,"reps":数字或null,"totalReps":数字或null,"weightKg":数字或null,"distanceKm":数字或null,"durationMin":数字或null,"explicitKcal":数字或null,"estimatedKcal":整数大卡,"estimationNote":"简短估算依据"}]}
用户信息：体重 ${profile.weightKg}kg，性别 ${profile.sex === 'female' ? '女' : '男'}。
规则：
1. 如果用户明确给出了大卡数，填入 explicitKcal 并令 estimatedKcal 等于它。
2. 力量训练必须结合用户体重、组数次数、外加重量估算合理的消耗大卡（通常一组10次卧推约10-18kcal，50个俯卧撑约20-30kcal）。
3. 只输出合法 JSON，不要额外说明。`;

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

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    const parsed = extractJsonObject(content);
    if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
      throw new Error('AI 未返回有效动作条目');
    }

    const items: WorkoutItem[] = parsed.items.map((raw) => {
      const name = (raw.name || '训练项目').trim();
      const matched = findExerciseByText(name, customExercises);
      const type = raw.type === 'cardio' || raw.type === 'strength' ? raw.type : matched?.def.type ?? 'strength';
      const muscleGroup: MuscleGroup = VALID_MUSCLES.includes(raw.muscleGroup as MuscleGroup)
        ? (raw.muscleGroup as MuscleGroup)
        : matched?.def.muscleGroup ?? (type === 'cardio' ? '有氧' : '全身');

      const totalReps =
        typeof raw.totalReps === 'number'
          ? raw.totalReps
          : typeof raw.sets === 'number' && typeof raw.reps === 'number'
            ? raw.sets * raw.reps
            : undefined;

      const base = {
        id: createId('ai'),
        type,
        exerciseId: matched?.def.id ?? `ai_${name}`,
        name,
        muscleGroup,
        sets: typeof raw.sets === 'number' ? raw.sets : undefined,
        reps: typeof raw.reps === 'number' ? raw.reps : undefined,
        totalReps,
        weightKg: typeof raw.weightKg === 'number' ? raw.weightKg : undefined,
        distanceKm: typeof raw.distanceKm === 'number' ? raw.distanceKm : undefined,
        durationMin: typeof raw.durationMin === 'number' ? raw.durationMin : undefined,
        explicitKcal: typeof raw.explicitKcal === 'number' ? raw.explicitKcal : undefined,
        unmatched: false,
      };

      if (typeof raw.estimatedKcal === 'number' && raw.estimatedKcal > 0) {
        return {
          ...base,
          estimatedKcal: Math.round(raw.estimatedKcal),
          estimationNote: raw.estimationNote || 'AI 智能估算',
        };
      }

      const fallback = calculateItemCalories(base, profile, matched?.def);
      return {
        ...base,
        estimatedKcal: fallback.kcal,
        estimationNote: fallback.note,
      };
    });

    return { items, usedAi: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : '请求失败';
    return {
      items: parseWorkoutText(rawText, profile, customExercises),
      usedAi: false,
      fallbackReason: `AI 解析失败 (${message})，已自动切换本地规则引擎`,
    };
  }
}

export async function testAiConnection(aiConfig: AiConfig): Promise<{ ok: boolean; message: string }> {
  if (!aiConfig.baseUrl.trim() || !aiConfig.apiKey.trim()) {
    return { ok: false, message: '请先填写 Base URL 和 API Key' };
  }
  try {
    const endpoint = `${aiConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aiConfig.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: aiConfig.model.trim() || 'deepseek-chat',
        max_tokens: 16,
        messages: [{ role: 'user', content: 'ping' }],
      }),
    });
    if (!res.ok) {
      return { ok: false, message: `连接失败：HTTP ${res.status}` };
    }
    return { ok: true, message: '连接成功，AI 增强解析可用' };
  } catch (err) {
    return { ok: false, message: `网络错误：${err instanceof Error ? err.message : String(err)}` };
  }
}
