import { createId, summarizeItems, todayDateStr } from '../db/database';
import type { UserProfile, WeightLog, WorkoutItem, WorkoutLog } from '../db/types';
import { calculateItemCalories } from './calorieCalc';

export interface SyncResult {
  weights: WeightLog[];
  workouts: WorkoutLog[];
  summaryText: string;
}

function normalizeDate(raw?: string | null): string {
  if (!raw) return todayDateStr();
  const s = raw.trim();
  const match = s.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return todayDateStr();
}

function decodeBase64Utf8(b64: string): string {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(normalized);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

interface ShortcutRecord {
  date?: string;
  weight?: number;
  weightKg?: number;
  bodyFatPct?: number;
  runKm?: number;
  distanceKm?: number;
  activeKcal?: number;
  kcal?: number;
  sportName?: string;
}

function buildLogsFromRecord(rec: ShortcutRecord, profile: UserProfile): { weight?: WeightLog; workout?: WorkoutLog } {
  const date = normalizeDate(rec.date);
  const weightVal = rec.weightKg ?? rec.weight;
  const runKm = rec.runKm ?? rec.distanceKm;
  const activeKcal = rec.activeKcal ?? rec.kcal;

  let weight: WeightLog | undefined;
  if (typeof weightVal === 'number' && Number.isFinite(weightVal) && weightVal > 20 && weightVal < 300) {
    weight = {
      date,
      weightKg: Number(weightVal.toFixed(1)),
      bodyFatPct: typeof rec.bodyFatPct === 'number' ? Number(rec.bodyFatPct.toFixed(1)) : undefined,
      source: 'shortcut',
      updatedAt: Date.now(),
    };
  }

  let workout: WorkoutLog | undefined;
  if ((typeof runKm === 'number' && runKm > 0) || (typeof activeKcal === 'number' && activeKcal > 0)) {
    const itemName = rec.sportName?.trim() || (runKm && runKm > 0 ? '跑步' : '华为同步有氧');
    const baseItem = {
      id: createId('sync_item'),
      type: 'cardio' as const,
      exerciseId: runKm && runKm > 0 ? 'running' : 'huawei_cardio',
      name: itemName,
      muscleGroup: '有氧' as const,
      distanceKm: runKm && runKm > 0 ? Number(runKm.toFixed(2)) : undefined,
      explicitKcal: activeKcal && activeKcal > 0 ? Math.round(activeKcal) : undefined,
    };
    const { kcal, note } = calculateItemCalories(baseItem, {
      ...profile,
      weightKg: weight?.weightKg ?? profile.weightKg,
    });
    const item: WorkoutItem = {
      ...baseItem,
      estimatedKcal: kcal,
      estimationNote: `${note} (快捷指令同步)`,
    };
    const summary = summarizeItems([item]);
    workout = {
      id: `sync_${date}`,
      date,
      timestamp: Date.now(),
      rawText: `快捷指令同步：${itemName}${runKm ? ` ${runKm}km` : ''}${activeKcal ? ` ${Math.round(activeKcal)}kcal` : ''}`,
      items: [item],
      ...summary,
      source: 'shortcut',
    };
  }

  return { weight, workout };
}

export function parseSyncHash(hash: string, profile: UserProfile): SyncResult | null {
  if (!hash || !hash.startsWith('#sync')) return null;
  const qIndex = hash.indexOf('?');
  if (qIndex === -1) return null;

  const params = new URLSearchParams(hash.slice(qIndex + 1));
  const weights: WeightLog[] = [];
  const workouts: WorkoutLog[] = [];

  const payloadParam = params.get('payload');
  if (payloadParam) {
    try {
      const jsonStr = decodeBase64Utf8(decodeURIComponent(payloadParam));
      const parsed = JSON.parse(jsonStr) as ShortcutRecord | ShortcutRecord[];
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const rec of list) {
        const built = buildLogsFromRecord(rec, profile);
        if (built.weight) weights.push(built.weight);
        if (built.workout) workouts.push(built.workout);
      }
    } catch {
      return null;
    }
  } else {
    const num = (k: string) => {
      const v = params.get(k);
      if (!v) return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const rec: ShortcutRecord = {
      date: params.get('date') ?? undefined,
      weightKg: num('weight') ?? num('weightKg'),
      bodyFatPct: num('bodyFat') ?? num('bodyFatPct'),
      runKm: num('runKm') ?? num('distanceKm'),
      activeKcal: num('activeKcal') ?? num('kcal'),
      sportName: params.get('sport') ?? undefined,
    };
    const built = buildLogsFromRecord(rec, profile);
    if (built.weight) weights.push(built.weight);
    if (built.workout) workouts.push(built.workout);
  }

  if (weights.length === 0 && workouts.length === 0) return null;

  const parts: string[] = [];
  if (weights.length > 0) parts.push(`${weights.length} 条体重`);
  if (workouts.length > 0) parts.push(`${workouts.length} 条运动`);

  return {
    weights,
    workouts,
    summaryText: `已同步 ${parts.join('、')}`,
  };
}

export interface HuaweiImportPreview {
  weights: WeightLog[];
  workouts: WorkoutLog[];
  skippedRows: number;
  warnings: string[];
}

function parseCsvRows(content: string): string[][] {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase());
  for (const c of candidates) {
    const idx = lower.findIndex((h) => h.includes(c.toLowerCase()));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseHuaweiImportFile(
  filename: string,
  content: string,
  profile: UserProfile,
): HuaweiImportPreview {
  const weights: WeightLog[] = [];
  const workouts: WorkoutLog[] = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  const isJson = filename.toLowerCase().endsWith('.json') || content.trim().startsWith('{') || content.trim().startsWith('[');

  if (isJson) {
    try {
      const parsed = JSON.parse(content) as unknown;
      const records: Record<string, unknown>[] = [];
      if (Array.isArray(parsed)) {
        records.push(...(parsed as Record<string, unknown>[]));
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        for (const key of ['data', 'records', 'motion', 'motions', 'weights', 'weightRecords', 'sportRecords']) {
          if (Array.isArray(obj[key])) {
            records.push(...(obj[key] as Record<string, unknown>[]));
          }
        }
      }

      for (const rec of records) {
        const rawDate = String(rec.date ?? rec.startTime ?? rec.time ?? rec.recordDay ?? '');
        if (!rawDate) {
          skippedRows++;
          continue;
        }
        const date = normalizeDate(rawDate);
        const w = Number(rec.weight ?? rec.weightKg ?? rec.bodyWeight ?? NaN);
        if (Number.isFinite(w) && w > 20 && w < 300) {
          weights.push({
            date,
            weightKg: Number(w.toFixed(1)),
            source: 'huawei_import',
            updatedAt: Date.now(),
          });
        }

        let km = Number(rec.distanceKm ?? rec.distance ?? NaN);
        if (Number.isFinite(km) && km > 100) {
          km = Number((km / 1000).toFixed(2)); // Huawei often exports meters
        }
        const kcal = Number(rec.calorie ?? rec.calories ?? rec.kcal ?? rec.activeKcal ?? NaN);
        const sportName = String(rec.sportType ?? rec.sportName ?? rec.type ?? '华为运动记录');

        if ((Number.isFinite(km) && km > 0) || (Number.isFinite(kcal) && kcal > 0)) {
          const baseItem = {
            id: createId('hw'),
            type: 'cardio' as const,
            exerciseId: km > 0 ? 'running' : 'huawei_cardio',
            name: sportName,
            muscleGroup: '有氧' as const,
            distanceKm: Number.isFinite(km) && km > 0 ? km : undefined,
            explicitKcal: Number.isFinite(kcal) && kcal > 0 ? Math.round(kcal) : undefined,
          };
          const calc = calculateItemCalories(baseItem, profile);
          const item: WorkoutItem = {
            ...baseItem,
            estimatedKcal: calc.kcal,
            estimationNote: `${calc.note} (华为导出导入)`,
          };
          const summary = summarizeItems([item]);
          workouts.push({
            id: `hw_${date}_${workouts.length}`,
            date,
            timestamp: Date.now(),
            rawText: `华为导入：${sportName}`,
            items: [item],
            ...summary,
            source: 'huawei_import',
          });
        }
      }

      if (records.length === 0) {
        warnings.push('JSON 中未找到可识别的运动或体重数组字段');
      }
    } catch {
      warnings.push('JSON 解析失败，请确认文件格式完整');
    }
    return { weights, workouts, skippedRows, warnings };
  }

  // CSV parsing
  const rows = parseCsvRows(content);
  if (rows.length < 2) {
    warnings.push('CSV 文件内容为空或缺少数据行');
    return { weights, workouts, skippedRows, warnings };
  }

  const headers = rows[0];
  const dateIdx = findColumnIndex(headers, ['日期', '时间', 'date', 'time', 'day']);
  const weightIdx = findColumnIndex(headers, ['体重', 'weight']);
  const distIdx = findColumnIndex(headers, ['距离', '公里', 'distance', 'km']);
  const kcalIdx = findColumnIndex(headers, ['热量', '卡路里', '大卡', 'calorie', 'kcal']);
  const sportIdx = findColumnIndex(headers, ['运动类型', '项目', '类型', 'sport', 'type']);

  if (dateIdx === -1) {
    warnings.push('未检测到日期列（需包含“日期 / date / time”等列名）');
    return { weights, workouts, skippedRows, warnings };
  }

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rawDate = row[dateIdx];
    if (!rawDate) {
      skippedRows++;
      continue;
    }
    const date = normalizeDate(rawDate);
    let matchedAny = false;

    if (weightIdx !== -1) {
      const w = parseFloat(row[weightIdx]);
      if (Number.isFinite(w) && w > 20 && w < 300) {
        weights.push({
          date,
          weightKg: Number(w.toFixed(1)),
          source: 'huawei_import',
          updatedAt: Date.now(),
        });
        matchedAny = true;
      }
    }

    let km = distIdx !== -1 ? parseFloat(row[distIdx]) : NaN;
    if (Number.isFinite(km) && km > 100) {
      km = Number((km / 1000).toFixed(2));
    }
    const kcal = kcalIdx !== -1 ? parseFloat(row[kcalIdx]) : NaN;
    const sportName = sportIdx !== -1 && row[sportIdx] ? row[sportIdx] : '华为同步运动';

    if ((Number.isFinite(km) && km > 0) || (Number.isFinite(kcal) && kcal > 0)) {
      const baseItem = {
        id: createId('hw'),
        type: 'cardio' as const,
        exerciseId: km > 0 ? 'running' : 'huawei_cardio',
        name: sportName,
        muscleGroup: '有氧' as const,
        distanceKm: Number.isFinite(km) && km > 0 ? km : undefined,
        explicitKcal: Number.isFinite(kcal) && kcal > 0 ? Math.round(kcal) : undefined,
      };
      const calc = calculateItemCalories(baseItem, profile);
      const item: WorkoutItem = {
        ...baseItem,
        estimatedKcal: calc.kcal,
        estimationNote: `${calc.note} (华为CSV导入)`,
      };
      const summary = summarizeItems([item]);
      workouts.push({
        id: `hw_${date}_${i}`,
        date,
        timestamp: Date.now(),
        rawText: `华为CSV导入：${sportName}`,
        items: [item],
        ...summary,
        source: 'huawei_import',
      });
      matchedAny = true;
    }

    if (!matchedAny) skippedRows++;
  }

  return { weights, workouts, skippedRows, warnings };
}
