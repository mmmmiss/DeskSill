# DeskSill Privacy Policy / 隐私声明

Last updated: 2026-12-28

## English Summary

**DeskSill is a 100% local-first, offline desktop application.**

- **No data collection or telemetry**: DeskSill does **not** collect, transmit, sell, or share any personal information, usage analytics, crash reports, notes, tasks, check-in records, or files.
- **No cloud account or backend servers**: DeskSill does not operate any cloud servers or require user registration/login.
- **Local storage only**: All workspace data (SQLite database, Markdown notes, mind maps, flowcharts, imported wallpapers/audio, and local plugins) is stored exclusively in the folder chosen by the user on their own computer.
- **Optional AI plugin generation**: The built-in AI Agent Plugin Studio only generates a prompt text locally for the user to manually copy and paste into an external AI tool of their own choosing. DeskSill itself never makes automatic outbound requests to any AI API.
- **Optional update check**: DeskSill optionally sends read-only requests to GitHub Releases (`api.github.com` / `latest.json`) to check for newer versions and download `SHA256`-verified packages when approved by the user. No personal data, usage metrics, or identifiers are ever sent, and automatic checking can be disabled anytime in Settings for strict 100% offline operation.
- **Local media & OS audio**: Custom media imports read only files selected by the user (or local Wallpaper Engine workshop paths when initiated by the user). The Windows Do-Not-Disturb feature adjusts local OS audio session mute states via Windows Core Audio / WASAPI and never records or transmits audio.
- **Third-party plugins**: Locally installed plugins run inside a sandboxed iframe with explicit permission checks enforced by the host runtime. Users are responsible for reviewing any third-party plugin code they choose to install.

If you have any privacy questions, please open an issue at [https://github.com/mmmmiss/DeskSill/issues](https://github.com/mmmmiss/DeskSill/issues).

---

## 中文说明

**DeskSill 是一款 100% 本地优先、完全离线的开源桌面软件。**

- **零数据采集与遥测**：DeskSill **不会**收集、上传、分析或分享任何个人信息、使用统计、崩溃日志、笔记、待办、签到记录或本地文件。
- **无账号系统与云端服务器**：无需注册登录，不存在任何开发者后端服务器。
- **纯本地存储**：所有工作区数据（SQLite 数据库、Markdown 笔记、思维导图、流程图、自定义导入的壁纸/音频、本地插件）均仅保存在你电脑上指定的本地目录中。
- **AI 插件工坊**：仅在本地生成一段提示词文本，由你自行决定是否复制给外部 AI 工具；软件本身不会自动向任何外部 AI 接口发起网络请求。
- **可选的在线更新检查**：DeskSill 仅在开启「自动检查更新」或你手动点击检查时，向 GitHub Releases（`api.github.com` / `latest.json`）发起只读请求以获取新版信息，并在你确认后下载经 `SHA256` 校验的安装包。全程不发送任何个人数据、统计信息或设备标识；可在「设置 → 软件更新」中随时关闭，保持严格 100% 纯离线。
- **本地媒体与系统勿扰**：自定义导入仅读取你主动选择的文件；Windows 勿扰模式仅通过系统原生 Core Audio / WASAPI 临时调整其他进程的静音状态，不会录音或上传任何音频数据。
- **第三方插件**：本地安装的插件运行在带权限校验的隔离沙箱中；如安装来源不明的第三方插件代码，请自行审查内容。

如有隐私相关疑问，欢迎前往 [GitHub Issues](https://github.com/mmmmiss/DeskSill/issues) 联系维护者。
