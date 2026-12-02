import { describe, expect, it } from 'vitest';
import { AdapterError, EchoEngine, EmbeddingQueue, EventBus, FAKE_EMBEDDING_MODEL, fakeEmbed } from '@openpa/core';
import type {
  ClockAdapter,
  KernelEvent,
  MemoryItem,
  ModelAdapter,
  ModelRequest,
  ModelResponse,
  VectorIndexAdapter,
} from '@openpa/core';
import { FakeClock, InMemoryVectorIndex } from '@openpa/adapters';
import { TestMemoryStorage, collectEvents, makeItem } from '../../../tests/helpers.js';

const T0 = 1_700_000_000_000;
const SESSION = 'queue_test';

/** 可编程嵌入替身：按调用序决定返回向量或抛错（无网络 / 无 sleep）。 */
class ScriptedEmbedModel implements ModelAdapter {
  readonly engineId = 'echo';
  readonly embeddingModel = FAKE_EMBEDDING_MODEL;
  readonly batches: string[][] = [];

  constructor(
    private readonly behavior: (texts: string[], callIndex: number) => Float32Array[] = (texts) => texts.map((t) => fakeEmbed(t)),
  ) {}

  async complete(_req: ModelRequest): Promise<ModelResponse> {
    return { content: 'ok', toolCalls: [], finishReason: 'stop' };
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    const callIndex = this.batches.length;
    this.batches.push([...texts]);
    return this.behavior(texts, callIndex);
  }
}

/** 可编程 putMemory 失败的存储替身。 */
class FlakyStorage extends TestMemoryStorage {
  readonly putCalls: string[] = [];

  constructor(private readonly putFail?: (id: string) => Error | null) {
    super();
  }

  override async putMemory(item: MemoryItem): Promise<void> {
    this.putCalls.push(item.id);
    const err = this.putFail?.(item.id);
    if (err) throw err;
    await super.putMemory(item);
  }
}

/** 可编程 upsert / remove 失败的向量索引替身。 */
class ScriptedVectorIndex extends InMemoryVectorIndex {
  readonly upsertCalls: string[] = [];
  readonly removeCalls: string[][] = [];

  constructor(
    private readonly failUpsert?: (id: string) => Error | null,
    private readonly failRemove?: Error,
  ) {
    super();
  }

  override async upsert(id: string, vector: Float32Array): Promise<void> {
    this.upsertCalls.push(id);
    const err = this.failUpsert?.(id);
    if (err) throw err;
    await super.upsert(id, vector);
  }

  override async remove(ids: string[]): Promise<void> {
    this.removeCalls.push([...ids]);
    if (this.failRemove) throw this.failRemove;
    await super.remove(ids);
  }
}

function queueHarness(
  opts: { model?: ModelAdapter; storage?: TestMemoryStorage; vector?: VectorIndexAdapter; clock?: ClockAdapter } = {},
) {
  const model = opts.model ?? new EchoEngine();
  const storage = opts.storage ?? new TestMemoryStorage();
  const vector = opts.vector ?? new InMemoryVectorIndex();
  const clock = opts.clock ?? new FakeClock(T0);
  const bus = new EventBus();
  const events = collectEvents(bus);
  const queue = new EmbeddingQueue({ model, storage, vector, clock }, bus, SESSION);
  return { model, storage, vector, clock, events, queue };
}

function batchItems(count: number, prefix = 'm'): MemoryItem[] {
  return Array.from({ length: count }, (_, i) =>
    makeItem(`${prefix}${i}`, 'fact', `${prefix} 的记忆内容 ${i}`, { keywords: ['k'], updatedAt: T0 + i }),
  );
}

function eventsOf<T extends KernelEvent['type']>(events: KernelEvent[], type: T): Extract<KernelEvent, { type: T }>[] {
  return events.filter((event): event is Extract<KernelEvent, { type: T }> => event.type === type);
}

describe('EmbeddingQueue flush 错误兜底（契约 §0.4 / §10.9：嵌入 / 索引失败不抛穿）', () => {
  it('批内嵌入失败 → 该批重新入队 + notice，后续批次照常成功；重试后补齐', async () => {
    const model = new ScriptedEmbedModel((texts, callIndex) => {
      if (callIndex === 0) throw new AdapterError('auth_required', 'TokenDance API Key 未绑定');
      return texts.map((text) => fakeEmbed(text));
    });
    const h = queueHarness({ model });
    const items = batchItems(25);
    for (const item of items) h.queue.enqueue(item);

    await expect(h.queue.flush('t1')).resolves.toBeUndefined();

    // 25 条 ⇒ 20 + 5 两批；第一批失败不留丢项。
    expect(model.batches.map((batch) => batch.length)).toEqual([20, 5]);
    expect(h.queue.pendingCount).toBe(20);
    const notices = eventsOf(h.events, 'notice');
    expect(notices).toHaveLength(1);
    expect(notices[0].payload.kind).toBe('auth_required');
    expect(eventsOf(h.events, 'error')).toHaveLength(0);

    // 后续批次仍成功：缓存 + 双写 + memory.embedded（只报成功的 5 条）。
    const embeddedFirst = eventsOf(h.events, 'memory.embedded');
    expect(embeddedFirst).toHaveLength(1);
    expect(new Set(embeddedFirst[0].payload.ids)).toEqual(new Set(items.slice(20).map((item) => item.id)));
    expect(embeddedFirst[0].payload.cached).toBe(0);
    expect(h.storage.memories.size).toBe(5);
    expect(await h.storage.getMemory(items[0].id)).toBeNull(); // 失败批次尚未双写

    // 下一次 flush 重试失败批次，全部补齐。
    await expect(h.queue.flush('t2')).resolves.toBeUndefined();
    expect(model.batches.map((batch) => batch.length)).toEqual([20, 5, 20]);
    expect(h.queue.pendingCount).toBe(0);
    expect(h.storage.memories.size).toBe(25);
    const embeddedAll = eventsOf(h.events, 'memory.embedded');
    expect(embeddedAll).toHaveLength(2);
    expect(new Set(embeddedAll[1].payload.ids)).toEqual(new Set(items.slice(0, 20).map((item) => item.id)));
  });

  it('全部批次失败 → 全部重新入队，不发 memory.embedded（避免误导）', async () => {
    const model = new ScriptedEmbedModel(() => {
      throw new AdapterError('model_unavailable', '嵌入服务不可用', true);
    });
    const h = queueHarness({ model });
    const items = batchItems(3);
    for (const item of items) h.queue.enqueue(item);

    await expect(h.queue.flush('t1')).resolves.toBeUndefined();

    expect(h.queue.pendingCount).toBe(3);
    expect(eventsOf(h.events, 'memory.embedded')).toHaveLength(0);
    const errors = eventsOf(h.events, 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].payload).toEqual({ code: 'model_unavailable', message: '嵌入服务不可用', retryable: true });
    expect(h.storage.memories.size).toBe(0);
  });

  it('双写失败 → 保留原错误码发 error，跳过该项继续，不抛穿、不无限重排', async () => {
    const storage = new FlakyStorage((id) =>
      id === 'm1' ? new AdapterError('storage_unavailable', '磁盘不可用', true) : null,
    );
    const vector = new ScriptedVectorIndex((id) =>
      id === 'm2' ? new AdapterError('vector_dim_mismatch', '维度不符') : null,
    );
    const model = new ScriptedEmbedModel();
    const h = queueHarness({ model, storage, vector });
    const items = batchItems(4);
    for (const item of items) h.queue.enqueue(item);

    await expect(h.queue.flush('t1')).resolves.toBeUndefined();

    const errors = eventsOf(h.events, 'error');
    expect(errors.map((event) => event.payload.code)).toEqual(['storage_unavailable', 'vector_dim_mismatch']);
    expect(errors[0].payload.retryable).toBe(true);
    // putMemory 失败项不进入 vector.upsert；upsert 失败项已入存储（双写前半成功）。
    expect(vector.upsertCalls).toEqual(['m0', 'm2', 'm3']);
    // 失败项不被无限重排。
    expect(h.queue.pendingCount).toBe(0);
    // memory.embedded 只报双写成功的项。
    const embedded = eventsOf(h.events, 'memory.embedded');
    expect(embedded).toHaveLength(1);
    expect(embedded[0].payload.ids).toEqual(['m0', 'm3']);
    expect(h.storage.memories.size).toBe(3);
  });
});

describe('EmbeddingQueue syncIndex 错误兜底（启动不因嵌入 / 索引适配器错误 reject）', () => {
  it('单项 vector.upsert 失败 → 该项重排 + error 事件，不抛穿', async () => {
    const storage = new TestMemoryStorage();
    const ok = makeItem('ok', 'fact', 'ok 的记忆内容', { embedded: true });
    const bad = makeItem('bad', 'fact', 'bad 的记忆内容', { embedded: true });
    await storage.putMemory(ok);
    await storage.putMemory(bad);
    const vector = new ScriptedVectorIndex((id) =>
      id === 'bad' ? new AdapterError('vector_dim_mismatch', '维度不符') : null,
    );
    const model = new ScriptedEmbedModel();
    const h = queueHarness({ model, storage, vector });

    await expect(h.queue.syncIndex('t1')).resolves.toBeUndefined();

    // 标记相符的向量先重灌；失败项按 stale 处理（清索引 + 重排后由 flush 重算，再次 upsert 仍失败则报错跳过）。
    expect(vector.upsertCalls).toEqual(['bad', 'ok', 'bad']);
    expect(vector.removeCalls).toEqual([['bad']]);
    expect(model.batches).toEqual([['bad 的记忆内容']]);
    const errors = eventsOf(h.events, 'error');
    expect(errors).toHaveLength(2);
    expect(errors.every((event) => event.payload.code === 'vector_dim_mismatch')).toBe(true);
    expect(eventsOf(h.events, 'notice')).toHaveLength(0);
    expect(eventsOf(h.events, 'memory.embedded')).toHaveLength(0);
    expect(h.queue.pendingCount).toBe(0);
  });

  it('vector.remove 失败 → error 事件，不抛穿；重排仍完成', async () => {
    const storage = new TestMemoryStorage();
    const stale = makeItem('old', 'fact', '旧标记的记忆内容', { embedded: true, marker: 'other-model@1024' });
    await storage.putMemory(stale);
    const vector = new ScriptedVectorIndex(undefined, new AdapterError('vector_unavailable', '索引不可用', true));
    const model = new ScriptedEmbedModel();
    const h = queueHarness({ model, storage, vector });

    await expect(h.queue.syncIndex('t1')).resolves.toBeUndefined();

    const errors = eventsOf(h.events, 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].payload).toEqual({ code: 'vector_unavailable', message: '索引不可用', retryable: true });
    // 标记不符 → 重排 + 用当前模型重算并双写；memory.embedded 带新标记。
    const embedded = eventsOf(h.events, 'memory.embedded');
    expect(embedded).toHaveLength(1);
    expect(embedded[0].payload).toEqual({
      ids: ['old'],
      embeddingModel: FAKE_EMBEDDING_MODEL,
      cached: 0,
    });
    expect((await storage.getMemory('old'))!.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    expect(h.queue.pendingCount).toBe(0);
  });
});

describe('EmbeddingQueue 切批与缓存回归（成功路径行为不变）', () => {
  it('25 条切 20+5；同内容重写命中缓存不重算', async () => {
    const model = new ScriptedEmbedModel();
    const h = queueHarness({ model });
    const items = batchItems(25);
    for (const item of items) h.queue.enqueue(item);

    await h.queue.flush('t1');

    expect(model.batches.map((batch) => batch.length)).toEqual([20, 5]);
    const embeddedFirst = eventsOf(h.events, 'memory.embedded');
    expect(embeddedFirst).toHaveLength(1);
    expect(new Set(embeddedFirst[0].payload.ids)).toEqual(new Set(items.map((item) => item.id)));
    expect(embeddedFirst[0].payload.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    expect(embeddedFirst[0].payload.cached).toBe(0);
    expect(embeddedFirst[0].ts).toBe(T0);
    expect(embeddedFirst[0].sessionId).toBe(SESSION);
    expect(embeddedFirst[0].turnId).toBe('t1');
    expect(h.queue.pendingCount).toBe(0);
    expect(h.storage.memories.size).toBe(25);
    for (const item of items) {
      const saved = await h.storage.getMemory(item.id);
      expect(saved!.embedding).toBeInstanceOf(Float32Array);
      expect(saved!.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    }

    // 同 id + 同内容重新入队（模拟重复写入 / 更新）：哈希缓存命中，不新增嵌入批次。
    for (const item of items) h.queue.enqueue(item);
    await h.queue.flush('t2');
    expect(model.batches.map((batch) => batch.length)).toEqual([20, 5]);
    const embeddedAll = eventsOf(h.events, 'memory.embedded');
    expect(embeddedAll).toHaveLength(2);
    expect(new Set(embeddedAll[1].payload.ids)).toEqual(new Set(items.map((item) => item.id)));
    expect(embeddedAll[1].payload.cached).toBe(25);
    expect(h.queue.pendingCount).toBe(0);
  });
});
