/**
 * 注入到沙箱插件 iframe 中的轻量级 SDK 运行时（纯 JS，零外部依赖）。
 * 通过 workbench-plugin://__sdk/sdk.js 加载，与宿主 PluginHostView 使用 postMessage 通信。
 */
export function getPluginSdkScript(): string {
  return `(function () {
  if (window.DeskSill) return;

  var pending = new Map();
  var themeListeners = [];
  var currentTheme = { mode: 'light', accent: 'indigo', vars: {} };
  var reqCounter = 1;

  function applyThemeVars(theme) {
    if (!theme || typeof theme !== 'object') return;
    currentTheme = theme;
    var root = document.documentElement;
    if (theme.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (theme.vars && typeof theme.vars === 'object') {
      var keys = Object.keys(theme.vars);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        root.style.setProperty(k, String(theme.vars[k]));
      }
    }
    for (var j = 0; j < themeListeners.length; j++) {
      try { themeListeners[j](theme); } catch (e) {}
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
    sdkVersion: '1.0',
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
