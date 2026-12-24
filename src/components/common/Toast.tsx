import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export const ToastContainer: React.FC = () => {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-card border border-border shadow-float text-sm text-txt min-w-[220px] max-w-[360px]"
        >
          {t.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
          ) : t.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-danger shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-primary shrink-0" />
          )}
          <span className="flex-1 leading-snug">{t.text}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="text-txt-muted hover:text-txt p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
