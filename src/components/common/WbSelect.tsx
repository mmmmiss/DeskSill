import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { isImeComposing } from '../../core/ime';

export interface WbSelectOption {
  value: string;
  label: string;
  dotClass?: string;
  hint?: string;
}

interface WbSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: WbSelectOption[];
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  allowCustom?: boolean;
  customPlaceholder?: string;
  gridMode?: boolean;
  minPanelWidth?: number;
  variant?: 'default' | 'glass';
  title?: string;
}

export const WbSelect: React.FC<WbSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = '请选择',
  className = '',
  buttonClassName = '',
  allowCustom = false,
  customPlaceholder = '自定义…',
  gridMode = false,
  minPanelWidth = 148,
  variant = 'default',
  title,
}) => {
  const [open, setOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState('');
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: minPanelWidth,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);
  const displayLabel = selected ? selected.label : value || placeholder;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const panelW = Math.max(rect.width, minPanelWidth);
    const measuredH = panelRef.current?.getBoundingClientRect().height;
    const estH =
      measuredH && measuredH > 0
        ? measuredH
        : gridMode
          ? 156
          : Math.min(260, options.length * 36 + 16);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < estH && spaceAbove > spaceBelow;
    let left = rect.left;
    if (left + panelW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - panelW - 12);
    }
    const top = openUp
      ? Math.max(12, rect.top - estH - 6)
      : Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - estH - 12));
    setPos({
      top,
      left,
      width: panelW,
    });
  }, [gridMode, minPanelWidth, options.length]);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
  };

  const handleCommitCustom = () => {
    const clean = customDraft.trim();
    if (!clean) return;
    onChange(clean);
    setCustomDraft('');
    setOpen(false);
  };

  const isGlass = variant === 'glass';

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        title={title}
        onClick={() => setOpen((o) => !o)}
        className={`w-full inline-flex items-center justify-between gap-1.5 rounded-xl border px-2.5 h-8 text-xs transition-all duration-150 select-none ${
          isGlass
            ? `border-white/15 bg-white/[0.08] text-white hover:bg-white/[0.14] hover:border-white/25 ${
                open ? 'border-white/40 bg-white/[0.14]' : ''
              }`
            : `border-border bg-card text-txt hover:border-border-strong hover:bg-hover/60 ${
                open ? 'border-primary ring-2 ring-primary/15' : ''
              }`
        } ${buttonClassName}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {selected?.dotClass && (
            <span className={`w-2 h-2 rounded-full shrink-0 ${selected.dotClass}`} />
          )}
          <span
            className={`truncate ${
              isGlass
                ? !selected && !value
                  ? 'text-white/55'
                  : 'text-white'
                : !selected && !value
                  ? 'text-txt-muted'
                  : 'text-txt'
            }`}
          >
            {displayLabel}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            isGlass
              ? `text-white/60 ${open ? 'rotate-180 text-white' : ''}`
              : `text-txt-muted ${open ? 'rotate-180 text-primary' : ''}`
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={{ top: pos.top, left: pos.left, width: pos.width }}
            className={`fixed z-[120] rounded-xl border p-1.5 wb-drawer-enter ${
              isGlass
                ? 'border-white/15 bg-slate-900/95 backdrop-blur-xl text-white shadow-2xl'
                : 'border-border bg-card shadow-float'
            }`}
          >
            {gridMode ? (
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1">
                  {options.map((opt) => {
                    const active = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelect(opt.value)}
                        className={`h-7 rounded-lg text-xs font-medium transition-all duration-150 ${
                          active
                            ? 'bg-primary text-white shadow-sm'
                            : isGlass
                              ? 'bg-white/10 text-white/85 hover:bg-white/20 hover:text-white'
                              : 'bg-elevated text-txt-secondary hover:bg-hover hover:text-txt'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {allowCustom && (
                  <div className={`flex gap-1 pt-1 border-t ${isGlass ? 'border-white/15' : 'border-border'}`}>
                    <input
                      value={customDraft}
                      onChange={(e) => setCustomDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isImeComposing(e)) {
                          e.preventDefault();
                          handleCommitCustom();
                        }
                      }}
                      placeholder={customPlaceholder}
                      className={`flex-1 min-w-0 rounded-lg border px-2 py-1 text-xs focus:outline-none ${
                        isGlass
                          ? 'bg-white/10 border-white/20 text-white placeholder:text-white/50 focus:border-white/45'
                          : 'border-border bg-elevated text-txt placeholder:text-txt-muted focus:border-primary'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleCommitCustom}
                      disabled={!customDraft.trim()}
                      className="px-2 rounded-lg bg-primary text-white text-[11px] font-medium disabled:opacity-40 hover:bg-primary-hover transition"
                    >
                      确定
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-0.5">
                {options.map((opt) => {
                  const active = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelect(opt.value)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors ${
                        isGlass
                          ? active
                            ? 'bg-white/15 text-sky-300 font-medium'
                            : 'text-white/90 hover:bg-white/10'
                          : active
                            ? 'bg-primary-soft text-primary font-medium'
                            : 'text-txt hover:bg-hover'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {opt.dotClass && (
                          <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`} />
                        )}
                        <span className="truncate">{opt.label}</span>
                        {opt.hint && (
                          <span
                            className={`text-[10px] shrink-0 ${
                              isGlass ? 'text-white/50' : 'text-txt-muted'
                            }`}
                          >
                            {opt.hint}
                          </span>
                        )}
                      </span>
                      {active && (
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isGlass ? 'text-sky-300' : 'text-primary'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
                {allowCustom && (
                  <div className={`flex gap-1 pt-1.5 mt-1 border-t ${isGlass ? 'border-white/15' : 'border-border'}`}>
                    <input
                      value={customDraft}
                      onChange={(e) => setCustomDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isImeComposing(e)) {
                          e.preventDefault();
                          handleCommitCustom();
                        }
                      }}
                      placeholder={customPlaceholder}
                      className={`flex-1 min-w-0 rounded-lg border px-2 py-1 text-xs focus:outline-none ${
                        isGlass
                          ? 'bg-white/10 border-white/20 text-white placeholder:text-white/50 focus:border-white/45'
                          : 'border-border bg-elevated text-txt placeholder:text-txt-muted focus:border-primary'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleCommitCustom}
                      disabled={!customDraft.trim()}
                      className="px-2 rounded-lg bg-primary text-white text-[11px] font-medium disabled:opacity-40"
                    >
                      确定
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
