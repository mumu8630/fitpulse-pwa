import { Calculator, Info, Plus, RotateCw, Sparkles, Target, Trash2, Utensils, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Body from 'react-muscle-highlighter';
import { createId, todayDateStr } from '../db/database';
import type { ActivityLevel, CheatMealLog, DietMode, FitnessGoal, WeightLog } from '../db/types';
import {
  evaluateCarbCycleAdvice,
  formatSavedDuration,
  getToday112113Slot,
  recommendCalorieGoals,
  simulateTargetWeightPlan,
} from '../engine/calorieCalc';

interface BodyMetricsCardProps {
  heightCm: number;
  weightKg: number;
  weights?: WeightLog[];
  sex: 'male' | 'female';
  weeklyDaysGoal: number;
  age?: number;
  fitnessGoal?: FitnessGoal;
  activityLevel?: ActivityLevel;
  todayDayType?: 'train' | 'rest';
  recentAvgBurnKcal?: number;
  recentActiveDays?: number;
  recentSpanDays?: number;
  anchorWeightDate?: string;
  burnSinceWeightKcal?: number;
  cumulativeLostJin?: number;
  waistCm?: number;
  neckCm?: number;
  hipCm?: number;
  bodyFatPct?: number;
  dietMode?: DietMode;
  cycleStartDate?: string;
  cheatMeals?: CheatMealLog[];
  onSaveCheatMeals?: (next: CheatMealLog[], toastMsg?: string) => Promise<void> | void;
  onChangeDietMode?: (mode: DietMode, resetStartDate?: string) => void;
  onApplyGoals: (dailyKcalGoal: number, weeklyKcalGoal: number) => void;
}

type NutrientKey = 'carbs' | 'protein' | 'fat' | 'fiber';

const NUTRIENT_INFO: Record<
  NutrientKey,
  { shortRole: string; title: string; desc: string; foods: string; boxCls: string; titleCls: string }
> = {
  carbs: {
    shortRole: '供能',
    title: '碳水化合物 · 训练燃料',
    desc: '提供举铁和日常精力、防止头晕乏力，还能保护蛋白质不被当成能量消耗掉。',
    foods: '推荐：杂粮饭、燕麦、红薯、玉米、全麦面包、香蕉',
    boxCls: 'bg-amber-50/80 border-amber-200/80',
    titleCls: 'text-amber-800',
  },
  protein: {
    shortRole: '修肌',
    title: '蛋白质 · 保肌抗饿',
    desc: '修复训练撕裂的肌纤维、减脂期保住肌肉不掉代谢，而且饱腹感极强。',
    foods: '推荐：鸡胸肉、鸡蛋、瘦牛肉、鱼虾、无糖酸奶、豆腐',
    boxCls: 'bg-indigo-50/80 border-indigo-200/80',
    titleCls: 'text-indigo-800',
  },
  fat: {
    shortRole: '护激素',
    title: '优质脂肪 · 稳激素',
    desc: '维持正常内分泌与激素水平、保护关节并帮助维生素吸收，减脂也不能吃成零。',
    foods: '推荐：鸡蛋黄、每日一小把坚果、牛油果、橄榄油、深海鱼',
    boxCls: 'bg-rose-50/80 border-rose-200/80',
    titleCls: 'text-rose-800',
  },
  fiber: {
    shortRole: '促代谢',
    title: '膳食纤维 · 稳血糖',
    desc: '减缓餐后血糖飙升、显著拉长饱腹时间、促进肠道蠕动预防便秘。',
    foods: '推荐：西兰花、菠菜、黄瓜、菌菇、芹菜、燕麦、苹果',
    boxCls: 'bg-emerald-50/80 border-emerald-200/80',
    titleCls: 'text-emerald-800',
  },
};

const TRAIN_TIPS = [
  '练前 1 小时吃半根香蕉或 1 片全麦面包，举铁更有劲',
  '练后 1 小时内优先补足蛋白质（鸡胸/蛋/牛肉），恢复更快',
  '训练日主食放心吃，碳水会优先补充肌糖原而不是囤脂',
  '每餐先吃蔬菜再吃肉蛋最后吃主食，控糖稳脂更轻松',
];

const REST_TIPS = [
  '休息日主食比训练日减 1/3，把胃留给绿叶菜和优质蛋白',
  '晚餐想抗饿可以多配一盘清炒西兰花或菌菇，低卡超顶饱',
  '休息日避开奶茶、油炸和精制甜食，血糖平稳最利刷脂',
  '烹饪尽量少油少酱，每日一小把原味坚果补充优质脂肪',
];

export function BodyMetricsCard({
  heightCm,
  weightKg,
  weights,
  sex,
  weeklyDaysGoal,
  age,
  fitnessGoal,
  activityLevel,
  todayDayType = 'train',
  recentAvgBurnKcal,
  recentActiveDays,
  recentSpanDays,
  anchorWeightDate,
  burnSinceWeightKcal = 0,
  cumulativeLostJin = 0,
  waistCm,
  neckCm,
  hipCm,
  bodyFatPct,
  dietMode = 'dual',
  cycleStartDate,
  cheatMeals = [],
  onSaveCheatMeals,
  onChangeDietMode,
  onApplyGoals,
}: BodyMetricsCardProps) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [viewDayType, setViewDayType] = useState<'train' | 'rest'>(todayDayType);
  const [activeNutrient, setActiveNutrient] = useState<NutrientKey | null>(null);
  const [showCarbCycle, setShowCarbCycle] = useState(false);
  const [showSpeedupInfo, setShowSpeedupInfo] = useState(false);
  const [showCheatMeal, setShowCheatMeal] = useState(false);
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [cheatKcalInput, setCheatKcalInput] = useState('600');
  const [cheatLabelInput, setCheatLabelInput] = useState('');
  const [targetWeightInput, setTargetWeightInput] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('fitpulse_target_weight_kg');
      if (saved && Number(saved) >= 35 && Number(saved) <= 200) return saved;
    } catch {
      // ignore
    }
    return String(Math.max(45, Number((weightKg - 5).toFixed(1))));
  });
  const [tipIdx, setTipIdx] = useState(0);
  const [noTransition, setNoTransition] = useState(false);

  const todayStr = todayDateStr();
  const anchorDate = anchorWeightDate || todayStr;
  const d14 = new Date();
  d14.setDate(d14.getDate() - 13);
  const start14 = `${d14.getFullYear()}-${String(d14.getMonth() + 1).padStart(2, '0')}-${String(d14.getDate()).padStart(2, '0')}`;
  const recentCheatMeals14 = cheatMeals
    .filter((c) => c.date >= start14 && c.date <= todayStr && c.extraKcal > 0)
    .sort((a, b) => b.createdAt - a.createdAt);
  const recentAvgExtraIntakeKcal = Math.round(
    recentCheatMeals14.reduce((s, c) => s + c.extraKcal, 0) / 14,
  );
  const cheatMealsSinceAnchor = cheatMeals
    .filter((c) => c.date >= anchorDate && c.date <= todayStr && c.extraKcal > 0)
    .sort((a, b) => b.createdAt - a.createdAt);
  const cheatSinceWeightKcal = cheatMealsSinceAnchor.reduce((s, c) => s + c.extraKcal, 0);
  const today112113 = getToday112113Slot(cycleStartDate, todayStr);
  const [viewCycleKey, setViewCycleKey] = useState<'low' | 'mid' | 'high'>(today112113.key);

  useEffect(() => {
    setViewDayType(todayDayType);
  }, [todayDayType]);

  useEffect(() => {
    setViewCycleKey(today112113.key);
  }, [today112113.key, dietMode]);

  const activeTips = viewDayType === 'train' ? TRAIN_TIPS : REST_TIPS;

  useEffect(() => {
    setNoTransition(true);
    setTipIdx(0);
  }, [viewDayType]);

  useEffect(() => {
    if (!noTransition) return;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setNoTransition(false);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [noTransition]);

  useEffect(() => {
    if (activeNutrient !== null) return;
    const id = window.setInterval(() => {
      setTipIdx((i) => (i >= activeTips.length ? activeTips.length : i + 1));
    }, 4500);
    return () => window.clearInterval(id);
  }, [activeNutrient, activeTips.length]);

  const rec = recommendCalorieGoals({
    weightKg,
    heightCm,
    sex,
    weeklyDaysGoal,
    age,
    fitnessGoal,
    activityLevel,
    dayType: viewDayType,
    recentAvgBurnKcal,
    recentActiveDays,
    recentSpanDays,
    recentAvgExtraIntakeKcal,
    todayStr,
    anchorWeightDate,
    burnSinceWeightKcal,
    cheatSinceWeightKcal,
    waistCm,
    neckCm,
    hipCm,
    bodyFatPct,
  });

  const parsedTargetWeight = Number(targetWeightInput);
  const validTargetWeight =
    Number.isFinite(parsedTargetWeight) && parsedTargetWeight >= 35 && parsedTargetWeight <= 200
      ? parsedTargetWeight
      : null;

  const targetSim =
    validTargetWeight !== null
      ? simulateTargetWeightPlan({
          currentWeightKg: weightKg,
          targetWeightKg: validTargetWeight,
          currentBodyFatPct: rec.bodyFatPct,
          heightCm,
          age,
          sex,
          weeklyDaysGoal,
          activityLevel,
          dailyDeficitKcal: Math.max(280, rec.dailyDeficitKcal),
          recentAvgBurnKcal,
          plannedDailyBurnKcal: Math.round((rec.dailyKcalGoal * weeklyDaysGoal) / 7),
        })
      : null;

  const carbCycleAdvice = evaluateCarbCycleAdvice({
    weights: weights ?? [],
    weightKg,
    leanMassKg: rec.leanMassKg,
    bodyFatPct: rec.bodyFatPct,
    sex,
    fitnessGoal,
    dietMode,
    cycleStartDate,
    baseIntakeKcal: rec.baseIntakeKcal,
    bmr: rec.bmr,
  });

  const is112113Active = dietMode === 'cycle112113' && Boolean(carbCycleAdvice);
  const activeCycleTier = is112113Active
    ? (carbCycleAdvice!.tiers.find((t) => t.key === viewCycleKey) ?? carbCycleAdvice!.tiers[0])
    : null;

  const displayKcal = activeCycleTier ? activeCycleTier.kcal : rec.intakeKcal;
  const displayCarbs = activeCycleTier ? activeCycleTier.carbsGrams : rec.carbsGrams;
  const displayProtein = activeCycleTier ? activeCycleTier.proteinGrams : rec.proteinGrams;
  const displayFat = activeCycleTier ? activeCycleTier.fatGrams : rec.fatGrams;
  const displayFiber = activeCycleTier ? activeCycleTier.fiberGrams : rec.fiberGrams;
  const displayMacroPct = activeCycleTier ? activeCycleTier.macroPct : rec.macroPct;

  const safeWeight = Math.max(1, weightKg || 70);
  const carbsMult = (displayCarbs / safeWeight).toFixed(1);
  const proteinMult = (displayProtein / safeWeight).toFixed(1);
  const fatMult = (displayFat / safeWeight).toFixed(1);

  const statusColor =
    rec.bmiLabel === '标准'
      ? 'text-emerald-400'
      : rec.bmiLabel === '偏瘦'
        ? 'text-sky-400'
        : rec.bmiLabel === '偏胖'
          ? 'text-amber-400'
          : 'text-rose-400';

  const projStyle =
    rec.projection.tone === 'emerald'
      ? 'bg-emerald-50 border-emerald-200/80 text-emerald-800'
      : rec.projection.tone === 'indigo'
        ? 'bg-indigo-50 border-indigo-200/80 text-indigo-800'
        : 'bg-slate-100 border-slate-200 text-slate-700';

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white border border-slate-200/90 p-4 shadow-xs space-y-3">
      {/* Top Sleek Dark Status Capsule */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-900 text-white px-3.5 py-1.5 text-xs shadow-sm">
          <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
          <span className="text-slate-300">体征：</span>
          <span className={`font-bold ${statusColor}`}>{rec.bmiLabel}</span>
          <span className="text-slate-500">·</span>
          <span className="tabular-nums">
            {rec.whr ? `腰臀比 ${rec.whr}` : `理想 ${rec.idealWeightMin}~${rec.idealWeightMax}kg`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowTargetModal(true)}
            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 active:scale-95 transition-all"
          >
            <Target className="w-3 h-3" />
            目标推演
          </button>
          <button
            type="button"
            onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
          >
            <RotateCw className="w-3 h-3" />
            {side === 'front' ? '背面' : '正面'}
          </button>
        </div>
      </div>

      {/* Centered Anatomical Body Model + Curved Leader Lines + 8 Callout Pills */}
      <div className="relative h-80 w-full overflow-hidden rounded-2xl bg-gradient-to-b from-slate-50/70 via-white to-slate-50/90 border border-slate-100">
        {/* Centered Real Anatomical Vector Model */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-5">
          <div className="drop-shadow-[0_6px_12px_rgba(15,23,42,0.12)]">
            <Body
              gender={sex}
              side={side}
              scale={0.68}
              border="none"
              defaultFill="#cbd5e1"
              defaultStroke="#64748b"
              defaultStrokeWidth={0.55}
              colors={['#94a3b8', '#818cf8']}
              data={[
                { slug: 'chest', intensity: 2 },
                { slug: 'abs', intensity: 1 },
                { slug: 'deltoids', intensity: 1 },
                { slug: 'upper-back', intensity: 2 },
              ]}
            />
          </div>
        </div>

        {/* Curved SVG Leader Lines Overlay */}
        <svg viewBox="0 0 360 300" className="pointer-events-none absolute inset-0 w-full h-full">
          {/* Left 4 Curved Leader Lines */}
          <path d="M90 46 Q130 46 174 52" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="174" cy="52" r="2.6" fill="#0f172a" />

          <path d="M90 106 Q132 104 166 96" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="166" cy="96" r="2.6" fill="#0f172a" />

          <path d="M90 168 Q134 158 172 134" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="172" cy="134" r="2.6" fill="#0f172a" />

          <path d="M90 228 Q134 214 168 188" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="168" cy="188" r="2.6" fill="#0f172a" />

          {/* Right 4 Curved Leader Lines */}
          <path d="M270 46 Q230 46 188 78" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="188" cy="78" r="2.6" fill="#0f172a" />

          <path d="M270 106 Q232 106 205 112" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="205" cy="112" r="2.6" fill="#6366f1" />

          <path d="M270 168 Q228 160 192 146" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="192" cy="146" r="2.6" fill="#0f172a" />

          <path d="M270 228 Q226 218 193 210" fill="none" stroke="#64748b" strokeWidth="1.2" />
          <circle cx="193" cy="210" r="2.6" fill="#0f172a" />
        </svg>

        {/* Left 4 Floating Metric Pills */}
        <div className="absolute left-2.5 top-4 w-24 rounded-xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-xs">
          <p className="text-[10px] text-slate-400">BMI 指数</p>
          <p className="text-xs font-bold text-slate-900 tabular-nums">
            {rec.bmi} <span className="text-[10px] font-medium text-emerald-600">{rec.bmiLabel}</span>
          </p>
        </div>

        <div className="absolute left-2.5 top-[82px] w-24 rounded-xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-xs">
          <p className="text-[10px] text-slate-400">基础代谢</p>
          <p className="text-xs font-bold text-slate-900 tabular-nums">{rec.bmr} kcal</p>
        </div>

        <div className="absolute left-2.5 top-[148px] w-24 rounded-xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-xs">
          <p className="text-[10px] text-slate-400">
            {rec.bodyFatMethod === 'manual'
              ? '实测体脂'
              : rec.bodyFatMethod === 'navy'
                ? '精准体脂'
                : '估算体脂'}
          </p>
          <p className="text-xs font-bold text-slate-900 tabular-nums">{rec.bodyFatPct} %</p>
        </div>

        <div className="absolute left-2.5 top-[212px] w-24 rounded-xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-xs">
          <p className="text-[10px] text-slate-400">去脂体重</p>
          <p className="text-xs font-bold text-slate-900 tabular-nums">{rec.leanMassKg} kg</p>
        </div>

        {/* Right 4 Floating Metric Pills */}
        <div className="absolute right-2.5 top-4 w-24 rounded-xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-xs text-right">
          <p className="text-[10px] text-slate-400">日常总耗</p>
          <p className="text-xs font-bold text-slate-900 tabular-nums">{rec.tdee} kcal</p>
        </div>

        <div className="absolute right-2.5 top-[82px] w-24 rounded-xl bg-indigo-50/95 border border-indigo-200 px-2.5 py-1.5 shadow-xs text-right">
          <p className="text-[10px] text-indigo-600 font-medium">推荐运动</p>
          <p className="text-xs font-extrabold text-indigo-700 tabular-nums">{rec.dailyKcalGoal} kcal</p>
        </div>

        <div className="absolute right-2.5 top-[148px] w-24 rounded-xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-xs text-right">
          <p className="text-[10px] text-slate-400">建议饮水</p>
          <p className="text-xs font-bold text-slate-900 tabular-nums">{rec.waterLiters} L/天</p>
        </div>

        <div className="absolute right-2.5 top-[212px] w-24 rounded-xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-xs text-right">
          <p className="text-[10px] text-slate-400">建议蛋白</p>
          <p className="text-xs font-bold text-slate-900 tabular-nums">{rec.proteinGrams} g/天</p>
        </div>

        {/* Bottom Foot Height & Weight Pill */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-white/95 border border-slate-200 px-3 py-1 shadow-xs text-[11px] font-bold text-slate-800 tabular-nums whitespace-nowrap">
          {heightCm} cm · {weightKg} kg
        </div>
      </div>

      {/* Footer Formula + Apply Button */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[10px] text-slate-400 truncate">{rec.formulaText}</span>
        <button
          type="button"
          onClick={() => onApplyGoals(rec.dailyKcalGoal, rec.weeklyKcalGoal)}
          className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-semibold shadow-xs"
        >
          <Sparkles className="w-3.5 h-3.5" />
          应用推荐目标
        </button>
      </div>
    </section>

      {/* Card 2: Independent Daily Nutrition Plan Card */}
      <section className="rounded-3xl bg-white border border-slate-200/90 p-4 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Utensils className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900">今日饮食方案</h2>
            {cumulativeLostJin >= 0.5 && (
              <span className="rounded-full bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-700 tabular-nums">
                🏆 已瘦 {cumulativeLostJin} 斤
              </span>
            )}
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px]">
            {is112113Active ? (
              (
                [
                  ['low', '低碳'],
                  ['mid', '中碳'],
                  ['high', '高碳'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewCycleKey(id)}
                  className={`px-2 py-1 rounded-lg font-semibold transition-all inline-flex items-center gap-1 ${
                    viewCycleKey === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {today112113.key === id && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  )}
                  <span>{label}</span>
                </button>
              ))
            ) : (
              (
                [
                  ['train', '训练日'],
                  ['rest', '休息日'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewDayType(id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-all inline-flex items-center gap-1 ${
                    viewDayType === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {todayDayType === id && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  )}
                  <span>{label}</span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Hero Calories + Date Milestone */}
        <div className="space-y-2.5">
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                  {displayKcal.toLocaleString()}
                </span>
                <span className="text-xs font-medium text-slate-500">kcal/天</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                {is112113Active && activeCycleTier
                  ? `112113 碳循环 · 第 ${today112113.dayInCycle}/6 天（${activeCycleTier.label}）`
                  : `${viewDayType === 'train' ? '训练日中碳补能' : '休息日低碳刷脂'} · 每周${weeklyDaysGoal}练`}
              </p>
            </div>

            <span className="shrink-0 rounded-full bg-emerald-50 border border-emerald-200/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
              {rec.dailyDeficitKcal >= 150
                ? `缺口约 ${rec.dailyDeficitKcal} kcal`
                : rec.dailyDeficitKcal <= -120
                  ? `盈余约 ${Math.abs(rec.dailyDeficitKcal)} kcal`
                  : '热量收支平衡'}
            </span>
          </div>

          {rec.projection.speedup ? (
            <button
              type="button"
              onClick={() => setShowSpeedupInfo((v) => !v)}
              className={`w-full rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.99] ${projStyle}`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-bold tabular-nums leading-tight">
                  {rec.projection.speedup.remainingDays <= 0
                    ? '预计已达标'
                    : rec.projection.speedup.elapsedDays > 0
                      ? `还剩 ${rec.projection.speedup.remainingDays} 天`
                      : `预计 ${rec.projection.speedup.remainingDays} 天`}
                  <span className="font-semibold text-[11px] opacity-90">
                    （原{rec.projection.speedup.baseDays}天
                    {rec.projection.speedup.savedSeconds > 0 && (
                      <span className="text-[#EF5335] font-extrabold">
                        -{rec.projection.speedup.savedDurationText}
                      </span>
                    )}
                    {rec.projection.speedup.savedSeconds < 0 && (
                      <span className="text-amber-600 font-extrabold">
                        +{rec.projection.speedup.savedDurationText}
                      </span>
                    )}
                    ）
                  </span>
                </p>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums shrink-0">
                  {rec.projection.speedup.targetDateLabel}瘦1斤
                  <Info className="w-3 h-3 opacity-60" />
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] opacity-80 tabular-nums">
                <span className="truncate">
                  {rec.projection.speedup.burnKcal > 0
                    ? `本轮已燃脂 ${rec.projection.speedup.burnKcal} kcal`
                    : rec.projection.speedup.hasWeightAnchor
                      ? `自${rec.projection.speedup.anchorLabel}称重起计`
                      : '按当前饮食方案估算'}
                </span>
                <span className="shrink-0">
                  30天预计 -{rec.projection.speedup.jinIn30Days}斤
                </span>
              </div>
            </button>
          ) : (
            <div className={`w-full rounded-2xl border px-3 py-2 flex items-center justify-between gap-2 ${projStyle}`}>
              <p className="text-xs font-bold tabular-nums leading-tight">{rec.projection.badge}</p>
              <p className="text-[10px] opacity-80 tabular-nums shrink-0">{rec.projection.detail}</p>
            </div>
          )}
        </div>

        {showSpeedupInfo && rec.projection.speedup && (
          <div className="rounded-xl bg-emerald-50/75 border border-emerald-100 px-3 py-2 text-[11px] text-slate-600 leading-relaxed tabular-nums">
            自
            {rec.projection.speedup.hasWeightAnchor
              ? `上次称重（${rec.projection.speedup.anchorLabel}）`
              : '今日'}
            起，纯饮食瘦 1 斤原需{' '}
            <b className="text-slate-800">{rec.projection.speedup.baseDays} 天</b>
            （原定 {rec.projection.speedup.baseTargetDateLabel}）；
            {rec.projection.speedup.burnKcal > 0 && (
              <>
                期间累计运动{' '}
                <b className="text-slate-800">{rec.projection.speedup.burnKcal} kcal</b>
                （提速{' '}
                <b className="text-[#EF5335]">{rec.projection.speedup.burnDurationText}</b>）
              </>
            )}
            {rec.projection.speedup.cheatKcal > 0 && (
              <>
                {rec.projection.speedup.burnKcal > 0 ? '，' : '期间'}放纵餐{' '}
                <b className="text-amber-700">+{rec.projection.speedup.cheatKcal} kcal</b>
                （推迟{' '}
                <b className="text-amber-700">{rec.projection.speedup.cheatDurationText}</b>）
              </>
            )}
            {rec.projection.speedup.burnKcal === 0 && rec.projection.speedup.cheatKcal === 0
              ? '期间暂无运动记录，开练即可实时提速'
              : ''}
            ，预计 <b className="text-emerald-700">{rec.projection.speedup.targetDateLabel}</b> 瘦 1 斤。
          </div>
        )}

        {/* 3-Color Macro Bar + 4 Soft Metric Tiles */}
        <div className="space-y-2.5">
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5">
            <div className="h-full bg-amber-400" style={{ width: `${displayMacroPct.carbs}%` }} />
            <div className="h-full bg-indigo-500" style={{ width: `${displayMacroPct.protein}%` }} />
            <div className="h-full bg-rose-400" style={{ width: `${displayMacroPct.fat}%` }} />
          </div>

          <div className="grid grid-cols-4 gap-2 text-center">
            <button
              type="button"
              onClick={() => setActiveNutrient((prev) => (prev === 'carbs' ? null : 'carbs'))}
              className={`rounded-2xl bg-amber-50/70 py-2.5 px-1 transition-all ${
                activeNutrient === 'carbs' ? 'ring-2 ring-amber-400' : 'hover:bg-amber-50'
              }`}
            >
              <p className="text-[10px] font-medium text-amber-800/70">碳水</p>
              <p className="text-sm font-extrabold text-amber-600 tabular-nums mt-0.5">
                {displayCarbs}g
              </p>
              <p className="text-[10px] text-amber-700/70 tabular-nums">
                {NUTRIENT_INFO.carbs.shortRole} {displayMacroPct.carbs}%
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveNutrient((prev) => (prev === 'protein' ? null : 'protein'))}
              className={`rounded-2xl bg-indigo-50/70 py-2.5 px-1 transition-all ${
                activeNutrient === 'protein' ? 'ring-2 ring-indigo-400' : 'hover:bg-indigo-50'
              }`}
            >
              <p className="text-[10px] font-medium text-indigo-800/70">蛋白质</p>
              <p className="text-sm font-extrabold text-indigo-600 tabular-nums mt-0.5">
                {displayProtein}g
              </p>
              <p className="text-[10px] text-indigo-700/70 tabular-nums">
                {NUTRIENT_INFO.protein.shortRole} {displayMacroPct.protein}%
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveNutrient((prev) => (prev === 'fat' ? null : 'fat'))}
              className={`rounded-2xl bg-rose-50/70 py-2.5 px-1 transition-all ${
                activeNutrient === 'fat' ? 'ring-2 ring-rose-400' : 'hover:bg-rose-50'
              }`}
            >
              <p className="text-[10px] font-medium text-rose-800/70">脂肪</p>
              <p className="text-sm font-extrabold text-rose-500 tabular-nums mt-0.5">
                {displayFat}g
              </p>
              <p className="text-[10px] text-rose-700/70 tabular-nums">
                {NUTRIENT_INFO.fat.shortRole} {displayMacroPct.fat}%
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveNutrient((prev) => (prev === 'fiber' ? null : 'fiber'))}
              className={`rounded-2xl bg-emerald-50/70 py-2.5 px-1 transition-all ${
                activeNutrient === 'fiber' ? 'ring-2 ring-emerald-400' : 'hover:bg-emerald-50'
              }`}
            >
              <p className="text-[10px] font-medium text-emerald-800/70">膳食纤维</p>
              <p className="text-sm font-extrabold text-emerald-600 tabular-nums mt-0.5">
                {displayFiber}g
              </p>
              <p className="text-[10px] text-emerald-700/70">
                {NUTRIENT_INFO.fiber.shortRole}
              </p>
            </button>
          </div>

          <p className="text-[10px] text-slate-400 text-center tabular-nums">
            约合当前体重：{carbsMult}倍碳水 · {proteinMult}倍蛋白 · {fatMult}倍脂肪
          </p>
        </div>

        {carbCycleAdvice && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowCarbCycle((prev) => !prev)}
              className={`w-full flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition-all ${
                is112113Active
                  ? carbCycleAdvice.shouldReturnToDual
                    ? carbCycleAdvice.stage === 'fast_drop'
                      ? 'bg-sky-50/90 border-sky-200 text-sky-900'
                      : 'bg-emerald-50/90 border-emerald-200 text-emerald-900'
                    : 'bg-indigo-50/80 border-indigo-200 text-indigo-900'
                  : carbCycleAdvice.shouldSwitch
                    ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                    : carbCycleAdvice.stage === 'fast_drop'
                      ? 'bg-sky-50/80 border-sky-200 text-sky-900'
                      : 'bg-slate-50 border-slate-200/80 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    is112113Active
                      ? carbCycleAdvice.shouldReturnToDual
                        ? carbCycleAdvice.stage === 'fast_drop'
                          ? 'bg-sky-500 animate-pulse'
                          : 'bg-emerald-500 animate-pulse'
                        : 'bg-indigo-500'
                      : carbCycleAdvice.shouldSwitch
                        ? 'bg-amber-500 animate-pulse'
                        : carbCycleAdvice.stage === 'fast_drop'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500'
                  }`}
                />
                <span className="text-[11px] font-medium truncate">
                  {is112113Active
                    ? carbCycleAdvice.shouldReturnToDual
                      ? carbCycleAdvice.headline
                      : `112113 模式运行中 · 今日第 ${today112113.dayInCycle}/6 天（${today112113.label}）`
                    : carbCycleAdvice.headline}
                </span>
              </div>
              <span className="text-[10px] font-semibold opacity-75 shrink-0">
                {showCarbCycle
                  ? '收起 ▴'
                  : is112113Active
                    ? carbCycleAdvice.shouldReturnToDual
                      ? '切回双日 ▾'
                      : '管理模式 ▾'
                    : carbCycleAdvice.shouldSwitch
                      ? '切换 112113 ▾'
                      : '112113 ▾'}
              </span>
            </button>

            {showCarbCycle && (
              <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-3 space-y-2 text-[11px]">
                <p className="text-slate-600 leading-relaxed">{carbCycleAdvice.reason}</p>
                <div className="space-y-1.5">
                  {carbCycleAdvice.tiers.map((tier) => (
                    <div
                      key={tier.label}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 tabular-nums ${
                        is112113Active && today112113.key === tier.key
                          ? 'bg-indigo-50/70 border-indigo-300'
                          : 'bg-white border-slate-200/70'
                      }`}
                    >
                      <div>
                        <span className="font-bold text-slate-800">{tier.label}</span>
                        <span className="text-[10px] text-slate-400 ml-1.5">{tier.daysLabel}</span>
                      </div>
                      <div className="text-right text-[10px] text-slate-600">
                        <span className="font-bold text-slate-900 mr-1.5">{tier.kcal}卡</span>
                        <span>
                          碳{tier.carbsGrams} · 蛋{tier.proteinGrams} · 脂{tier.fatGrams}g
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-slate-400">
                    1-1-2-1-1-3 节奏：低-低-中-低-低-高（6天一轮）
                  </span>
                  {onChangeDietMode && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {is112113Active ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onChangeDietMode('cycle112113', todayStr)}
                            className="rounded-lg bg-white border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            从今天第1天
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onChangeDietMode('dual');
                              setShowCarbCycle(false);
                            }}
                            className={`rounded-lg text-white px-2.5 py-1 text-[10px] font-semibold ${
                              carbCycleAdvice.shouldReturnToDual
                                ? 'bg-emerald-600 hover:bg-emerald-700 shadow-xs'
                                : 'bg-slate-800 hover:bg-slate-700'
                            }`}
                          >
                            切回双日循环
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onChangeDietMode('cycle112113', todayStr);
                            setShowCarbCycle(false);
                          }}
                          className="rounded-lg bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 text-[10px] font-semibold shadow-xs"
                        >
                          一键开启 112113
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {onSaveCheatMeals && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowCheatMeal((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-left transition-all hover:bg-slate-100/70"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    cheatSinceWeightKcal > 0 ? 'bg-amber-500' : 'bg-slate-300'
                  }`}
                />
                <span className="text-[11px] font-medium text-slate-700 truncate">
                  {cheatSinceWeightKcal > 0
                    ? `放纵餐快记 · 本轮 +${cheatSinceWeightKcal} kcal（已实时抵扣）`
                    : '放纵餐快记 · 吃超了顺手记一笔，实时抵扣本轮预计天数'}
                </span>
              </div>
              <span className="text-[10px] font-semibold text-amber-700 shrink-0">
                {showCheatMeal ? '收起' : '+ 记一笔'}
              </span>
            </button>

            {showCheatMeal && (
              <div className="rounded-2xl border border-amber-100 bg-amber-50/45 p-3 space-y-2.5 text-xs">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      [300, '小超标', '🧋'],
                      [600, '聚餐火锅', '🍲'],
                      [1000, '大放纵', '🍔'],
                    ] as const
                  ).map(([kcalVal, lbl, emoji]) => (
                    <button
                      key={kcalVal}
                      type="button"
                      onClick={() => {
                        setCheatKcalInput(String(kcalVal));
                        setCheatLabelInput(lbl);
                      }}
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold border transition-all ${
                        cheatKcalInput === String(kcalVal)
                          ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                          : 'bg-white text-slate-700 border-amber-200/80 hover:bg-amber-50'
                      }`}
                    >
                      {emoji} {lbl} +{kcalVal}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={50}
                    max={5000}
                    step={50}
                    value={cheatKcalInput}
                    onChange={(e) => setCheatKcalInput(e.target.value)}
                    placeholder="额外 kcal"
                    className="w-24 rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-300"
                  />
                  <input
                    type="text"
                    maxLength={16}
                    value={cheatLabelInput}
                    onChange={(e) => setCheatLabelInput(e.target.value)}
                    placeholder="备注（如：火锅）"
                    className="flex-1 min-w-0 rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-300"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = Math.round(Number(cheatKcalInput));
                      if (!Number.isFinite(val) || val <= 0) return;
                      const entry: CheatMealLog = {
                        id: createId('cm'),
                        date: todayStr,
                        extraKcal: val,
                        label: cheatLabelInput.trim() || undefined,
                        createdAt: Date.now(),
                      };
                      const next = [entry, ...cheatMeals].slice(0, 60);
                      setCheatLabelInput('');
                      void onSaveCheatMeals(next, `已记录放纵餐 +${val} kcal，预计天数已同步`);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-xs font-semibold shrink-0 active:scale-95 transition-transform"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    记录
                  </button>
                </div>

                {(() => {
                  const previewKcal = Math.round(Number(cheatKcalInput));
                  if (!Number.isFinite(previewKcal) || previewKcal <= 0) return null;
                  const delayText = formatSavedDuration(
                    previewKcal / Math.max(250, Math.abs(rec.dailyDeficitKcal) || 500),
                  );
                  const runKm = (previewKcal / Math.max(40, weightKg * 1.036)).toFixed(1);
                  return (
                    <p className="text-[11px] text-amber-800/85 tabular-nums">
                      ≈ 瘦1斤推迟 <b>{delayText}</b> · 慢跑约 <b>{runKm} 公里</b> 可抵消
                    </p>
                  );
                })()}

                {cheatMealsSinceAnchor.length > 0 && (
                  <div className="pt-1.5 border-t border-amber-200/60 space-y-1 max-h-28 overflow-y-auto">
                    {cheatMealsSinceAnchor.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums"
                      >
                        <span className="truncate">
                          <span className="text-slate-400 mr-1.5">{item.date.slice(5)}</span>
                          <span className="font-medium text-slate-700">{item.label || '放纵餐'}</span>
                          <span className="text-amber-700 font-semibold ml-1.5">+{item.extraKcal} kcal</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = cheatMeals.filter((c) => c.id !== item.id);
                            void onSaveCheatMeals(next, '已删除该条放纵餐记录');
                          }}
                          className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                          aria-label="删除放纵餐记录"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeNutrient ? (
          <div className={`rounded-2xl border p-3 space-y-1 text-xs ${NUTRIENT_INFO[activeNutrient].boxCls}`}>
            <p className={`font-bold ${NUTRIENT_INFO[activeNutrient].titleCls}`}>
              {NUTRIENT_INFO[activeNutrient].title}
            </p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {NUTRIENT_INFO[activeNutrient].desc}
            </p>
            <p className="text-[11px] text-slate-500 font-medium">
              {NUTRIENT_INFO[activeNutrient].foods}
            </p>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <button
              type="button"
              onClick={() =>
                setTipIdx((i) => (i >= activeTips.length ? activeTips.length : i + 1))
              }
              className="flex-1 min-w-0 h-5 overflow-hidden text-left"
              title="点击切换下一条"
            >
              <div
                onTransitionEnd={() => {
                  if (tipIdx >= activeTips.length) {
                    setNoTransition(true);
                    setTipIdx(0);
                  }
                }}
                className={noTransition ? '' : 'transition-transform duration-500 ease-out'}
                style={{ transform: `translateY(-${tipIdx * 20}px)` }}
              >
                {[...activeTips, activeTips[0]].map((tip, idx) => (
                  <p key={`${idx}-${tip}`} className="h-5 leading-5 truncate">
                    {tip}
                  </p>
                ))}
              </div>
            </button>
            <span className="shrink-0 text-[10px] text-slate-300">点营养块看作用</span>
          </div>
        )}
      </section>

      {/* Target Weight & Body Fat Projection Bottom-Sheet Modal */}
      {showTargetModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowTargetModal(false)}
          >
            <div
              className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl p-5 space-y-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-indigo-500" />
                  <h3 className="text-base font-bold text-slate-900">目标体重推演</h3>
                  <span className="text-[11px] rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 font-semibold tabular-nums">
                    当前 {weightKg}kg · 体脂 {rec.bodyFatPct}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTargetModal(false)}
                  aria-label="关闭"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2">
                  <Target className="w-4 h-4 text-emerald-500 shrink-0" />
                  <input
                    type="number"
                    step="0.5"
                    inputMode="decimal"
                    value={targetWeightInput}
                    onChange={(e) => {
                      const v = e.target.value;
                      setTargetWeightInput(v);
                      try {
                        localStorage.setItem('fitpulse_target_weight_kg', v);
                      } catch {
                        // ignore
                      }
                    }}
                    placeholder="输入目标体重"
                    className="w-full bg-transparent text-sm font-bold text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none"
                  />
                  <span className="text-xs font-semibold text-slate-400 shrink-0">kg</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {[-3, -5, -10].map((delta) => {
                    const preset = Number(Math.max(40, weightKg + delta).toFixed(1));
                    const active = Number(targetWeightInput) === preset;
                    return (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => {
                          const s = String(preset);
                          setTargetWeightInput(s);
                          try {
                            localStorage.setItem('fitpulse_target_weight_kg', s);
                          } catch {
                            // ignore
                          }
                        }}
                        className={`rounded-xl px-2 py-2 text-[11px] font-semibold tabular-nums transition-colors ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                        }`}
                      >
                        {delta}kg
                      </button>
                    );
                  })}
                </div>
              </div>

              {targetSim ? (
                <div className="space-y-2.5">
                  <div className="rounded-2xl bg-gradient-to-br from-indigo-50/90 via-white to-emerald-50/70 border border-indigo-100 p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-slate-500 font-medium">
                        {targetSim.mode === 'cut'
                          ? `预计减重 ${Math.abs(targetSim.weightDiffKg)}kg（${Math.abs(targetSim.weightDiffJin)}斤）`
                          : targetSim.mode === 'bulk'
                            ? `预计增重 +${targetSim.weightDiffKg}kg`
                            : '已达到该目标体重'}
                      </p>
                      <p className="text-xl font-black text-slate-900 tabular-nums mt-0.5">
                        {targetSim.estimatedDays === 0 ? '已达成' : `约 ${targetSim.estimatedDays} 天`}
                        {targetSim.estimatedDays > 0 && (
                          <span className="text-xs font-semibold text-emerald-600 ml-1.5">
                            预计 {targetSim.targetDateLabel}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] text-slate-400">预计体脂率</p>
                      <p className="text-lg font-black text-indigo-600 tabular-nums">
                        {targetSim.projectedBodyFatPct}%
                      </p>
                      <span className="inline-block rounded-full bg-emerald-100/80 text-emerald-700 px-2 py-0.5 text-[10px] font-bold">
                        {targetSim.bodyFatGrade}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
                    <div className="rounded-xl bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-400">体脂变化</p>
                      <p className="text-xs font-bold text-slate-800 mt-0.5">
                        {targetSim.bodyFatDiffPct > 0 ? `+${targetSim.bodyFatDiffPct}` : targetSim.bodyFatDiffPct}%
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-400">目标 BMI</p>
                      <p className="text-xs font-bold text-slate-800 mt-0.5">
                        {targetSim.targetBmi} {targetSim.targetBmiLabel}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-400">瘦体重</p>
                      <p className="text-xs font-bold text-slate-800 mt-0.5">
                        {targetSim.projectedLeanMassKg}kg
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-400">目标 BMR</p>
                      <p className="text-xs font-bold text-slate-800 mt-0.5">
                        {targetSim.targetBmr}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 bg-slate-50/80 rounded-xl px-3 py-2 tabular-nums">
                    <span>达标后建议摄入</span>
                    <span className="font-semibold text-slate-700">
                      约 {targetSim.targetIntakeKcal} kcal/天 · 蛋白 {targetSim.targetProteinGrams}g
                    </span>
                  </div>

                  <p className="text-[10px] text-slate-400 text-center tabular-nums">
                    {targetSim.assumptionNote}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-400 text-center py-2">
                  请输入 35 ~ 200 kg 之间的目标体重进行推演
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
