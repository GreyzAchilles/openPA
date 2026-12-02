# M2 PRD —— 安卓第一屏（echo 对话 + Bridge 往返）

> 版本 v0.1.2 ｜ 2026-12-02 ｜ 作者：lead（Alice）｜ 状态：执行中（B/C/D 完成，验证门进行中）
>
> 依据：[plan.md](../../plan.md) M2（12-05 – 12-09，可提前并行）与 [Progress.md](../../Progress.md) 任务 6；接口边界以冻结契约 [M1-interface-contracts.md](M1-interface-contracts.md) v0.2.2 为准，**本 PRD 不改任何契约形状**。执行模型：tokendance-v4.1-flash-1017 子 agent × 4，写域互斥，lead 验证门收尾。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | lead | 初版：M2 范围、四个工作包（A 环境 / B Kotlin 壳 / C WebView 集成与第一屏 / D B2 修复）、集成约定、验证门与红线 |
| v0.1.1 | 2026-12-02 | lead | 更正 §3.2 copyWebviewBundle 源路径：Gradle rootProject 为 apps/android，仓库根 dist 须写 `../../dist/`（B 包按原文实现会误报缺失，已责成 B 修复） |
| v0.1.2 | 2026-12-02 | lead | 构建门网络裁定：Maven Central 大文件 TLS 握手被断（kotlin-gradle-plugin jar），§5 红线 5 补充阿里云 Maven 镜像回退（M1 npmmirror 先例）；settings.gradle.kts 由 lead 落镜像源顺序，官方源留链尾兜底 |

## 1. 目标与验收

**目标**：真机上看到 openPA 第一屏——WebView 承载 TS 内核，echo 引擎对话可用，TS↔Kotlin Bridge 消息往返可演示。安卓工具链风险一次性解决（plan.md 已知风险 3）。

**验收标准**（对齐 plan.md M2）：

1. 工具链就位：JDK 17 / adb / sdkmanager 可用，SDK licenses 已接受。
2. `gradlew :app:assembleDebug` 产出 APK；`:app:testDebugUnitTest` 全绿（Bridge 协议分发 JVM 单测 ≥8 用例）。
3. TS 侧五门全绿：typecheck / test（187 + 新增）/ build / bundle:webview / CLI 冒烟（lead 复跑）。
4. **真机**（灰子接 USB 调试手机，lead 协助）：安装 APK → 第一屏聊天界面 → 发消息得到 echo 回复 → 「Bridge 自检」按钮展示 Kotlin 返回的真实能力描述符 → 全程无崩溃。
5. 文档落盘：本 PRD + 四份工作包报告（docs/references/）+ Progress.md 回写（lead）。

**明确不做（Out of scope）**：net.* / auth.* 真实实现（M3）；device.requestPermission / device.invoke 真实实现（M4）；模拟器与 Android Studio 安装（真机优先，省 4GB+ 下载与虚拟化配置）；完整调试页（M5，本期仅最小事件日志开关）；流式输出；任何真实模型 / embedding 请求（Q7/Q10 仍挂起）。

## 2. 本机环境事实（lead 已实测，2026-12-02 16:20）

- 无任何安卓工具链：java / gradle / adb / sdkmanager / winget 均缺失，无 ANDROID_HOME / JAVA_HOME。
- 磁盘：C: 余 73.4GB，D: 余 20.4GB → **工具链装 C:\Android**（项目留在 D:）。
- 网络探测全部 200：dl.google.com（SDK + Google Maven）、services.gradle.org（Gradle 发行版）、repo.maven.apache.org（Maven Central）、api.adoptium.net（Temurin JDK）、raw.githubusercontent.com（gradle-wrapper.jar）。
- Node v24.14.1 / pnpm 11.5.2 系统 PATH；仓库依赖已装（npmmirror）；`pnpm bundle:webview` 产物 `dist/openpa-webview.js`（仓库根 dist/，已 gitignore）。

## 3. 固定集成约定（lead 已定，子 agent 不得另行决策）

### 3.1 工具链路径与版本（A 包落定，B 包按此编码）

| 项 | 固定值 |
|---|---|
| JDK | Temurin 17（最新 17.0.x），解压归一化到 `C:\Android\jdk-17`（`bin\java.exe` 直接可用） |
| Android SDK | `C:\Android\Sdk`；cmdline-tools 装到 `Sdk\cmdline-tools\latest`；组件：platform-tools、platforms;android-36、build-tools;36.0.0 |
| Gradle 发行版 | 8.11.1，解压到 `C:\Android\gradle-8.11.1`（备用引导；工程日常走 wrapper） |
| 工程版本 | AGP 8.10.1 / Kotlin 2.1.21 / Gradle wrapper 8.11.1 / compileSdk 36 / targetSdk 36 / minSdk 26 |
| 关键依赖 | `androidx.webkit:webkit:1.12.1`（WebViewAssetLoader）；单测 `org.json:json:20240303`（JVM 真实 JSON）；**不引 OkHttp / EncryptedSharedPreferences（M3 再加）** |
| 环境变量 | A 设用户级 JAVA_HOME / ANDROID_HOME 并追加用户 PATH；**B 的 gradle 命令仍须行内显式设 `$env:JAVA_HOME` / `$env:ANDROID_HOME`**（既有进程不继承新环境变量），SDK 路径另写 `apps/android/local.properties`（gitignore） |

### 3.2 Assets 布局与加载（B / C 交界，双方按此对齐）

```
apps/android/app/src/main/assets/
├── openpa-webview.js      ← B 的 Gradle task 从仓库根 dist/ 复制（生成物，gitignore）
└── www/                   ← C 的写域
    ├── index.html
    ├── app.js
    └── style.css
```

- **必须用 WebViewAssetLoader**（androidx.webkit）以 `https://appassets.androidplatform.net/assets/…` 提供 assets，**不用 file:// 直载**（file:// 源下 IndexedDB 不可靠，M3 持久化依赖它）。MainActivity `shouldInterceptRequest` 接 assetLoader；WebView 开 `javaScriptEnabled` + `domStorageEnabled`。
- 入口 URL：`https://appassets.androidplatform.net/assets/www/index.html`；index.html 以 `<script src="../openpa-webview.js"></script>` 引 bundle（同域 assets 根）。
- Gradle：`:app` 加 `copyWebviewBundle` task（Copy，from `rootProject.file("../../dist/openpa-webview.js")` into assets 根；**Gradle rootProject 是 apps/android，仓库根须上两级**，v0.1.0 原文误写 `dist/` 相对路径，v0.1.1 更正），`preBuild.dependsOn copyWebviewBundle`；dist 缺失时 fail 并提示「先在仓库根跑 `pnpm bundle:webview`」。

### 3.3 Bridge 传输细节（契约 §6 的实现口径）

- TS→Kotlin：`window.OpenPABridge.postMessage(json)`，`@JavascriptInterface`（名固定 `OpenPABridge`）。
- Kotlin→TS：`evaluateJavascript("window.__openpaOnBridgeMessage(" + JSONObject.quote(responseJson) + ")", null)`，**必须 JSONObject.quote 包成 JS 字符串字面量**——TS 侧 `handleMessage(json: string)` 收字符串再 JSON.parse；直接拼裸 JSON 对象是错的。evaluateJavascript 必须切回 UI 线程。
- 消息形状 / method 表 / 超时以契约 §6 为准（超时由 TS 侧 BridgeClient 持有，Kotlin 不需自设超时）。
- **M2 Kotlin 方法覆盖**：

| method | M2 行为 |
|---|---|
| `device.listCapabilities` | 真实返回 calendar.read / alarm.create 两个 CapabilityDescriptor（形状照契约 §5）；permissionState 按真实状态计算（READ_CALENDAR 用 checkSelfPermission；SET_ALARM 普通权限恒 granted） |
| `auth.status` | 返回 `null`（M2 无凭据存储，诚实空态） |
| 其余全部（net.* / auth.* / device.requestPermission / device.invoke） | `res ok:false`，error `{ code:'native_error', message:'<method> 尚未实现（M3/M4）', retryable:false }` |
| 畸形消息（非 JSON / v≠1 / 未知 kind） | 可解析出 id 则回结构化错误，否则忽略 + Log.w，**绝不崩溃** |

- Kotlin 侧协议分发抽成纯类（如 `BridgeDispatcher`，注入 `(String)->Unit` 响应回调），与 WebView 胶水分离，JVM 单测直测分发逻辑。

### 3.4 WebView entry echo 分支（C 包，胶水层改动，非契约变更）

`packages/adapters/src/webview/entry.ts` 的 `bootstrapOpenPA`：

- `binding.engineId === 'echo'` → `model = new EchoEngine()`（`@openpa/core` 已导出，自带 FakeEmbedder），**不要求 modelId**；其余装配（IndexedDbStorage / SystemClock / InMemoryVectorIndex / BridgeDeviceCapability）不变。
- `engineId === 'tokendance'` → 现行为不变（BridgeModel + modelId 必填校验）。
- 未知 engineId → 抛明确 Error。Bridge 未注入仍返回 null。
- 第一屏 UI 调 `bootstrapOpenPA({ persona: <小帕>, binding: { engineId: 'echo' } })`。

### 3.5 第一屏 UI（C 包）

- 原生 JS，无框架；移动端 viewport；聊天列表（用户/助手气泡）+ 输入框 + 发送。
- 发送 → `window.openpa.kernel.run(text)` 渲染回复；`notice` / `error` 事件渲染为系统提示行。
- 「Bridge 自检」按钮 → `window.openpa.bridge.call('device.listCapabilities')` 渲染描述符 JSON（**这就是 Bridge 往返的可见证据**）。
- 最小事件日志开关（订阅 `window.openpa.events`，默认关；完整调试页 M5）。
- 观察纪律：**只用 kernel.run / events.subscribe / bridge.call 公开面，禁止反读内核内部结构**（决策：观察界面必须经事件流）。
- bootstrap 返回 null（Bridge 未注入，如桌面浏览器打开）→ 页面显示明确降级提示，不白屏。
- persona 用契约 §7 小帕示例内联 app.js（capabilities 白名单保留原样；echo 引擎不发起工具调用，无副作用）。

## 4. 工作包与写域（互斥，越界即报告 lead 不得动手）

| 包 | 子 agent | 写域（仅限以下路径） | 交付物 |
|---|---|---|---|
| **A 环境** | m2-env-setup | `C:\Android\**`、用户级环境变量、`docs/references/m2-env-setup.md` | JDK17 + SDK（licenses 已接受）+ Gradle 8.11.1 就位；`java -version` / `adb version` / `sdkmanager --list_installed` 实测输出；报告含精确路径与版本 |
| **B Kotlin 壳** | m2-kotlin-shell | `apps/android/**`（**除** `app/src/main/assets/www/**`）、仓库根 `.gitignore`（追加安卓忽略项）、`docs/references/m2-kotlin-shell.md` | 完整 Gradle 工程（wrapper jar 从 raw.githubusercontent.com 下载，URL 见 §2）+ MainActivity/WebViewAssetLoader/BridgeDispatcher + JVM 单测 ≥8 用例 + copyWebviewBundle task + local.properties + README 更新 |
| **C WebView 集成与第一屏** | m2-webview-ui | `apps/android/app/src/main/assets/www/**`、`packages/adapters/src/webview/entry.ts`、`tests/contract/webviewEntry.test.ts`（新文件）、`docs/references/m2-webview-ui.md` | echo 分支 + 单测；第一屏三件套；`pnpm typecheck` / `vitest run` / `bundle:webview` 自检全绿 |
| **D B2 修复** | m2-b2-bridge-guard | `packages/adapters/src/webview/BridgeClient.ts`、`tests/contract/bridge.test.ts`、`docs/references/m2-b2-bridge-guard.md` | handleMessage 校验 v=1 / kind / res 形状（ok:false 必有 error.code/message），畸形静默忽略不抛；新增 ≥6 用例；既有 17 用例不回退 |

**依赖关系**：A / B / C / D 四包立即并行。B 的 gradle 构建依赖 A 完成——B 先写码与单测，收尾时若 `C:\Android\jdk-17` 未就位则**不等待不自行装环境**，报告「代码完成、构建待环境」，gradle 门由 lead 在 A 完成后补跑。C/D 的 vitest 自检若遇**自身写域外**的编译错误（并行编辑窗口），报告 lead，不得越界修。

**B 的 .gitignore 追加项**：`apps/android/.gradle/`、`apps/android/**/build/`、`apps/android/local.properties`、`apps/android/app/src/main/assets/openpa-webview.js`、`apps/android/.kotlin/`。

## 5. 红线（全体子 agent）

1. **不做任何 git commit / push / tag**（E2 节奏：里程碑经灰子确认后由 lead 执行）。
2. **不改冻结契约 / ADR / plan.md / Progress.md**；发现契约缺口或疑似 bug（自身写域外）只报告 lead。
3. **不发任何真实模型 / embedding / 凭据请求**（Q7/Q10 挂起，灰子自行实测）；不读 secrets（.env / .credentials / token 等）。
4. 不装 Android Studio / 模拟器 / HAXM；工具链只写 `C:\Android`，不污染系统目录。
5. 下载只走 §2 已探测可达的官方源；失败重试 ≤3 次后报告，不换未知镜像。**v0.1.2 补充（lead 构建门裁定）**：Maven Central 大文件 TLS 握手被断时，允许阿里云 Maven 镜像（maven.aliyun.com/repository/{public,gradle-plugin,google}）作回退源——M1 npmmirror 先例，镜像只改下载路由不改依赖坐标；已探测 200 并落 settings.gradle.kts。
6. 写域互斥（§4）；报告文档各写各的，版本号 v0.1.0 起，含变更历史表（仓库文档规范）。

## 6. 验证门（lead 收尾，四包报告后）

1. `pnpm typecheck` → `pnpm test`（187 + C/D 新增全绿）→ `pnpm build` → `pnpm bundle:webview` → CLI 管道冒烟。
2. `apps/android`：行内设 JAVA_HOME/ANDROID_HOME → `gradlew :app:testDebugUnitTest` → `:app:assembleDebug`（APK 产出）。
3. 真机验收（需灰子手机 + USB 调试）：`adb install -r app-debug.apk` → 第一屏 / echo 对话 / Bridge 自检 / 杀进程重启无崩溃。
4. Progress.md 回写 + 文档 commit + push（**经灰子确认后**，E2）。

## 7. 风险与预案

- **真机不可得**：APK 构建 + 单测 + WebView 层 Node 侧验证先行交付；真机步骤等灰子设备（不阻塞其余验收项）。模拟器为后备（需另批下载与虚拟化配置）。
- **JDK/SDK 下载慢或断**：A 包断点续传重试 ≤3；adoptium API 失败回退 github releases Temurin 17 zip（github 已证可达）。
- **AGP/Kotlin/Gradle 版本兼容**：§3.1 组合为已知兼容矩阵；B 不得自行升版本，遇阻报告 lead。
- **IndexedDB 在 assets 域可用性**：WebViewAssetLoader 的 https 本地域为标准方案；C 的 UI 自检含 storage 就绪探测，真机若失败报告 lead（M3 前置风险）。
