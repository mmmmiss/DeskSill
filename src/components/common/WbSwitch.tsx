import React from 'react';

interface WbSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  variant?: 'default' | 'glass';
  ariaLabel?: string;
  className?: string;
}

export const WbSwitch: React.FC<WbSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  size = 'sm',
  variant = 'default',
  ariaLabel,
  className = '',
}) => {
  const trackSize = size === 'md' ? 'h-5 w-9' : 'h-4 w-7';
  const thumbSize = size === 'md' ? 'h-4 w-4' : 'h-3 w-3';
  const thumbTranslate =
    size === 'md'
      ? checked
        ? 'translate-x-[18px]'
        : 'translate-x-0.5'
      : checked
        ? 'translate-x-[14px]'
        : 'translate-x-0.5';

  const trackBg =
    variant === 'glass'
      ? checked
        ? 'bg-sky-400/90'
        : 'bg-white/20'
      : checked
        ? 'bg-primary'
        : 'bg-border-strong';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${trackSize} ${trackBg} ${className}`}
    >
      <span
        className={`inline-block transform rounded-full bg-white shadow-sm transition-transform duration-150 ${thumbSize} ${thumbTranslate}`}
      />
    </button>
  );
};
