/**
 * M1 验收测试 —— 契约 §10 场景 1–9。
 * 契约来源：docs/drafts/M1-interface-contracts.md v0.2.0（已冻结）。
 *
 * 约定：
 * - 只用注入的适配器替身与真实适配器（FakeClock / FakeEmbedder / EchoEngine 脚本 /
 *   FileStorage / InMemoryVectorIndex / MockDeviceCapability），无真实网络、无 sleep、无 Date.now。
 * - 「观察只出不进」：断言只读事件流；模型请求只在测试自建的 RecordingModel 里记录（那是注入依赖，
 *   不是内核内部结构）。
 * - 每个场景一个 describe，与契约 §10 的 9 条一一对应。
 *
 * D1 已修复（2026-12-02）：嵌入 / 索引路径的可恢复失败降级并发 notice，§10.9 的 it.fails 已转正。
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AdapterError,
  AgentKernel,
  EchoEngine,
  EventBus,
  FAKE_EMBEDDING_MODEL,
  contentHash,
  cosine,
  extractKeywords,
  fakeEmbed,
  keywordOverlap,
  memoryId,
} from '@openpa/core';
import type {
  ChatMessage,
  ClockAdapter,
  Credential,
  DeviceCapabilityAdapter,
  EngineBinding,
  InjectionPolicy,
  InvokeResult,
  KernelEvent,
  MemoryItem,
  MemoryLayer,
  ModelAdapter,
  ModelRequest,
  ModelResponse,
  PersonaConfig,
  SessionId,
  StorageAdapter,
  ToolCall,
  VectorHit,
  VectorIndexAdapter,
} from '@openpa/core';
import {
  EMBEDDING_DIM,
  FakeClock,
  FileStorage,
  InMemoryVectorIndex,
  MockDeviceCapabilityAdapter,
  TOKENDANCE_EMBEDDING_MARKER,
} from '@openpa/adapters';
import type { MockDeviceOptions } from '@openpa/adapters';
import { collectEvents } from '../helpers.js';

/* ------------------------------------------------------------------ */
/* 常量与测试夹具                                                      */
/* ------------------------------------------------------------------ */

const T0 = 1_700_000_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 默认会话 id（场景内需要第二个内核实例时另给 id，避免转录串味）。 */
const SESSION: SessionId = 'accept_m1';

let workDir: string;
let storage: FileStorage;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'openpa-m1-'));
  storage = new FileStorage(workDir);
});

afterEach(async () => {
  await rm(workDir, { recursive: true, force: true });
});

/* ------------------------------------------------------------------ */
/* 测试替身（只在本文件内定义；不改源码 / helpers）                     */
/* ------------------------------------------------------------------ */

/** 记录模型请求与嵌入批次（注入依赖，非内核内部结构）。 */
class RecordingModel implements ModelAdapter {
  readonly engineId: string;
  readonly embeddingModel: string;
  readonly requests: ModelRequest[] = [];
  /** 每次 embed 调用的文本批次（query 嵌入为长度 1；记忆批量为 ≤20 的切块）。 */
  readonly embedBatches: string[][] = [];
  private readonly inner: ModelAdapter;

  constructor(inner: ModelAdapter) {
    this.inner = inner;
    this.engineId = inner.engineId;
    this.embeddingModel = inner.embeddingModel;
  }

  async complete(req: ModelRequest): Promise<ModelResponse> {
    this.requests.push(req);
    return await this.inner.complete(req);
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    this.embedBatches.push([...texts]);
    return await this.inner.embed(texts);
  }
}

/** 只替换 embeddingModel 标记的模型（模拟换用真实 embedding 模型后标记变更）。 */
class MarkerModel implements ModelAdapter {
  readonly engineId: string;
  readonly embeddingModel: string;
  private readonly inner: ModelAdapter;

  constructor(inner: ModelAdapter, marker: string) {
    this.inner = inner;
    this.engineId = inner.engineId;
    this.embeddingModel = marker;
  }

  async complete(req: ModelRequest): Promise<ModelResponse> {
    return await this.inner.complete(req);
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    return await this.inner.embed(texts);
  }
}

/** 记录 upsert / search / remove 的向量索引（用于观察「清空索引 + 全量重排」）。 */
class RecordingVectorIndex implements VectorIndexAdapter {
  readonly dim: number;
  readonly upserts: string[] = [];
  readonly removals: string[][] = [];
  readonly searches: { topK: number; hits: number }[] = [];
  private readonly inner: InMemoryVectorIndex;

  constructor(inner: InMemoryVectorIndex = new InMemoryVectorIndex()) {
    this.inner = inner;
    this.dim = inner.dim;
  }

  async upsert(id: string, vector: Float32Array): Promise<void> {
    this.upserts.push(id);
    await this.inner.upsert(id, vector);
  }

  async search(vector: Float32Array, topK: number, filter?: { ids?: string[] }): Promise<VectorHit[]> {
    const hits = await this.inner.search(vector, topK, filter);
    this.searches.push({ topK, hits: hits.length });
    return hits;
  }

  async remove(ids: string[]): Promise<void> {
    this.removals.push([...ids]);
    await this.inner.remove(ids);
  }

  get size(): number {
    return this.inner.size;
  }

  reset(): void {
    this.upserts.length = 0;
    this.removals.length = 0;
    this.searches.length = 0;
  }
}

/** 记录权限申请与真实调用（Mock 设备能力，契约 §5）。 */
class RecordingDevice extends MockDeviceCapabilityAdapter {
  readonly permissionRequests: string[] = [];
  readonly invocations: ToolCall[] = [];

  constructor(opts: MockDeviceOptions = {}) {
    super(opts);
  }

  override async requestPermission(capability: string): Promise<'granted' | 'denied'> {
    this.permissionRequests.push(capability);
    return await super.requestPermission(capability);
  }

  override async invoke(call: ToolCall): Promise<InvokeResult> {
    this.invocations.push(call);
    return await super.invoke(call);
  }
}

/** Bridge `auth.status` 的测试替身（ADR-004：内核只持凭据影子，永不见明文密钥）。 */
class MockAuth {
  credential: Credential | null = null;
  statusCalls = 0;

  async status(): Promise<Credential | null> {
    this.statusCalls++;
    return this.credential;
  }

  bind(): void {
    this.credential = { source: 'manual', label: 'sk-…1234', boundAt: T0 };
  }
}

/**
 * 模拟真实模型在「凭据缺失」下的行为：auth.status 为 null 时抛 auth_required（契约 §2 错误码）。
 * embedRequiresAuth = true 时嵌入同样失败（真实链路即如此：没有 Key 就算不出查询向量）。
 */
class AuthGatedModel implements ModelAdapter {
  readonly engineId = 'tokendance';
  readonly embeddingModel = TOKENDANCE_EMBEDDING_MARKER;

  constructor(
    private readonly auth: MockAuth,
    private readonly embedRequiresAuth = false,
  ) {}

  async complete(_req: ModelRequest): Promise<ModelResponse> {
    if ((await this.auth.status()) === null) {
      throw new AdapterError('auth_required', 'TokenDance API Key 未绑定');
    }
    return { content: '绑定成功后的回答', toolCalls: [], finishReason: 'stop' };
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (this.embedRequiresAuth && (await this.auth.status()) === null) {
      throw new AdapterError('auth_required', 'TokenDance API Key 未绑定');
    }
    return texts.map((text) => fakeEmbed(text));
  }
}

/* ------------------------------------------------------------------ */
/* 通用辅助                                                            */
/* ------------------------------------------------------------------ */

function makePersona(opts: {
  id?: string;
  systemPrompt?: string;
  injection?: Partial<InjectionPolicy>;
  capabilities?: string[];
} = {}): PersonaConfig {
  const injection: InjectionPolicy = {
    maxItems: 8,
    maxChars: 1200,
    weights: { relevance: 0.4, similarity: 0.3, freshness: 0.3 },
    halfLifeHours: { fact: 168, episode: 24 },
    retrieval: { keywordTopK: 16, vectorTopK: 16 },
    ...opts.injection,
  };
  return {
    schemaVersion: 1,
    id: opts.id ?? 'accept-persona',
    displayName: '验收小帕',
    systemPrompt: opts.systemPrompt ?? '你是验收用的私人助理；先给结论，再给细节。',
    memoryPolicy: { injection },
    capabilities: opts.capabilities ?? [],
  };
}

function makeMemory(opts: {
  id: string;
  layer: MemoryLayer;
  content: string;
  keywords?: string[];
  updatedAt?: number;
  createdAt?: number;
  embedding?: Float32Array;
  embeddingModel?: string;
}): MemoryItem {
  const at = opts.updatedAt ?? T0;
  const item: MemoryItem = {
    id: opts.id,
    layer: opts.layer,
    content: opts.content,
    keywords: opts.keywords ?? extractKeywords(opts.content),
    createdAt: opts.createdAt ?? at,
    updatedAt: at,
  };
  if (opts.embedding) {
    item.embedding = opts.embedding;
    item.embeddingModel = opts.embeddingModel ?? FAKE_EMBEDDING_MODEL;
  }
  return item;
}

async function seedMemories(target: StorageAdapter, items: MemoryItem[]): Promise<void> {
  for (const item of items) await target.putMemory(item);
}

function indexById(items: MemoryItem[]): Map<string, MemoryItem> {
  return new Map(items.map((item) => [item.id, item]));
}

function negate(vector: Float32Array): Float32Array {
  const out = new Float32Array(vector.length);
  for (let i = 0; i < vector.length; i++) out[i] = -vector[i];
  return out;
}

type EventOf<T extends KernelEvent['type']> = Extract<KernelEvent, { type: T }>;

function eventsOf<T extends KernelEvent['type']>(events: KernelEvent[], type: T): EventOf<T>[] {
  return events.filter((event): event is EventOf<T> => event.type === type);
}

function singleEvent<T extends KernelEvent['type']>(events: KernelEvent[], type: T): EventOf<T> {
  const hits = eventsOf(events, type);
  expect(hits).toHaveLength(1);
  return hits[0];
}

interface Harness {
  kernel: AgentKernel;
  model: RecordingModel;
  clock: ClockAdapter;
  vector: VectorIndexAdapter;
  storage: StorageAdapter;
  events: KernelEvent[];
}

/** 组装并启动内核（bootstrap 参考 packages/cli/src/index.ts，storage 缺省用本用例的 FileStorage）。 */
async function startKernel(
  opts: {
    storage?: StorageAdapter;
    vector?: VectorIndexAdapter;
    model?: ModelAdapter;
    clock?: ClockAdapter;
    device?: DeviceCapabilityAdapter;
    persona?: PersonaConfig;
    sessionId?: SessionId;
    binding?: EngineBinding;
  } = {},
): Promise<Harness> {
  const clock = opts.clock ?? new FakeClock(T0);
  const model = new RecordingModel(opts.model ?? new EchoEngine());
  const vector = opts.vector ?? new InMemoryVectorIndex();
  const targetStorage = opts.storage ?? storage;
  const bus = new EventBus();
  const events = collectEvents(bus);
  const kernel = new AgentKernel({
    storage: targetStorage,
    model,
    clock,
    vector,
    device: opts.device,
    persona: opts.persona ?? makePersona(),
    binding: opts.binding ?? { engineId: model.engineId },
    sessionId: opts.sessionId ?? SESSION,
    bus,
  });
  await kernel.start();
  return { kernel, model, clock, vector, storage: targetStorage, events };
}

/** 契约 §8：按 score 降序 → updatedAt 降序 → id 升序。事件 payload 不带 updatedAt，故由存储侧元数据补。 */
function orderByScore(
  scores: { id: string; score: number }[],
  byId: Map<string, MemoryItem>,
): { id: string; score: number }[] {
  return [...scores].sort(
    (a, b) =>
      b.score - a.score ||
      byId.get(b.id)!.updatedAt - byId.get(a.id)!.updatedAt ||
      (a.id < b.id ? -1 : 1),
  );
}

/** 契约 §8：在 maxItems / maxChars 双预算内截断（逐条按序取，超预算即停）。 */
function applyBudgets(
  ordered: { id: string; score: number }[],
  byId: Map<string, MemoryItem>,
  policy: InjectionPolicy,
): string[] {
  const selected: string[] = [];
  let chars = 0;
  for (const entry of ordered) {
    if (selected.length >= policy.maxItems) break;
    const content = byId.get(entry.id)!.content;
    if (chars + content.length > policy.maxChars) break;
    selected.push(entry.id);
    chars += content.length;
  }
  return selected;
}

/** 仅凭 memory.scored +（tie-break 所需的）存储元数据复现 memory.selected。 */
function replaySelection(
  scores: { id: string; score: number }[],
  byId: Map<string, MemoryItem>,
  policy: InjectionPolicy,
): string[] {
  return applyBudgets(orderByScore(scores, byId), byId, policy);
}

/** 契约 §8：关键词侧 top-k 只取 relevance > 0 者。 */
function expectedKeywordTop(pool: MemoryItem[], query: string, topK: number): string[] {
  const queryKeywords = extractKeywords(query);
  return pool
    .map((item) => ({ item, relevance: keywordOverlap(item.keywords, queryKeywords) }))
    .filter((entry) => entry.relevance > 0)
    .sort(
      (a, b) =>
        b.relevance - a.relevance ||
        b.item.updatedAt - a.item.updatedAt ||
        (a.item.id < b.item.id ? -1 : 1),
    )
    .slice(0, topK)
    .map((entry) => entry.item.id);
}

/* ------------------------------------------------------------------ */
/* §10.1 单轮空转                                                       */
/* ------------------------------------------------------------------ */

describe('§10.1 单轮空转：identity 记忆 + systemPrompt 组装，事件序列完整且顺序正确', () => {
  it('turn.started → memory.* → context.assembled → model.* → turn.finished', async () => {
    const identityOld = makeMemory({
      id: 'ident_old',
      layer: 'identity',
      content: '灰子是小帕的主人。',
      createdAt: T0,
      embedding: fakeEmbed('灰子是小帕的主人。'),
    });
    const identityNew = makeMemory({
      id: 'ident_new',
      layer: 'identity',
      content: '回答一律简洁温和。',
      createdAt: T0 + 1,
      embedding: fakeEmbed('回答一律简洁温和。'),
    });
    // 故意乱序落盘：identity 注入顺序按 createdAt 升序（契约 §8）。
    await seedMemories(storage, [identityNew, identityOld]);

    const persona = makePersona({ id: 'accept-single-turn', systemPrompt: 'PX-SYSTEM-PROMPT：你是小帕。' });
    const h = await startKernel({ persona });

    // 预嵌入 + 标记相符 → start() 只重灌索引，不发 memory.embedded，事件序列就是本轮。
    expect(eventsOf(h.events, 'memory.embedded')).toHaveLength(0);

    const reply = await h.kernel.run('你好');
    expect(reply).toBe('[echo] 你好');

    expect(h.events.map((event) => event.type)).toEqual([
      'turn.started',
      'memory.candidates',
      'memory.scored',
      'memory.selected',
      'context.assembled',
      'model.requested',
      'model.responded',
      'turn.finished',
    ]);

    // 事件基座字段一致：同一会话、同一轮、时间全部来自 FakeClock。
    const turnId = h.events[0].turnId;
    expect(turnId).toBe(`turn_${T0}_1`);
    for (const event of h.events) {
      expect(event.ts).toBe(T0);
      expect(event.sessionId).toBe(SESSION);
      expect(event.turnId).toBe(turnId);
    }

    expect(singleEvent(h.events, 'turn.started').payload).toEqual({ userMessage: '你好' });
    // 只有 identity，没有 fact/episode → 三件记忆事件为空但必须发出。
    expect(singleEvent(h.events, 'memory.candidates').payload.items).toEqual([]);
    expect(singleEvent(h.events, 'memory.scored').payload.scores).toEqual([]);
    expect(singleEvent(h.events, 'memory.selected').payload).toEqual({ selectedIds: [], droppedIds: [] });

    const assembled = singleEvent(h.events, 'context.assembled').payload;
    expect(assembled.messageCount).toBe(2); // system + 本轮 user
    expect(assembled.injected).toEqual([
      { id: 'ident_old', layer: 'identity', score: 1, excerpt: '灰子是小帕的主人。' },
      { id: 'ident_new', layer: 'identity', score: 1, excerpt: '回答一律简洁温和。' },
    ]);

    expect(singleEvent(h.events, 'model.requested').payload).toEqual({
      engineId: 'echo',
      messageCount: 2,
      toolCount: 1, // 无设备能力时只有内置 memory.write
    });
    expect(singleEvent(h.events, 'model.responded').payload).toEqual({
      engineId: 'echo',
      finishReason: 'stop',
      toolCallCount: 0,
    });
    expect(singleEvent(h.events, 'turn.finished').payload).toEqual({
      assistantMessage: '[echo] 你好',
      toolRounds: 0,
    });

    // 模型侧上下文组装：system 消息 = 人格 systemPrompt + 记忆块（identity 按声明顺序）。
    expect(h.model.requests).toHaveLength(1);
    const request = h.model.requests[0];
    expect(request.messages.map((message) => message.role)).toEqual(['system', 'user']);
    const systemContent = request.messages[0].content;
    expect(systemContent.startsWith(persona.systemPrompt)).toBe(true);
    expect(systemContent).toContain('## 记忆');
    expect(systemContent).toContain('### 身份（恒注入）');
    const oldAt = systemContent.indexOf(identityOld.content);
    const newAt = systemContent.indexOf(identityNew.content);
    expect(oldAt).toBeGreaterThanOrEqual(0);
    expect(newAt).toBeGreaterThan(oldAt);
    expect(request.messages[1]).toEqual({ role: 'user', content: '你好' });
    expect(request.tools?.map((tool) => tool.name)).toEqual(['memory.write']);

    // 契约 §4：payload 禁含完整 systemPrompt。
    expect(JSON.stringify(h.events)).not.toContain(persona.systemPrompt);
  });
});

/* ------------------------------------------------------------------ */
/* §10.2 脚本多轮工具链                                                 */
/* ------------------------------------------------------------------ */

describe('§10.2 脚本多轮工具链：memory.write → 内核执行 → 结果回注 → 第二轮 stop', () => {
  it('tool.started / tool.finished / memory.written 齐备，写入的记忆进入下一轮上下文', async () => {
    const memoryContent = '灰子喜欢手冲咖啡，不加糖。';
    const writeCall: ToolCall = {
      id: 'call_mem_1',
      name: 'memory.write',
      arguments: { layer: 'fact', content: memoryContent, keywords: ['咖啡', '喜欢'] },
    };
    const script: ModelResponse[] = [
      { content: null, toolCalls: [writeCall], finishReason: 'tool_calls' },
      { content: '记住了：你喜欢手冲咖啡，不加糖。', toolCalls: [], finishReason: 'stop' },
    ];
    const h = await startKernel({ model: new EchoEngine(script), persona: makePersona({ id: 'accept-toolchain' }) });

    const reply = await h.kernel.run('我喜欢喝手冲咖啡，记住这件事。');
    expect(reply).toBe(script[1].content);

    const expectedId = 'mem_' + contentHash('fact:' + memoryContent);
    expect(memoryId('fact', memoryContent)).toBe(expectedId);

    expect(singleEvent(h.events, 'tool.started').payload).toEqual({ callId: 'call_mem_1', name: 'memory.write' });
    expect(singleEvent(h.events, 'memory.written').payload).toEqual({ id: expectedId, layer: 'fact' });

    const toolFinished = singleEvent(h.events, 'tool.finished');
    expect(toolFinished.payload.callId).toBe('call_mem_1');
    expect(toolFinished.payload.name).toBe('memory.write');
    expect(toolFinished.payload.ok).toBe(true);
    expect(toolFinished.payload.error).toBeUndefined();

    // 工具链顺序：started → 写入 → finished → 第二轮 model.responded → （turn 末 flush）→ turn.finished。
    const types = h.events.map((event) => event.type);
    const startedAt = types.indexOf('tool.started');
    const writtenAt = types.indexOf('memory.written');
    const finishedAt = types.indexOf('tool.finished');
    const lastRespondedAt = types.lastIndexOf('model.responded');
    const embeddedAt = types.indexOf('memory.embedded');
    const turnFinishedAt = types.indexOf('turn.finished');
    expect(writtenAt).toBeGreaterThan(startedAt);
    expect(finishedAt).toBeGreaterThan(writtenAt);
    expect(lastRespondedAt).toBeGreaterThan(finishedAt);
    expect(embeddedAt).toBeGreaterThan(lastRespondedAt);
    expect(turnFinishedAt).toBeGreaterThan(embeddedAt);
    expect(eventsOf(h.events, 'model.responded')).toHaveLength(2);

    // 结果回注：第二轮请求里 assistant(toolCalls) + tool 结果两条消息都在。
    expect(h.model.requests).toHaveLength(2);
    const second = h.model.requests[1];
    expect(second.messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(second.messages[2].toolCalls?.[0]).toEqual(writeCall);
    const toolMessage = second.messages[3];
    expect(toolMessage.toolCallId).toBe('call_mem_1');
    const toolPayload = JSON.parse(toolMessage.content) as { ok: boolean; result: { id: string; layer: string } };
    expect(toolPayload).toEqual({ ok: true, result: { id: expectedId, layer: 'fact' } });

    // 写入的记忆在第二轮 select 时已是候选（并因唯一候选被注入下一轮 system）。
    const assembled = eventsOf(h.events, 'context.assembled');
    expect(assembled).toHaveLength(2);
    expect(assembled[1].payload.injected.some((item) => item.id === expectedId)).toBe(true);
    // 每步 select 都发三件记忆事件；第二轮（结果回注后）的 selected 应含刚写入的记忆。
    const secondRoundSelection = eventsOf(h.events, 'memory.selected').at(-1)!;
    expect(secondRoundSelection.payload.selectedIds).toEqual([expectedId]);

    // 持久化：记忆落库（含来源），turn 末 flush 后带确定性向量与标记。
    const saved = await h.storage.getMemory(expectedId);
    expect(saved).not.toBeNull();
    expect(saved!.layer).toBe('fact');
    expect(saved!.content).toBe(memoryContent);
    expect(saved!.keywords).toEqual(['咖啡', '喜欢']);
    expect(saved!.createdAt).toBe(T0);
    expect(saved!.updatedAt).toBe(T0);
    expect(saved!.source).toEqual({ sessionId: SESSION, turnId: singleEvent(h.events, 'turn.finished').turnId });
    expect(saved!.embedding).toBeInstanceOf(Float32Array);
    expect(saved!.embedding!.length).toBe(EMBEDDING_DIM);
    expect(saved!.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);

    const embedded = singleEvent(h.events, 'memory.embedded').payload;
    expect(embedded).toEqual({ ids: [expectedId], embeddingModel: FAKE_EMBEDDING_MODEL, cached: 0 });

    const finished = singleEvent(h.events, 'turn.finished').payload;
    expect(finished).toEqual({ assistantMessage: script[1].content, toolRounds: 1 });
  });
});

/* ------------------------------------------------------------------ */
/* §10.3 持久化恢复                                                     */
/* ------------------------------------------------------------------ */

describe('§10.3 持久化恢复：FileStorage 下新内核实例 loadState 恢复会话转录', () => {
  it('重启后记得上一轮说过的话（新存储实例 + 新内核实例）', async () => {
    const persona = makePersona({ id: 'accept-persist' });
    const sessionId: SessionId = 'accept_m1_persist';

    const first = await startKernel({ persona, sessionId });
    const reply1 = await first.kernel.run('我叫灰子，记住这个名字。');
    expect(reply1).toBe('[echo] 我叫灰子，记住这个名字。');

    // 第二个内核实例：新的 FileStorage 实例读同一个目录（证明走上层落盘恢复，而非内存残留）。
    const second = await startKernel({ persona, sessionId, storage: new FileStorage(workDir) });
    const reply2 = await second.kernel.run('我叫什么名字？');
    expect(second.kernel.sessionId).toBe(sessionId);
    expect(reply2).toBe('[echo] 我叫什么名字？');

    // 恢复的转录在第二次请求里原样出现（内核把历史 + 新 user 消息一起送给模型）。
    expect(second.model.requests).toHaveLength(1);
    const request = second.model.requests[0];
    expect(request.messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(request.messages[1]).toEqual({ role: 'user', content: '我叫灰子，记住这个名字。' });
    expect(request.messages[2]).toEqual({ role: 'assistant', content: reply1 });
    expect(request.messages[3]).toEqual({ role: 'user', content: '我叫什么名字？' });
    expect(singleEvent(second.events, 'model.requested').payload.messageCount).toBe(4);
    expect(singleEvent(second.events, 'turn.finished').payload.assistantMessage).toBe(reply2);

    // 契约 §1 state key 约定：session:{id}:transcript / agent:personaBinding / agent:persona:{id}。
    const probe = new FileStorage(workDir);
    const transcript = await probe.loadState<ChatMessage[]>(`session:${sessionId}:transcript`);
    expect(transcript?.map((message) => message.content)).toEqual([
      '我叫灰子，记住这个名字。',
      reply1,
      '我叫什么名字？',
      reply2,
    ]);
    const binding = await probe.loadState<EngineBinding>('agent:personaBinding');
    expect(binding?.engineId).toBe('echo');
    const savedPersona = await probe.loadState<PersonaConfig>('agent:persona:accept-persist');
    expect(savedPersona?.id).toBe('accept-persist');
    expect(savedPersona?.displayName).toBe(persona.displayName);
  });
});

/* ------------------------------------------------------------------ */
/* §10.4 注入取舍                                                       */
/* ------------------------------------------------------------------ */

describe('§10.4 注入取舍：20 条 fact/episode 的混合检索并集 + 三项打分 + 双预算截断', () => {
  it('候选集 = 关键词 top-k ∪ 向量 top-k（并集，排除 identity）', async () => {
    const query = 'alpha beta gamma delta';
    const queryKeywords = extractKeywords(query);
    expect(queryKeywords).toEqual(['alpha', 'beta', 'gamma', 'delta']);

    const pool: MemoryItem[] = [];
    for (let i = 0; i < 20; i++) {
      const content = `item-${String(i).padStart(2, '0')}-` + 'x'.repeat(6 + (i % 4) * 8);
      // m00：词面不命中、向量与 query 同向 → 只能由向量侧召回。
      // m19：词面命中、向量与 query 反向 → 不会进向量 top-k。
      const embedding = i === 0 ? fakeEmbed(query) : i === 19 ? negate(fakeEmbed(query)) : fakeEmbed(content);
      pool.push(
        makeMemory({
          id: `m${String(i).padStart(2, '0')}`,
          layer: i % 2 === 0 ? 'episode' : 'fact',
          content,
          keywords: queryKeywords.slice(0, i % 4),
          updatedAt: T0 + i,
          embedding,
        }),
      );
    }
    const identities = [
      makeMemory({ id: 'ident_1', layer: 'identity', content: '身份一', createdAt: T0, embedding: fakeEmbed('身份一') }),
      makeMemory({ id: 'ident_2', layer: 'identity', content: '身份二', createdAt: T0 + 1, embedding: fakeEmbed('身份二') }),
    ];
    await seedMemories(storage, [...identities, ...pool]);

    const h = await startKernel({
      persona: makePersona({ id: 'accept-union', injection: { retrieval: { keywordTopK: 8, vectorTopK: 6 } } }),
    });
    await h.kernel.run(query);

    const candidates = singleEvent(h.events, 'memory.candidates').payload.items;
    const candidateIds = candidates.map((item) => item.id);
    const poolIds = new Set(pool.map((item) => item.id));

    const keywordTop = expectedKeywordTop(pool, query, 8);
    const vectorTop = (await h.vector.search(fakeEmbed(query), 6))
      .map((hit) => hit.id)
      .filter((id) => poolIds.has(id));
    const union = new Set([...keywordTop, ...vectorTop]);

    expect(new Set(candidateIds)).toEqual(union);
    expect(candidateIds.length).toBeGreaterThan(keywordTop.length); // 向量侧确实贡献了词面外的候选
    expect(candidateIds).toContain('m00'); // 纯向量召回
    expect(candidateIds).toContain('m19'); // 纯关键词召回
    expect(candidates.every((item) => poolIds.has(item.id))).toBe(true);
    expect(candidates.filter((item) => item.layer === 'identity')).toHaveLength(0);
    for (const candidate of candidates) {
      expect(candidate.layer).toBe(pool.find((item) => item.id === candidate.id)!.layer);
    }

    // memory.scored 覆盖全部候选，逐项给三个分值与最终 score。
    const scored = singleEvent(h.events, 'memory.scored').payload.scores;
    expect(new Set(scored.map((entry) => entry.id))).toEqual(union);
    const m00 = scored.find((entry) => entry.id === 'm00')!;
    expect(m00.relevance).toBe(0);
    expect(m00.similarity).toBeCloseTo(1, 6);
    const m19 = scored.find((entry) => entry.id === 'm19')!;
    expect(m19.relevance).toBeCloseTo(3 / 4, 6);
    expect(m19.similarity).toBeCloseTo(-1, 6);

    // selected / dropped 恰是候选集的一个划分。
    const selection = singleEvent(h.events, 'memory.selected').payload;
    expect(new Set([...selection.selectedIds, ...selection.droppedIds])).toEqual(union);
    expect(selection.selectedIds.filter((id) => selection.droppedIds.includes(id))).toEqual([]);
    expect(selection.selectedIds.length).toBeLessThanOrEqual(8);
  });

  it('三项打分按公式可验；maxItems / maxChars 双预算截断；identity 恒注入不占预算', async () => {
    const query = 'alpha beta gamma delta';
    const queryKeywords = extractKeywords(query);
    const queryVec = fakeEmbed(query);

    const pool: MemoryItem[] = [];
    for (let i = 0; i < 12; i++) {
      const content = 'y'.repeat(10 + i * 3);
      pool.push(
        makeMemory({
          id: `b${String(i).padStart(2, '0')}`,
          layer: i % 2 === 0 ? 'episode' : 'fact',
          content,
          keywords: queryKeywords.slice(0, 1 + (i % 4)),
          updatedAt: T0,
          // 所有条目与 query 同向：similarity 恒 1，分值差异只来自 relevance。
          embedding: fakeEmbed(query),
        }),
      );
    }
    const identities = [
      makeMemory({ id: 'ident_a', layer: 'identity', content: 'z'.repeat(100), createdAt: T0, embedding: fakeEmbed('ident_a') }),
      makeMemory({ id: 'ident_b', layer: 'identity', content: 'w'.repeat(100), createdAt: T0 + 1, embedding: fakeEmbed('ident_b') }),
    ];
    await seedMemories(storage, [...identities, ...pool]);
    const byId = indexById(pool);

    const charPersona = makePersona({ id: 'accept-budget-chars', injection: { maxItems: 8, maxChars: 70 } });
    const charPolicy = charPersona.memoryPolicy.injection;
    const h = await startKernel({ persona: charPersona });
    await h.kernel.run(query);

    const scored = singleEvent(h.events, 'memory.scored').payload.scores;
    expect(scored).toHaveLength(12);

    // 逐项复算契约 §8 公式：relevance / similarity / freshness / score。
    for (const entry of scored) {
      const item = byId.get(entry.id)!;
      const expectedRelevance = keywordOverlap(item.keywords, queryKeywords);
      const expectedSimilarity = cosine(item.embedding!, queryVec);
      const ageHours = Math.max(0, T0 - item.updatedAt) / HOUR;
      const halfLife = item.layer === 'fact' ? 168 : 24;
      const expectedFreshness = Math.pow(0.5, ageHours / halfLife);
      expect(entry.relevance).toBeCloseTo(expectedRelevance, 10);
      expect(entry.similarity).toBeCloseTo(expectedSimilarity, 10);
      expect(entry.freshness).toBeCloseTo(expectedFreshness, 10);
      expect(entry.score).toBeCloseTo(
        0.4 * expectedRelevance + 0.3 * expectedSimilarity + 0.3 * expectedFreshness,
        10,
      );
    }

    // 预算截断：按 score 降序 → updatedAt 降序 → id 升序取前缀。
    const selection = singleEvent(h.events, 'memory.selected').payload;
    expect(selection.selectedIds).toEqual(replaySelection(scored, byId, charPolicy));
    expect(selection.selectedIds).toEqual(['b03', 'b07']);
    expect(selection.selectedIds.length).toBeLessThanOrEqual(charPolicy.maxItems);
    const selectedChars = selection.selectedIds.reduce((sum, id) => sum + byId.get(id)!.content.length, 0);
    expect(selectedChars).toBe(50);
    // 截断点正确：排在后面的下一条（b11，43 字符）加入就超 maxChars。
    expect(selectedChars + byId.get('b11')!.content.length).toBeGreaterThan(charPolicy.maxChars);
    expect(new Set(selection.droppedIds)).toEqual(
      new Set([...byId.keys()].filter((id) => !selection.selectedIds.includes(id))),
    );

    // identity 恒注入、不参与打分、score 恒为 1，且不占 fact/episode 的 maxChars 预算。
    const injected = singleEvent(h.events, 'context.assembled').payload.injected;
    expect(injected.slice(0, 2).map((entry) => entry.id)).toEqual(['ident_a', 'ident_b']);
    expect(injected.slice(0, 2).every((entry) => entry.layer === 'identity' && entry.score === 1)).toBe(true);
    expect(injected.slice(2).map((entry) => entry.id)).toEqual(selection.selectedIds);
    expect(injected.slice(2).every((entry) => entry.layer === 'fact' || entry.layer === 'episode')).toBe(true);
    const identityChars = identities.reduce((sum, item) => sum + item.content.length, 0);
    expect(identityChars).toBe(200); // 200 > maxChars 70，但选中项仍非空 → identity 未占预算
    expect(selection.selectedIds.length).toBeGreaterThan(0);

    // maxItems 绑定：字符预算充裕时仍裁到 maxItems（3 条 93 字符本可全放）。
    const itemPersona = makePersona({ id: 'accept-budget-items', injection: { maxItems: 2, maxChars: 1200 } });
    const itemPolicy = itemPersona.memoryPolicy.injection;
    const h2 = await startKernel({ persona: itemPersona, sessionId: 'accept_m1_budget_items' });
    await h2.kernel.run(query);
    const selection2 = singleEvent(h2.events, 'memory.selected').payload;
    expect(selection2.selectedIds).toEqual(['b03', 'b07']);
    expect(selection2.selectedIds.length).toBe(itemPolicy.maxItems);
  });

  it('取舍可仅凭事件复现；同分按 updatedAt 降序 → id 升序 tie-break', async () => {
    const query = 'alpha';
    const items = [
      makeMemory({ id: 'm_a', layer: 'fact', content: 'tie item a', keywords: ['alpha'], updatedAt: T0 + 10, embedding: fakeEmbed('tie') }),
      makeMemory({ id: 'm_b', layer: 'fact', content: 'tie item b', keywords: ['alpha'], updatedAt: T0 + 10, embedding: fakeEmbed('tie') }),
      makeMemory({ id: 'm_c', layer: 'fact', content: 'tie item c', keywords: ['alpha'], updatedAt: T0, embedding: fakeEmbed('tie') }),
      makeMemory({ id: 'm_d', layer: 'fact', content: 'tie item d', keywords: ['alpha'], updatedAt: T0, embedding: fakeEmbed('tie') }),
    ];
    await seedMemories(storage, items);
    const byId = indexById(items);
    // 权重退化为只看 relevance：全员同分，纯粹考 tie-break。
    const persona = makePersona({
      id: 'accept-tiebreak',
      injection: { maxItems: 3, maxChars: 1200, weights: { relevance: 1, similarity: 0, freshness: 0 } },
    });
    const policy = persona.memoryPolicy.injection;
    const h = await startKernel({ persona });
    await h.kernel.run(query);

    const candidates = singleEvent(h.events, 'memory.candidates').payload.items;
    const scored = singleEvent(h.events, 'memory.scored').payload.scores;
    const selection = singleEvent(h.events, 'memory.selected').payload;

    expect(new Set(candidates.map((item) => item.id))).toEqual(new Set(scored.map((entry) => entry.id)));
    expect(scored).toHaveLength(4);
    expect(scored.every((entry) => entry.score === 1)).toBe(true);

    // 同分 → updatedAt 降序（T0+10 组在前）→ 同 updatedAt 按 id 升序。
    expect(selection.selectedIds).toEqual(['m_a', 'm_b', 'm_c']);
    expect(selection.droppedIds).toEqual(['m_d']);

    // 仅凭 memory.candidates / memory.scored / memory.selected 三事件复现（tie-break 用存储侧 updatedAt）。
    expect(replaySelection(scored, byId, policy)).toEqual(selection.selectedIds);
    expect(new Set([...selection.selectedIds, ...selection.droppedIds])).toEqual(new Set(candidates.map((item) => item.id)));
  });
});

/* ------------------------------------------------------------------ */
/* §10.5 时间衰减                                                       */
/* ------------------------------------------------------------------ */

describe('§10.5 时间衰减：FakeClock 推进 48h，episode 新鲜度按 24h 半衰期下降', () => {
  it('取舍结果随 episode 新鲜度下降而变化', async () => {
    const query = 'anchor';
    const queryVec = fakeEmbed(query);
    const episode = makeMemory({
      id: 'a_episode',
      layer: 'episode',
      content: '昨天聊到的临时计划',
      keywords: ['anchor'],
      updatedAt: T0,
      embedding: queryVec,
    });
    const fact = makeMemory({
      id: 'b_fact',
      layer: 'fact',
      content: '长期有效的事实',
      keywords: ['anchor'],
      updatedAt: T0 - DAY,
      embedding: queryVec,
    });
    await seedMemories(storage, [episode, fact]);

    const persona = makePersona({ id: 'accept-decay', injection: { maxItems: 1, maxChars: 1200 } });
    const clock = new FakeClock(T0);
    const h = await startKernel({ persona, clock });
    expect(eventsOf(h.events, 'memory.embedded')).toHaveLength(0);

    await h.kernel.run(query);
    const firstSelection = singleEvent(h.events, 'memory.selected').payload;
    const firstScores = singleEvent(h.events, 'memory.scored').payload.scores;
    expect(firstSelection.selectedIds).toEqual(['a_episode']); // T0：episode 更新鲜
    expect(firstScores.find((entry) => entry.id === 'a_episode')!.freshness).toBeCloseTo(1, 10);
    expect(firstScores.find((entry) => entry.id === 'b_fact')!.freshness).toBeCloseTo(Math.pow(0.5, 24 / 168), 10);

    const secondTurnStart = h.events.length;
    clock.advance(48 * HOUR);
    await h.kernel.run(query);
    const secondTurn = h.events.slice(secondTurnStart);

    // 时间戳一律来自 FakeClock。
    expect(singleEvent(secondTurn, 'turn.started').ts).toBe(T0 + 48 * HOUR);

    const secondScores = singleEvent(secondTurn, 'memory.scored').payload.scores;
    const episodeAfter = secondScores.find((entry) => entry.id === 'a_episode')!;
    const factAfter = secondScores.find((entry) => entry.id === 'b_fact')!;
    // episode halfLife 24h：48h = 两个半衰期 → 0.25；fact 168h：72h → 0.5^(72/168)。
    expect(episodeAfter.freshness).toBeCloseTo(0.25, 10);
    expect(factAfter.freshness).toBeCloseTo(Math.pow(0.5, 72 / 168), 10);
    expect(episodeAfter.score).toBeCloseTo(0.4 + 0.3 * 1 + 0.3 * 0.25, 10);
    expect(factAfter.score).toBeCloseTo(0.4 + 0.3 * 1 + 0.3 * Math.pow(0.5, 72 / 168), 10);
    expect(episodeAfter.score).toBeLessThan(factAfter.score);

    const secondSelection = singleEvent(secondTurn, 'memory.selected').payload;
    expect(secondSelection.selectedIds).toEqual(['b_fact']);
    expect(secondSelection.droppedIds).toEqual(['a_episode']);
    expect(secondSelection.selectedIds).not.toEqual(firstSelection.selectedIds);
  });
});

/* ------------------------------------------------------------------ */
/* §10.6 权限拒绝不崩                                                   */
/* ------------------------------------------------------------------ */

describe('§10.6 权限拒绝不崩：Mock 设备能力 denied → 工具错误回注 → loop 正常收尾', () => {
  it('permission_denied 以工具结果回注，turn.finished 仍发出', async () => {
    const device = new RecordingDevice({ permissionResponse: 'denied' });
    const script: ModelResponse[] = [
      {
        content: null,
        toolCalls: [{ id: 'call_calendar', name: 'calendar.read', arguments: { date: '2026-12-02' } }],
        finishReason: 'tool_calls',
      },
      { content: '这次没拿到日历权限，读不到日程。可以在设置里授权后我再试。', toolCalls: [], finishReason: 'stop' },
    ];
    const persona = makePersona({ id: 'accept-permission', capabilities: ['calendar.read', 'alarm.create'] });
    const h = await startKernel({ persona, device, model: new EchoEngine(script) });

    const reply = await h.kernel.run('看看我今天的日程');
    expect(reply).toBe(script[1].content);

    expect(singleEvent(h.events, 'tool.started').payload).toEqual({ callId: 'call_calendar', name: 'calendar.read' });
    const finished = singleEvent(h.events, 'tool.finished').payload;
    expect(finished.ok).toBe(false);
    expect(finished.callId).toBe('call_calendar');
    expect(finished.error?.code).toBe('permission_denied');

    // 工具失败不进错误通道、不产生 notice；loop 不发散。
    expect(eventsOf(h.events, 'error')).toHaveLength(0);
    expect(eventsOf(h.events, 'notice')).toHaveLength(0);

    // 权限申请发生，真正的能力调用没有发生（denied → 直接以工具错误回注）。
    expect(device.permissionRequests).toEqual(['calendar.read']);
    expect(device.invocations).toHaveLength(0);

    // 错误回注第二轮上下文。
    expect(h.model.requests).toHaveLength(2);
    const second = h.model.requests[1];
    expect(second.messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    const toolMessage = second.messages[3];
    expect(toolMessage.toolCallId).toBe('call_calendar');
    const injected = JSON.parse(toolMessage.content) as { ok: boolean; error: { code: string } };
    expect(injected.ok).toBe(false);
    expect(injected.error.code).toBe('permission_denied');

    // 工具注册表 = 人格 capabilities 白名单 ∩ 设备实际可用能力（契约 §5）。
    expect(h.model.requests[0].tools?.map((tool) => tool.name)).toEqual([
      'memory.write',
      'calendar.read',
      'alarm.create',
    ]);

    const turnFinished = singleEvent(h.events, 'turn.finished').payload;
    expect(turnFinished.assistantMessage).toBe(script[1].content);
    expect(turnFinished.toolRounds).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* §10.7 嵌入队列与缓存                                                 */
/* ------------------------------------------------------------------ */

describe('§10.7 嵌入队列与缓存：25 条切 20+5 两批；同内容重写命中哈希缓存', () => {
  it('memory.embedded 齐备，id 由 layer+content 哈希决定，重复写入 upsert 去重且不重算', async () => {
    const writes = Array.from({ length: 25 }, (_, i) => ({
      layer: (i % 2 === 0 ? 'fact' : 'episode') as MemoryLayer,
      content: `批量记忆 ${i}：灰子的第 ${i} 个偏好`,
    }));
    const writeBatch = (tag: string): ModelResponse => ({
      content: null,
      toolCalls: writes.map((write, i) => ({
        id: `call_${tag}_${i}`,
        name: 'memory.write',
        arguments: { layer: write.layer, content: write.content },
      })),
      finishReason: 'tool_calls',
    });
    const script: ModelResponse[] = [
      writeBatch('a'),
      { content: '这 25 件事都记下了。', toolCalls: [], finishReason: 'stop' },
      writeBatch('b'),
      { content: '嗯，这些我早就记着了。', toolCalls: [], finishReason: 'stop' },
    ];
    const vector = new InMemoryVectorIndex();
    const h = await startKernel({
      model: new EchoEngine(script),
      vector,
      persona: makePersona({ id: 'accept-embed-queue' }),
    });

    const expectedIds = writes.map((write) => memoryId(write.layer, write.content));
    expect(new Set(expectedIds).size).toBe(25);
    const memoryBatchSizes = (): number[] =>
      h.model.embedBatches.filter((batch) => batch.length > 1).map((batch) => batch.length);

    await h.kernel.run('把这些都记下来');

    expect(eventsOf(h.events, 'memory.written')).toHaveLength(25);
    expect(eventsOf(h.events, 'memory.written').map((event) => event.payload.id)).toEqual(expectedIds);
    // 25 条记忆按单次 ≤20 切成 20 + 5 两批（长度 1 的批次是 query 嵌入）。
    expect(memoryBatchSizes()).toEqual([20, 5]);

    const embeddedFirst = eventsOf(h.events, 'memory.embedded');
    expect(embeddedFirst).toHaveLength(1);
    expect(new Set(embeddedFirst[0].payload.ids)).toEqual(new Set(expectedIds));
    expect(embeddedFirst[0].payload.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    expect(embeddedFirst[0].payload.cached).toBe(0);

    const stored = await h.storage.queryMemory({});
    expect(stored).toHaveLength(25);
    expect(new Set(stored.map((item) => item.id))).toEqual(new Set(expectedIds));
    for (const item of stored) {
      expect(item.embedding).toBeInstanceOf(Float32Array);
      expect(item.embedding!.length).toBe(EMBEDDING_DIM);
      expect(item.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    }
    expect(vector.size).toBe(25);

    // 第二轮：同 layer + 同 content 写入 → 同 id（upsert 去重）；内容哈希缓存命中，不重算嵌入。
    await h.kernel.run('再记一遍这些偏好');
    expect(eventsOf(h.events, 'memory.written')).toHaveLength(50);
    const embeddedAll = eventsOf(h.events, 'memory.embedded');
    expect(embeddedAll).toHaveLength(2);
    expect(new Set(embeddedAll[1].payload.ids)).toEqual(new Set(expectedIds));
    expect(embeddedAll[1].payload.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    expect(embeddedAll[1].payload.cached).toBe(25);
    expect(memoryBatchSizes()).toEqual([20, 5]); // 没有新的记忆批量嵌入

    const storedAfter = await h.storage.queryMemory({});
    expect(storedAfter).toHaveLength(25); // 去重后仍是 25 条
    expect(vector.size).toBe(25);
    expect(memoryId('fact', 'x')).toBe('mem_' + contentHash('fact:x'));
    const turnFinishes = eventsOf(h.events, 'turn.finished');
    expect(turnFinishes).toHaveLength(2); // 两轮各收尾一次
    expect(turnFinishes.every((event) => event.payload.toolRounds === 1)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* §10.8 索引重建                                                       */
/* ------------------------------------------------------------------ */

describe('§10.8 索引重建：embeddingModel 标记变更 → 清空索引 + 全量重排', () => {
  it('标记不符的记忆被清出索引并全量重算；标记相符时只重灌索引', async () => {
    const items = Array.from({ length: 5 }, (_, i) =>
      makeMemory({
        id: `r${i}`,
        layer: 'fact',
        content: `旧标记记忆 ${i}`,
        keywords: ['anchor'],
        updatedAt: T0,
        embedding: fakeEmbed(`旧标记记忆 ${i}`),
      }),
    );
    await seedMemories(storage, items);
    const vector = new RecordingVectorIndex();
    // 预置「上一次运行留下的索引」，清空动作才可观察。
    for (const item of items) await vector.upsert(item.id, item.embedding!);
    expect(vector.size).toBe(5);
    vector.reset();

    // 契约冻结澄清（§2）：假向量标记必须与真实模型标记不同，否则切换引擎不触发重建。
    expect(FAKE_EMBEDDING_MODEL).not.toBe(TOKENDANCE_EMBEDDING_MARKER);

    const h = await startKernel({
      persona: makePersona({ id: 'accept-rebuild' }),
      vector,
      model: new MarkerModel(new EchoEngine(), TOKENDANCE_EMBEDDING_MARKER),
    });

    expect(h.model.embeddingModel).toBe(TOKENDANCE_EMBEDDING_MARKER);
    // 清空索引：标记不符的 id 逐项 remove。
    expect(vector.removals).toHaveLength(1);
    expect([...vector.removals[0]].sort()).toEqual(items.map((item) => item.id).sort());
    // 全量重排：一次 5 条的记忆嵌入批量，memory.embedded 带新标记、cached 0。
    expect(h.model.embedBatches.filter((batch) => batch.length > 1).map((batch) => batch.length)).toEqual([5]);
    const embedded = singleEvent(h.events, 'memory.embedded').payload;
    expect(embedded.embeddingModel).toBe(TOKENDANCE_EMBEDDING_MARKER);
    expect(embedded.cached).toBe(0);
    expect(new Set(embedded.ids)).toEqual(new Set(items.map((item) => item.id)));

    // 双写一致：Storage 侧的 embedding / 标记与新索引一致。
    for (const item of items) {
      const saved = await h.storage.getMemory(item.id);
      expect(saved).not.toBeNull();
      expect(saved!.embeddingModel).toBe(TOKENDANCE_EMBEDDING_MARKER);
      expect(saved!.embedding).toBeInstanceOf(Float32Array);
      expect(saved!.embedding!.length).toBe(EMBEDDING_DIM);
      const hit = await vector.search(saved!.embedding!, 1);
      expect(hit[0].id).toBe(item.id);
    }
    expect(vector.size).toBe(5);

    // 标记未变：重启只重灌索引，不重算、不再清空。
    const h2 = await startKernel({
      persona: makePersona({ id: 'accept-rebuild' }),
      vector,
      model: new MarkerModel(new EchoEngine(), TOKENDANCE_EMBEDDING_MARKER),
      sessionId: 'accept_m1_rebuild_again',
    });
    expect(vector.removals).toHaveLength(1);
    expect(h2.model.embedBatches.filter((batch) => batch.length > 1)).toHaveLength(0);
    expect(eventsOf(h2.events, 'memory.embedded')).toHaveLength(0);
  });

  it('维度不符的向量写入 / 检索抛 vector_dim_mismatch', async () => {
    const index = new InMemoryVectorIndex();
    expect(index.dim).toBe(EMBEDDING_DIM);
    await index.upsert('ok', fakeEmbed('ok'));
    expect((await index.search(fakeEmbed('ok'), 5)).map((hit) => hit.id)).toEqual(['ok']);

    const bad = new Float32Array(EMBEDDING_DIM / 2);
    const upsertError = await index.upsert('bad', bad).then(() => null, (error: unknown) => error);
    expect(upsertError).toBeInstanceOf(AdapterError);
    expect((upsertError as AdapterError).code).toBe('vector_dim_mismatch');

    const searchError = await index.search(bad, 5).then(() => null, (error: unknown) => error);
    expect(searchError).toBeInstanceOf(AdapterError);
    expect((searchError as AdapterError).code).toBe('vector_dim_mismatch');
  });
});

/* ------------------------------------------------------------------ */
/* §10.9 凭据缺失不崩                                                   */
/* ------------------------------------------------------------------ */

describe('§10.9 凭据缺失不崩：auth.status 为 null → auth_required notice（不进错误通道）', () => {
  it('内核兜底人格化引导，loop 正常收尾且引导语落库', async () => {
    const auth = new MockAuth();
    const h = await startKernel({
      model: new AuthGatedModel(auth),
      persona: makePersona({ id: 'accept-auth' }),
    });

    const reply = await h.kernel.run('在吗');
    expect(auth.statusCalls).toBeGreaterThan(0);

    const notices = eventsOf(h.events, 'notice');
    expect(notices).toHaveLength(1);
    expect(notices[0].payload.kind).toBe('auth_required');
    expect(notices[0].payload.message).toContain('未绑定');

    // 可恢复失败不进错误通道（ADR-004 / 契约 §0.4）。
    expect(eventsOf(h.events, 'error')).toHaveLength(0);

    const finished = singleEvent(h.events, 'turn.finished').payload;
    expect(finished.toolRounds).toBe(0);
    expect(reply).toBe(finished.assistantMessage);
    // 人格化引导绑定，不是通用错误致歉文案。
    expect(finished.assistantMessage).toContain('绑定');
    expect(finished.assistantMessage).toContain('API Key');
    expect(finished.assistantMessage).not.toContain('稍后再试试');

    // 兜底发言作为一条 assistant 消息落库（重启后仍可见）。
    const transcript = await h.storage.loadState<ChatMessage[]>(`session:${SESSION}:transcript`);
    expect(transcript?.at(-1)).toEqual({ role: 'assistant', content: finished.assistantMessage });
    expect(transcript).toHaveLength(2); // user + 兜底 assistant
  });

  /**
   * 修复记录（2026-12-02，D1）：真实链路里没有凭据时嵌入同样失败（TokenDanceModel.embed 无 Key 抛
   * auth_required；BridgeModel.embed 经 net.embed 由 Kotlin 侧回 auth_required）。修复前 select() 内的
   * model.embed 不在 try/catch 内，异常直接抛穿 run()，既没有 notice 也没有 turn.finished，违反契约
   * §0.4 / §10.9。修复后 injector 嵌入失败降级为纯关键词检索（similarity 记 0）并发 notice，loop 流程不动。
   */
  it('凭据缺失时嵌入也失败，loop 仍应正常收尾（契约 §10.9）', async () => {
    const auth = new MockAuth();
    const h = await startKernel({
      model: new AuthGatedModel(auth, true),
      persona: makePersona({ id: 'accept-auth-embed' }),
    });

    // 契约：loop 不崩（run 正常 resolve，无未捕获 reject）。
    const reply = await h.kernel.run('在吗');
    expect(reply).toBeTruthy();

    // 嵌入失败一次 + 模型补全失败一次，两者都是可恢复失败 → 各发一条 notice，均不进错误通道。
    const notices = eventsOf(h.events, 'notice');
    expect(notices).toHaveLength(2);
    expect(notices.every((event) => event.payload.kind === 'auth_required')).toBe(true);
    expect(notices[0].payload.message).toContain('未绑定');
    expect(eventsOf(h.events, 'error')).toHaveLength(0);

    // loop 正常收尾，兜底人格化发言与 run() 返回值一致。
    const finished = singleEvent(h.events, 'turn.finished').payload;
    expect(finished.toolRounds).toBe(0);
    expect(finished.assistantMessage).toBe(reply);
    expect(finished.assistantMessage).toContain('绑定');

    // 转录落检查点：user + 兜底 assistant（重启后仍可见）。
    const transcript = await h.storage.loadState<ChatMessage[]>(`session:${SESSION}:transcript`);
    expect(transcript?.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(transcript?.at(-1)).toEqual({ role: 'assistant', content: finished.assistantMessage });
  });
});
