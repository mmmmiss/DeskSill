import React from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export const ToastContainer: React.FC = () => {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0 || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[130] flex flex-col gap-2 pointer-events-none"
    >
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
          {t.action && (
            <button
              type="button"
              onClick={() => {
                const action = t.action;
                dismissToast(t.id);
                Promise.resolve()
                  .then(() => action?.onClick())
                  .catch((err) => {
                    console.error('Toast action failed:', err);
                    useAppStore.getState().pushToast('操作执行失败，请重试', 'error');
                  });
              }}
              className="px-2 py-0.5 rounded-md text-xs font-medium bg-primary-soft text-primary hover:opacity-85 shrink-0 transition"
            >
              {t.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => dismissToast(t.id)}
            className="text-txt-muted hover:text-txt p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
};
