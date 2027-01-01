import type { PluginBundlePayload, PluginManifest, PluginPermission } from '../../types/workbench';

export interface PermissionMeta {
  id: PluginPermission;
  label: string;
  desc: string;
  doc: string;
}

export const PLUGIN_PERMISSION_META: PermissionMeta[] = [
  {
    id: 'storage',
    label: '独立本地存储',
    desc: '持久化插件本地数据',
    doc: `- \`await window.DeskSill.storage.get(key, defaultValue)\`：读取本插件专属本地数据
- \`await window.DeskSill.storage.set(key, value)\`：保存 JSON 可序列化数据到本地 SQLite
- \`await window.DeskSill.storage.remove(key)\`：删除指定键
- \`await window.DeskSill.storage.list()\`：返回本插件全部键值对对象`,
  },
  {
    id: 'toast',
    label: '轻提示通知',
    desc: '在工作台右上角弹出美观 Toast',
    doc: `- \`await window.DeskSill.toast(message, 'info' | 'success' | 'error')\`：显示宿主轻提示`,
  },
  {
    id: 'theme',
    label: '自动主题同步',
    desc: '跟随软件深浅色与强调色变量',
    doc: `- \`window.DeskSill.theme.get()\`：返回 \`{ mode: 'light' | 'dark', accent, vars }\`
- \`window.DeskSill.theme.onChange(cb)\`：监听主题切换（宿主也会自动把 CSS 变量注入 \`:root\`）`,
  },
  {
    id: 'todos:read',
    label: '读取待办',
    desc: '获取用户的待办清单与完成进度',
    doc: `- \`await window.DeskSill.todos.list()\`：返回待办数组 \`[{ id, title, category, priority, status, due_date, progress, subtasks, ... }]\``,
  },
  {
    id: 'todos:write',
    label: '创建待办',
    desc: '向工作台待办清单新增任务',
    doc: `- \`await window.DeskSill.todos.create({ title, category?, priority?: 'high'|'medium'|'low', due_date?: 'YYYY-MM-DD', estimated_pomodoros?: 1 })\`：创建新待办`,
  },
  {
    id: 'notes:read',
    label: '读取笔记',
    desc: '读取知识笔记的列表与完整正文',
    doc: `- \`await window.DeskSill.notes.list()\`：返回笔记元信息数组 \`[{ path, title, folder, tags, excerpt, word_count, updated_at }]\`
- \`await window.DeskSill.notes.get(path)\`：读取单篇笔记详情，返回 \`{ path, title, folder, tags, content, word_count, updated_at }\``,
  },
  {
    id: 'notes:write',
    label: '新建笔记',
    desc: '将整理结果保存为 Markdown 笔记',
    doc: `- \`await window.DeskSill.notes.create({ folder?, title, tags?: string[], content })\`：创建新 Markdown 笔记`,
  },
  {
    id: 'pomodoro:read',
    label: '读取番茄钟',
    desc: '获取专注统计与实时计时状态',
    doc: `- \`await window.DeskSill.pomodoro.getStats()\`：返回 \`{ todayCount, todayMinutes, weekMinutes, totalMinutes, dailyChart }\`
- \`await window.DeskSill.pomodoro.getLiveState()\`：返回 \`{ mode, status, remainingSeconds, elapsedSeconds, totalSeconds, completedCycles, topic }\``,
  },
  {
    id: 'checkin:read',
    label: '读取签到统计',
    desc: '获取连续打卡天数与热力图数据',
    doc: `- \`await window.DeskSill.checkin.getSummary()\`：返回 \`{ checkedInToday, currentStreak, longestStreak, totalDays }\``,
  },
  {
    id: 'navigate',
    label: '模块跳转',
    desc: '跳转至工作台内置页面',
    doc: `- \`await window.DeskSill.navigate('dashboard' | 'checkin' | 'pomodoro' | 'todos' | 'notes' | 'mindmap' | 'flowchart' | 'plugins' | 'settings')\``,
  },
  {
    id: 'openExternal',
    label: '打开外部链接',
    desc: '跳转到外部网页或本地客户端',
    doc: `- \`await window.DeskSill.openExternal(url)\`：支持 \`https://\`/\`http://\`（默认浏览器打开）及本地客户端协议（如 \`notion://\`、\`obsidian://\`，首次调用会弹窗请用户确认）；未安装或被取消时会 reject，可捕获后自动降级打开网页版`,
  },
];

const PERMISSION_LABEL_MAP: Record<string, string> = Object.fromEntries(
  PLUGIN_PERMISSION_META.map((m) => [m.id, m.label])
);

export function getPermissionLabel(perm: string): string {
  return PERMISSION_LABEL_MAP[perm] || perm;
}

export const AGENT_IDEA_PRESETS: Array<{ label: string; idea: string; perms: PluginPermission[] }> = [
  {
    label: '面试题库与刷题记录',
    idea: '做一个面试题库与刷题记录插件，支持按技术栈分类录入高频题目与参考答案，标记生疏、熟悉、精通三种掌握度，支持随机抽题模拟面试，并可一键将错题整理为知识笔记。',
    perms: ['storage', 'toast', 'theme', 'notes:write'],
  },
  {
    label: '个人账单与月度预算',
    idea: '做一个轻量个人记账与预算管理插件，支持快速记录支出与收入、自定义分类标签、设置月度预算上限与进度预警，并展示本月分类占比与近期消费明细。',
    perms: ['storage', 'toast', 'theme'],
  },
  {
    label: '书籍与论文阅读进度',
    idea: '做一个阅读与论文进度管理插件，记录书名/作者、总页数、已读页数、当前阅读状态（在读/已读/想读）、星级评分和读书摘录，自动展示年度阅读统计。',
    perms: ['storage', 'toast', 'theme', 'notes:write'],
  },
  {
    label: '番茄学习复盘周报',
    idea: '做一个学习复盘仪表盘插件，读取工作台的番茄钟统计、连续签到天数和待办完成率，生成可视化的本周学习评分、专注洞察和一键导出复盘笔记。',
    perms: ['storage', 'toast', 'theme', 'pomodoro:read', 'checkin:read', 'todos:read', 'notes:write'],
  },
  {
    label: '项目与课程看板',
    idea: '做一个极简三列看板插件，按待开始、进行中、已完成分列管理项目任务或网课章节，支持卡片优先级、进度勾选、拖拽移动，并可一键将卡片推送到工作台每日待办。',
    perms: ['storage', 'toast', 'theme', 'todos:write'],
  },
  {
    label: '常用片段与效率工具箱',
    idea: '做一个常用文本片段与效率工具箱插件，支持按分组收藏常用命令、Prompt 模板与回复话术，一键复制并统计使用频次，内置字数统计、JSON 格式化与时间戳转换。',
    perms: ['storage', 'toast', 'theme'],
  },
];

export function buildAgentPluginPrompt(opts: {
  featureIdea: string;
  permissions: PluginPermission[];
  workspacePath: string;
}): string {
  const idea =
    opts.featureIdea.trim() || '做一个简洁美观、实用的个人效率小工具插件';
  const permSet = new Set<PluginPermission>(
    opts.permissions.length ? opts.permissions : ['storage', 'toast', 'theme']
  );
  const permList = Array.from(permSet);
  const sdkDocs = PLUGIN_PERMISSION_META.filter((m) => permSet.has(m.id))
    .map((m) => m.doc)
    .join('\n');

  const pluginRoot = opts.workspacePath
    ? `${opts.workspacePath}\\plugins\\<plugin-id>\\`
    : `<工作台数据目录>\\plugins\\<plugin-id>\\`;

  return `你现在是「DeskSill」桌面应用的插件开发专家。请根据下面的需求，直接为我生成一个 **开箱即用、100% 离线、零外部依赖** 的完整插件。

## 一、我想实现的功能
${idea}

## 二、硬性输出格式要求（请二选一，默认使用方式 A）
- **方式 A（推荐，直接粘贴到软件「插件中心 → AI 插件工坊」一键安装）**：
  请只输出 **一个标准的 \`\`\`json ... \`\`\` 代码块**，不要拆分多个文件片段，结构严格如下：
\`\`\`json
{
  "manifest": {
    "id": "kebab-case-plugin-id",
    "name": "简洁中文插件名",
    "version": "1.0.0",
    "description": "一句话说明功能",
    "author": "AI Agent",
    "icon": "一个合适Emoji",
    "entry": "index.html",
    "widget": { "defaultSpan": 6, "defaultRows": 1 },
    "permissions": ${JSON.stringify(permList)}
  },
  "files": {
    "index.html": "<!DOCTYPE html>...完整的单文件 HTML（内联 CSS 与 JS）..."
  }
}
\`\`\`
  *注意*：\`manifest.id\` 只能包含小写字母、数字、\`-\` 和 \`_\`（2–49 位）；JSON 字符串中的换行与引号请务必正确转义。
- **方式 B（如果你是能直接读写本地文件的 Coding Agent，如 Cursor / Claude Code / Antigravity）**：
  请直接在 \`${pluginRoot}\` 下创建 \`manifest.json\` 和 \`index.html\` 两个文件。

## 三、宿主自动注入的 SDK（无需手动引入 script）
宿主加载 \`index.html\` 时会自动注入 \`window.DeskSill\`，已授权的 API 如下（**不要调用未列出的 API**）：
${sdkDocs}

## 四、视觉规范与离线约束（非常重要）
1. **100% 离线零 CDN**：禁止引用任何外部 \`https://\` 字体、JS 库、CSS 框架或图片（全部使用原生 HTML/CSS/JS/SVG）。
2. **自动跟随深浅色与强调色主题**：请直接使用宿主注入的 CSS 变量（附带浅色 fallback）：
   - 页面背景：\`var(--bg-app, #f7f8fa)\`
   - 卡片背景：\`var(--bg-card, #ffffff)\`
   - 次级填充：\`var(--bg-elevated, #f2f4f7)\`
   - 悬停背景：\`var(--bg-hover, #eef1f6)\`
   - 边框颜色：\`var(--border-subtle, #e6e8ee)\` / \`var(--border-strong, #d0d5dd)\`
   - 主文字/次文字/弱文字：\`var(--text-primary, #171a23)\` / \`var(--text-secondary, #4b5563)\` / \`var(--text-muted, #8a94a6)\`
   - 主题强调色：\`var(--accent, #4f46e5)\` / \`var(--accent-soft, #eef2ff)\`
   - 状态色：\`var(--success, #10b981)\` / \`var(--warning, #f59e0b)\` / \`var(--danger, #ef4444)\`
3. **UI 审美与控件规范（严格遵守）**：
   - 现代极简桌面软件质感（16px 大圆角卡片、柔和留白、清晰数字层级、响应式布局、平滑 hover/transition 动效、完整的空状态与交互反馈）。
   - **禁止使用浏览器原生表单弹窗控件**：禁止 \`<select>\`、\`<input type="date">\`、\`<datalist>\` 及 \`window.alert/confirm/prompt\`，统一使用自定义风格下拉菜单、分段按钮、日历弹层与自定义模态框。
   - **克制、零小字设计**：禁止在页面主标题下方堆放功能说明副标题，禁止在按钮、表单标签或列表项中加括号解释性小字（如“支持多选”“点击可编辑”）；\`manifest.description\` 严格控制在 28 字内且不含括号。
   - **全画布动态主题与隐藏属性保护**：在 CSS 顶部设置 \`[hidden] { display: none !important; }\` 与 \`html, body { background: var(--bg-app, #f7f8fa); }\`，避免暗夜模式底白与隐藏元素穿透。
4. **安全转义**：渲染用户输入内容时请做好 HTML 转义，防止破坏页面结构。
5. **首次打开有惊喜**：若本地存储为空，可提供 2–3 条优质示例数据方便我立刻体验完整交互。
6. **兼容工作台首页小组件（Bento 卡片）**：
   - 用户可以把本插件直接固定到 DeskSill 首页统一网格（1格高约 \`150px\`、2格高约 \`390px\`，半宽 \`6\` 列 / 整行 \`12\` 列）。
   - 宿主以首页卡片模式加载时，会设置 \`window.DeskSill.mode === 'widget'\`（同时在 \`<html>\` 上注入 \`data-desksill-mode="widget"\` 并让 \`--bg-app\` 自动等于 \`--bg-card\`）。
   - 请通过 \`html[data-desksill-mode="widget"]\` CSS 隐藏多余的大标题栏与新建表单，去掉外层 \`body\` 内边距与卡片多余边框，只展示最核心的今日状态与高频一键操作，并与完整页共享同一份 \`storage\` 数据。
   - \`manifest.widget\` 为可选字段（可指定 \`entry: "widget.html"\` 或复用 \`index.html\`，以及推荐的 \`defaultSpan: 6 | 12\` 和 \`defaultRows: 1 | 2\`）。`;
}

function slugifyId(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 32);
  if (/^[a-z0-9][a-z0-9-_]{1,48}$/.test(ascii)) return ascii;
  return `custom-plugin-${Date.now().toString(36).slice(-6)}`;
}

export function parseAgentPluginInput(
  rawText: string,
  fallbackMeta?: { name?: string; icon?: string; permissions?: PluginPermission[] }
): { ok: true; bundle: PluginBundlePayload } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: '请先粘贴 AI 生成的 JSON 插件包或单文件 HTML 内容' };
  }

  // 1. Try all fenced ```json / ``` blocks, then raw JSON object
  const jsonCandidates: string[] = [];
  for (const match of trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const body = match[1]?.trim();
    if (body && body.startsWith('{')) {
      jsonCandidates.push(body);
    }
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    jsonCandidates.push(trimmed);
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonCandidates.push(trimmed.slice(firstBrace, lastBrace + 1));
    }
  }

  for (const cand of jsonCandidates) {
    try {
      const parsed = JSON.parse(cand) as Partial<PluginBundlePayload>;
      if (parsed && parsed.manifest && parsed.files && typeof parsed.files === 'object') {
        return {
          ok: true,
          bundle: {
            manifest: parsed.manifest as PluginManifest,
            files: parsed.files as Record<string, string>,
          },
        };
      }
    } catch {
      // continue trying other formats
    }
  }

  // 2. Fallback: iterate all fenced blocks for HTML, or raw HTML document
  let htmlContent = '';
  for (const match of trimmed.matchAll(/```([a-z0-9_-]*)\s*([\s\S]*?)```/gi)) {
    const lang = (match[1] || '').toLowerCase();
    const body = (match[2] || '').trim();
    if (!body) continue;
    if (lang === 'html' || /<!doctype\s+html|<html[\s>]/i.test(body)) {
      htmlContent = body;
      break;
    }
  }
  if (!htmlContent && /<!doctype\s+html|<html[\s>]/i.test(trimmed)) {
    htmlContent = trimmed;
  }

  if (htmlContent) {
    const titleMatch = htmlContent.match(/<title[^>]*>([^<]+)<\/title>/i);
    const derivedName = (fallbackMeta?.name || titleMatch?.[1] || '我的 AI 插件').trim().slice(0, 32);
    const manifest: PluginManifest = {
      id: slugifyId(derivedName),
      name: derivedName,
      version: '1.0.0',
      description: '由 AI Agent 生成并一键导入的本地插件',
      author: 'AI Agent',
      icon: fallbackMeta?.icon || '🤖',
      entry: 'index.html',
      permissions:
        fallbackMeta?.permissions !== undefined
          ? fallbackMeta.permissions
          : ['storage', 'toast', 'theme'],
    };
    return {
      ok: true,
      bundle: {
        manifest,
        files: { 'index.html': htmlContent },
      },
    };
  }

  return {
    ok: false,
    error: '未识别到合法的插件 JSON 包或单文件 HTML，请确认粘贴完整输出。',
  };
}
