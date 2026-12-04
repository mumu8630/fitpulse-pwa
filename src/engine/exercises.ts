import type { CustomExercise, ExerciseType, MuscleGroup } from '../db/types';

export interface ExerciseDef {
  id: string;
  name: string;
  aliases: string[];
  type: ExerciseType;
  muscleGroup: MuscleGroup;
  baseMet: number;
  secPerRep: number;
  kcalPerRepPerKgBW: number;
  loadFactor: number;
  isDurationBased?: boolean;
  cardioKcalPerKmPerKg?: number;
}

export const BUILTIN_EXERCISES: ExerciseDef[] = [
  // ===== 有氧 Cardio =====
  {
    id: 'running',
    name: '跑步',
    aliases: ['跑步', '慢跑', '夜跑', '晨跑', '有氧跑', '跑步机', '跑了', '跑', 'run', 'running', 'jogging'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 8.8,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
    cardioKcalPerKmPerKg: 1.036,
  },
  {
    id: 'walking',
    name: '快走',
    aliases: ['快走', '健走', '散步', '走路', '爬坡走', '徒步', 'walk', 'walking'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 4.3,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
    cardioKcalPerKmPerKg: 0.72,
  },
  {
    id: 'cycling',
    name: '骑行',
    aliases: ['骑行', '骑车', '动感单车', '单车', '自行车', 'cycling', 'bike', 'spinning'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 7.5,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
    cardioKcalPerKmPerKg: 0.35,
  },
  {
    id: 'jump_rope',
    name: '跳绳',
    aliases: ['跳绳', '双摇', 'jump rope', 'skipping'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 10.5,
    secPerRep: 0.55,
    kcalPerRepPerKgBW: 0.0018,
    loadFactor: 0,
  },
  {
    id: 'swimming',
    name: '游泳',
    aliases: ['游泳', '自由泳', '蛙泳', 'swim', 'swimming'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 8.0,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
    cardioKcalPerKmPerKg: 3.8,
  },
  {
    id: 'rowing',
    name: '划船机',
    aliases: ['划船机', '有氧划船', 'rowing', 'rower'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 7.0,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
    cardioKcalPerKmPerKg: 0.9,
  },
  {
    id: 'elliptical',
    name: '椭圆机',
    aliases: ['椭圆机', '太空漫步机', 'elliptical'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 6.2,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
  },
  {
    id: 'stair_climb',
    name: '爬楼机',
    aliases: ['爬楼机', '爬楼梯', '登楼', '爬楼', 'stairmaster'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 8.5,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
  },
  {
    id: 'hiit',
    name: 'HIIT燃脂',
    aliases: ['hiit', '燃脂操', '有氧操', '帕梅拉', '跳操', '间歇跑'],
    type: 'cardio',
    muscleGroup: '有氧',
    baseMet: 8.5,
    secPerRep: 0,
    kcalPerRepPerKgBW: 0,
    loadFactor: 0,
  },

  // ===== 徒手/自重力量 Bodyweight Strength =====
  {
    id: 'push_up',
    name: '俯卧撑',
    aliases: ['俯卧撑', '标准俯卧撑', '跪姿俯卧撑', 'pushup', 'push-up', 'push up'],
    type: 'strength',
    muscleGroup: '胸',
    baseMet: 5.0,
    secPerRep: 2.2,
    kcalPerRepPerKgBW: 0.0058,
    loadFactor: 0.35,
  },
  {
    id: 'wide_push_up',
    name: '宽距俯卧撑',
    aliases: ['宽距俯卧撑', '宽俯卧撑'],
    type: 'strength',
    muscleGroup: '胸',
    baseMet: 5.2,
    secPerRep: 2.3,
    kcalPerRepPerKgBW: 0.006,
    loadFactor: 0.35,
  },
  {
    id: 'diamond_push_up',
    name: '钻石俯卧撑',
    aliases: ['钻石俯卧撑', '窄距俯卧撑'],
    type: 'strength',
    muscleGroup: '手臂',
    baseMet: 5.3,
    secPerRep: 2.4,
    kcalPerRepPerKgBW: 0.0062,
    loadFactor: 0.35,
  },
  {
    id: 'pull_up',
    name: '引体向上',
    aliases: ['引体向上', '引体', '正手引体', '反手引体', 'chin up', 'pull up', 'pullup'],
    type: 'strength',
    muscleGroup: '背',
    baseMet: 6.8,
    secPerRep: 3.0,
    kcalPerRepPerKgBW: 0.0125,
    loadFactor: 0.6,
  },
  {
    id: 'bodyweight_squat',
    name: '徒手深蹲',
    aliases: ['徒手深蹲', '自重深蹲', '空气深蹲', 'air squat'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 5.5,
    secPerRep: 2.3,
    kcalPerRepPerKgBW: 0.0065,
    loadFactor: 0.4,
  },
  {
    id: 'lunge',
    name: '箭步蹲',
    aliases: ['箭步蹲', '弓步蹲', '保加利亚蹲', '分腿蹲', 'lunge', 'lunges'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 5.8,
    secPerRep: 2.6,
    kcalPerRepPerKgBW: 0.0075,
    loadFactor: 0.55,
  },
  {
    id: 'burpee',
    name: '波比跳',
    aliases: ['波比跳', '波比', '立卧撑', 'burpee', 'burpees'],
    type: 'strength',
    muscleGroup: '全身',
    baseMet: 9.2,
    secPerRep: 3.6,
    kcalPerRepPerKgBW: 0.0155,
    loadFactor: 0.4,
  },
  {
    id: 'jumping_jack',
    name: '开合跳',
    aliases: ['开合跳', 'jumping jack', 'jumping jacks'],
    type: 'strength',
    muscleGroup: '全身',
    baseMet: 7.2,
    secPerRep: 1.1,
    kcalPerRepPerKgBW: 0.0032,
    loadFactor: 0,
  },
  {
    id: 'mountain_climber',
    name: '登山跑',
    aliases: ['登山跑', 'mountain climber'],
    type: 'strength',
    muscleGroup: '核心',
    baseMet: 7.5,
    secPerRep: 1.0,
    kcalPerRepPerKgBW: 0.0034,
    loadFactor: 0,
  },
  {
    id: 'crunch',
    name: '卷腹',
    aliases: ['卷腹', '空中蹬车', '摸膝卷腹', 'crunch', 'crunches'],
    type: 'strength',
    muscleGroup: '核心',
    baseMet: 3.8,
    secPerRep: 1.9,
    kcalPerRepPerKgBW: 0.0032,
    loadFactor: 0.25,
  },
  {
    id: 'sit_up',
    name: '仰卧起坐',
    aliases: ['仰卧起坐', 'sit up', 'situp'],
    type: 'strength',
    muscleGroup: '核心',
    baseMet: 4.0,
    secPerRep: 2.1,
    kcalPerRepPerKgBW: 0.0038,
    loadFactor: 0.25,
  },
  {
    id: 'leg_raise',
    name: '举腿',
    aliases: ['悬垂举腿', '仰卧举腿', '举腿', 'leg raise'],
    type: 'strength',
    muscleGroup: '核心',
    baseMet: 4.4,
    secPerRep: 2.3,
    kcalPerRepPerKgBW: 0.0046,
    loadFactor: 0.25,
  },
  {
    id: 'russian_twist',
    name: '俄罗斯转体',
    aliases: ['俄罗斯转体', '俄式转体', 'russian twist'],
    type: 'strength',
    muscleGroup: '核心',
    baseMet: 4.2,
    secPerRep: 1.6,
    kcalPerRepPerKgBW: 0.0032,
    loadFactor: 0.3,
  },
  {
    id: 'plank',
    name: '平板支撑',
    aliases: ['平板支撑', '平板', '侧平板', 'plank'],
    type: 'strength',
    muscleGroup: '核心',
    baseMet: 3.8,
    secPerRep: 30,
    kcalPerRepPerKgBW: 0.045,
    loadFactor: 0.2,
    isDurationBased: true,
  },
  {
    id: 'glute_bridge',
    name: '臀桥',
    aliases: ['臀桥', '杠铃臀推', '臀推', 'hip thrust', 'glute bridge'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 4.8,
    secPerRep: 2.5,
    kcalPerRepPerKgBW: 0.0055,
    loadFactor: 0.5,
  },
  {
    id: 'dip',
    name: '双杠臂屈伸',
    aliases: ['双杠臂屈伸', '臂屈伸', 'dips', 'dip'],
    type: 'strength',
    muscleGroup: '胸',
    baseMet: 5.8,
    secPerRep: 2.5,
    kcalPerRepPerKgBW: 0.0085,
    loadFactor: 0.5,
  },
  {
    id: 'hyperextension',
    name: '山羊挺身',
    aliases: ['山羊挺身', '罗马椅挺身', '背屈伸'],
    type: 'strength',
    muscleGroup: '背',
    baseMet: 4.2,
    secPerRep: 2.4,
    kcalPerRepPerKgBW: 0.0048,
    loadFactor: 0.35,
  },

  // ===== 健身房负重/器械 Gym Strength =====
  {
    id: 'bench_press',
    name: '杠铃卧推',
    aliases: ['杠铃卧推', '平板卧推', '卧推', 'bench press', 'bench'],
    type: 'strength',
    muscleGroup: '胸',
    baseMet: 5.5,
    secPerRep: 2.8,
    kcalPerRepPerKgBW: 0.0072,
    loadFactor: 0.72,
  },
  {
    id: 'dumbbell_bench',
    name: '哑铃卧推',
    aliases: ['哑铃卧推', '哑铃平板卧推', 'dumbbell bench'],
    type: 'strength',
    muscleGroup: '胸',
    baseMet: 5.3,
    secPerRep: 2.8,
    kcalPerRepPerKgBW: 0.0068,
    loadFactor: 0.72,
  },
  {
    id: 'incline_press',
    name: '上斜卧推',
    aliases: ['上斜卧推', '上斜哑铃卧推', '上斜杠铃卧推', 'incline press'],
    type: 'strength',
    muscleGroup: '胸',
    baseMet: 5.3,
    secPerRep: 2.8,
    kcalPerRepPerKgBW: 0.0068,
    loadFactor: 0.7,
  },
  {
    id: 'chest_fly',
    name: '夹胸',
    aliases: ['蝴蝶机夹胸', '绳索夹胸', '哑铃飞鸟', '龙门架夹胸', '夹胸', '飞鸟', 'chest fly'],
    type: 'strength',
    muscleGroup: '胸',
    baseMet: 4.2,
    secPerRep: 2.5,
    kcalPerRepPerKgBW: 0.0048,
    loadFactor: 0.45,
  },
  {
    id: 'barbell_squat',
    name: '杠铃深蹲',
    aliases: ['杠铃深蹲', '深蹲', '颈后深蹲', '颈前深蹲', '高脚杯深蹲', 'squat', 'squats'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 6.5,
    secPerRep: 3.2,
    kcalPerRepPerKgBW: 0.0095,
    loadFactor: 0.8,
  },
  {
    id: 'leg_press',
    name: '倒蹬',
    aliases: ['倒蹬', '腿举', '哈克深蹲', 'leg press', 'hack squat'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 5.6,
    secPerRep: 2.8,
    kcalPerRepPerKgBW: 0.0072,
    loadFactor: 0.55,
  },
  {
    id: 'leg_extension',
    name: '腿屈伸',
    aliases: ['坐姿腿屈伸', '腿屈伸', 'leg extension'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 4.0,
    secPerRep: 2.4,
    kcalPerRepPerKgBW: 0.0044,
    loadFactor: 0.45,
  },
  {
    id: 'leg_curl',
    name: '腿弯举',
    aliases: ['俯卧腿弯举', '坐姿腿弯举', '腿弯举', 'leg curl'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 4.0,
    secPerRep: 2.4,
    kcalPerRepPerKgBW: 0.0044,
    loadFactor: 0.45,
  },
  {
    id: 'deadlift',
    name: '硬拉',
    aliases: ['传统硬拉', '罗马尼亚硬拉', '直腿硬拉', '相扑硬拉', '硬拉', 'deadlift'],
    type: 'strength',
    muscleGroup: '背',
    baseMet: 6.8,
    secPerRep: 3.4,
    kcalPerRepPerKgBW: 0.0105,
    loadFactor: 0.85,
  },
  {
    id: 'barbell_row',
    name: '杠铃划船',
    aliases: ['杠铃划船', '俯身划船', '哑铃划船', '单臂划船', 't杠划船', '划船', 'barbell row', 'row'],
    type: 'strength',
    muscleGroup: '背',
    baseMet: 5.5,
    secPerRep: 2.6,
    kcalPerRepPerKgBW: 0.0068,
    loadFactor: 0.68,
  },
  {
    id: 'seated_row',
    name: '坐姿划船',
    aliases: ['坐姿划船', '绳索划船', '器械划船', 'seated row'],
    type: 'strength',
    muscleGroup: '背',
    baseMet: 5.0,
    secPerRep: 2.5,
    kcalPerRepPerKgBW: 0.0058,
    loadFactor: 0.58,
  },
  {
    id: 'lat_pulldown',
    name: '高位下拉',
    aliases: ['高位下拉', '下拉', 'lat pulldown', 'pulldown'],
    type: 'strength',
    muscleGroup: '背',
    baseMet: 5.0,
    secPerRep: 2.6,
    kcalPerRepPerKgBW: 0.0058,
    loadFactor: 0.58,
  },
  {
    id: 'shoulder_press',
    name: '推举',
    aliases: ['杠铃推举', '哑铃推举', '站姿推举', '坐姿推举', '阿诺德推举', '肩推', '推举', 'overhead press', 'shoulder press'],
    type: 'strength',
    muscleGroup: '肩',
    baseMet: 5.2,
    secPerRep: 2.7,
    kcalPerRepPerKgBW: 0.0062,
    loadFactor: 0.68,
  },
  {
    id: 'lateral_raise',
    name: '侧平举',
    aliases: ['哑铃侧平举', '绳索侧平举', '侧平举', '前平举', '俯身飞鸟', 'lateral raise'],
    type: 'strength',
    muscleGroup: '肩',
    baseMet: 3.8,
    secPerRep: 2.2,
    kcalPerRepPerKgBW: 0.0038,
    loadFactor: 0.45,
  },
  {
    id: 'face_pull',
    name: '面拉',
    aliases: ['绳索面拉', '面拉', 'face pull'],
    type: 'strength',
    muscleGroup: '肩',
    baseMet: 3.8,
    secPerRep: 2.2,
    kcalPerRepPerKgBW: 0.0038,
    loadFactor: 0.4,
  },
  {
    id: 'bicep_curl',
    name: '二头弯举',
    aliases: ['哑铃弯举', '杠铃弯举', '锤式弯举', '二头弯举', '弯举', 'bicep curl', 'curl'],
    type: 'strength',
    muscleGroup: '手臂',
    baseMet: 3.6,
    secPerRep: 2.2,
    kcalPerRepPerKgBW: 0.0035,
    loadFactor: 0.48,
  },
  {
    id: 'tricep_pushdown',
    name: '三头下压',
    aliases: ['绳索下压', '三头下压', '颈后臂屈伸', '仰卧臂屈伸', '下压', 'tricep pushdown'],
    type: 'strength',
    muscleGroup: '手臂',
    baseMet: 3.6,
    secPerRep: 2.2,
    kcalPerRepPerKgBW: 0.0035,
    loadFactor: 0.48,
  },
  {
    id: 'calf_raise',
    name: '提踵',
    aliases: ['站姿提踵', '坐姿提踵', '提踵', 'calf raise'],
    type: 'strength',
    muscleGroup: '腿',
    baseMet: 3.5,
    secPerRep: 1.8,
    kcalPerRepPerKgBW: 0.0032,
    loadFactor: 0.35,
  },
  {
    id: 'kettlebell_swing',
    name: '壶铃摇摆',
    aliases: ['壶铃摇摆', '壶铃摆荡', '壶铃', 'kettlebell swing'],
    type: 'strength',
    muscleGroup: '全身',
    baseMet: 7.8,
    secPerRep: 2.0,
    kcalPerRepPerKgBW: 0.0095,
    loadFactor: 0.55,
  },
];

export function mergeExercises(customExercises: CustomExercise[]): ExerciseDef[] {
  return [...customExercises, ...BUILTIN_EXERCISES];
}

export function findExerciseByText(
  text: string,
  customExercises: CustomExercise[] = [],
): { def: ExerciseDef; matchedAlias: string } | null {
  const normalized = text.toLowerCase().trim();
  const all = mergeExercises(customExercises);

  let bestMatch: { def: ExerciseDef; matchedAlias: string; len: number } | null = null;
  for (const def of all) {
    for (const alias of def.aliases) {
      const a = alias.toLowerCase();
      if (normalized.includes(a)) {
        if (!bestMatch || a.length > bestMatch.len) {
          bestMatch = { def, matchedAlias: alias, len: a.length };
        }
      }
    }
    const nameLower = def.name.toLowerCase();
    if (normalized.includes(nameLower)) {
      if (!bestMatch || nameLower.length > bestMatch.len) {
        bestMatch = { def, matchedAlias: def.name, len: nameLower.length };
      }
    }
  }

  return bestMatch ? { def: bestMatch.def, matchedAlias: bestMatch.matchedAlias } : null;
}

export function defaultDefForMuscleGroup(
  type: ExerciseType,
  muscleGroup: MuscleGroup,
): Pick<ExerciseDef, 'baseMet' | 'secPerRep' | 'kcalPerRepPerKgBW' | 'loadFactor'> {
  if (type === 'cardio') {
    return { baseMet: 7.0, secPerRep: 0, kcalPerRepPerKgBW: 0, loadFactor: 0 };
  }
  switch (muscleGroup) {
    case '腿':
    case '全身':
      return { baseMet: 6.2, secPerRep: 2.8, kcalPerRepPerKgBW: 0.008, loadFactor: 0.65 };
    case '背':
    case '胸':
      return { baseMet: 5.4, secPerRep: 2.6, kcalPerRepPerKgBW: 0.0065, loadFactor: 0.6 };
    case '肩':
      return { baseMet: 4.5, secPerRep: 2.4, kcalPerRepPerKgBW: 0.005, loadFactor: 0.5 };
    case '核心':
      return { baseMet: 4.0, secPerRep: 2.0, kcalPerRepPerKgBW: 0.0038, loadFactor: 0.25 };
    case '手臂':
    default:
      return { baseMet: 3.8, secPerRep: 2.2, kcalPerRepPerKgBW: 0.0038, loadFactor: 0.45 };
  }
}
