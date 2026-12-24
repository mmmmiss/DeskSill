# DeskSill

> **100% 本地离线、真正模块化可插拔、支持 AI Agent 60 秒生成新插件、自带 4K 沉浸自习室的个人桌面工作台。**

[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-blue.svg)]()
[![Version](https://img.shields.io/badge/Version-1.1.0-emerald.svg)]()

---

## 为什么选择 DeskSill？

市面上的个人效率软件要么臃肿强绑定、要么把好功能锁进付费订阅、要么把数据关在云端黑盒。DeskSill 用 **三个核心差异化** 重新定义本地效率工具：

1. **所有功能皆可插拔（Modular & Pluggable）**
   - 签到打卡、番茄钟、待办完成度、知识笔记、思维导图、流程图 **6 大内置模块全部可自由开关、调整侧边栏顺序**。
   - 不用的功能一键隐藏，侧边栏、首页 KPI 卡片与 `Ctrl+K` 全局搜索自动精简；本地数据永久保留。
2. **AI Agent 插件工坊（零编译扩展新功能）**
   - 想要软件里没有的功能（英语生词听写本、考试倒数日、每日三问复盘、论文阅读进度）？
   - 打开软件内置的 **插件中心 → AI Agent 插件工坊**，写一句话需求并勾选权限 → **一键复制专属提示词** 发给你的 AI（Claude / ChatGPT / Cursor / Antigravity / DeepSeek）→ 把 AI 输出的 JSON 或 HTML **直接粘贴回软件即可立刻使用**，无需安装 Node、无需重新打包 `.exe`！
   - 随软件附带 2 个官方示例插件：**🃏 艾宾浩斯闪卡** & **💧 微习惯与喝水**（支持与待办模块跨插件联动）。
3. **4K 沉浸专注自习室（Focus Sanctuary）**
   - 开始专注时自动进入无边框全屏沉浸空间，内置 **6 款原创 4K 静谧书房壁纸**（雪山书房、京都樱庭、雨山暖灯、晨雾林屋、晴夏海窗、星夜阁楼，配实时氛围微粒）、**4 款真 4K 写实自然无缝动态壁纸**（蓝天碧海、樱花富士、晴空草坡、金秋静湖）与 **6 款真实自然环境循环录音**（海浪拍岸、窗外细雨、山涧清泉、林间微风、篝火噼啪、夏夜虫鸣）。
   - 支持 **鼠标悬停卡片实时预览视频**、**一键从本机 Wallpaper Engine 创意工坊导入动态壁纸**、导入任意本地 `.mp4`/`.webm`/`.gif`/图片及自定义 `.mp3`/`.wav`/`.ogg` 音频（支持视频自带原声）。
   - **滑动鼠标（含防误触保护）或按 `Esc` 立即平滑淡出消失**，专注计时在后台持续运行。

### AI Agent 一键生成插件实测效果

![AI Agent 生成插件实测](docs/assets/ai-agent-plugin-demo.png)

---

## 核心功能一览

- **日常执行**：每日签到打卡 + 年度热力图、番茄钟专注（倒计时/正计时/置顶悬浮小窗/全屏沉浸屏）、待办清单（子任务自动算完成百分比 + 多维统计图表）。
- **知识创作**：所见即所得 Markdown 笔记（TipTap v2 + KaTeX 公式 + 代码高亮 + `/` 快捷菜单 + `[[双向链接]]` + 本地图片粘贴）、思维导图画布（类 XMind 快捷键 + Markdown 互转 + PNG/SVG 导出）、流程图（`@xyflow/react` + 自动排版 + PNG/SVG 导出）。
- **颜值与体验**：浅色 / 深色 / 跟随系统 + **6 套精选主题强调色**（自动同步至所有第三方/AI 插件），`Ctrl+K` 全局秒搜与快捷命令面板，系统托盘后台常驻。
- **数据主权**：`sql.js` (WASM SQLite) 存结构化统计，笔记/导图/流程图/插件/壁纸全部以人类可读文件保存在本地工作区，支持一键导出 ZIP 全量备份。

---

## 本地数据目录结构

```text
DeskSill/                       # 便携版位于 exe 同级 WorkbenchData/（旧版 PersonalWorkbench/ 自动兼容）
├── .workbench/workbench.sqlite # 签到、待办、番茄钟、插件 KV 存储与检索索引
├── notes/                      # 标准 Markdown 知识笔记（可随时用 VS Code/Obsidian 打开）
├── mindmaps/                   # .mindmap.json 思维导图
├── flowcharts/                 # .flowchart.json 流程图
├── assets/                     # 笔记粘贴的本地图片资源
├── plugins/                    # 零编译本地扩展插件（每个插件一个独立子目录）
├── wallpapers/                 # 自定义专注模式视频/动图/壁纸
└── sounds/                     # 自定义环境白噪音/轻音乐音频
```

---

## 快速开发与构建

```bash
# 1. 安装依赖（纯 JS/WASM，无需 MSVC/Python 等原生编译环境）
npm install

# 2. 启动本地开发环境
npm run dev

# 3. 类型检查、测试与生产构建
npm run typecheck
npm test
npm run build

# 4. 打包 Windows 便携版 (.exe) 与安装版 (Setup.exe)
npm run dist

# 5. 打包 macOS 安装包 (.dmg + .zip，支持 Apple Silicon M 芯片与 Intel 芯片，需在 macOS 或 GitHub Actions 运行)
npm run dist:mac
```

> **macOS 首次打开提示**：开源免费版暂未购买 Apple 开发者年费签名证书。在 macOS 拖入「应用程序」后，若提示“无法验证开发者 / 已损坏”，在终端执行一次：
> ```bash
> xattr -cr /Applications/DeskSill.app
> ```
> 即可正常打开（或右键 App 选择「打开」）。
>
> **自动跨平台发布**：仓库已内置 `.github/workflows/release.yml`，推送 `v*` 标签或在 GitHub Actions 手动触发即可云端自动构建 Windows + macOS（Apple Silicon & Intel）双端 `.exe` / `.dmg` 安装包。

> 如在中国大陆网络环境下打包，可先设置镜像：
> ```powershell
> $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
> $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
> npm run dist
> ```

---

## 扩展插件开发

请参阅完整文档 [PLUGIN-DEVELOPMENT.md](PLUGIN-DEVELOPMENT.md)，或直接打开软件内的 **插件中心 → AI Agent 插件工坊**。

## 开源协议与素材授权

本项目基于 [MIT License](LICENSE) 开源，内置实景动态壁纸与自然环境录音来源及授权详见 [ASSETS-LICENSE.md](ASSETS-LICENSE.md)。欢迎 Star、Issue 与提交插件 PR！
