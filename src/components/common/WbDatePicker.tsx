import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

interface WbDatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  variant?: 'input' | 'inline';
  displaySuffix?: string;
  danger?: boolean;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(base: Date, days: number): string {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return fmtDate(next);
}

function parseYM(value: string): { year: number; month: number } {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m] = value.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

export const WbDatePicker: React.FC<WbDatePickerProps> = ({
  value,
  onChange,
  placeholder = '选择日期',
  className = '',
  buttonClassName = '',
  variant = 'input',
  displaySuffix = '',
  danger = false,
}) => {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => parseYM(value));
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const todayStr = fmtDate(new Date());

  useEffect(() => {
    if (open) setView(parseYM(value));
  }, [open, value]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const measuredRect = panelRef.current?.getBoundingClientRect();
    const panelW = measuredRect && measuredRect.width > 0 ? measuredRect.width : 264;
    const panelH = measuredRect && measuredRect.height > 0 ? measuredRect.height : 312;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < panelH && spaceAbove > spaceBelow;
    let left = rect.left;
    if (left + panelW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - panelW - 12);
    }
    const top = openUp
      ? Math.max(12, rect.top - panelH - 6)
      : Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - panelH - 12));
    setPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition, value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onMove = () => updatePosition();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, updatePosition]);

  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
    const prevMonthDays = new Date(view.year, view.month, 0).getDate();

    const list: Array<{ dateStr: string; day: number; inMonth: boolean }> = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const dt = new Date(view.year, view.month - 1, d);
      list.push({ dateStr: fmtDate(dt), day: d, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(view.year, view.month, d);
      list.push({ dateStr: fmtDate(dt), day: d, inMonth: true });
    }
    let nextDay = 1;
    while (list.length < 42) {
      const dt = new Date(view.year, view.month + 1, nextDay++);
      list.push({ dateStr: fmtDate(dt), day: dt.getDate(), inMonth: false });
    }
    return list;
  }, [view]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(view.year, view.month + delta, 1);
    setView({ year: dt.getFullYear(), month: dt.getMonth() });
  };

  const pick = (dateStr: string) => {
    onChange(dateStr);
    setOpen(false);
  };

  return (
    <div
      className={`relative inline-block ${variant === 'inline' ? '' : 'w-full'} ${className}`}
    >
      {variant === 'inline' ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          className={`inline-flex items-center gap-1 text-[11px] rounded-md px-1.5 py-0.5 hover:bg-hover transition tabular-nums ${
            danger
              ? 'text-danger font-medium'
              : value
                ? 'text-txt-muted hover:text-txt'
                : 'text-txt-muted/70 hover:text-txt'
          } ${buttonClassName}`}
        >
          <Calendar className="w-3 h-3 shrink-0" />
          <span>{value || placeholder}</span>
          {value && displaySuffix ? <span>{displaySuffix}</span> : null}
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          className={`w-full inline-flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-2.5 h-8 text-xs hover:border-border-strong hover:bg-hover/60 transition-all duration-150 ${
            open ? 'border-primary ring-2 ring-primary/15' : ''
          } ${buttonClassName}`}
        >
          <span className={`tabular-nums truncate ${value ? 'text-txt' : 'text-txt-muted'}`}>
            {value || placeholder}
          </span>
          <Calendar className="w-3.5 h-3.5 text-txt-muted shrink-0" />
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left, width: 264 }}
            className="fixed z-[120] rounded-2xl border border-border bg-card shadow-float p-3 wb-drawer-enter"
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-txt tabular-nums">
                {view.year}年 {view.month + 1}月
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="wb-icon-btn h-6 w-6"
                  title="上个月"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="wb-icon-btn h-6 w-6"
                  title="下个月"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Weekdays */}
            <div className="grid grid-cols-7 mb-1">
              {WEEKDAYS.map((w) => (
                <div
                  key={w}
                  className="h-6 flex items-center justify-center text-[10px] font-medium text-txt-muted"
                >
                  {w}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((cell) => {
                const isSelected = value === cell.dateStr;
                const isToday = todayStr === cell.dateStr;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => pick(cell.dateStr)}
                    className={`h-8 rounded-lg text-xs tabular-nums transition-all duration-100 ${
                      isSelected
                        ? 'bg-primary text-white font-semibold shadow-sm'
                        : isToday
                          ? 'bg-primary-soft text-primary font-semibold ring-1 ring-primary/35'
                          : cell.inMonth
                            ? 'text-txt hover:bg-hover'
                            : 'text-txt-muted/50 hover:bg-hover/60'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Quick actions */}
            <div className="mt-2.5 pt-2 border-t border-border flex items-center justify-between gap-1 text-[11px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => pick(todayStr)}
                  className="px-2 py-1 rounded-md text-primary hover:bg-primary-soft font-medium transition"
                >
                  今天
                </button>
                <button
                  type="button"
                  onClick={() => pick(addDays(new Date(), 7))}
                  className="px-1.5 py-1 rounded-md text-txt-secondary hover:bg-hover transition"
                >
                  +7天
                </button>
                <button
                  type="button"
                  onClick={() => pick(addDays(new Date(), 30))}
                  className="px-1.5 py-1 rounded-md text-txt-secondary hover:bg-hover transition"
                >
                  +30天
                </button>
              </div>
              {value && (
                <button
                  type="button"
                  onClick={() => pick('')}
                  className="px-2 py-1 rounded-md text-txt-muted hover:text-danger hover:bg-danger/5 transition"
                >
                  清除
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
