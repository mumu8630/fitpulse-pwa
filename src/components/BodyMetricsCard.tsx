import { RotateCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import Body from 'react-muscle-highlighter';
import type { ActivityLevel, FitnessGoal } from '../db/types';
import { recommendCalorieGoals } from '../engine/calorieCalc';

interface BodyMetricsCardProps {
  heightCm: number;
  weightKg: number;
  sex: 'male' | 'female';
  weeklyDaysGoal: number;
  age?: number;
  fitnessGoal?: FitnessGoal;
  activityLevel?: ActivityLevel;
  waistCm?: number;
  neckCm?: number;
  hipCm?: number;
  onApplyGoals: (dailyKcalGoal: number, weeklyKcalGoal: number) => void;
}

export function BodyMetricsCard({
  heightCm,
  weightKg,
  sex,
  weeklyDaysGoal,
  age,
  fitnessGoal,
  activityLevel,
  waistCm,
  neckCm,
  hipCm,
  onApplyGoals,
}: BodyMetricsCardProps) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const rec = recommendCalorieGoals({
    weightKg,
    heightCm,
    sex,
    weeklyDaysGoal,
    age,
    fitnessGoal,
    activityLevel,
    waistCm,
    neckCm,
    hipCm,
  });

  const statusColor =
    rec.bmiLabel === '标准'
      ? 'text-emerald-400'
      : rec.bmiLabel === '偏瘦'
        ? 'text-sky-400'
        : rec.bmiLabel === '偏胖'
          ? 'text-amber-400'
          : 'text-rose-400';

  return (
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

        <button
          type="button"
          onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
        >
          <RotateCw className="w-3 h-3" />
          {side === 'front' ? '背面' : '正面'}
        </button>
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
            {rec.bodyFatMethod === 'navy' ? '精准体脂' : '估算体脂'}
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
  );
}
