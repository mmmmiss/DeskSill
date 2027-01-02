import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  Eraser,
  FolderOpen,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { WbSwitch } from '../../components/common/WbSwitch';
import { copyTextSafe } from '../../core/clipboard';
import { useAppStore } from '../../store/useAppStore';
import type { PluginPermission } from '../../types/workbench';
import {
  AGENT_IDEA_PRESETS,
  buildAgentPluginPrompt,
  getPermissionLabel,
  parseAgentPluginInput,
  PLUGIN_PERMISSION_META,
} from './agentPromptTemplate';

export const AgentPromptStudio: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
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

  const parsedPreview = useMemo(() => {
    if (!pasteInput.trim()) return null;
    return parseAgentPluginInput(pasteInput, { permissions });
  }, [pasteInput, permissions]);

  const willOverwrite = Boolean(
    parsedPreview?.ok && plugins.some((p) => p.manifest.id === parsedPreview.bundle.manifest.id)
  );

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        pushToast('剪贴板为空', 'info');
        return;
      }
      setPasteInput(text);
      pushToast('已从剪贴板填入内容', 'success');
    } catch {
      pushToast('无法读取剪贴板，请手动粘贴', 'error');
    }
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
          { step: '1', title: '描述功能与权限' },
          { step: '2', title: '复制提示词给 AI' },
          { step: '3', title: '粘贴结果一键安装' },
        ].map((item) => (
          <div key={item.step} className="wb-card px-4 py-3 flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
              {item.step}
            </div>
            <div className="text-sm font-semibold text-txt">{item.title}</div>
          </div>
        ))}
      </div>

      {/* Main Builder Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Idea + Permissions */}
        <div className="lg:col-span-6 wb-card p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-txt">
                <Wand2 className="w-4 h-4 text-primary" /> 第一步：告诉 Agent 你想做什么插件
              </div>
              {featureIdea.trim() && (
                <button
                  type="button"
                  onClick={() => setFeatureIdea('')}
                  className="wb-btn-ghost text-xs py-1 px-2 whitespace-nowrap shrink-0"
                >
                  <Eraser className="w-3.5 h-3.5" /> 清空
                </button>
              )}
            </div>
            <textarea
              value={featureIdea}
              onChange={(e) => setFeatureIdea(e.target.value)}
              rows={4}
              placeholder="例如：吉他和弦练习器，含调式切换、节拍器与每日练习记录…"
              className="wb-input text-sm resize-none leading-relaxed"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-txt-muted mb-2">快速填入灵感模板</div>
            <div className="flex flex-wrap gap-1.5">
              {AGENT_IDEA_PRESETS.map((preset) => {
                const isSelected = featureIdea.trim() === preset.idea.trim();
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setFeatureIdea(preset.idea);
                      setPermissions(preset.perms);
                    }}
                    className={`text-xs px-2.5 py-1 rounded-full border transition whitespace-nowrap ${
                      isSelected
                        ? 'border-primary bg-primary-soft text-primary font-semibold'
                        : 'border-border bg-elevated hover:bg-primary-soft hover:border-primary/40 hover:text-primary text-txt-secondary'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-border">
            <div className="text-xs font-medium text-txt-secondary mb-2">
              授权 DeskSill SDK 权限
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PLUGIN_PERMISSION_META.map((p) => {
                const checked = permissions.includes(p.id);
                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => togglePerm(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        togglePerm(p.id);
                      }
                    }}
                    className={`flex items-start justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                      checked
                        ? 'bg-primary-soft/60 border-primary/40'
                        : 'bg-elevated/40 border-border hover:border-border-strong'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-txt">{p.label}</div>
                      <div className="text-[11px] text-txt-muted leading-tight mt-0.5">{p.desc}</div>
                    </div>
                    <WbSwitch
                      size="sm"
                      checked={checked}
                      onChange={() => togglePerm(p.id)}
                      ariaLabel={p.label}
                      className="mt-0.5"
                    />
                  </div>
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
          <div className="text-sm font-semibold text-txt">第三步：粘贴 AI 生成结果并安装</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              className="wb-btn-outline text-xs py-1.5 whitespace-nowrap shrink-0"
            >
              <ClipboardPaste className="w-3.5 h-3.5" /> 从剪贴板粘贴
            </button>
            {lastInstalledId && (
              <button
                type="button"
                onClick={() => setActiveModule(`plugin:${lastInstalledId}`)}
                className="wb-btn-outline text-xs py-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 whitespace-nowrap shrink-0"
              >
                立即打开刚安装的插件 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <textarea
          value={pasteInput}
          onChange={(e) => setPasteInput(e.target.value)}
          rows={6}
          placeholder="粘贴 JSON 插件包或完整 HTML 代码…"
          className="wb-input font-mono text-xs resize-y"
        />

        {parsedPreview &&
          (parsedPreview.ok ? (
            <div className="p-3.5 rounded-xl bg-elevated/70 border border-border flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-card border border-border flex items-center justify-center text-lg shrink-0">
                  {parsedPreview.bundle.manifest.icon || '🧩'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-semibold text-txt">
                      {parsedPreview.bundle.manifest.name}
                    </span>
                    <span className="text-[10px] font-mono text-txt-muted">
                      v{parsedPreview.bundle.manifest.version}
                    </span>
                    <span className="text-[10px] font-mono text-txt-muted">
                      {parsedPreview.bundle.manifest.id}
                    </span>
                    {willOverwrite && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold">
                        将更新现有插件
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {(parsedPreview.bundle.manifest.permissions || []).map((perm) => (
                      <span
                        key={perm}
                        className="text-[10px] px-2 py-0.5 rounded-full bg-card border border-border text-txt-secondary"
                      >
                        {getPermissionLabel(perm)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-danger">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{parsedPreview.error}</span>
            </div>
          ))}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.workbenchAPI.plugins.openFolder()}
              className="wb-btn-ghost text-xs whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5" /> 打开插件目录
            </button>
            {pasteInput.trim() && (
              <button
                type="button"
                onClick={() => setPasteInput('')}
                className="wb-btn-ghost text-xs whitespace-nowrap shrink-0"
              >
                <Eraser className="w-3.5 h-3.5" /> 清空粘贴区
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={installing || !parsedPreview?.ok}
            onClick={handleInstallFromPaste}
            className="wb-btn-primary text-xs whitespace-nowrap shrink-0"
          >
            {installing ? '正在解析并安装…' : willOverwrite ? '解析并更新插件' : '解析并安装'}
          </button>
        </div>
      </div>
    </div>
  );
};
