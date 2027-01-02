# DeskSill 插件开发指南

DeskSill 采用 **零编译、纯本地、沙箱隔离** 的插件架构。无论是手写插件，还是把提示词交给你的 AI Agent（Claude / ChatGPT / Cursor / Antigravity / DeepSeek），只需放入一个 `manifest.json` + `index.html`，无需重新编译 Electron 即可立刻在桌面软件中加载使用。

## 1. 插件目录位置

所有插件存放在工作台本地数据目录下的 `plugins/` 文件夹中：

```text
<工作区目录>/plugins/<plugin-id>/
├── manifest.json     # 必填：插件元数据与权限声明
└── index.html        # 必填：插件入口页面（可内联 CSS/JS 或引用同目录文件）
```

> 可以在软件内点击 **插件中心 → 扩展插件库 → 打开插件目录** 一键直达。

## 2. `manifest.json` 规范

```json
{
  "id": "my-awesome-plugin",
  "name": "我的效率插件",
  "version": "1.0.0",
  "description": "一句话说明功能",
  "author": "Your Name",
  "icon": "🚀",
  "entry": "index.html",
  "widget": {
    "defaultSpan": 6,
    "defaultRows": 1
  },
  "permissions": ["storage", "toast", "theme"]
}
```

### 字段校验规则
- `id`：必填，仅允许小写字母、数字、`-` 和 `_`，长度 `2–49` 位；禁止保留名（如 `desksill-sdk`、`__sdk`）。
- `name`：必填，最长 40 个字符。
- `version`：可选，默认 `"1.0.0"`。
- `entry`：可选，默认 `"index.html"`，必须是插件目录内的相对 `.html` 文件路径，禁止 `..`。
- `widget`：可选（SDK `v1.1` 新增），声明该插件固定到「自定义 Bento 首页」时的默认大小与可选专用入口（`entry` 必须为插件目录内的相对 `.html` 路径，`defaultSpan` 为 `6 | 12`，`defaultRows` 为 `1 | 2`）。**不填 `widget` 的旧插件也 100% 自动兼容**。
- `permissions`：最小权限白名单数组，未声明的 SDK 方法会被宿主拒绝调用。

## 3. 可用权限与 `window.DeskSill` SDK

宿主加载插件页面时会自动注入 `window.DeskSill`（SDK `v1.2`，加载自 `workbench-plugin://desksill-sdk/sdk.js`，无需手动 `<script src=...>`；同时自动重写兼容旧版 `workbench-plugin://__sdk/sdk.js` 引用，并保留 `window.StudyDesk` 兼容别名以兼容历史插件）：

- **模式识别**：`window.DeskSill.mode` 返回 `'full' | 'widget'`，`window.DeskSill.isWidget` 返回布尔值；宿主同时在 `<html>` 上设置 `data-desksill-mode="widget" | "full"`，方便通过 CSS `html[data-desksill-mode="widget"]` 定制首页紧凑卡片样式（在 `widget` 模式下宿主会自动将 `--bg-app` 对齐为卡片背景色 `--bg-card`，旧插件无需修改也能无接缝融入首页卡片）。

| 权限名 | API 方法 | 说明 |
| :--- | :--- | :--- |
| `storage` | `storage.get(key, defaultVal)` / `set(key, val)` / `remove(key)` / `list()` | 独立隔离的 SQLite KV 本地持久化存储 |
| `toast` | `toast(message, 'info' \| 'success' \| 'error')` | 弹出工作台右上角通知 |
| `theme` | `theme.get()` / `theme.onChange(cb)` | 监听浅/深色模式与强调色（CSS 变量自动注入） |
| `todos:read` | `todos.list()` | 读取待办清单及完成进度 |
| `todos:write` | `todos.create({ title, category?, priority?, due_date?, estimated_pomodoros? })` | 向待办清单新增任务 |
| `notes:read` | `notes.list()` / `notes.get(path)` | 读取 Markdown 笔记元信息列表与单篇正文 |
| `notes:write` | `notes.create({ folder?, title, tags?, content })` | 新建 Markdown 笔记 |
| `pomodoro:read` | `pomodoro.getStats()` / `pomodoro.getLiveState()` | 读取专注统计与实时计时器状态 |
| `checkin:read` | `checkin.getSummary()` | 读取签到连续天数与活跃统计 |
| `navigate` | `navigate(moduleId)` | 跳转到工作台其他内置或已启用插件模块 |
| `openExternal` | `openExternal(url)` | 经宿主安全校验与用户授权后打开外部链接（支持 `http/https` 及已授权自定义协议） |

## 4. 自动主题适配 CSS 变量

宿主会自动将以下 CSS 变量同步到插件的 `:root`（同时在深色模式下添加 `html.dark`）：

- 背景：`--bg-app`, `--bg-sidebar`, `--bg-card`, `--bg-elevated`, `--bg-hover`
- 边框：`--border-subtle`, `--border-strong`
- 文字：`--text-primary`, `--text-secondary`, `--text-muted`
- 强调色：`--accent`, `--accent-hover`, `--accent-soft`
- 语义色：`--success`, `--warning`, `--danger`

## 5. AI Agent 一键开发流程

推荐直接使用软件内置的 **插件中心 → AI Agent 插件工坊**：
1. 用自然语言写下你想要的功能，或点选预设模板。
2. 勾选需要联动的工作台权限。
3. 点击「一键复制提示词」粘贴给任意 AI Agent。
4. 将 AI 输出的 ` ```json ... ``` ` 插件包（或单文件 HTML）粘贴回软件底部的输入框，点击「解析并一键安装插件」。

## 6. 安全与离线原则

- 插件运行在 `sandbox="allow-scripts allow-forms allow-downloads"` 的隔离 `<iframe>` 中（不授予 `allow-same-origin` 与 `allow-modals`，宿主禁止弹窗外联）。
- 声明敏感读取权限（如 `todos:read`、`notes:read`、`pomodoro:read`、`checkin:read`）的插件默认启用更严格的零外联 CSP（`connect-src`/`img-src`/`media-src` 仅允许本地同源资源与 `data:`/`blob:`）。
- 建议保持 **100% 离线、零外部 CDN**，这样你的插件在无网络环境也能秒开稳定运行。
- 注意：由于 Chromium CSP 规范不允许主机名包含下划线，插件 `id` 建议使用连字符 `-` 而非 `_`。
- 卸载插件时，对应目录与 `plugin_kv` 中该插件的存储数据会被一并清理。
