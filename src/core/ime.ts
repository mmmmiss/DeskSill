import type React from 'react';

/** Returns true while an IME (e.g. Chinese/Japanese/Korean pinyin) is actively composing. */
export function isImeComposing(
  e: React.KeyboardEvent<unknown> | KeyboardEvent
): boolean {
  const native = 'nativeEvent' in e ? e.nativeEvent : e;
  return Boolean(native.isComposing || (native as { keyCode?: number }).keyCode === 229);
}
