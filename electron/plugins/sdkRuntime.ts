import type { AccentPreset } from '../config';

export const PLUGIN_ACCENT_TOKENS: Record<
  AccentPreset,
  { light: [string, string, string]; dark: [string, string, string] }
> = {
  sky: {
    light: ['#0284c7', '#0369a1', '#f0f9ff'],
    dark: ['#0ea5e9', '#38bdf8', 'rgba(14, 165, 233, 0.16)'],
  },
  indigo: {
    light: ['#4f46e5', '#4338ca', '#eef2ff'],
    dark: ['#6366f1', '#818cf8', 'rgba(99, 102, 241, 0.16)'],
  },
  emerald: {
    light: ['#059669', '#047857', '#ecfdf5'],
    dark: ['#10b981', '#34d399', 'rgba(16, 185, 129, 0.16)'],
  },
};

export function isPluginAccentPreset(value: unknown): value is AccentPreset {
  return typeof value === 'string' && value in PLUGIN_ACCENT_TOKENS;
}

export function buildPluginThemeInitMarkup(
  isDark: boolean,
  accent: AccentPreset,
  isWidget = false
): string {
  const palette = PLUGIN_ACCENT_TOKENS[accent] || PLUGIN_ACCENT_TOKENS.sky;
  const [accentHex, accentHover, accentSoft] = isDark ? palette.dark : palette.light;
  const cardBg = isDark ? '#181b25' : '#ffffff';
  const vars = isDark
    ? {
        '--bg-app': isWidget ? cardBg : '#0f1117',
        '--bg-sidebar': '#141720',
        '--bg-card': cardBg,
        '--bg-elevated': '#202431',
        '--bg-hover': '#252a3a',
        '--border-subtle': '#262b3b',
        '--border-strong': '#373f54',
        '--text-primary': '#eef0f6',
        '--text-secondary': '#b0b7c7',
        '--text-muted': '#6f778a',
        '--accent': accentHex,
        '--accent-hover': accentHover,
        '--accent-soft': accentSoft,
        '--success': '#34d399',
        '--warning': '#fbbf24',
        '--danger': '#f87171',
      }
    : {
        '--bg-app': isWidget ? cardBg : '#f7f8fa',
        '--bg-sidebar': '#ffffff',
        '--bg-card': cardBg,
        '--bg-elevated': '#f2f4f7',
        '--bg-hover': '#eef1f6',
        '--border-subtle': '#e6e8ee',
        '--border-strong': '#d0d5dd',
        '--text-primary': '#171a23',
        '--text-secondary': '#4b5563',
        '--text-muted': '#8a94a6',
        '--accent': accentHex,
        '--accent-hover': accentHover,
        '--accent-soft': accentSoft,
        '--success': '#10b981',
        '--warning': '#f59e0b',
        '--danger': '#ef4444',
      };
  const decls = Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join('');
  const bg = vars['--bg-app'];
  const scheme = isDark ? 'dark' : 'light';
  const modeVal = isWidget ? 'widget' : 'full';
  const widgetCss = isWidget
    ? `html,body{min-height:100%;background-color:var(--bg-card,${cardBg})!important;color:var(--text-primary,${vars['--text-primary']});margin:0;overflow-x:hidden;}::-webkit-scrollbar{width:5px;height:5px;}::-webkit-scrollbar-thumb{background:var(--border-strong,${vars['--border-strong']});border-radius:999px;}::-webkit-scrollbar-track{background:transparent;}`
    : '';
  const modeScript = isDark
    ? `<script>document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';document.documentElement.dataset.desksillMode='${modeVal}';</script>`
    : `<script>document.documentElement.style.colorScheme='light';document.documentElement.dataset.desksillMode='${modeVal}';</script>`;
  return `<style id="__desksill-init-theme">:root{${decls}color-scheme:${scheme};}[hidden]{display:none!important;}html,body{min-height:100%;background-color:var(--bg-app,${bg});color:var(--text-primary,${vars['--text-primary']});}${widgetCss}</style>${modeScript}`;
}

export const PLUGIN_SDK_URL = 'workbench-plugin://desksill-sdk/sdk.js';
const LEGACY_PLUGIN_SDK_URL = 'workbench-plugin://__sdk/sdk.js';

export function injectPluginHtmlHead(
  html: string,
  isDark: boolean,
  accent: AccentPreset,
  isWidget = false
): string {
  // Rewrite legacy underscore host (invalid in Chromium CSP host-source) to valid hostname
  const normalizedHtml = html.includes(LEGACY_PLUGIN_SDK_URL)
    ? html.replaceAll(LEGACY_PLUGIN_SDK_URL, PLUGIN_SDK_URL)
    : html;
  const parts: string[] = [];
  if (!normalizedHtml.includes('__desksill-init-theme')) {
    parts.push(buildPluginThemeInitMarkup(isDark, accent, isWidget));
  }
  if (!normalizedHtml.includes(PLUGIN_SDK_URL)) {
    parts.push(`<script src="${PLUGIN_SDK_URL}"></script>`);
  }
  if (parts.length === 0) return normalizedHtml;
  const injectBlock = parts.join('\n');
  if (/<head(?:\s[^>]*)?>/i.test(normalizedHtml)) {
    return normalizedHtml.replace(/<head(?:\s[^>]*)?>/i, (m) => `${m}\n${injectBlock}`);
  }
  return `${injectBlock}\n${normalizedHtml}`;
}

/**
 * 注入到沙箱插件 iframe 中的轻量级 SDK 运行时（纯 JS，零外部依赖）。
 * 通过 workbench-plugin://desksill-sdk/sdk.js 加载，与宿主 PluginHostView 使用 postMessage 通信。
 */
export function getPluginSdkScript(): string {
  return `(function () {
  if (window.DeskSill) return;

  var pending = new Map();
  var themeListeners = [];
  var reqCounter = 1;
  var pluginMode = 'full';
  var initialMode = 'light';
  var initialAccent = 'sky';
  try {
    var qs = new URLSearchParams(window.location.search);
    if (qs.get('_m') === 'widget') pluginMode = 'widget';
    if (qs.get('_t') === 'dark') initialMode = 'dark';
    var qa = qs.get('_a');
    if (qa === 'sky' || qa === 'indigo' || qa === 'emerald') initialAccent = qa;
  } catch (e) {}
  var currentTheme = { mode: initialMode, accent: initialAccent, vars: {} };
  document.documentElement.dataset.desksillMode = pluginMode;

  function applyThemeVars(theme) {
    if (!theme || typeof theme !== 'object') return;
    currentTheme = theme;
    var root = document.documentElement;
    if (theme.mode === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    if (theme.vars && typeof theme.vars === 'object') {
      var keys = Object.keys(theme.vars);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (pluginMode === 'widget' && k === '--bg-app') continue;
        root.style.setProperty(k, String(theme.vars[k]));
      }
      if (pluginMode === 'widget' && theme.vars['--bg-card']) {
        root.style.setProperty('--bg-app', String(theme.vars['--bg-card']));
      }
    }
    var listeners = themeListeners.slice();
    for (var j = 0; j < listeners.length; j++) {
      try { listeners[j](theme); } catch (e) {}
    }
  }

  function callHost(method, params) {
    return new Promise(function (resolve, reject) {
      var id = 'ds_' + (reqCounter++) + '_' + Date.now();
      var timer = setTimeout(function () {
        pending.delete(id);
        reject(new Error('DeskSill SDK request timed out: ' + method));
      }, 15000);
      pending.set(id, { resolve: resolve, reject: reject, timer: timer });
      window.parent.postMessage({
        __desksill: true,
        __studydesk: true,
        type: 'request',
        id: id,
        method: method,
        params: params || {}
      }, '*');
    });
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || (!data.__desksill && !data.__studydesk)) return;
    if (data.type === 'theme-update') {
      applyThemeVars(data.theme);
      return;
    }
    if (data.type === 'response' && data.id) {
      var entry = pending.get(data.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(data.id);
      if (data.ok) {
        entry.resolve(data.data);
      } else {
        entry.reject(new Error(data.error || 'SDK call failed'));
      }
    }
  });

  var sdk = {
    sdkVersion: '1.2',
    mode: pluginMode,
    isWidget: pluginMode === 'widget',
    theme: {
      get: function () { return currentTheme; },
      onChange: function (cb) {
        if (typeof cb === 'function') {
          themeListeners.push(cb);
          try { cb(currentTheme); } catch (e) {}
        }
        return function () {
          var idx = themeListeners.indexOf(cb);
          if (idx >= 0) themeListeners.splice(idx, 1);
        };
      }
    },
    storage: {
      get: function (key, defaultValue) {
        return callHost('storage.get', { key: String(key) }).then(function (val) {
          return val === undefined || val === null ? defaultValue : val;
        });
      },
      set: function (key, value) {
        return callHost('storage.set', { key: String(key), value: value });
      },
      remove: function (key) {
        return callHost('storage.remove', { key: String(key) });
      },
      list: function () {
        return callHost('storage.list', {});
      }
    },
    toast: function (message, kind) {
      return callHost('toast', { message: String(message), kind: kind || 'info' });
    },
    todos: {
      list: function () { return callHost('todos.list', {}); },
      create: function (payload) { return callHost('todos.create', payload || {}); }
    },
    notes: {
      list: function () { return callHost('notes.list', {}); },
      get: function (path) { return callHost('notes.get', { path: path }); },
      create: function (payload) { return callHost('notes.create', payload || {}); }
    },
    pomodoro: {
      getStats: function () { return callHost('pomodoro.getStats', {}); },
      getLiveState: function () { return callHost('pomodoro.getLiveState', {}); }
    },
    checkin: {
      getSummary: function () { return callHost('checkin.getSummary', {}); }
    },
    navigate: function (moduleId) {
      return callHost('navigate', { moduleId: String(moduleId) });
    },
    openExternal: function (url) {
      return callHost('openExternal', { url: String(url || '') });
    }
  };
  window.DeskSill = sdk;
  // Backward-compatible alias for plugins created before the DeskSill rename
  window.StudyDesk = sdk;

  function notifyReady() {
    try {
      window.parent.postMessage({ __desksill: true, __studydesk: true, type: 'ready' }, '*');
    } catch (e) {}
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', notifyReady);
  } else {
    notifyReady();
  }
})();`;
}
