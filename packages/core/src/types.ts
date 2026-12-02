/**
 * M1 接口契约 v0.2.0（已冻结，2026-12-01）。
 * 来源：docs/drafts/M1-interface-contracts.md。冻结后修改须走 ADR + 版本号变更。
 *
 * 总则：内核纯 TS、平台无关。不 import Node API，不绑定 fetch 实现，
 * 不直接调 Date.now() / performance.now()。一切平台能力经注入的适配器获得，
 * 一切时间经 ClockAdapter 获得。
 */

/** 所有时间戳为 epoch 毫秒，一律来自 ClockAdapter。 */
export type EpochMs = number;
export type SessionId = string;
export type TurnId = string;

export interface KernelError {
  code: string;
  message: string;
  retryable?: boolean;
}

/** JSON Schema 子集（type/properties/required/items/enum/description），工具参数描述用。 */
export type JsonSchema = Record<string, unknown>;

/* ------------------------------------------------------------------ */
/* 1. StorageAdapter —— 记忆与状态持久化（只存取，不打分、不做注入决策） */
/* ------------------------------------------------------------------ */

export type MemoryLayer = 'identity' | 'fact' | 'episode';

export interface MemoryItem {
  id: string;
  layer: MemoryLayer;
  /** 注入上下文的文本。 */
  content: string;
  /** 第一阶段相关度打分输入（写入时提取）。 */
  keywords: string[];
  /** 语义向量；落盘必须 Float32Array（number[] 序列化膨胀 8–10 倍）。 */
  embedding?: Float32Array;
  /** 模型与维度绑定标记，如 'qwen3.7-text-embedding@1024'；与当前配置不符即需重算。 */
  embeddingModel?: string;
  createdAt: EpochMs;
  updatedAt: EpochMs;
  /** 注入命中时由内核 touch。 */
  lastAccessedAt?: EpochMs;
  source?: { sessionId: SessionId; turnId?: TurnId };
}

export interface MemoryQuery {
  /** 缺省 = 全部层。 */
  layers?: MemoryLayer[];
  updatedAfter?: EpochMs;
  /** 存储侧粗筛上限；精筛打分在内核。 */
  limit?: number;
}

export interface StorageAdapter {
  /** 按 id upsert。 */
  putMemory(item: MemoryItem): Promise<void>;
  getMemory(id: string): Promise<MemoryItem | null>;
  deleteMemory(id: string): Promise<void>;
  queryMemory(query: MemoryQuery): Promise<MemoryItem[]>;
  /** 批量更新 lastAccessedAt。 */
  touchMemory(ids: string[], at: EpochMs): Promise<void>;
  /** 内核状态持久化（会话转录、人格绑定等），JSON 可序列化值。 */
  loadState<T>(key: string): Promise<T | null>;
  saveState<T>(key: string, value: T): Promise<void>;
}

/* ------------------------------------------------------------------ */
/* 1.5 VectorIndexAdapter —— 向量索引（只机械检索，不打分）              */
/* ------------------------------------------------------------------ */

export interface VectorHit {
  id: string;
  /** 余弦相似度，[-1, 1]。 */
  similarity: number;
}

export interface VectorIndexAdapter {
  upsert(id: string, vector: Float32Array): Promise<void>;
  search(vector: Float32Array, topK: number, filter?: { ids?: string[] }): Promise<VectorHit[]>;
  remove(ids: string[]): Promise<void>;
  /** 1024；写入维度不符抛 AdapterError('vector_dim_mismatch')。 */
  readonly dim: number;
}

/* ------------------------------------------------------------------ */
/* 2. ModelAdapter —— 模型调用（含 echo 假引擎）                         */
/* ------------------------------------------------------------------ */

export type Role = 'system' | 'user' | 'assistant' | 'tool';

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface ChatMessage {
  role: Role;
  content: string;
  /** role = assistant 时。 */
  toolCalls?: ToolCall[];
  /** role = tool 时。 */
  toolCallId?: string;
}

export interface ModelRequest {
  /** 内核组装好的完整上下文。 */
  messages: ChatMessage[];
  tools?: ToolSpec[];
  params?: { temperature?: number; maxOutputTokens?: number };
}

export interface ModelResponse {
  content: string | null;
  /** 空数组 = 无工具调用。 */
  toolCalls: ToolCall[];
  finishReason: 'stop' | 'tool_calls' | 'length';
  /** 适配器私有调试信息，内核不解析。 */
  raw?: unknown;
}

export interface ModelAdapter {
  /** 'echo' | 'tokendance' | ... */
  readonly engineId: string;
  complete(req: ModelRequest): Promise<ModelResponse>;
  /** 批量嵌入。单次上限 20 条，超出由调用方切块。 */
  embed(texts: string[]): Promise<Float32Array[]>;
  /** 真实引擎 'qwen3.7-text-embedding@1024'；echo 引擎 'fake-embedder@1024'。 */
  readonly embeddingModel: string;
}

/** 凭据影子（ADR-004）。内核永不见明文密钥；无过期/刷新字段。 */
export interface Credential {
  source: 'manual' | 'oauth';
  /** 掩码尾号或用户命名。 */
  label: string;
  boundAt: EpochMs;
}

/** echo 引擎注入脚本：按序消费，耗尽回落默认 echo。 */
export type EchoScript = ModelResponse[];

/* ------------------------------------------------------------------ */
/* 3. ClockAdapter —— 时间来源                                          */
/* ------------------------------------------------------------------ */

export interface ClockAdapter {
  now(): EpochMs;
}

/* ------------------------------------------------------------------ */
/* 4. ObservableEventStream —— 结构化可观测事件（观察只出不进）          */
/* ------------------------------------------------------------------ */

export interface KernelEventBase {
  ts: EpochMs;
  sessionId: SessionId;
  turnId?: TurnId;
}

export interface InjectedMemory {
  id: string;
  layer: MemoryLayer;
  score: number;
  excerpt: string;
}

export type KernelEvent =
  | (KernelEventBase & { type: 'turn.started'; payload: { userMessage: string } })
  | (KernelEventBase & { type: 'memory.candidates'; payload: { items: { id: string; layer: MemoryLayer }[] } })
  | (KernelEventBase & {
      type: 'memory.scored';
      payload: { scores: { id: string; relevance: number; similarity: number; freshness: number; score: number }[] };
    })
  | (KernelEventBase & { type: 'memory.selected'; payload: { selectedIds: string[]; droppedIds: string[] } })
  | (KernelEventBase & { type: 'context.assembled'; payload: { injected: InjectedMemory[]; messageCount: number } })
  | (KernelEventBase & { type: 'model.requested'; payload: { engineId: string; messageCount: number; toolCount: number } })
  | (KernelEventBase & { type: 'model.responded'; payload: { engineId: string; finishReason: string; toolCallCount: number } })
  | (KernelEventBase & { type: 'tool.started'; payload: { callId: string; name: string } })
  | (KernelEventBase & { type: 'tool.finished'; payload: { callId: string; name: string; ok: boolean; error?: KernelError } })
  | (KernelEventBase & { type: 'memory.written'; payload: { id: string; layer: MemoryLayer } })
  | (KernelEventBase & { type: 'memory.embedded'; payload: { ids: string[]; embeddingModel: string; cached: number } })
  | (KernelEventBase & { type: 'notice'; payload: { kind: 'top_up_balance' | 'api_key_quota' | 'auth_required'; message: string } })
  | (KernelEventBase & { type: 'turn.finished'; payload: { assistantMessage: string; toolRounds: number } })
  | (KernelEventBase & { type: 'error'; payload: KernelError });

export type Unsubscribe = () => void;

export interface ObservableEventStream {
  subscribe(listener: (event: KernelEvent) => void): Unsubscribe;
}

/* ------------------------------------------------------------------ */
/* 5. DeviceCapabilityAdapter —— 手机系统能力作为工具                    */
/* ------------------------------------------------------------------ */

export interface CapabilityDescriptor {
  /** 'calendar.read' | 'alarm.create' */
  name: string;
  /** 给模型看的工具描述。 */
  description: string;
  /** 工具参数 schema → 转 ToolSpec。 */
  parameters: JsonSchema;
  /** 所需 Android 权限标识。 */
  permissions: string[];
  permissionState: 'granted' | 'denied' | 'not_requested';
}

export type InvokeResult =
  | { ok: true; result: unknown }
  | { ok: false; error: KernelError };

export interface DeviceCapabilityAdapter {
  listCapabilities(): Promise<CapabilityDescriptor[]>;
  requestPermission(capability: string): Promise<'granted' | 'denied'>;
  invoke(call: ToolCall): Promise<InvokeResult>;
}

/* ------------------------------------------------------------------ */
/* 6. Bridge 消息协议（DeviceCapabilityAdapter 的传输契约，v1 冻结）     */
/* ------------------------------------------------------------------ */

export type BridgeMessage =
  | { v: 1; kind: 'req'; id: string; method: string; params?: Record<string, unknown> }
  | { v: 1; kind: 'res'; id: string; ok: true; result: unknown }
  | { v: 1; kind: 'res'; id: string; ok: false; error: KernelError }
  | { v: 1; kind: 'evt'; event: string; payload: unknown };

/* ------------------------------------------------------------------ */
/* 7. 声明式人格 schema（招牌二：PersonaConfig 不含任何引擎字段）        */
/* ------------------------------------------------------------------ */

export interface InjectionPolicy {
  /** 注入总条数上限（默认 8）。 */
  maxItems: number;
  /** 注入总字符预算（默认 1200；第一阶段用字符不用 token，平台无关）。 */
  maxChars: number;
  /** 和为 1，默认 0.4 / 0.3 / 0.3。 */
  weights: { relevance: number; similarity: number; freshness: number };
  /** 默认 168 / 24；identity 层不衰减。 */
  halfLifeHours: { fact: number; episode: number };
  /** 混合检索各取 top-k 后并集，默认 16 / 16。 */
  retrieval: { keywordTopK: number; vectorTopK: number };
}

export interface PersonaConfig {
  schemaVersion: 1;
  id: string;
  displayName: string;
  /** 人设叙述：谁、语气、边界。 */
  systemPrompt: string;
  memoryPolicy: {
    injection: InjectionPolicy;
  };
  /** 允许的设备能力白名单，如 ['calendar.read','alarm.create']。 */
  capabilities: string[];
}

/** 引擎绑定独立于人格，存于 state（agent:personaBinding）。 */
export interface EngineBinding {
  engineId: string;
  /** ADR-004 决策 3：modelId 在 EngineBinding 中指定。 */
  modelId?: string;
  params?: { temperature?: number; maxOutputTokens?: number };
}

/* ------------------------------------------------------------------ */
/* Agent loop 钩子（决策 20：四钩子边界）                                */
/* ------------------------------------------------------------------ */

export interface LoopHooks {
  beforeModel?(messages: ChatMessage[], req: ModelRequest): void | Promise<void>;
  afterModel?(res: ModelResponse): void | Promise<void>;
  beforeTool?(call: ToolCall): void | Promise<void>;
  afterTool?(call: ToolCall, result: InvokeResult): void | Promise<void>;
}
