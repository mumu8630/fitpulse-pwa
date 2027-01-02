import { ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface DatePickerModalProps {
  open: boolean;
  value: string;
  today: string;
  onSelect: (ymd: string) => void;
  onClose: () => void;
}

function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  return { year: y, month: m, day: d };
}

function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftDaysYmd(ymd: string, delta: number): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(year, month - 1, day + delta);
  return formatYmd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export function DatePickerModal({
  open,
  value,
  today,
  onSelect,
  onClose,
}: DatePickerModalProps) {
  const initial = parseYmd(value || today);
  const [view, setView] = useState<{ year: number; month: number }>({
    year: initial.year,
    month: initial.month,
  });

  useEffect(() => {
    if (open) {
      const parsed = parseYmd(value || today);
      setView({ year: parsed.year, month: parsed.month });
    }
  }, [open, value, today]);

  if (!open) return null;

  const firstDayOfWeek = (new Date(view.year, view.month - 1, 1).getDay() + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(view.year, view.month, 0).getDate();

  const shiftMonth = (delta: number) => {
    const dt = new Date(view.year, view.month - 1 + delta, 1);
    setView({ year: dt.getFullYear(), month: dt.getMonth() + 1 });
  };

  const cells: Array<number | null> = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const yesterday = shiftDaysYmd(today, -1);

  const modalContent = (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl border border-slate-200 text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="上个月"
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 active:scale-95 transition-transform"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-sm font-bold text-slate-900 tabular-nums">
              {view.year}年 {view.month}月
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="下个月"
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 active:scale-95 transition-transform"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭日历"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Weekday labels */}
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400 pb-1.5">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, idx) => {
            if (day === null) {
              return <div key={`empty-${idx}`} className="h-10" />;
            }
            const ymd = formatYmd(view.year, view.month, day);
            const isSelected = ymd === value;
            const isToday = ymd === today;
            return (
              <button
                key={ymd}
                type="button"
                onClick={() => {
                  onSelect(ymd);
                  onClose();
                }}
                className={`h-10 rounded-2xl text-xs tabular-nums transition-all active:scale-95 ${
                  isSelected
                    ? 'bg-slate-900 text-white font-bold shadow-xs'
                    : isToday
                      ? 'ring-2 ring-indigo-500 text-indigo-600 font-bold bg-indigo-50/60 hover:bg-indigo-100/70'
                      : 'text-slate-700 hover:bg-slate-100 font-medium'
                }`}
              >
                {day}
              </button>
            );
          })}
        </div>

        {/* Footer quick actions with clear separation to prevent misclicks */}
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onSelect(yesterday);
              onClose();
            }}
            className={`px-4 py-2 rounded-2xl text-xs font-semibold transition-colors ${
              value === yesterday
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            昨天
          </button>
          <button
            type="button"
            onClick={() => {
              onSelect(today);
              onClose();
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs active:scale-[0.98] transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            回今天
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
