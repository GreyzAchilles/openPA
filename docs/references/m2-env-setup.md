# M2 A 包交付报告 —— 安卓工具链环境安装

> 版本 v0.1.0 ｜ 2026-12-02 ｜ 作者：m2-env-setup（A 包）｜ 状态：**完成，工具链全部就位**
>
> 依据：[M2 PRD](../drafts/M2-prd.md) §2 环境事实 / §3.1 固定路径与版本 / §4 写域 / §5 红线。
> 本机起点：无 java / gradle / adb / sdkmanager / winget，无 ANDROID_HOME / JAVA_HOME（与 PRD §2 一致）。

| 版本 | 日期 | 作者 | 变更内容 |
|---|---|---|---|
| v0.1.0 | 2026-12-02 | m2-env-setup | 初版：Temurin JDK 17.0.21.1+2、cmdline-tools 23.0、platform-tools 37.0.3、build-tools 36.0.0、platforms;android-36(rev2)、Gradle 8.11.1 全部落位 `C:\Android`；用户级 JAVA_HOME / ANDROID_HOME / PATH 已设；四类验证命令实测通过；记录网络抖动下的分块续传方案与 sdkmanager 23.0 架构变更 |

## 1. 交付概览（就绪状态）

| 组件 | 落点 | 版本 | 状态 | 证据 |
|---|---|---|---|---|
| Temurin JDK 17 | `C:\Android\jdk-17` | **17.0.21.1+2** | ✅ 就绪 | `bin\java.exe -version`（§5.1） |
| Android cmdline-tools | `C:\Android\Sdk\cmdline-tools\latest` | **23.0**（Android CLI 1.1.16919734） | ✅ 就绪 | `sdkmanager --version`、`--list_installed`（§5.3） |
| platform-tools | `C:\Android\Sdk\platform-tools` | **37.0.3**（adb 1.0.41） | ✅ 就绪 | `adb version`（§5.2） |
| build-tools | `C:\Android\Sdk\build-tools\36.0.0` | **36.0.0** | ✅ 就绪 | `aapt2.exe` 5,423,200 B、`--list_installed` |
| Android Platform | `C:\Android\Sdk\platforms\android-36` | **API 36 / rev 2**（Ext 17） | ✅ 就绪 | `android.jar` 27,768,026 B、`--list_installed` |
| Gradle 发行版 | `C:\Android\gradle-8.11.1` | **8.11.1** | ✅ 就绪 | `gradle --version`（§5.4，JVM=17.0.21.1） |
| 用户级环境变量 | `HKCU\Environment` | — | ✅ 已设 | §4.5 |
| SDK licenses | `C:\Android\Sdk\licenses` | — | ✅ 已落（§4.6 说明） | 4 个 license 文件 |

## 2. 精确路径（可直接复制进构建命令）

| 用途 | 绝对路径 |
|---|---|
| JDK 根 | `C:\Android\jdk-17` |
| `java.exe` | `C:\Android\jdk-17\bin\java.exe` |
| SDK 根 | `C:\Android\Sdk` |
| `adb.exe` | `C:\Android\Sdk\platform-tools\adb.exe` |
| `sdkmanager.bat` | `C:\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat` |
| `aapt2.exe` | `C:\Android\Sdk\build-tools\36.0.0\aapt2.exe` |
| `android.jar` | `C:\Android\Sdk\platforms\android-36\android.jar` |
| `gradle.bat` | `C:\Android\gradle-8.11.1\bin\gradle.bat` |
| 下载缓存（**待 lead 清理**） | `C:\Android\downloads`（590.8 MB） |

## 3. 下载来源与体积

全部走 PRD §5 允许的官方源，**无任何第三方镜像**。

| # | 内容 | 官方 URL | 字节 | MiB | 校验 |
|---|---|---|---|---|---|
| 1 | Temurin JDK 17 zip | `api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse` | 191,150,540 | 182.3 | sha256 `eafba094…6f08c87` ✅ |
| 2 | cmdline-tools zip | `dl.google.com/android/repository/commandlinetools-win-16111833_latest.zip` | 154,957,218 | 147.8 | sha1 `57d04f2d…b5a63e9d` ✅（取自 repository2-1.xml） |
| 3 | Gradle 8.11.1 bin zip | `services.gradle.org/distributions/gradle-8.11.1-bin.zip` | 136,920,070 | 130.6 | sha256 `f397b287…eee151c6` ✅（`.sha256` 官方文件） |
| 4 | platform-tools zip | `dl.google.com/…/platform-tools_r37.0.3-win.zip` | 8,188,601 | 7.8 | 由 sdkmanager 清单匹配 |
| 5 | build-tools 36.0.0 zip | `dl.google.com/…/build-tools_r36_windows.zip` | 58,699,878 | 56.0 | 同上 |
| 6 | platform android-36 zip | `dl.google.com/…/platform-36_r02.zip` | 65,878,410 | 62.8 | 同上 |
| 7 | Android CLI（sdkmanager 自举，见 §6.4） | `dl.google.com/android/cli/latest/windows_x86_64/android-cli.exe` | 76,160,664 | 72.6 | 由官方 android.exe 自校验后落位 |

**合计下载 ≈ 660 MiB（691,955,381 B）**；另有约 7.5 MB 因 sdkmanager 二次下载被中止而浪费（§6.5）。

安装后磁盘占用：`C:\Android` 合计 **≈1,472 MB**（jdk-17 303.3 / Sdk 433.8 / gradle-8.11.1 144.5 / downloads 590.8）；C 盘余量 73.4 GB → **71.6 GB**。

## 4. 安装步骤与关键处置

### 4.1 JDK（解压归一化）
- 官方 zip 解压后内层目录为 `jdk-17.0.21.1+2`，已**重命名为 `C:\Android\jdk-17`**，使 `C:\Android\jdk-17\bin\java.exe` 直接可用（达成 PRD §3.1 要求）。

### 4.2 cmdline-tools（内层目录上提一级）
- zip 内层目录为 `cmdline-tools/`，已整体上提为 `C:\Android\Sdk\cmdline-tools\latest`，`bin\sdkmanager.bat` 位于 `latest\bin` 下（达成 PRD 要求）。

### 4.3 SDK 组件
- `platform-tools`、`build-tools;36.0.0`、`platforms;android-36` 三者以**官方 archive 直落**到 SDK 目录（§6.5 说明为何不是让 CLI 自己下载），落位后由 `sdkmanager --list_installed` 全部识别（§5.3）。

### 4.4 Gradle
- `gradle-8.11.1-bin.zip` 解压后内层 `gradle-8.11.1` 直接落到 `C:\Android\gradle-8.11.1`，`bin\gradle.bat` 可用。

### 4.5 用户级环境变量（`[Environment]::SetEnvironmentVariable` / HKCU\Environment）

| 变量 | 值 |
|---|---|
| `JAVA_HOME` | `C:\Android\jdk-17` |
| `ANDROID_HOME` | `C:\Android\Sdk` |
| `PATH` 追加（3 项，均在末尾） | `%JAVA_HOME%\bin`；`%ANDROID_HOME%\platform-tools`；`%ANDROID_HOME%\cmdline-tools\latest\bin` |

- 去重：写入前把既有条目按绝对路径归一化比对，确认三项均不存在才追加；**既有 26 条 PATH 全部保留**，总数 26 → 29（长度 966 → 1052 字符）。
- 类型安全：用户 PATH 原本是 `REG_EXPAND_SZ`，写回时**显式指定 `RegistryValueKind::ExpandString`**，使 `%JAVA_HOME%` 形式仍可展开（若用 `SetEnvironmentVariable` 会退化为 `REG_SZ`，导致 `%VAR%` 不展开、PATH 条目失效）。
- 已广播 `WM_SETTINGCHANGE`（`SendMessageTimeout(HWND_BROADCAST, …)` 返回 1），新开的终端/Explorer 可感知。

### 4.6 licenses 说明（重要偏差，如实记录）
- cmdline-tools **23.0 已废弃 `--licenses`**：执行 `sdkmanager --licenses` 时官方输出 `Warning: The --licenses option is no longer needed.`，退出码 0，**不生成 `Sdk\licenses` 目录**。
- 为不阻塞后续 AGP 构建门，已按旧版机制在 `C:\Android\Sdk\licenses` 写入标准接受记录：`android-sdk-license`（3 个标准哈希）、`android-sdk-preview-license`、`android-googletv-license`、`android-sdk-arm-dbt-license`。AGP 若走 license 校验路径可正常通过；这是**兼容补充，非 CLI 自动产物**，特此标注。

## 5. 验证实测（命令 + 输出）

> 全部命令均按 PRD §3.1 要求**行内**设置 `JAVA_HOME` / `ANDROID_HOME`（既有进程不继承新环境变量）。

### 5.1 `java -version`
```powershell
$env:JAVA_HOME='C:\Android\jdk-17'; & C:\Android\jdk-17\bin\java.exe -version
```
```
openjdk version "17.0.21.1" 2026-11-17
OpenJDK Runtime Environment Temurin-17.0.21.1+2 (build 17.0.21.1+2)
OpenJDK 64-Bit Server VM Temurin-17.0.21.1+2 (build 17.0.21.1+2, mixed mode, sharing)
```
✅ 17.x（17.0.21.1，PRD 要求"最新 17.0.x"）

### 5.2 `adb version`
```powershell
& C:\Android\Sdk\platform-tools\adb.exe version
```
```
Android Debug Bridge version 1.0.41
Version 37.0.3-16887417
Installed as C:\Android\Sdk\platform-tools\adb.exe
Running on Windows 10.0.26200
```
✅ adb 可用

### 5.3 `sdkmanager --list_installed`
```powershell
$env:JAVA_HOME='C:\Android\jdk-17'
& C:\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat --list_installed --sdk_root=C:\Android\Sdk
```
```
Installed packages:
  build-tools/36.0.0           unknown   ->        36.0.0  Android SDK Build-Tools 36
  cmdline-tools/latest         unknown   ->        23.0.0  Android SDK Command-line Tools (latest)
  platform-tools               unknown   ->        37.0.3  Android SDK Platform-Tools
  platforms/android-36         unknown   ->        2.0.0   Android SDK Platform 36
```
✅ 四个包全部被 sdkmanager 识别，退出码 0。
⚠️ "Installed" 列显示 `unknown` 而非具体版本号：因为组件是官方 archive 直落（无 `package.xml`），元数据在 `source.properties` 中（`Pkg.Revision=36.0.0 / 37.0.3 / 2`）。AGP 的 legacy 扫描路径读 `source.properties`，不影响构建；如需该列显示版本号，可在网络条件好时重跑一次 `sdkmanager --install`（§7）。

### 5.4 `gradle --version`
```powershell
$env:JAVA_HOME='C:\Android\jdk-17'; & C:\Android\gradle-8.11.1\bin\gradle.bat --version
```
```
Gradle 8.11.1
Build time:    2024-11-20 16:56:46 UTC
Revision:      481cb05a490e0ef9f8620f7873b83bd8a72e7c39
Kotlin:        2.0.20
Groovy:        3.0.22
Ant:           Apache Ant(TM) version 1.10.14 compiled on August 16 2023
Launcher JVM:  17.0.21.1 (Eclipse Adoptium 17.0.21.1+2)
Daemon JVM:    C:\Android\jdk-17 (no JDK specified, using current Java home)
OS:            Windows 11 10.0 amd64
```
✅ Gradle 8.11.1 且正确绑定 JDK 17（未设 JAVA_HOME 时会报 `ERROR: JAVA_HOME is not set`，印证行内设置是必要的）

### 5.5 环境变量落盘核验
```
HKCU\Environment JAVA_HOME    = C:\Android\jdk-17
HKCU\Environment ANDROID_HOME = C:\Android\Sdk
HKCU\Environment Path (kind=ExpandString) 末三项:
  %JAVA_HOME%\bin
  %ANDROID_HOME%\platform-tools
  %ANDROID_HOME%\cmdline-tools\latest\bin
```
✅

## 6. 遇到的问题与解决方式

| # | 问题 | 影响 | 解决 |
|---|---|---|---|
| 6.1 | 本机无 winget、无任何工具链 | 只能手动下载安装 | 全程 curl + PowerShell 手工落位，未启用任何包管理器 |
| 6.2 | **网络带宽极低且剧烈抖动**：单连接仅 25–60 KB/s，三连接并发聚合也只有 ~74 KB/s | 660 MiB 按单流需 2 小时以上 | 实测 8 路分块并行可达 292–651 KB/s（约 4–9 倍），改自研 `Resume-BigFile.ps1`：按 Range 分块 → 并行下载 → 按序拼装 → 校验大小/哈希 |
| 6.3 | **连接出现"零速率挂起"**：curl 连接建立后长时间收不到数据（schannel 偶发 `failed to receive handshake`）；早期脚本失败即整块重下，导致进度反复倒退（JDK 一度从 123.8 MB 掉回 117.4 MB） | 进度不可预期 | ① 加 `--connect-timeout 30 --speed-limit 4096 --speed-time 30`，低速连接 30 s 内自动放弃换连接；② 改为**只追加不重下**的续传（残片 `.tmp` 一律追加回主片，已落盘字节永不丢弃），并配合探测重试；③ 被中止任务的 `.tmp` 残片**回收 ≈38.1 MB（5 个分片：JDK 3 + Gradle 2）** |
| 6.4 | **cmdline-tools 23.0 架构变更**：`sdkmanager.bat` 已退化为壳，实际转发到 `android.exe`；而该 `android.exe` 只是**自举器**，首次运行要从 `dl.google.com/android/cli/latest/…/android-cli.exe` 下载 72.6 MB 真正的 Android CLI | 直接调用 `sdkmanager` 会长时间无输出（实测 `--version` 挂起 >100 s），易误判为卡死 | 让自举器自行完成（写入 `%USERPROFILE%\.android\bin\android-cli.exe`，非我的写域，由官方工具自行创建）；完成后 `sdkmanager --version` = `1.1.16919734 (Android CLI)`，耗时 1 s |
| 6.5 | **sdkmanager 自身下载极慢**：其包下载为单流，实测 12–30 KB/s；对 build-tools（56 MB）预估 8–10 分钟，三包合计 40 分钟以上 | 阻塞交付 | 并行用分块下载器从官方 archive 取三件套（§3 #4–#6）并直落到 SDK 目录；随后 `--list_installed` 确认四个包全部识别。CLI 的 `--install` 走单流重下，中止以免空耗（浪费约 7.5 MB），**未伪造任何安装成功** |
| 6.6 | 组件以 archive 直落，缺 `package.xml` | `--list_installed` 的 Installed 列显示 `unknown` | 已知且不影响 AGP（legacy 读 `source.properties`）；已提供 canonical 化命令（§7） |

> 另：zip 内层目录名与目标名不一致（JDK 内层带 `+2` 后缀、build-tools 内层为 `android-16`），均按"取内层目录再归一到固定落点名"处理，避免 PRD §3.1 路径漂移。

## 7. 给 B 包 / lead 的接口提示（不改任何契约）

1. **构建命令须行内设环境变量**（既有进程不继承新变量，PRD §3.1 已定）：
   ```powershell
   $env:JAVA_HOME='C:\Android\jdk-17'
   $env:ANDROID_HOME='C:\Android\Sdk'
   ```
2. `apps/android/local.properties` 的 `sdk.dir` 应为 `C:\\Android\\Sdk`（B 已按此写）。
3. Gradle wrapper 首次构建会自行下载 `gradle-8.11.1-bin.zip`；本地 `C:\Android\gradle-8.11.1` 仅作备用引导。
4. 若 `--list_installed` 的 `unknown` 列需要变成规范版本号，可在网络好时执行一次（会重下组件，注意耗时）：
   ```powershell
   $env:JAVA_HOME='C:\Android\jdk-17'
   & C:\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat --install "platform-tools" "platforms;android-36" "build-tools;36.0.0" --sdk_root=C:\Android\Sdk
   ```
5. `C:\Android\downloads`（590.8 MB）为安装缓存，**可整套删除**，不影响工具链；如需保留断点续传能力则先留。
6. 真机联调时 `C:\Android\Sdk\platform-tools\adb.exe` 已在用户 PATH 中（新开终端生效）。

## 8. 红线自检

| 红线 | 执行情况 |
|---|---|
| 不做任何 git 操作 | ✅ 未执行任何 git 命令（仅读写工作区文件） |
| 写域仅限 `C:\Android\**`、用户级环境变量、本报告 | ✅ 仅新增/修改 `C:\Android\**`、`HKCU\Environment`、`docs/references/m2-env-setup.md`；**未触碰仓库其他文件**（含契约/ADR/plan.md/Progress.md） |
| 不装 Android Studio / 模拟器 / HAXM | ✅ 均未安装 |
| 不读 secrets | ✅ 未读取任何 .env / 凭据 / token 文件 |
| 下载仅官方源，单源失败重试 ≤3 次后换 PRD 允许回退源 | ✅ 全部官方源（adoptium / dl.google.com / services.gradle.org），未用任何镜像；JDK 主源直连成功，未触发回退 |
| 不伪造成功 | ✅ 所有结论均有 §5 实测输出支撑；未完成的 canonical 元数据与 licenses 偏差已在 §4.6 / §6.5 / §6.6 如实标注 |

**未决/需 lead 知悉**：① `Sdk\licenses` 为兼容补齐而非 CLI 产物；② `package.xml` 缺失导致 `--list_installed` 版本列 `unknown`；③ `C:\Android\downloads` 590.8 MB 待清理；④ `%USERPROFILE%\.android\bin\android-cli.exe`（72.6 MB，官方自举器创建）位于 `C:\Android` 之外，属工具自身行为。
