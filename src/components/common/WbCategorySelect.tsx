import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { isImeComposing } from '../../core/ime';

export const DEFAULT_CATEGORIES = [
  '学习',
  '项目',
  '算法题',
  '八股文',
  '实习',
  '工作',
  '生活',
] as const;

const KNOWN_BADGE_MAP: Record<string, string> = {
  学习: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/20',
  项目: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/20',
  算法题: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
  八股文: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20',
  实习: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/20',
  工作: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/20',
  生活: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/20',
};

const FALLBACK_PALETTE = [
  'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/20',
  'bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/20',
  'bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/20',
  'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/20',
  'bg-lime-500/12 text-lime-700 dark:text-lime-300 border-lime-500/20',
];

export function getCategoryBadgeClass(category: string): string {
  const key = (category || '学习').trim();
  if (KNOWN_BADGE_MAP[key]) return KNOWN_BADGE_MAP[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return FALLBACK_PALETTE[Math.abs(hash) % FALLBACK_PALETTE.length];
}

export function mergeCategories(...lists: Array<Array<string | null | undefined>>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const base of DEFAULT_CATEGORIES) {
    seen.add(base);
    out.push(base);
  }
  for (const list of lists) {
    for (const raw of list) {
      const clean = (raw || '').trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

interface WbCategorySelectProps {
  value: string;
  onChange: (category: string) => void;
  categories?: string[];
  variant?: 'input' | 'pill';
  className?: string;
  minPanelWidth?: number;
  title?: string;
}

export const WbCategorySelect: React.FC<WbCategorySelectProps> = ({
  value,
  onChange,
  categories,
  variant = 'input',
  className = '',
  minPanelWidth = 176,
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

  const options = useMemo(
    () => mergeCategories(categories || [], value ? [value] : []),
    [categories, value]
  );

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const panelW = Math.max(rect.width, minPanelWidth);
    const measuredH = panelRef.current?.getBoundingClientRect().height;
    const estH = measuredH && measuredH > 0 ? measuredH : Math.min(300, options.length * 34 + 54);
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
    setPos({ top, left, width: panelW });
  }, [minPanelWidth, options.length]);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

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

  const current = (value || '学习').trim();

  const handleSelect = (cat: string) => {
    onChange(cat);
    setOpen(false);
  };

  const handleCreateCustom = () => {
    const clean = customDraft.trim().slice(0, 20);
    if (!clean) return;
    onChange(clean);
    setCustomDraft('');
    setOpen(false);
  };

  return (
    <div className={`relative inline-block ${className}`}>
      {variant === 'pill' ? (
        <button
          ref={triggerRef}
          type="button"
          title={title || '切换分类'}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium transition hover:brightness-95 dark:hover:brightness-110 select-none ${getCategoryBadgeClass(
            current
          )}`}
        >
          <span className="truncate max-w-[88px]">{current}</span>
          <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          title={title}
          onClick={() => setOpen((o) => !o)}
          className={`w-full inline-flex items-center justify-between gap-1.5 rounded-xl border px-2.5 h-8 text-xs transition-all duration-150 select-none border-border bg-card text-txt hover:border-border-strong hover:bg-hover/60 ${
            open ? 'border-primary ring-2 ring-primary/15' : ''
          }`}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <span
              className={`inline-block px-1.5 py-0.5 rounded-md border text-[10px] font-medium leading-none truncate ${getCategoryBadgeClass(
                current
              )}`}
            >
              {current}
            </span>
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 text-txt-muted transition-transform duration-150 ${
              open ? 'rotate-180 text-primary' : ''
            }`}
          />
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left, width: pos.width }}
            className="fixed z-[120] rounded-2xl border border-border bg-card shadow-2xl p-1.5 text-txt"
          >
            <div className="max-h-[216px] overflow-y-auto space-y-0.5">
              {options.map((cat) => {
                const isSelected = cat === current;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelect(cat)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl text-xs transition ${
                      isSelected
                        ? 'bg-primary-soft text-primary font-semibold'
                        : 'text-txt-secondary hover:bg-hover hover:text-txt'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-medium ${getCategoryBadgeClass(
                        cat
                      )}`}
                    >
                      {cat}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-1.5 pt-1.5 border-t border-border flex items-center gap-1">
              <input
                value={customDraft}
                onChange={(e) => setCustomDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isImeComposing(e)) {
                    e.preventDefault();
                    handleCreateCustom();
                  }
                }}
                placeholder="新建分类…"
                className="flex-1 min-w-0 h-7 rounded-lg border border-border bg-elevated px-2 text-xs text-txt placeholder:text-txt-muted focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={handleCreateCustom}
                disabled={!customDraft.trim()}
                title="添加并选用"
                className="h-7 w-7 rounded-lg bg-primary text-white flex items-center justify-center shrink-0 hover:brightness-105 disabled:opacity-40 transition"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
