# apps/android —— Kotlin 壳（M2 开工）

M1 阶段本目录仅占位。安卓壳在 M2（安卓第一屏）建立 Gradle 工程，职责按已冻结契约：

- WebView 承载 TS 内核 bundle（`pnpm bundle:webview` 产物 `dist/openpa-webview.js`）。
- JS Bridge（`window.OpenPABridge.postMessage` / `evaluateJavascript("window.__openpaOnBridgeMessage(...)")`），消息协议 v1 见 [M1 契约 §6](../../docs/drafts/M1-interface-contracts.md)。
- 权限与系统能力：日历读（`READ_CALENDAR`）、闹钟/提醒（`AlarmClock.ACTION_SET_ALARM`），经 `device.*` 方法暴露。
- 凭据加密存储：`EncryptedSharedPreferences`（Android Keystore），明文密钥不出 Kotlin 侧（ADR-004）。
- 网络桥：OkHttp 发 `net.complete` / `net.embed`（规避 WebView CORS）；`auth.*` 方法管理绑定（手填 Key / OAuth headless / OAuth 回环）。
- 错误处置按 `TokenDance-Recovery-Action` 响应头分流；429 指数退避（3 次，1s/2s/4s，取消不重试）。

壳与内核凭 Bridge 协议并行开发；协议冻结后不兼容变更须走 ADR。
