# M2 B 包交付报告 —— Kotlin 壳工程

> 版本 v0.1.1 ｜ 2026-12-02 ｜ 作者：m2-kotlin-shell（B 包）｜ 状态：代码完成；**构建门待环境**（A 包工具链尚未就位，由 lead 补跑）
>
> 依据：[M2 PRD](../drafts/M2-prd.md) §3.1 版本矩阵 / §3.2 assets 布局 / §3.3 Bridge 口径 / §4 写域 / §5 红线；冻结契约 [M1 接口契约](../drafts/M1-interface-contracts.md) v0.2.2 §5/§6（形状零偏离）。

| 版本 | 日期 | 作者 | 变更内容 |
|---|---|---|---|
| v0.1.0 | 2026-12-02 | m2-kotlin-shell | 初版：完整 Gradle 单模块工程、WebViewAssetLoader + Bridge 胶水、纯 Kotlin BridgeDispatcher、14 个 JVM 单测、copyWebviewBundle、.gitignore/README 更新；构建门因 A 包环境未就位标注待补跑 |
| v0.1.1 | 2026-12-02 | m2-kotlin-shell | 修复 lead 抽查发现的集成 bug：Gradle `rootProject` 是 `apps/android`，bundle 源路径由 `rootProject.file("dist/openpa-webview.js")` 改为 `rootProject.file("../../dist/openpa-webview.js")`（原写法会解析到 `apps/android/dist/` 并必然误报缺失）；README 与报告同步路径口径 |

## 1. 交付概览

- 在 `apps/android/` 从零建立单模块 Gradle 工程 `:app`，版本矩阵严格按 PRD §3.1：AGP 8.10.1 / Kotlin 2.1.21 / wrapper 8.11.1 / compileSdk 36 / targetSdk 36 / minSdk 26 / `com.openpa.app`。
- MainActivity 用 WebView + `WebViewAssetLoader` 提供 `https://appassets.androidplatform.net/assets/`，入口 `…/assets/www/index.html`，开 `javaScriptEnabled` + `domStorageEnabled`，未使用 `file://`。
- Bridge 分发抽成纯 Kotlin `BridgeDispatcher`（构造注入响应回调与 READ_CALENDAR 状态查询），与 WebView 胶水分离；响应经 `Handler` 切回 UI 线程并以 `JSONObject.quote` 包成 JS 字符串字面量。
- `device.listCapabilities` 返回两个真实 `CapabilityDescriptor`；`auth.status` 返回 `null`；其余 8 个方法统一 `native_error`；畸形消息不崩溃。
- `BridgeDispatcherTest` 共 **14 个 JVM 用例**（≥8 要求），`unitTests.isReturnDefaultValues=true` 处理 `android.util.Log` stub。
- `copyWebviewBundle`（Copy）在 `preBuild` 前把仓库根 `dist/openpa-webview.js` 同步到 assets 根（源码路径 `rootProject.file("../../dist/openpa-webview.js")`）；`dist` 缺失时给出「先跑 `pnpm bundle:webview`」的中文失败提示。
- 写域纪律：未创建/修改 `app/src/main/assets/www/**`（C 包已在并行写入）；未改契约/ADR/plan.md/Progress.md/packages/**；未执行任何 git 写操作；未发网络模型请求。

## 2. 文件清单

| 路径 | 说明 |
|---|---|
| `apps/android/settings.gradle.kts` | 单模块 `:app`；pluginManagement（google/mavenCentral/gradlePluginPortal）、依赖仓库 google/mavenCentral |
| `apps/android/build.gradle.kts` | 根插件声明（AGP 8.10.1 / Kotlin 2.1.21，`apply false`） |
| `apps/android/gradle.properties` | JVM 内存、UTF-8、parallel/caching、AndroidX |
| `apps/android/local.properties` | `sdk.dir=C\:\\Android\\Sdk`（已 gitignore，不入库） |
| `apps/android/gradlew` | Gradle wrapper 脚本（官方 v8.11.1 tag） |
| `apps/android/gradlew.bat` | Windows wrapper 脚本（官方 v8.11.1 tag） |
| `apps/android/gradle/wrapper/gradle-wrapper.jar` | wrapper jar（官方 v8.11.1 tag，43,583 bytes，zip 结构已校验） |
| `apps/android/gradle/wrapper/gradle-wrapper.properties` | `distributionUrl=https\://services.gradle.org/distributions/gradle-8.11.1-bin.zip` |
| `apps/android/app/build.gradle.kts` | android 配置、依赖、`verifyWebviewBundle` / `copyWebviewBundle` |
| `apps/android/app/proguard-rules.pro` | 占位（M2 不混淆） |
| `apps/android/app/src/main/AndroidManifest.xml` | READ_CALENDAR / SET_ALARM 权限、MainActivity（exported）、主题 |
| `apps/android/app/src/main/java/com/openpa/app/MainActivity.kt` | WebView、AssetLoader、JS 接口注入、UI 线程响应、权限状态 |
| `apps/android/app/src/main/java/com/openpa/app/bridge/BridgeDispatcher.kt` | 协议校验/分发与能力描述符（纯 Kotlin，可 JVM 单测） |
| `apps/android/app/src/main/res/values/strings.xml` | `app_name=openPA` |
| `apps/android/app/src/main/res/values/themes.xml` | 无 ActionBar 的平台 Material 主题 |
| `apps/android/app/src/test/java/com/openpa/app/bridge/BridgeDispatcherTest.kt` | 14 个 JVM 单测 |
| `apps/android/README.md` | 工程结构、构建步骤、方法覆盖表、assets 约定 |
| `.gitignore` | 追加 5 条安卓忽略项（见 §7） |
| `docs/references/m2-kotlin-shell.md` | 本报告 |
| `apps/android/app/src/main/assets/openpa-webview.js` | **生成物**，构建时由 copyWebviewBundle 复制，已 gitignore；当前尚未生成（构建待环境） |
| `apps/android/app/src/main/assets/www/**` | **C 包写域**，本包未创建/修改 |

注：wrapper 四件套均从 `https://raw.githubusercontent.com/gradle/gradle/v8.11.1/` 对应路径下载（gradlew 8,784 bytes / gradlew.bat 2,894 bytes / jar 43,583 bytes / properties 251 bytes，properties 已按 PRD 改写为 8.11.1-bin）。

## 3. 版本矩阵与依赖

| 项 | 落定值 | 核对 |
|---|---|---|
| AGP | 8.10.1 | 根 `build.gradle.kts` |
| Kotlin | 2.1.21 | 根 `build.gradle.kts` |
| Gradle wrapper | 8.11.1 | wrapper properties |
| compileSdk / targetSdk / minSdk | 36 / 36 / 26 | `app/build.gradle.kts` |
| applicationId / namespace | `com.openpa.app` | `app/build.gradle.kts` |
| buildToolsVersion | 36.0.0（显式，对齐 A 包安装组件，避免 AGP 另下默认版本） | `app/build.gradle.kts` |
| 运行时依赖 | `androidx.webkit:webkit:1.12.1` | 仅此一个 |
| 测试依赖 | `org.json:json:20240303` + `junit:junit:4.13.2` | 真实 JSON / JUnit4 |
| 明确未引 | OkHttp、EncryptedSharedPreferences、appcompat | 符合 PRD §3.1 / §4 |

## 4. Bridge 实现与方法覆盖

### 4.1 传输与线程

- TS → Kotlin：`window.OpenPABridge.postMessage(json: String)`，`@JavascriptInterface`，名固定 `OpenPABridge`（`MainActivity.BRIDGE_OBJECT_NAME`）。
- Kotlin → TS：`mainHandler.post { webView.evaluateJavascript("window.__openpaOnBridgeMessage(" + JSONObject.quote(responseJson) + ")", null) }`。响应 JSON 文本被 `JSONObject.quote` 包为 **JS 字符串字面量**，TS 侧 `BridgeClient.handleMessage(json: string)` 收字符串再 `JSON.parse`——已对照 C/D 包现行 `BridgeClient.ts`（`resolve(msg.result)` / `error.code`/`message` 校验）核验兼容。
- `BridgeDispatcher.postMessage` 在 JavaBridge 线程执行；`sendResponse` 由 MainActivity 切到主线程。分发器无 WebView/Activity 引用，单测可直接驱动。

### 4.2 方法覆盖（PRD §3.3）

| method | M2 行为 | 单测 |
|---|---|---|
| `device.listCapabilities` | `result: CapabilityDescriptor[]`，顺序固定 calendar.read、alarm.create；`calendar.read.permissionState` 由注入查询函数计算，alarm 恒 `granted` | 4 个用例 |
| `auth.status` | `{ok:true, result:null}`（无凭据存储的诚实空态） | 1 个用例 |
| `net.complete` / `net.embed` / `auth.setApiKey` / `auth.beginOAuth` / `auth.exchange` / `auth.revoke` / `device.requestPermission` / `device.invoke` | `{ok:false, error:{code:'native_error', message:'<method> 尚未实现（M3/M4）', retryable:false}}` | 1 个批量用例 + 未知方法用例 |
| 畸形消息 | 见 §4.4 | 6 个用例 |

### 4.3 两个能力描述符（契约 §5 形状）

`calendar.read`

```json
{
  "name": "calendar.read",
  "description": "读取用户安卓日历中的日程安排。可指定起始日期 date（YYYY-MM-DD，缺省今天）与天数 days（缺省 1），返回日程的标题、开始/结束时间与可选地点。使用前需要用户已授予日历读取权限；未授权时先请求权限，被拒绝则如实告知用户。",
  "parameters": {
    "type": "object",
    "properties": {
      "date": { "type": "string", "description": "起始日期，格式 YYYY-MM-DD；缺省为今天。" },
      "days": { "type": "number", "description": "从起始日期起读取的天数，缺省为 1。" }
    },
    "required": []
  },
  "permissions": ["android.permission.READ_CALENDAR"],
  "permissionState": "granted | denied | not_requested（由 MainActivity 查询）"
}
```

`alarm.create`

```json
{
  "name": "alarm.create",
  "description": "在用户安卓手机上创建一个系统闹钟。需要 hour（0–23）与 minute（0–59），可选 message 作为闹钟标签、date（YYYY-MM-DD）指定响铃日期；缺省日期时使用最近的该时刻。SET_ALARM 为普通权限，无需运行时弹窗。",
  "parameters": {
    "type": "object",
    "properties": {
      "hour": { "type": "number", "description": "闹钟小时，24 小时制，取值 0–23。" },
      "minute": { "type": "number", "description": "闹钟分钟，取值 0–59。" },
      "message": { "type": "string", "description": "闹钟标签或备注，可选。" },
      "date": { "type": "string", "description": "响铃日期，格式 YYYY-MM-DD；缺省为最近的该时刻。" }
    },
    "required": ["hour", "minute"]
  },
  "permissions": ["com.android.alarm.permission.SET_ALARM"],
  "permissionState": "granted"
}
```

权限状态口径：`READ_CALENDAR` 已授予 → `granted`；`shouldShowRequestPermissionRationale` 为 true → `denied`；否则 `not_requested`。M2 不发起权限请求（`device.requestPermission` 属 M4），因此真机首次安装的日历能力会显示 `not_requested`，符合契约语义。

### 4.4 畸形消息处理

| 输入 | 行为 |
|---|---|
| 非 JSON / JSON 数组 / `null` / 空字符串 | `Log.w` 后忽略，不产生响应、不抛异常 |
| 缺 `id`、`id` 非字符串或空白 | 无法关联响应 → `Log.w` 后忽略 |
| `v` 缺失或 ≠ 1（含字符串 `"1"`） | `res ok:false`，`native_error`，message 指明仅支持 v=1 |
| `kind` 非 `"req"` | `res ok:false`，message 指明仅接受 req |
| `method` 缺失或非字符串 / 空白 | `res ok:false`，message 指明缺少字符串 method |
| 未列出的方法名 | 同「未实现」，`native_error` + `<method> 尚未实现（M3/M4）` |

协议级错误统一用契约中已有的 `native_error` 码，**未发明新错误码**；所有 `ok:false` 均含 `code` / `message` / `retryable`。

## 5. 单测清单与结果

命令（待环境就绪后由 lead 或本包补跑）：`.\gradlew.bat :app:testDebugUnitTest`

| # | 用例 | 覆盖点 |
|---|---|---|
| 1 | `listCapabilities_returnsTwoDescriptorsWithContractShape` | 响应信封、两个描述符、五字段形状、权限状态枚举 |
| 2 | `listCapabilities_exposesCalendarParametersAndPermissions` | calendar 参数 date/days 类型、READ_CALENDAR 权限 |
| 3 | `listCapabilities_alarmCreateIsAlwaysGrantedAndMarksRequiredParams` | alarm 四参数类型、required=[hour,minute]、SET_ALARM、恒 granted |
| 4 | `listCapabilities_reflectsInjectedCalendarPermissionState` | 注入 denied / granted 的映射 |
| 5 | `authStatus_returnsNullResult` | ok:true + result:null + 无 error |
| 6 | `unimplementedMethods_returnNativeErrorWithMethodName` | 8 个方法逐个校验 code/message/retryable/无 result |
| 7 | `unknownMethod_isAlsoReportedAsUnimplementedNativeError` | 未知方法兜底 |
| 8 | `rejectsProtocolVersionOtherThanOne` | v=2 结构化错误、id 回传 |
| 9 | `rejectsMissingVersion` | 缺 v 拒绝 |
| 10 | `rejectsUnknownKind` | kind=evt 拒绝 |
| 11 | `rejectsMissingOrNonStringMethod` | 缺 method / method=42 |
| 12 | `ignoresMessageWithoutIdWithoutThrowing` | 缺 id、空 id、数字 id 均忽略且不崩 |
| 13 | `ignoresNonJsonPayloadWithoutCrashing` | 空串 / 非 JSON / 未闭合 / null / 数组 |
| 14 | `everyResponseIsParseableJsonStringWithProtocolEnvelope` | 三类响应均为可解析 JSON 字符串，ok:false 必含 code/message/retryable |

**运行结果**：⏳ 构建待环境。执行时 `C:\Android\jdk-17\bin\java.exe` 尚不存在（A 包仍在下载/安装），按 PRD §4 依赖约定不等待、不自行安装环境；未获得 JVM 单测实际通过数。单测源码已按 JUnit4 + 真实 `org.json` 编写，`testOptions.unitTests.isReturnDefaultValues=true` 仅用于 `android.util.Log`。

## 6. 构建自检与输出摘要

计划命令（在 `apps/android` 下）：

```powershell
$env:JAVA_HOME = 'C:\Android\jdk-17'
$env:ANDROID_HOME = 'C:\Android\Sdk'
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

**当前结果**：未执行（环境未就位）。已知 A 包状态：`C:\Android` 仅有 `downloads`（JDK / cmdline-tools / Gradle 发行版分块下载中），无 `jdk-17`、`Sdk`、`gradle-8.11.1`。因此：

- 单测：**构建待环境**；
- APK：**构建待环境**，预期产物 `apps/android/app/build/outputs/apk/debug/app-debug.apk`；
- `copyWebviewBundle`：逻辑已就位，未在真实 Gradle 运行中触发（仓库根 `dist/openpa-webview.js` 当前存在，42,072 bytes，2026-12-02 16:25 由 C 包刷新，来自仓库既有产物）。
- **路径口径（v0.1.1 修正）**：Gradle 的 `rootProject` 是本工程 `apps/android`（`settings.gradle.kts` 所在目录），因此仓库根 bundle 必须写成 `rootProject.file("../../dist/openpa-webview.js")`；初版误写为 `rootProject.file("dist/openpa-webview.js")`，会解析到 `apps/android/dist/`，导致 `verifyWebviewBundle` 必然误报缺失。修正后路径已在本机用 `Resolve-Path apps/android/../../dist/openpa-webview.js` 验证指向 `D:\GithubPlay\WorkSpace\openPA\dist\openpa-webview.js`。

**供 lead 补跑时的检查点**：

1. 先确认 `C:\Android\Sdk\platforms\android-36`、`build-tools\36.0.0`、`platform-tools` 已装且 licenses 已接受；`local.properties` 已指向该 SDK。
2. 在仓库根执行 `pnpm bundle:webview` 刷新 `dist/openpa-webview.js`（C 包可能已更新 entry）；构建会自动复制到 assets 根。
3. 首次构建会下载 Gradle 8.11.1 发行版与 AGP/Kotlin/androidx.webkit 依赖，耗时较长。
4. 若 AGP 对 `buildToolsVersion = "36.0.0"` 报不可用，确认 A 包是否实际落盘该目录（本包按 PRD §3.1 组件清单显式指定，未自行升降版本）。
5. 构建成功后核对 APK 内 `assets/openpa-webview.js` 与 `assets/www/*` 存在。

## 7. 与其他包的接口对齐

- **assets 约定（与 C 包）**：`WebViewAssetLoader` 将 `/assets/` 映射到 assets 根；入口 `https://appassets.androidplatform.net/assets/www/index.html`；C 的 `index.html` 已用 `<script src="../openpa-webview.js"></script>` 引 bundle，与本包 `copyWebviewBundle` 目标路径一致。`www/**` 全程未由本包创建或改动。
- **Bridge 协议（与 D 包 / 内核）**：已对照 `BridgeClient.ts` 的 `handleMessage` 校验规则（v===1、kind res/evt、id 字符串、ok 布尔、error.code/message 字符串）逐项确认；本包响应字段满足其防护口径。
- **`.gitignore` 追加（逐条已在 git check-ignore 验证）**：
  - `apps/android/.gradle/`
  - `apps/android/**/build/`
  - `apps/android/local.properties`
  - `apps/android/app/src/main/assets/openpa-webview.js`
  - `apps/android/.kotlin/`

## 8. 遗留与建议

1. **lead 补跑 gradle 门**（A 完成后）：`:app:testDebugUnitTest` + `:app:assembleDebug`；若失败，优先看 JDK/SDK 路径、build-tools 36 与依赖下载。
2. **真机验收**：M2 验收要求安装 APK、第一屏、echo 对话、Bridge 自检展示两个描述符；`calendar.read` 首次为 `not_requested` 属预期。
3. `device.requestPermission` / `device.invoke` 的真实权限弹窗与日历/闹钟执行留 M4；本包未伪造成功结果，避免误导内核。
4. 未添加启动图标（使用系统默认），不影响 M2 功能；品牌化留后续 UI 包。
5. `auth.*` / `net.*` 的 Kotlin 实现（OkHttp、EncryptedSharedPreferences、Keystore）留 M3，届时再按契约扩展 `BridgeDispatcher` 与依赖。

## 9. 变更历史

| 版本 | 日期 | 作者 | 变更 |
|---|---|---|---|
| v0.1.0 | 2026-12-02 | m2-kotlin-shell | 初版交付报告：工程结构、版本矩阵、Bridge 方法覆盖、14 用例清单、构建待环境说明、接口对齐与遗留项 |
| v0.1.1 | 2026-12-02 | m2-kotlin-shell | 修正 copyWebviewBundle 的 dist 路径口径（`rootProject` = `apps/android`，改用 `../../dist/openpa-webview.js`），同步 README 与检查点说明 |
