# 参与 DeskSill 贡献

感谢你关注 **DeskSill**！无论是修复一个小 Bug、优化交互细节，还是开发一个实用插件，都非常欢迎你参与共建。

你可以从这里快速开始：

- 新手友好任务：[`good first issue`](https://github.com/mmmmiss/DeskSill/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
- 欢迎认领任务：[`help wanted`](https://github.com/mmmmiss/DeskSill/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22)

## 1. 本地开发环境

- **Node.js**：建议使用 `22.x`（与 CI 保持一致）
- 依赖均为纯 JS / WASM，无需配置 MSVC 或 Python 原生编译环境。

```bash
git clone https://github.com/mmmmiss/DeskSill.git
cd DeskSill
npm install
npm run dev
```

## 2. 目录结构速览

| 目录 | 说明 |
| :--- | :--- |
| `electron/` | 主进程、IPC 接口、SQLite 数据库、插件运行时与自动更新服务 |
| `src/` | 渲染进程（React 19 + TypeScript + Tailwind CSS + Zustand）与各业务模块 |
| `tests/` | Vitest 单元测试 |
| `resources/` | 内置壁纸、音频素材与图标资源 |
| `scripts/` | 开发启动、构建与素材校验脚本 |

## 3. 产品与工程规范

提交代码前，请先阅读 [DESIGN-STANDARDS.md](DESIGN-STANDARDS.md)：

- **简洁直观的界面**：不在标题下方、卡片内或弹窗底部堆砌解释性小字与括号补充说明；次级小字仅用于真实动态数据或错误提示。
- **统一组件体系**：表单、筛选、日期选择、弹窗与滑块统一使用 DeskSill 自定义组件与样式（避免混用原生 `<select>`、`<input type="date">`、原生 checkbox/range）。
- **守住本地优先与安全边界**：遵循插件沙箱权限隔离与本地隐私原则，不引入非必要的外部联网请求。

## 4. 提交流程与自检清单

1. **先认领再动手**：如果想解决某个现有 Issue，请在评论区留言说明，避免重复劳动。
2. **保持 PR 聚焦**：每个 PR 尽量只解决一个问题，便于快速 Review 与合并。
3. **提交前运行本地检查**（与 GitHub Actions CI 一致）：

```bash
npm run typecheck
npm test
npm run build
```

4. **UI 改动核对**：涉及界面或样式修改时，请同时检查明暗主题效果，并在 PR 中附上截图。
5. **Commit 风格**：推荐使用 Conventional Commits 前缀，如 `feat:`、`fix:`、`docs:`、`refactor:`、`test:`。
6. **关联 Issue**：在 PR 描述中使用 `Fixes #<编号>` 自动关联对应 Issue。

## 5. 插件开发与贡献

如果你制作了面向 DeskSill 的实用插件，欢迎查阅 [PLUGIN-DEVELOPMENT.md](PLUGIN-DEVELOPMENT.md)，并提交到官方插件仓库 [DeskSill-Plugins](https://github.com/mmmmiss/DeskSill-Plugins)。

## 6. 安全问题反馈

请**不要**在公开 Issue 中直接披露安全漏洞（如插件沙箱逃逸、更新完整性校验绕过、路径遍历等），请通过维护者联系方式私下反馈，以便在修复发版前保护用户安全。
