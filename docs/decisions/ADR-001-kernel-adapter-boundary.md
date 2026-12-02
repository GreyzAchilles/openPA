# ADR-001：平台无关内核与适配器边界

- 状态：accepted（2026-12-01 灰子审定，随 M1 契约 v0.2.0 冻结）
- 日期：2026-12-01
- 修订：2026-12-01 v1.1.0（第六接口 `VectorIndexAdapter`；凭据与网络请求下沉 Kotlin 侧，见 ADR-004）

## 背景

openPA 第一版本定位为安卓 agent app（原生 Kotlin + WebView 承载 TS 内核）。内核若绑定 Node API 或安卓 API，就无法在 WebView / CLI / 测试环境间移植；「换引擎不换人」的论点也要求平台能力与内核逻辑彻底分离。同时，观察界面（app 内调试页）若直读内核内部结构，内部结构会变成事实上的公共 API，侵蚀边界。

RikkaHub 的对照印证了这条线必须刻意划：其 ai 模块看似 SDK，实际只有 `core / ui / agent / registry / stream` 五个包是纯 Kotlin，`ProviderManager` 构造需要 Android `Context`、配置模型内嵌 Compose UI、图片编码依赖 Bitmap。平台无关边界不会自然形成。

## 决策

1. 内核为纯 TS，不 import Node API、不绑定 fetch、不直接调 `Date.now()`；一切平台能力经注入的适配器获得，一切时间经 `ClockAdapter` 获得。
2. M1 一起冻结**六个**适配器接口：`StorageAdapter`、`ModelAdapter`、`ClockAdapter`、`ObservableEventStream`、`DeviceCapabilityAdapter`、`VectorIndexAdapter`。契约冻结后修改须走 ADR + 版本变更。
3. 观察只出不进：调试页 / CLI 只订阅 `ObservableEventStream`，禁止反读内核内部结构；事件 payload 禁含密钥与完整 systemPrompt。
4. `DeviceCapabilityAdapter` 的传输契约即 Bridge 消息协议（JSON、id 关联、版本 v1）：Kotlin 侧负责权限与系统能力，TS 内核不感知安卓 API；壳与内核凭协议并行开发。
5. 存储只存取不打分；注入打分在内核，保证换存储 / 换平台不改记忆行为。向量索引同理：`VectorIndexAdapter` 只做机械检索，不参与打分决策。
6. 一套契约测试跑所有适配器实现（含 Mock），作为「行为与平台 / 引擎无关」的机制保证。
7. **凭据与网络请求不属内核**：明文密钥只在 Kotlin 侧加密存储，HTTP 请求由 Kotlin 侧发出，内核经 Bridge 调用，只持有不含密钥的 `Credential` 影子。详见 ADR-004。
8. `StorageAdapter` 的实现不得读写任何凭据；凭据读写只能走 Bridge 的 `auth.*` 方法。

## 后果

- 得到：内核可单测（Fake 适配器）、可移植（CLI / WebView 同一内核）、可并行开发（Bridge 协议先行）；换模型 / 换平台的行为一致性可被测试证明；内核一旦泄漏也带不走密钥。
- 付出：适配器样板代码与 Bridge 异步调试成本；双语言（TS + Kotlin）维护面；所有模型调用多一次 Bridge 往返延迟。
- 放弃：直接使用 Node / 安卓 API 的便利；第一阶段不做流式输出、常驻调度、上下文预算压缩（接口不留半吊子方法，避免冻结污染）。

