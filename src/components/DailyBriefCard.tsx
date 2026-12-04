interface DailyBriefCardProps {
  todayTotal: number;
  todayCardio: number;
  todayStrength: number;
  dailyGoal: number;
  yesterdayTotal: number;
}

export function DailyBriefCard({
  todayTotal,
  todayCardio,
  todayStrength,
  dailyGoal,
  yesterdayTotal,
}: DailyBriefCardProps) {
  const safeGoal = Math.max(50, dailyGoal || 350);
  const pct = Math.round((todayTotal / safeGoal) * 100);
  const reached = todayTotal >= safeGoal;

  const denom = Math.max(safeGoal, todayTotal, 1);
  const cardioFrac = todayCardio / denom;
  const strengthFrac = todayStrength / denom;
  const remainingFrac = Math.max(0, (safeGoal - todayTotal) / denom);

  const r = 32;
  const circ = 2 * Math.PI * r;
  const cardioLen = cardioFrac * circ;
  const strengthLen = strengthFrac * circ;
  const remainingLen = remainingFrac * circ;

  const briefText =
    yesterdayTotal >= safeGoal
      ? `🌟 昨日消耗 ${yesterdayTotal} kcal（已达标！）已经超棒了，今天继续稳稳拿下！`
      : yesterdayTotal > 0
        ? `👏 昨日消耗 ${yesterdayTotal} kcal，已经很棒了！今天继续冲啊 💪`
        : `☀️ 昨天好好充了电，今天元气满满，向 ${safeGoal} kcal 出发！`;

  return (
    <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
      <div className="flex items-center gap-4">
        {/* Donut Pie Chart */}
        <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
          <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
            {/* Base track */}
            <circle cx="40" cy="40" r={r} fill="none" stroke="#f1f5f9" strokeWidth="10" />
            {/* Remaining slice */}
            {remainingLen > 0.5 && (
              <circle
                cx="40"
                cy="40"
                r={r}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="10"
                strokeDasharray={`${remainingLen} ${circ}`}
                strokeDashoffset={-(cardioLen + strengthLen)}
                style={{ transition: 'all 0.5s ease' }}
              />
            )}
            {/* Cardio slice */}
            {cardioLen > 0.5 && (
              <circle
                cx="40"
                cy="40"
                r={r}
                fill="none"
                stroke="#fb923c"
                strokeWidth="10"
                strokeDasharray={`${cardioLen} ${circ}`}
                strokeDashoffset={0}
                style={{ transition: 'all 0.5s ease' }}
              />
            )}
            {/* Strength slice */}
            {strengthLen > 0.5 && (
              <circle
                cx="40"
                cy="40"
                r={r}
                fill="none"
                stroke="#6366f1"
                strokeWidth="10"
                strokeDasharray={`${strengthLen} ${circ}`}
                strokeDashoffset={-cardioLen}
                style={{ transition: 'all 0.5s ease' }}
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span
              className={`text-sm font-extrabold tabular-nums leading-none ${
                reached ? 'text-emerald-600' : 'text-slate-900'
              }`}
            >
              {pct}%
            </span>
          </div>
        </div>

        {/* Right: Goal Status & Legend */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">今日目标热量</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                reached ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {reached ? '已达标 🎉' : `还差 ${safeGoal - todayTotal} kcal`}
            </span>
          </div>

          <p className="text-lg font-bold text-slate-900 tabular-nums">
            {todayTotal} <span className="text-xs font-normal text-slate-400">/ {safeGoal} kcal</span>
          </p>

          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-orange-400" />
              有氧
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              力量
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-slate-200" />
              剩余
            </span>
          </div>
        </div>
      </div>

      {/* Yesterday Daily Brief */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-50/80 via-sky-50/70 to-emerald-50/70 border border-indigo-100/70 px-3.5 py-2.5 text-xs font-medium text-slate-700 leading-relaxed">
        {briefText}
      </div>
    </section>
  );
}
