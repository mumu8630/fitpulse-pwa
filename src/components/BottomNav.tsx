import { BarChart3, Clock, Dumbbell, Settings } from 'lucide-react';

export type TabId = 'log' | 'trends' | 'history' | 'settings';

interface BottomNavProps {
  active: TabId;
  onChange: (tab: TabId) => void;
}

const TABS: Array<{ id: TabId; label: string; icon: typeof Dumbbell }> = [
  { id: 'log', label: '记录', icon: Dumbbell },
  { id: 'trends', label: '趋势', icon: BarChart3 },
  { id: 'history', label: '历史', icon: Clock },
  { id: 'settings', label: '我的', icon: Settings },
];

export function BottomNav({ active, onChange }: BottomNavProps) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-white/90 backdrop-blur-lg border-t border-slate-200/80 safe-bottom">
      <div className="max-w-lg mx-auto grid grid-cols-4 h-14">
        {TABS.map(({ id, label, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive ? 'text-indigo-600' : 'text-slate-400 active:text-slate-600'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={isActive ? 2.3 : 1.8} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
