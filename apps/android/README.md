# apps/android —— Kotlin 壳（M2）

M2 建立单模块 Gradle 工程 `:app`：一个承载 TS 内核 bundle 的 WebView + Bridge 胶水。协议形状以冻结契约 [M1 接口契约 §5/§6](../../docs/drafts/M1-interface-contracts.md) 为准，版本与写域由 [M2 PRD](../../docs/drafts/M2-prd.md) §3 固定。

## 工程结构

```
apps/android/
├── settings.gradle.kts        # 单模块 :app；google()/mavenCentral()
├── build.gradle.kts           # AGP 8.10.1 / Kotlin 2.1.21（apply false 声明）
├── gradle.properties
├── local.properties           # sdk.dir=C:\Android\Sdk（gitignore）
├── gradlew / gradlew.bat
├── gradle/wrapper/            # Gradle wrapper 8.11.1（jar 来自 gradle v8.11.1 官方 tag）
└── app/
    ├── build.gradle.kts       # android 配置、依赖、copyWebviewBundle
    ├── proguard-rules.pro
    └── src/
        ├── main/
        │   ├── AndroidManifest.xml
        │   ├── java/com/openpa/app/
        │   │   ├── MainActivity.kt              # WebView + WebViewAssetLoader + Bridge 胶水
        │   │   └── bridge/BridgeDispatcher.kt   # 纯 Kotlin 协议分发（可 JVM 单测）
        │   ├── res/values/{strings,themes}.xml
        │   └── assets/
        │       ├── openpa-webview.js            # Gradle 从仓库根 dist/ 复制（生成物，gitignore）
        │       └── www/                         # C 包写域：index.html / app.js / style.css
        └── test/java/com/openpa/app/bridge/
            └── BridgeDispatcherTest.kt          # Bridge 协议 JVM 单测
```

## 版本矩阵（PRD §3.1 固定，不得自行升级）

| 项 | 值 |
|---|---|
| AGP / Kotlin / Gradle | 8.10.1 / 2.1.21 / wrapper 8.11.1 |
| compileSdk / targetSdk / minSdk | 36 / 36 / 26 |
| applicationId / namespace | `com.openpa.app` |
| 运行时依赖 | `androidx.webkit:webkit:1.12.1`（仅 WebViewAssetLoader） |
| 单测依赖 | `org.json:json:20240303` + JUnit 4.13.2 |

不引 OkHttp / EncryptedSharedPreferences / appcompat（M3 再按契约加）。

## 构建步骤

前置：JDK 17（`C:\Android\jdk-17`）、Android SDK（`C:\Android\Sdk`，含 `platforms;android-36`、`build-tools;36.0.0`）、仓库根已装 pnpm 依赖。

```powershell
# 1) 先生成 WebView bundle（仓库根执行；产物 dist/openpa-webview.js）
pnpm bundle:webview

# 2) 行内显式设置环境变量（既有进程不继承新用户环境变量）
$env:JAVA_HOME = 'C:\Android\jdk-17'
$env:ANDROID_HOME = 'C:\Android\Sdk'
cd apps\android

# 3) JVM 单测 + Debug APK
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

产物：`apps/android/app/build/outputs/apk/debug/app-debug.apk`。

`copyWebviewBundle`（Copy）把仓库根 `dist/openpa-webview.js` 复制到 `app/src/main/assets/openpa-webview.js`，`preBuild` 自动依赖它；`dist/` 缺失时构建直接失败并提示先跑 `pnpm bundle:webview`。注意本工程的 Gradle `rootProject` 是 `apps/android`（`settings.gradle.kts` 所在目录），所以 `app/build.gradle.kts` 里源码路径写作 `rootProject.file("../../dist/openpa-webview.js")`，不是 `rootProject.file("dist/…")`。`local.properties` 只存本机 SDK 路径，已 gitignore。

## M2 方法覆盖

| Bridge method | M2 行为 |
|---|---|
| `device.listCapabilities` | 真实返回 `calendar.read` / `alarm.create` 两个 `CapabilityDescriptor`；`calendar.read.permissionState` 由 `READ_CALENDAR` 实际状态计算，`alarm.create` 恒 `granted` |
| `auth.status` | `result: null`（M2 无凭据存储，诚实空态） |
| `net.complete` / `net.embed` / `auth.setApiKey` / `auth.beginOAuth` / `auth.exchange` / `auth.revoke` / `device.requestPermission` / `device.invoke` | `res ok:false` + `error { code:'native_error', message:'<method> 尚未实现（M3/M4）', retryable:false }` |
| 畸形消息（非 JSON / 缺 id / v≠1 / 未知 kind / method 非字符串） | 能取到合法 `id` 的回结构化错误，否则 `Log.w` 后忽略；**绝不抛异常导致壳崩溃** |

没有为 `requestPermission` / `invoke` 伪造成功结果：M2 只把真实能力清单交给模型，工具执行留在 M4。

## Bridge 传输口径

- TS → Kotlin：`window.OpenPABridge.postMessage(jsonString)`（`@JavascriptInterface`）。
- Kotlin → TS：`mainHandler.post { webView.evaluateJavascript("window.__openpaOnBridgeMessage(" + JSONObject.quote(responseJson) + ")", null) }`。**JSON 文本必须是 JS 字符串字面量**，TS 侧 `handleMessage(json: string)` 收到字符串后再 `JSON.parse`。
- `BridgeDispatcher` 与 WebView 解耦：构造注入响应回调 `(String) -> Unit` 与 `READ_CALENDAR` 状态查询函数，JVM 单测直接驱动。
- 分发器不记录 `params`（M3 起 `auth.setApiKey` 的 params 属敏感字段）。

## assets 约定（与 C 包交界）

- assets 根由 `WebViewAssetLoader` 映射到 `https://appassets.androidplatform.net/assets/`，不使用 `file://`（保证 IndexedDB 可用）。
- 入口：`https://appassets.androidplatform.net/assets/www/index.html`。
- `index.html` 以 `<script src="../openpa-webview.js"></script>` 引内核 bundle（同域 assets 根，C 包负责）。
- `app/src/main/assets/www/**` 属 C 包写域，本包不创建、不修改其中任何文件。

## 单测

`BridgeDispatcherTest` 覆盖：能力清单形状与两个描述符、权限状态注入、`auth.status` 空态、8 个未实现方法的错误形状、未知方法、v=2 / 缺 v / 未知 kind / 缺 method / 缺 id、非 JSON 与 JSON 数组输入、响应信封可解析性。运行后报告见 [docs/references/m2-kotlin-shell.md](../../docs/references/m2-kotlin-shell.md)。
