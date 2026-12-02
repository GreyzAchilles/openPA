# M1 接口契约

> 版本 v0.2.2 ｜ 2026-12-02 ｜ 作者：Alice（草案）→ Greyz 审定｜ 状态：**已冻结**（2026-12-01 22:08 灰子指示「其他按文档内容写」；2026-12-02 按灰子 OAuth 批示做语义澄清，版本动作 v0.2.1；2026-12-02 按灰子开放项清单批示落定 R3/R5/R6/E1，版本动作 v0.2.2，**接口形状仍零变化**）
>
> 流程：本契约已冻结；冻结后修改契约须走 ADR + 版本号变更。**开放问题 7（embedding 实测）与 10（向量收窄档位）挂起**，待灰子调研后拍板；两项均不改接口面（VectorIndexAdapter 已冻结留位），不阻塞 M1 实现。其余开放问题（1–6、8、9）按 Alice 建议定案，见 §11。
> 对应决策：Progress.md 决策 7（平台无关内核）、12（交付形式）、14（里程碑）；载体决策（DeviceCapabilityAdapter 进冻结清单，Bridge 消息协议即其契约）；ADR-004 v1.3.0（单一模型出口与凭据边界）；ADR-001 v1.1.0 / ADR-002 v1.2.0（分层记忆与 D1 降级）。
>
> | 版本 | 日期 | 变更 |
> |---|---|---|
> | v0.2.2 | 2026-12-02 | 按灰子对 [开放项清单](../to_be_answered.md) 的批示落定（PATCH：六接口与 `auth.*` 形状**逐项零变化**）：§6 `auth.beginOAuth` 注落定 R3（authUrl 由 Kotlin Custom Tabs 打开，返回值仅调试）/ R5（codeChallenge 仅调试字段，保留）/ E1 预填数值（expiration=30-days、quota_period=total、limit 最小值不限且预填 <10 元）；新增 `auth.exchange` 注 R6（超时→bridge_timeout；网络失败→model_unavailable retryable；403→auth_invalid+verifier 保留至 TTL；400→auth_invalid+message 带 HTTP 400 归因+verifier 清除；不新增错误码）；§11 开放问题 7 状态注记（ObjectBox 调研先行）。依据 ADR-004 v1.3.0 决策 12–14 |
> | v0.2.1 | 2026-12-02 | 语义澄清（PATCH：六接口与 `auth.*` 的参数 / 结果 / 超时值**逐项零变化**）：按灰子 2026-12-02 14:10 对 OAuth 调研的批示（D-A~D-E + D1），修订 §2 凭据 / 传输码语义（D-E）、§6 `auth.*` 注释（D-A 本地解绑 / D-B 轮询通知 / D-C 原生手填 / D-D 预填最小权限）、§8 嵌入路径失败降级语义（D1），并更正 S256 强制范围措辞；依据 [tokendance-oauth.md](../references/tokendance-oauth.md) §3 核对表、§5.3 R1–R7、§6.2 O9/O10/O13。未决项 R3（谁打开 authUrl）/ R5（codeChallenge 冗余）/ R6（exchange 网络错误映射）保持原样 |
> | v0.2.0 | 2026-12-01 | 冻结：开放问题 1–6、8、9 按建议定案；7、10 挂起待灰子调研（不阻塞实现，不向 TokenDance 发实测请求）；实现澄清一处：echo 引擎的 `embeddingModel` 标记为 `'fake-embedder@1024'`，与真实模型标记区分，保证切换真实引擎时触发索引全量重建（ADR-002 决策 8 的字符串比较语义）；schema 补全一处：`EngineBinding.modelId?`（对齐 ADR-004 决策 3，草案漏写） |
> | v0.2.0-draft | 2026-12-01 | 按当晚架构讨论修订（见 [讨论纪要](../references/2026-12-01-architecture-discussion.md)）：第六接口 VectorIndexAdapter；embedding 进第一阶段（qwen3.7-text-embedding@1024）；打分扩为三项；凭据与网络请求下沉 Kotlin 侧（TokenDance 单一出口）；Bridge 增 net.* / auth.*；Credential 影子类型；错误语义按 TokenDance-Recovery-Action 分流 |
> | v0.1.0-draft | 2026-12-01 | 初版：五接口 + Bridge 协议 + 人格 schema + 分包提案 + 6 个开放问题 |

## 0. 总则

1. **内核纯 TS、平台无关**：不 import Node API（fs / path / process），不绑定 fetch 实现，不直接调 `Date.now()` / `performance.now()`。一切平台能力经注入的适配器获得，一切时间经 `ClockAdapter` 获得。
2. **六个适配器接口一起冻结**：`StorageAdapter` / `ModelAdapter` / `ClockAdapter` / `ObservableEventStream` / `DeviceCapabilityAdapter` / `VectorIndexAdapter`。
3. **观察只出不进**：调试页 / CLI 只订阅 `ObservableEventStream`，禁止反读内核内部结构。
4. **错误约定**：适配器方法以 reject 抛 `AdapterError`；工具执行失败不抛穿 loop，以工具结果回注，由模型人格化回应。**可恢复失败**（余额不足、额度用尽）走状态消息（Notice 类事件），不进错误通道（ADR-004）。
5. **凭据边界**（ADR-004）：明文密钥只在 Kotlin 侧加密存储（EncryptedSharedPreferences / Keystore），HTTP 请求由 Kotlin 侧发出；内核只持有不含密钥的 `Credential` 影子。`StorageAdapter`、事件流、日志、URL 中一律不得出现密钥。
6. **第一阶段明确不做**（接口不留半吊子方法，避免冻结污染）：流式输出、上下文预算压缩、常驻调度、记忆自动抽取、多供应商抽象与方言适配、Phone Use、生图生视频。~~embedding 语义召回~~（v0.2.0 移入第一阶段，见 §1/§2/§8）。

```ts
/** 所有时间戳为 epoch 毫秒，一律来自 ClockAdapter。 */
type EpochMs = number;
type SessionId = string;
type TurnId = string;

interface KernelError {
  code: string;        // 见各接口错误码表
  message: string;
  retryable?: boolean;
}

/** 适配器统一错误类型（core 内定义，各适配器复用）。 */
declare class AdapterError extends Error {
  code: string;
  retryable: boolean;
}

/** JSON Schema 子集（type/properties/required/items/enum/description），工具参数描述用。 */
type JsonSchema = Record<string, unknown>;
```

## 1. StorageAdapter —— 记忆与状态持久化

边界：**存储只存取，不打分、不做注入决策**。打分与取舍在内核（MemoryInjector），保证换存储实现不改记忆行为。

```ts
type MemoryLayer = 'identity' | 'fact' | 'episode';   // 身份 / 事实 / 情境

interface MemoryItem {
  id: string;
  layer: MemoryLayer;
  content: string;               // 注入上下文的文本
  keywords: string[];            // 第一阶段相关度打分输入（写入时提取，见 §8）
  embedding?: Float32Array;      // v0.2.0：语义向量；落盘必须 Float32Array（number[] 序列化膨胀 8–10 倍）
  embeddingModel?: string;       // v0.2.0：'qwen3.7-text-embedding@1024'，模型与维度绑定标记；与当前配置不符即需重算
  createdAt: EpochMs;
  updatedAt: EpochMs;
  lastAccessedAt?: EpochMs;      // 注入命中时由内核 touch
  source?: { sessionId: SessionId; turnId?: TurnId };
}

interface MemoryQuery {
  layers?: MemoryLayer[];        // 缺省 = 全部层
  updatedAfter?: EpochMs;
  limit?: number;                // 存储侧粗筛上限；精筛打分在内核
}

interface StorageAdapter {
  putMemory(item: MemoryItem): Promise<void>;        // 按 id upsert
  getMemory(id: string): Promise<MemoryItem | null>;
  deleteMemory(id: string): Promise<void>;
  queryMemory(query: MemoryQuery): Promise<MemoryItem[]>;
  touchMemory(ids: string[], at: EpochMs): Promise<void>;  // 批量更新 lastAccessedAt

  /** 内核状态持久化（会话转录、人格绑定等），JSON 可序列化值。 */
  loadState<T>(key: string): Promise<T | null>;
  saveState<T>(key: string, value: T): Promise<void>;
}
```

- state key 命名约定：`session:{sessionId}:transcript`、`agent:personaBinding`、`agent:persona:{id}`。
- **凭据禁令（v0.2.0）**：本适配器不得读写任何凭据；凭据只经 Bridge `auth.*` 方法进出 Kotlin 侧加密存储。
- 实现：Node 侧文件实现（CLI 调试用）；WebView 侧 **IndexedDB 实现（提案，见开放问题 1）**——纯 TS，不占 M3 原生侧工时；Kotlin 原生存储留第二阶段。
- 错误码：`storage_unavailable` / `storage_corrupt`。
- 验收锚点：同一套件契约测试跑 Node 文件实现与 WebView 实现；新内核实例 `loadState` 恢复会话（重启记得上次的事）。

## 1.5 VectorIndexAdapter —— 向量索引（v0.2.0 新增，第六接口）

边界：**索引只做机械检索（upsert / search / remove），不打分、不做注入决策**。打分在内核 MemoryInjector，与 StorageAdapter 同一原则。

```ts
interface VectorHit { id: string; similarity: number }   // 余弦相似度，[-1, 1]

interface VectorIndexAdapter {
  upsert(id: string, vector: Float32Array): Promise<void>;
  search(vector: Float32Array, topK: number, filter?: { ids?: string[] }): Promise<VectorHit[]>;
  remove(ids: string[]): Promise<void>;
  readonly dim: number;          // 1024；写入维度不符抛 AdapterError('vector_dim_mismatch')
}
```

- **第一阶段实现不引向量数据库**：IndexedDB（或内存）+ 暴力余弦。万条 × 1024 维为十毫秒量级。接口按向量库形状设计，将来换 HNSW / sqlite-vec 只换实现。
- 向量数据源与 `MemoryItem.embedding` 二选一存储由实现决定，但契约要求：**同一 id 的向量在索引与存储中必须一致**（内核 upsert 时双写）。
- 维度或模型标记变更（`embeddingModel` 不符）→ 内核触发全量重建：清空索引 + 重排队列。
- 错误码：`vector_dim_mismatch` / `vector_unavailable`。
- Node / 测试实现：`InMemoryVectorIndex`（暴力余弦，契约测试共用）。

## 2. ModelAdapter —— 模型调用（含 echo 假引擎）

```ts
type Role = 'system' | 'user' | 'assistant' | 'tool';

interface ToolCall { id: string; name: string; arguments: Record<string, unknown> }
interface ToolSpec { name: string; description: string; parameters: JsonSchema }

interface ChatMessage {
  role: Role;
  content: string;
  toolCalls?: ToolCall[];        // role = assistant 时
  toolCallId?: string;           // role = tool 时
}

interface ModelRequest {
  messages: ChatMessage[];       // 内核组装好的完整上下文
  tools?: ToolSpec[];
  params?: { temperature?: number; maxOutputTokens?: number };
}

interface ModelResponse {
  content: string | null;
  toolCalls: ToolCall[];         // 空数组 = 无工具调用
  finishReason: 'stop' | 'tool_calls' | 'length';
  raw?: unknown;                 // 适配器私有调试信息，内核不解析
}

interface ModelAdapter {
  readonly engineId: string;     // 'echo' | 'tokendance' | ...
  complete(req: ModelRequest): Promise<ModelResponse>;
  /** v0.2.0：批量嵌入。单次上限 20 条（qwen3.7-text-embedding 批量限制），超出由调用方切块。 */
  embed(texts: string[]): Promise<Float32Array[]>;
  readonly embeddingModel: string;   // 'qwen3.7-text-embedding@1024'
}

/** v0.2.0：凭据影子（ADR-004）。内核永不见明文密钥；无过期/刷新字段（TokenDance OAuth 产物即 API Key）。 */
interface Credential {
  source: 'manual' | 'oauth';
  label: string;                 // 掩码尾号或用户命名
  boundAt: EpochMs;
}
```

- 第一阶段**非流式**（开放问题 6）。
- 错误码：`model_timeout` / `model_unauthorized` / `model_unavailable` / `model_bad_response` / `auth_required`（未绑定）/ `auth_invalid`（响应头 `TokenDance-Recovery-Action: reauthorize_api_key`）。
- **凭据 / 传输码精确语义（v0.2.1，D-E；与 ADR-004 v1.2.0 决策 10 对齐）**：
  - `auth_required` = **本地未绑定**（`auth.status` 为 `null`；内核从未凭凭据发起过请求）。
  - `auth_invalid` = 请求响应头 `TokenDance-Recovery-Action: reauthorize_api_key` **明示**需重新授权（密钥缺失 / 无效 / 已禁用 / 已过期 / 总额度用尽）。
  - `model_unauthorized` = **无该响应头时的裸 401/403**（传输层码，**保留**，不并入上面两个）。
  - 响应头缺失时回落错误体判断（平台明文要求）；上述映射为文档对齐，实现行为不变。
- **可恢复失败不进错误通道**：`top_up_balance`（余额不足，Key 仍有效）与 `api_key_quota`（周期额度用尽）→ 发 `notice` 事件，由人格化回应引导充值 / 等待重置。
- **真实实现 = TokenDance 单一出口**（ADR-004）：`engineId = 'tokendance'`，OpenAI Chat Completions 兼容，`baseUrl` 默认 `https://tokendance.space/gateway/v1`（可配置以便自建代理）。WebView 环境下 `complete/embed` 经 Bridge `net.*` 转发 Kotlin 侧 OkHttp；CLI 环境下 Node 直连（密钥经环境变量注入，不进仓库）。
- **echo 引擎行为规范**（契约测试的确定性基础）：
  - `engineId = 'echo'`；默认响应 `content = "[echo] " + 最后一条 user 消息`，`toolCalls = []`，`finishReason = 'stop'`。
  - 支持注入脚本 `EchoScript = ModelResponse[]`：按序消费，用于测试多轮工具链；脚本耗尽回落默认 echo。
  - `embed` 用 **FakeEmbedder**：内容哈希确定性造 1024 维向量，同输入同输出，无网络。
  - `embeddingModel = 'fake-embedder@1024'`（v0.2.0 冻结澄清）：假向量不得携带真实模型标记，否则切换真实引擎时字符串比较相等、不触发重建，假向量会污染真实索引。
  - 无网络、无随机、同输入同输出。
- **嵌入实现约定（v0.2.0）**：模型 `qwen3.7-text-embedding`、维度钉 1024；批量队列攒 20 条或空闲触发；内容哈希缓存，仅 content 变化重算；维度参数名（`dimensions` vs `dimension`）与 `text_type` 透传**待实测**（开放问题 7）。

## 3. ClockAdapter —— 时间来源

```ts
interface ClockAdapter { now(): EpochMs }
```

- 实现：Node / WebView 均为系统时钟；测试用 `FakeClock`（可手动推进，验证新鲜度衰减）。
- 常驻调度（sleep / schedule）第二阶段再议，**本次不冻结相关方法**。

## 4. ObservableEventStream —— 结构化可观测事件

```ts
interface KernelEventBase { ts: EpochMs; sessionId: SessionId; turnId?: TurnId }

interface InjectedMemory { id: string; layer: MemoryLayer; score: number; excerpt: string }

type KernelEvent =
  | (KernelEventBase & { type: 'turn.started';      payload: { userMessage: string } })
  | (KernelEventBase & { type: 'memory.candidates'; payload: { items: { id: string; layer: MemoryLayer }[] } })
  | (KernelEventBase & { type: 'memory.scored';     payload: { scores: { id: string; relevance: number; similarity: number; freshness: number; score: number }[] } })
  | (KernelEventBase & { type: 'memory.selected';   payload: { selectedIds: string[]; droppedIds: string[] } })
  | (KernelEventBase & { type: 'context.assembled'; payload: { injected: InjectedMemory[]; messageCount: number } })
  | (KernelEventBase & { type: 'model.requested';   payload: { engineId: string; messageCount: number; toolCount: number } })
  | (KernelEventBase & { type: 'model.responded';   payload: { engineId: string; finishReason: string; toolCallCount: number } })
  | (KernelEventBase & { type: 'tool.started';      payload: { callId: string; name: string } })
  | (KernelEventBase & { type: 'tool.finished';     payload: { callId: string; name: string; ok: boolean; error?: KernelError } })
  | (KernelEventBase & { type: 'memory.written';    payload: { id: string; layer: MemoryLayer } })
  | (KernelEventBase & { type: 'memory.embedded';   payload: { ids: string[]; embeddingModel: string; cached: number } })
  | (KernelEventBase & { type: 'notice';            payload: { kind: 'top_up_balance' | 'api_key_quota' | 'auth_required'; message: string } })
  | (KernelEventBase & { type: 'turn.finished';     payload: { assistantMessage: string; toolRounds: number } })
  | (KernelEventBase & { type: 'error';             payload: KernelError });

type Unsubscribe = () => void;

interface ObservableEventStream {
  subscribe(listener: (event: KernelEvent) => void): Unsubscribe;
}
```

- 事件词表 M1 冻结；新增事件类型走 MINOR 版本 + 变更历史表。
- 订阅者异常隔离（try/catch），不影响内核 loop；事件单向广播，无回执。
- 调试页（app 内 WebView 页面）与 CLI 都只走这个接口。**注入取舍必须能仅凭 candidates / scored / selected 三个事件复现**（M3 验收）。
- payload 禁含：密钥、完整 systemPrompt（只给长度 / 条数等元信息）。

## 5. DeviceCapabilityAdapter —— 手机系统能力作为工具

```ts
interface CapabilityDescriptor {
  name: string;                  // 'calendar.read' | 'alarm.create'
  description: string;           // 给模型看的工具描述
  parameters: JsonSchema;        // 工具参数 schema → 转 ToolSpec
  permissions: string[];         // 所需 Android 权限标识
  permissionState: 'granted' | 'denied' | 'not_requested';
}

type InvokeResult =
  | { ok: true; result: unknown }
  | { ok: false; error: KernelError };

interface DeviceCapabilityAdapter {
  listCapabilities(): Promise<CapabilityDescriptor[]>;
  requestPermission(capability: string): Promise<'granted' | 'denied'>;
  invoke(call: ToolCall): Promise<InvokeResult>;
}
```

- 内核工具注册表：只有 **人格配置 `capabilities` 白名单 ∩ 设备实际可用** 的能力进入 `ToolSpec` 列表。
- 权限流程：invoke 前若 `permissionState !== 'granted'` → `requestPermission`（Bridge → Kotlin 系统弹窗）→ denied 则以 `{ ok:false, error:{ code:'permission_denied' } }` 回注，模型人格化回应，loop 不崩。
- 错误码：`capability_not_found` / `permission_denied` / `bridge_timeout` / `bridge_unavailable` / `native_error`。
- **第一批能力契约**：

| 能力 | 参数 | 结果 | Android 侧 |
|---|---|---|---|
| `calendar.read` | `{ date?: 'YYYY-MM-DD'（默认今天）, days?: number（默认 1） }` | `{ events: [{ title, start, end, location? }] }` | CalendarProvider 查询；需 `READ_CALENDAR`（危险权限，**权限申请链路演示主力**） |
| `alarm.create` | `{ hour: number, minute: number, message?: string, date?: 'YYYY-MM-DD' }` | `{ scheduledAt: EpochMs, label: string }` | `AlarmClock.ACTION_SET_ALARM` Intent；`SET_ALARM` 为普通权限，无需运行时弹窗 |

- Node / 测试实现：`MockDeviceCapabilityAdapter`（可编程权限状态与返回值），契约测试与 CLI 调试用。

## 6. Bridge 消息协议（DeviceCapabilityAdapter 的传输契约）

壳与内核并行开发靠本协议对齐。传输层：

- TS → Kotlin：`window.OpenPABridge.postMessage(json: string)`（`@JavascriptInterface`）。
- Kotlin → TS：`evaluateJavascript("window.__openpaOnBridgeMessage(<json>)")`。
- 全部消息为 JSON 字符串；请求-响应按 `id` 关联；Kotlin 侧可主动推事件（第一阶段预留）。

```ts
type BridgeMessage =
  | { v: 1; kind: 'req'; id: string; method: string; params?: Record<string, unknown> }
  | { v: 1; kind: 'res'; id: string; ok: true; result: unknown }
  | { v: 1; kind: 'res'; id: string; ok: false; error: KernelError }
  | { v: 1; kind: 'evt'; event: string; payload: unknown };
```

| method | params | result | 超时 |
|---|---|---|---|
| `device.listCapabilities` | — | `CapabilityDescriptor[]` | 10s |
| `device.requestPermission` | `{ capability }` | `'granted' \| 'denied'` | 120s（等用户操作） |
| `device.invoke` | `{ call: ToolCall }` | `InvokeResult` | 10s |
| `net.complete` | `{ req: ModelRequest, modelId, params? }` | `ModelResponse` | 120s |
| `net.embed` | `{ texts: string[]（≤20）, modelId }` | `{ vectors: number[][] }`（TS 侧转 Float32Array） | 60s |
| `auth.status` | — | `Credential \| null` | 5s |
| `auth.setApiKey` | `{ key, label? }` | `Credential`（key 只进 Kotlin 加密存储，不回传内核） | 5s |
| `auth.beginOAuth` | `{ mode: 'headless' \| 'loopback' }` | `{ authUrl, codeChallenge }`（verifier 留在 Kotlin 侧） | 10s |
| `auth.exchange` | `{ code }` | `Credential`（Kotlin 侧持 verifier 完成交换并加密存 key） | 30s |
| `auth.revoke` | — | `{ ok: true }` | 5s |

- `net.*` 请求由 Kotlin 侧 OkHttp 发出（规避 WebView CORS；密钥不离开原生侧，ADR-004）。失败按 `TokenDance-Recovery-Action` 响应头映射：`reauthorize_api_key` → `auth_invalid`；`top_up_balance` / `api_key_quota` → `notice` 事件（可恢复失败）。429 → 指数退避重试（3 次，1s/2s/4s，只重试网络错误；用户取消不重试）。
- **OAuth 事实基础（v0.2.1，依据 tokendance-oauth.md §2/§3）**：授权端点 `https://tokendance.space/auth`，参数为 `callback_url` / `code_challenge` / `code_challenge_method` 与可选 `key_name` / `app_url` / `expiration` / `limit` / `quota_period`；**平台无 `client_id` / `client_secret` / `scope` / `state`，无应用注册**；交换 `POST https://tokendance.space/portal/api/v1/auth/keys` 的响应**仅 `{"key": …}`**（无 key_id / name / expires_at）；授权码 **10 分钟有效、只能成功交换一次**；headless 模式用户在授权页看到授权码后手工粘贴；loopback 模式 Kotlin 起 `127.0.0.1` 临时 HTTP 服务收回调（M4）。授权链接可带 `key_name=openPA` / `app_url`（应用归因）。**平台无 Key 管理 API / 无远程吊销**（见下 `auth.revoke`）。
- **S256 措辞更正（v0.2.1）**：平台**仅对 headless 模式强制** S256；openPA **两种模式全程开启** S256——回环模式的授权码经本机明文 HTTP 传输，PKCE 是唯一防截获手段。这是 openPA 的选择，不是平台对有回调应用的强制。
- `auth.status` 注（v0.2.1）：**纯本地读元数据**（`EncryptedSharedPreferences` 中的 `source` / `label` / `boundAt`），**不做存活探测**（不引入任何需凭据请求）；解密失败 / Keystore 失效 → 清空并返回 `null`（由内核映射 `auth_required`）。
- `auth.setApiKey` 注（v0.2.1，D-C）：手填 Key 的输入入口为**原生**（Android Dialog / 原生设置页），明文不经 WebView DOM / Bridge JSON / V8；**Bridge 层仍须把该方法 `params` 视为敏感字段，禁止打日志**（异常栈同样不得含 `params` 原文）。不校验服务端（无校验接口，且属凭据请求）。
- `auth.beginOAuth` 注（v0.2.1，D-D / D-B；v0.2.2，R3/R5/E1）：Kotlin 拼 `authUrl` 时**预填最小权限默认值**——**数值已落定（E1）**：`expiration=30-days`、`quota_period=total`、`limit` 金额最小值不限（平台下限 0.01 元）、**预填最大值小于 10 元**（如 9.99，实施可在 <10 内微调）。**用户在授权页可覆盖，且应用事后无从得知**（交换响应无元数据）→ **UI 不得承诺具体有效期 / 限额**，只能作说明文案。**authUrl 由 Kotlin 侧在方法内直接启动 Custom Tabs（外部浏览器）打开**（R3 已定）；返回的 `authUrl` 仅作调试 / 兜底字段，TS 不承担打开逻辑；**`codeChallenge` 为仅调试字段**（R5 已定：公开值，内核不做任何 PKCE 计算，verifier 留 Kotlin 侧；字段保留，M4 前再评估删除）。loopback 完成通知（M4，D-B）：**不新增 `evt`**，由 TS 轮询 `auth.status`（建议间隔 2–3s、上限 10min），契约形状零改动。
- `auth.exchange` 注（v0.2.2，R6；ADR-004 决策 14）：错误映射——**超时（30s）** → `bridge_timeout`；**其它网络失败**（连接 / DNS / TLS 等，未获得 HTTP 响应）→ 复用 `model_unavailable`（`retryable=true`，不新增码）；**HTTP 403**（码无效 / 过期 / 已使用 / verifier 不匹配）→ `auth_invalid`，**verifier 保留至 10min TTL**（到期清除、需重新授权）；**HTTP 400**（回调地址 / PKCE 拼错，实现缺陷）→ 复用 `auth_invalid`，但 **message 必须带「HTTP 400」与归因文案**（与 403 文案区分，避免把实现 bug 伪装成「请重新授权」），**verifier 清除**。verifier 缺失 / TTL 过期 → 直接 `auth_invalid`，不发请求。注释级，无新增错误码。
- `auth.revoke` 注（v0.2.1，D-A）：语义为**本地解绑**——删本地密文 + 清内存引用 + 清 verifier；**平台无远程吊销 API**，服务端该 Key 仍有效、仍可能继续扣费。UI 必须提示该事实，并深链 `https://tokendance.space/keys` 供用户自行禁用 / 删除。

- 超时 → `AdapterError('bridge_timeout')`；WebView 未注入 Bridge → `bridge_unavailable`（CLI / 浏览器调试环境降级为 Mock）。
- 协议版本 `v` 冻结为 1；不兼容变更走 ADR。

## 7. 声明式人格 schema（招牌二）

**关键解耦：PersonaConfig 不含任何引擎字段。** 运行时 = PersonaConfig × EngineBinding × 适配器实例；换模型对照实验只改 EngineBinding。

```ts
interface PersonaConfig {
  schemaVersion: 1;
  id: string;
  displayName: string;
  systemPrompt: string;            // 人设叙述：谁、语气、边界
  memoryPolicy: {
    injection: {
      maxItems: number;            // 注入总条数上限（默认 8）
      maxChars: number;            // 注入总字符预算（默认 1200；第一阶段用字符不用 token，平台无关）
      weights: { relevance: number; similarity: number; freshness: number };  // 和为 1，默认 0.4 / 0.3 / 0.3
      halfLifeHours: { fact: number; episode: number };    // 默认 168 / 24；identity 层不衰减
      retrieval: { keywordTopK: number; vectorTopK: number };  // 混合检索各取 top-k 后并集，默认 16 / 16
    };
  };
  capabilities: string[];          // 允许的设备能力白名单，如 ['calendar.read','alarm.create']
}

/** 引擎绑定独立于人格，存于 state（agent:personaBinding）。 */
interface EngineBinding {
  engineId: string;
  modelId?: string;              // v0.2.0 冻结补全：ADR-004 决策 3「modelId 在 EngineBinding 中指定」，草案 schema 漏写，冻结时对齐
  params?: { temperature?: number; maxOutputTokens?: number };
}
```

- 格式：**JSON**（提案，开放问题 3）；校验器在内核手写（零依赖），非法配置拒绝启动并给明确错误。
- 示例 `persona.example.json`：

```json
{
  "schemaVersion": 1,
  "id": "openpa-assistant",
  "displayName": "小帕",
  "systemPrompt": "你是小帕，灰子的私人助理。语气简洁温和，先给结论再给细节。不确定的事直说，不编造。涉及手机操作时先说明要做什么再调用工具。",
  "memoryPolicy": {
    "injection": {
      "maxItems": 8,
      "maxChars": 1200,
      "weights": { "relevance": 0.4, "similarity": 0.3, "freshness": 0.3 },
      "halfLifeHours": { "fact": 168, "episode": 24 },
      "retrieval": { "keywordTopK": 16, "vectorTopK": 16 }
    }
  },
  "capabilities": ["calendar.read", "alarm.create"]
}
```

## 8. 分层记忆注入策略（招牌一，内核侧，随契约冻结参数语义）

- **identity 层**：体量小、恒注入（按声明顺序），不参与打分衰减——身份不随时间褪色。
- **fact / episode 层**：混合检索 + 三项打分，公式确定性、可契约测试（v0.2.0）：

```
relevance(item, query)  = |keywords(item) ∩ keywords(query)| / max(1, |keywords(query)|)   ∈ [0,1]
similarity(item, query) = cosine(embedding(item), embedding(query))                        ∈ [-1,1]
freshness(item)         = 0.5 ^ (ageHours / halfLifeHours[item.layer])                     ∈ (0,1]
score                   = w_relevance * relevance + w_similarity * similarity + w_freshness * freshness
```

- 检索：关键词 top-k 与向量 top-k（`VectorIndexAdapter.search`）取**并集**为候选集；未向量化的记忆 similarity 记 0（不惩罚，等待嵌入完成）。
- 按 score 降序，在 `maxItems` / `maxChars` 双预算内截断；命中项 `touchMemory`。
- 全过程发 `memory.candidates → memory.scored → memory.selected` 事件；`memory.scored` 逐项给三个分值与最终 score。
- **关键词回落**：中文 query 无分词器时回落字符 bigram 重叠（开放问题 2）。
- **嵌入路径**：`memory.write` 后记忆进未向量化队列（批量 ≤20 / 空闲触发），`ModelAdapter.embed` → 双写 Storage 与 VectorIndex → 发 `memory.embedded`。FakeEmbedder（哈希造向量）保证契约测试确定性。
- **嵌入路径失败降级（v0.2.1，D1；ADR-002 v1.2.0）**：查询嵌入（`injector.select` 的 query embed）、turn 末 `flush`、启动 `syncIndex` 三处失败**降级不抛穿 loop**：可恢复错误码（`auth_required` / `top_up_balance` / `api_key_quota`）→ `notice` 事件，其它 → `error` 事件；`select` 的向量检索失败降级为**纯关键词检索**，该次 `similarity` 记 0（§8「未向量化记 0 不惩罚」语义向嵌入失败的延伸）；失败的批次**重新入队**等待下次 `flush`，不丢数据。loop 流程（工具轮、检查点、收尾）与事件词表不变。
- **记忆写入第一阶段只有一条路**：内核内置工具 `memory.write`（参数 `{ layer, content, keywords? }`），由模型或用户显式触发；自动抽取留第二阶段（开放问题 5）。

## 9. monorepo 分包与工具链（提案，M1 冻结时落定）

```
openPA/
  packages/core/        # 内核：loop、MemoryInjector（混合打分）、嵌入队列、人格校验、事件流、六接口定义、echo 引擎 + FakeEmbedder、内置工具
  packages/adapters/    # node：FileStorage / SystemClock / TokenDanceModel（直连，密钥走环境变量，CLI 调试）
                        # webview：IndexedDbStorage / InMemoryVectorIndex（暴力余弦）/ BridgeModel（经 net.*）/ BridgeDeviceCapability / SystemClock
                        # mock：FakeClock / MockDeviceCapability / FakeEmbedder（契约测试共用）
  packages/cli/         # 内核调试工具（Node 适配器 + 事件流打印）
  apps/android/         # Kotlin 壳：WebView + Bridge + 权限 + 日历/闹钟 + 凭据加密存储 + OkHttp 网络桥（net.* / auth.*）+ 打包 web 资产
  docs/                 # decisions/（ADR）、drafts/（草案）、references/（调研与讨论纪要）、design/（设计文档，M6）
```

- 工具链从简（plan 风险 3）：**pnpm workspaces + tsc（类型）+ esbuild（WebView bundle，IIFE）+ vitest（契约测试）**。
- 契约测试一套套件跑所有适配器实现（含 Mock），这是「换引擎 / 换平台行为不变」的机制保证。

## 10. M1 验收场景（echo loop 绿灯 = 以下契约测试全绿）

1. **单轮空转**：user 输入 → identity 记忆 + systemPrompt 组装 → echo 响应 → 事件序列 `turn.started → memory.* → context.assembled → model.* → turn.finished` 完整且顺序正确。
2. **脚本多轮工具链**：echo 脚本第一轮发 `memory.write` 工具调用 → 内核执行 → 结果回注 → 第二轮 stop；`tool.started/finished`、`memory.written` 事件齐备。
3. **持久化恢复**：Node FileStorage 下新建内核实例 `loadState` 恢复会话转录（重启记得上次的事）。
4. **注入取舍**：构造 20 条 fact/episode → 混合检索并集 + 三项打分 → 预算截断正确，取舍可仅凭事件复现（FakeEmbedder 确定性向量）。
5. **时间衰减**：FakeClock 推进 48h → episode 新鲜度下降 → 取舍结果变化。
6. **权限拒绝不崩**：Mock 设备能力返回 denied → 工具错误回注 → loop 正常收尾。
7. **嵌入队列与缓存**（v0.2.0）：写入 25 条记忆 → 切成 20+5 两批嵌入 → `memory.embedded` 事件齐备；重复写相同 content → 命中缓存不重算。
8. **索引重建**（v0.2.0）：embeddingModel 标记变更 → 清空索引 + 全量重排 → 维度不符写入抛 `vector_dim_mismatch`。
9. **凭据缺失不崩**（v0.2.0）：Mock `auth.status` 返回 null → `auth_required` notice → 人格化引导绑定，loop 不崩。

## 11. 开放问题（2026-12-01 22:08 灰子批示：7/10 挂起待调研，其余按建议定案）

| # | 问题 | 结论 | 状态 |
|---|---|---|---|
| 1 | WebView 侧存储实现 | **IndexedDB（纯 TS，M3 不占原生工时）** | ✅ 定案 |
| 2 | 第一阶段 relevance | **关键词重叠 + 中文 bigram 回落**（确定性、零依赖） | ✅ 定案 |
| 3 | 人格配置格式 | **JSON**（零依赖校验） | ✅ 定案 |
| 4 | 工具链 | **pnpm + tsc + esbuild + vitest** | ✅ 定案 |
| 5 | 记忆写入 | **第一阶段仅 memory.write 内置工具**，自动抽取第二阶段 | ✅ 定案 |
| 6 | 流式输出 | **第一阶段非流式**，第二阶段再议 | ✅ 定案 |
| 7 | embedding 实测（v0.2.0） | 待灰子调研后拍板：模型 id 可用、参数名（dimensions/dimension）、text_type 是否透传。**实现侧不向 TokenDance 发实测请求**；Node 适配器按 OpenAI 标准 `dimensions` 参数写死里可配，实测后一键切换。**2026-12-02 灰子指示：先行调研 ObjectBox 向量数据库可用性，embedding API 取舍依据调研结果**（objectbox-research 进行中，报告将落 docs/references/objectbox.md） | ⏸ 挂起（方向调整） |
| 8 | OAuth 档位（v0.2.0） | **M3 手填 Key 必做；headless 粘贴有余量再做；回环推 M4** | ✅ 定案 |
| 9 | 多模态输入（v0.2.0） | **第一阶段不做**（图像输出已砍；输入侧留第二阶段） | ✅ 定案 |
| 10 | M3 向量收窄预案（v0.2.0） | 待灰子调研后拍板。M1 实现不受影响：VectorIndexAdapter / FakeEmbedder / 嵌入队列按契约全量实现（离线确定性），真实 embedding 接入档位随 7/10 结论定 | ⏸ 挂起 |
