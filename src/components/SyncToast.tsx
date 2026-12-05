import { CheckCircle2, X } from 'lucide-react';

interface SyncToastProps {
  message: string | null;
  onDismiss: () => void;
}

export function SyncToast({ message, onDismiss }: SyncToastProps) {
  if (!message) return null;
  return (
    <div className="fixed top-3 inset-x-4 z-50 max-w-lg mx-auto pt-[env(safe-area-inset-top)] pointer-events-none">
      <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl bg-slate-900/95 backdrop-blur-xs text-white px-4 py-3 shadow-lg">
        <div className="flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{message}</span>
        </div>
        <button type="button" onClick={onDismiss} className="text-slate-400 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
