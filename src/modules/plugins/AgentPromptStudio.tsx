import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  FolderOpen,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { copyTextSafe } from '../../core/clipboard';
import { useAppStore } from '../../store/useAppStore';
import type { PluginPermission } from '../../types/workbench';
import {
  AGENT_IDEA_PRESETS,
  buildAgentPluginPrompt,
  parseAgentPluginInput,
  PLUGIN_PERMISSION_META,
} from './agentPromptTemplate';

export const AgentPromptStudio: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);

  const [featureIdea, setFeatureIdea] = useState(AGENT_IDEA_PRESETS[0].idea);
  const [permissions, setPermissions] = useState<PluginPermission[]>(['storage', 'toast', 'theme']);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [installing, setInstalling] = useState(false);
  const [lastInstalledId, setLastInstalledId] = useState<string | null>(null);

  const promptText = useMemo(
    () =>
      buildAgentPluginPrompt({
        featureIdea,
        permissions,
        workspacePath: config?.workspacePath || '',
      }),
    [featureIdea, permissions, config?.workspacePath]
  );

  const togglePerm = (id: PluginPermission) => {
    setPermissions((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const handleCopyPrompt = async () => {
    const ok = await copyTextSafe(promptText);
    if (ok) {
      setCopiedPrompt(true);
      pushToast('已复制 AI Agent 专属插件提示词！直接粘贴给你的 AI 即可', 'success');
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } else {
      pushToast('复制失败，请手动选中复制', 'error');
    }
  };

  const handleCopyPath = async () => {
    if (!config?.workspacePath) return;
    const sep = config.workspacePath.includes('\\') ? '\\' : '/';
    const p = `${config.workspacePath.replace(/[\\/]+$/, '')}${sep}plugins`;
    const ok = await copyTextSafe(p);
    pushToast(ok ? '已复制插件目录路径' : '复制失败，请手动复制', ok ? 'info' : 'error');
  };

  const handleInstallFromPaste = async () => {
    const parsed = parseAgentPluginInput(pasteInput, { permissions });
    if (!parsed.ok) {
      pushToast(parsed.error, 'error');
      return;
    }
    setInstalling(true);
    try {
      const res = await window.workbenchAPI.plugins.installFromBundle(parsed.bundle);
      if (res.error) {
        pushToast(res.error, 'error');
        return;
      }
      if (res.plugin) {
        await refreshPlugins();
        setLastInstalledId(res.plugin.manifest.id);
        setPasteInput('');
        pushToast(`插件「${res.plugin.manifest.name}」安装成功，立即可用！`, 'success');
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Workflow steps banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          { step: '1', title: '描述你想要的功能', desc: '写一句话或点选下方灵感模板，勾选需要联动的数据权限' },
          { step: '2', title: '复制提示词发给你的 AI', desc: '支持 Claude / ChatGPT / Cursor / Antigravity / DeepSeek' },
          { step: '3', title: '粘贴输出即刻使用', desc: '零重新编译、零环境配置，直接运行在左侧扩展插件栏' },
        ].map((item) => (
          <div key={item.step} className="wb-card p-4 flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
              {item.step}
            </div>
            <div>
              <div className="text-sm font-semibold text-txt">{item.title}</div>
              <div className="text-xs text-txt-muted mt-0.5">{item.desc}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Main Builder Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Idea + Permissions */}
        <div className="lg:col-span-6 wb-card p-5 space-y-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-txt mb-2">
              <Wand2 className="w-4 h-4 text-primary" /> 第一步：告诉 Agent 你想做什么插件
            </div>
            <textarea
              value={featureIdea}
              onChange={(e) => setFeatureIdea(e.target.value)}
              rows={4}
              placeholder="例如：做一个吉他和弦练习器，支持选择调式、节拍器和记录每天练习时长…"
              className="wb-input text-sm resize-none leading-relaxed"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-txt-muted mb-2">快速填入灵感模板</div>
            <div className="flex flex-wrap gap-1.5">
              {AGENT_IDEA_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setFeatureIdea(preset.idea);
                    setPermissions(preset.perms);
                  }}
                  className="text-xs px-2.5 py-1 rounded-full border border-border bg-elevated hover:bg-primary-soft hover:border-primary/40 hover:text-primary text-txt-secondary transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-border">
            <div className="text-xs font-medium text-txt-secondary mb-2">
              授权插件可调用的 DeskSill SDK 权限（最小权限原则）
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PLUGIN_PERMISSION_META.map((p) => {
                const checked = permissions.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                      checked
                        ? 'bg-primary-soft/60 border-primary/40'
                        : 'bg-elevated/40 border-border hover:border-border-strong'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePerm(p.id)}
                      className="mt-0.5 accent-primary"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-txt">{p.label}</div>
                      <div className="text-[11px] text-txt-muted leading-tight mt-0.5">{p.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Generated Prompt */}
        <div className="lg:col-span-6 wb-card p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="text-sm font-semibold text-txt flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" /> 专属 Agent 提示词预览
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleCopyPath} className="wb-btn-outline text-xs py-1.5">
                <FolderOpen className="w-3.5 h-3.5" /> 复制插件目录
              </button>
              <button type="button" onClick={handleCopyPrompt} className="wb-btn-primary text-xs py-1.5">
                {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPrompt ? '已复制' : '一键复制提示词'}
              </button>
            </div>
          </div>
          <pre className="flex-1 min-h-[300px] max-h-[420px] overflow-auto p-3.5 rounded-xl bg-elevated border border-border text-[11.5px] leading-relaxed text-txt-secondary font-mono whitespace-pre-wrap break-words">
            {promptText}
          </pre>
        </div>
      </div>

      {/* Paste & One-Click Install */}
      <div className="wb-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-txt">第三步：粘贴 AI 生成结果，一键安装到工作台</div>
            <div className="text-xs text-txt-muted mt-0.5">
              支持直接粘贴 AI 回复的整段 <code className="font-mono">```json</code> 插件包，也兼容直接粘贴单文件 <code className="font-mono">&lt;!DOCTYPE html&gt;</code> 代码！
            </div>
          </div>
          {lastInstalledId && (
            <button
              type="button"
              onClick={() => setActiveModule(`plugin:${lastInstalledId}`)}
              className="wb-btn-outline text-xs border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
            >
              立即打开刚安装的插件 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <textarea
          value={pasteInput}
          onChange={(e) => setPasteInput(e.target.value)}
          rows={6}
          placeholder='在这里 Ctrl+V 粘贴 AI 输出的 ```json { "manifest": ..., "files": ... } ``` 或完整 HTML 代码…'
          className="wb-input font-mono text-xs resize-y"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => window.workbenchAPI.plugins.openFolder()}
            className="wb-btn-ghost text-xs"
          >
            <FolderOpen className="w-3.5 h-3.5" /> 或者直接打开 plugins 目录手动放入
          </button>
          <button
            type="button"
            disabled={installing || !pasteInput.trim()}
            onClick={handleInstallFromPaste}
            className="wb-btn-primary text-xs"
          >
            {installing ? '正在解析并安装…' : '✨ 解析并一键安装插件'}
          </button>
        </div>
      </div>
    </div>
  );
};
