import { Sparkles, Trophy, X } from 'lucide-react';
import { CelebrationBurst } from './CelebrationBurst';

export interface WeightMilestoneInfo {
  lostJin: number;
  exactLostJin: number;
  startKg: number;
  currentKg: number;
}

interface WeightMilestoneModalProps {
  milestone: WeightMilestoneInfo | null;
  onClose: () => void;
}

export function WeightMilestoneModal({ milestone, onClose }: WeightMilestoneModalProps) {
  if (!milestone) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-5"
      onClick={onClose}
    >
      <CelebrationBurst triggerKey={milestone.lostJin} emojis={['🎉', '🏆', '🔥', '✨', '💪']} />

      <div
        className="relative w-full max-w-xs rounded-3xl bg-gradient-to-b from-amber-50 via-white to-white border border-amber-200 p-6 text-center shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="absolute right-3.5 top-3.5 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg flex items-center justify-center">
          <Trophy className="w-8 h-8" />
        </div>

        <div className="space-y-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[11px] font-bold">
            <Sparkles className="w-3 h-3" />
            掉秤里程碑达成
          </span>
          <h2 className="text-2xl font-extrabold text-slate-900 pt-1">
            累计已瘦 {milestone.lostJin} 斤！
          </h2>
          <p className="text-xs text-slate-500 tabular-nums">
            {milestone.startKg} kg → {milestone.currentKg} kg（净减 {milestone.exactLostJin} 斤）
          </p>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-2xl p-3">
          每一次流汗和控制饮食都在兑现成果，继续按节奏稳稳推进，下一斤很快就会再来报喜！
        </p>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-bold py-3 text-sm shadow-sm active:scale-[0.98] transition-transform"
        >
          太棒了，继续加油！
        </button>
      </div>
    </div>
  );
}
