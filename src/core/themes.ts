import type { AccentPreset } from '../types/workbench';

export interface AccentPalette {
  id: AccentPreset;
  label: string;
  swatch: string;
  light: {
    accent: string;
    accentRgb: string;
    accentHover: string;
    accentSoft: string;
    heatmap: [string, string, string, string];
  };
  dark: {
    accent: string;
    accentRgb: string;
    accentHover: string;
    accentSoft: string;
    heatmap: [string, string, string, string];
  };
}

export const ACCENT_PRESETS: AccentPalette[] = [
  {
    id: 'sky',
    label: '海屿晴蓝',
    swatch: '#0284c7',
    light: {
      accent: '#0284c7',
      accentRgb: '2 132 199',
      accentHover: '#0369a1',
      accentSoft: '#f0f9ff',
      heatmap: ['#bae6fd', '#38bdf8', '#0284c7', '#075985'],
    },
    dark: {
      accent: '#0ea5e9',
      accentRgb: '14 165 233',
      accentHover: '#38bdf8',
      accentSoft: 'rgba(14, 165, 233, 0.16)',
      heatmap: ['#0c4a6e', '#0369a1', '#0ea5e9', '#7dd3fc'],
    },
  },
  {
    id: 'indigo',
    label: '星河靛蓝',
    swatch: '#4f46e5',
    light: {
      accent: '#4f46e5',
      accentRgb: '79 70 229',
      accentHover: '#4338ca',
      accentSoft: '#eef2ff',
      heatmap: ['#c7d2fe', '#818cf8', '#4f46e5', '#312e81'],
    },
    dark: {
      accent: '#6366f1',
      accentRgb: '99 102 241',
      accentHover: '#818cf8',
      accentSoft: 'rgba(99, 102, 241, 0.16)',
      heatmap: ['#312e81', '#4338ca', '#6366f1', '#a5b4fc'],
    },
  },
  {
    id: 'emerald',
    label: '森语翠绿',
    swatch: '#059669',
    light: {
      accent: '#059669',
      accentRgb: '5 150 105',
      accentHover: '#047857',
      accentSoft: '#ecfdf5',
      heatmap: ['#a7f3d0', '#34d399', '#059669', '#065f46'],
    },
    dark: {
      accent: '#10b981',
      accentRgb: '16 185 129',
      accentHover: '#34d399',
      accentSoft: 'rgba(16, 185, 129, 0.16)',
      heatmap: ['#064e3b', '#047857', '#10b981', '#6ee7b7'],
    },
  },
];

export function getAccentPalette(id?: string): AccentPalette {
  return ACCENT_PRESETS.find((p) => p.id === id) || ACCENT_PRESETS[0];
}

export function applyAccentToDom(accentId: AccentPreset, effectiveTheme: 'light' | 'dark'): void {
  const palette = getAccentPalette(accentId);
  const tokens = effectiveTheme === 'dark' ? palette.dark : palette.light;
  const root = document.documentElement;
  root.style.setProperty('--accent', tokens.accent);
  root.style.setProperty('--accent-rgb', tokens.accentRgb);
  root.style.setProperty('--accent-hover', tokens.accentHover);
  root.style.setProperty('--accent-soft', tokens.accentSoft);
  root.style.setProperty('--heatmap-1', tokens.heatmap[0]);
  root.style.setProperty('--heatmap-2', tokens.heatmap[1]);
  root.style.setProperty('--heatmap-3', tokens.heatmap[2]);
  root.style.setProperty('--heatmap-4', tokens.heatmap[3]);
}

const SYNCED_CSS_VARS = [
  '--bg-app',
  '--bg-sidebar',
  '--bg-card',
  '--bg-elevated',
  '--bg-hover',
  '--border-subtle',
  '--border-strong',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--accent',
  '--accent-hover',
  '--accent-soft',
  '--success',
  '--warning',
  '--danger',
];

export function getThemeSnapshotForPlugin(
  effectiveTheme: 'light' | 'dark',
  accent: AccentPreset
): { mode: 'light' | 'dark'; accent: AccentPreset; vars: Record<string, string> } {
  const styles = getComputedStyle(document.documentElement);
  const vars: Record<string, string> = {};
  for (const name of SYNCED_CSS_VARS) {
    vars[name] = styles.getPropertyValue(name).trim();
  }
  return { mode: effectiveTheme, accent, vars };
}
