# Code Signing Policy / 代码签名政策

Last updated: 2026-12-27

## English Policy

### Overview & Attribution
This project is an open-source, free-to-use desktop application licensed under the [MIT License](LICENSE).

To verify artifact integrity and help protect users against tampering, DeskSill intends to adopt free open-source Windows code signing:

> **Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).**

*Current status (2026-12-27): Application for SignPath Foundation open-source code signing is being submitted; once approved, automated signing will be integrated directly into GitHub Actions for all future tagged releases. Until then, releases are unsigned and accompanied by `SHA256SUMS.txt` checksums.*

### What Gets Signed
Code signing is strictly limited to official DeskSill Windows release artifacts built from tagged commits of the public repository [`https://github.com/mmmmiss/DeskSill`](https://github.com/mmmmiss/DeskSill):
- `DeskSill-<version>-Setup.exe` (Windows NSIS installer)
- `DeskSill-<version>-portable.exe` (Windows portable executable)
- `DeskSill-<version>-win-x64.zip` (`DeskSill.exe` executable inside official archive, when applicable)

**Exclusions:** Third-party libraries, unrelated upstream binaries, user-installed plugins, or forks/local builds produced outside the official repository are **not** signed under this policy.

### Build Provenance & Reproducibility
1. All official release binaries are built automatically from tagged commits via public CI/CD pipelines (**GitHub Actions** — [`.github/workflows/release.yml`](.github/workflows/release.yml)), never manually compiled on a developer's personal workstation.
2. Once SignPath Foundation approval is active, unsigned CI artifacts will be submitted directly from GitHub Actions to SignPath's HSM signing service before publication to GitHub Releases.
3. Every release publishes a `SHA256SUMS.txt` file containing SHA-256 digests for all distributed assets.

### Team Roles & Security
- **Committers & Reviewers:** Wenjian Mo (`@mmmmiss`) — reviews all pull requests, commits, and dependency updates prior to release tagging.
- **SignPath Approvers:** Wenjian Mo (`@mmmmiss`) — manually reviews and approves signing requests for tagged releases.
- **Account Security:** Multi-factor authentication (MFA) is strictly enforced on all GitHub and SignPath maintainer accounts.

### Privacy & User Data
DeskSill collects zero telemetry and stores all user data locally. See [PRIVACY.md](PRIVACY.md) for full details.

---

## 中文说明

本项目基于 [MIT 协议](LICENSE) 开源且完全免费。为提升下载与运行安全性、防止安装包被篡改：

- 本项目正在申请 **SignPath Foundation** 免费开源代码签名（Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/)）。
- **签名范围**：仅限从本仓库官方 Git Tag 通过 GitHub Actions 公开构建的 Windows 发行产物；不包含第三方插件、上游独立工具或非官方分支构建。
- **构建可追溯**：所有正式安装包均通过 [`.github/workflows/release.yml`](.github/workflows/release.yml) 公开自动构建，并随 Release 提供 `SHA256SUMS.txt` 校验文件。
- **隐私声明**：DeskSill 不收集任何遥测或用户数据，详见 [PRIVACY.md](PRIVACY.md)。
