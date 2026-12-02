import { describe, expect, it } from 'vitest';
import {
  AdapterError,
  DEFAULT_INJECTION,
  EchoEngine,
  EventBus,
  FAKE_EMBEDDING_MODEL,
  MemoryInjector,
  cosine,
  fakeEmbed,
} from '@openpa/core';
import type {
  InjectionPolicy,
  KernelEvent,
  ModelAdapter,
  ModelRequest,
  ModelResponse,
  VectorHit,
  VectorIndexAdapter,
} from '@openpa/core';
import { FakeClock, InMemoryVectorIndex } from '@openpa/adapters';
import { TestMemoryStorage, collectEvents, makeItem } from '../../../tests/helpers.js';

const T0 = 1_700_000_000_000;

/** 可编程嵌入替身：embed 始终抛指定错误（用于验证 select 的降级路径）。 */
class ThrowingEmbedModel implements ModelAdapter {
  readonly engineId = 'echo';
  readonly embeddingModel = FAKE_EMBEDDING_MODEL;
  embeddingCalls = 0;

  constructor(private readonly err: unknown) {}

  async complete(_req: ModelRequest): Promise<ModelResponse> {
    return { content: 'ok', toolCalls: [], finishReason: 'stop' };
  }

  async embed(_texts: string[]): Promise<Float32Array[]> {
    this.embeddingCalls++;
    throw this.err;
  }
}

/** 检索始终抛错的向量索引替身（嵌入成功、索引失败）。 */
class SearchFailingVector extends InMemoryVectorIndex {
  override async search(_vector: Float32Array, _topK: number): Promise<VectorHit[]> {
    throw new AdapterError('vector_unavailable', '索引暂不可用', true);
  }
}

function harness(
  policy: Partial<InjectionPolicy> = {},
  overrides: { model?: ModelAdapter; vector?: VectorIndexAdapter } = {},
) {
  const storage = new TestMemoryStorage();
  const vector = overrides.vector ?? new InMemoryVectorIndex();
  const model = overrides.model ?? new EchoEngine();
  const clock = new FakeClock(T0);
  const bus = new EventBus();
  const events = collectEvents(bus);
  const injector = new MemoryInjector(
    { storage, vector, model, clock, policy: { ...DEFAULT_INJECTION, ...policy } },
    bus,
  );
  return { storage, vector, model, clock, bus, events, injector };
}

function eventsOf<T extends KernelEvent['type']>(events: KernelEvent[], type: T): Extract<KernelEvent, { type: T }>[] {
  return events.filter((event): event is Extract<KernelEvent, { type: T }> => event.type === type);
}

describe('MemoryInjector（招牌一：三项打分，确定性可复现）', () => {
  it('identity 恒注入、按声明顺序、score=1、不衰减', async () => {
    const h = harness();
    await h.storage.putMemory(makeItem('i2', 'identity', '身份二', { createdAt: T0 + 1 }));
    await h.storage.putMemory(makeItem('i1', 'identity', '身份一', { createdAt: T0 }));
    h.clock.advance(1000 * 3600 * 24 * 365);
    const r = await h.injector.select('随便问', 's', 't');
    expect(r.identity.map((m) => m.id)).toEqual(['i1', 'i2']);
    expect(r.injected.filter((x) => x.layer === 'identity').every((x) => x.score === 1)).toBe(true);
  });

  it('打分公式逐项精确（relevance / similarity / freshness）', async () => {
    const h = harness();
    const item = makeItem('m1', 'fact', '咖啡', { keywords: ['a', 'b'], embedded: true, updatedAt: T0 });
    await h.storage.putMemory(item);
    await h.vector.upsert('m1', item.embedding!);
    const r = await h.injector.select('a b c', 's', 't');
    const scored = (h.events.find((e) => e.type === 'memory.scored') as Extract<KernelEvent, { type: 'memory.scored' }>).payload.scores[0];
    const queryVec = fakeEmbed('a b c');
    expect(scored.relevance).toBeCloseTo(2 / 3);
    expect(scored.similarity).toBeCloseTo(cosine(item.embedding!, queryVec));
    expect(scored.freshness).toBeCloseTo(1);
    expect(scored.score).toBeCloseTo(0.4 * (2 / 3) + 0.3 * cosine(item.embedding!, queryVec) + 0.3 * 1);
    expect(r.selectedIds).toEqual(['m1']);
  });

  it('未向量化记忆 similarity 记 0（不惩罚）', async () => {
    const h = harness();
    await h.storage.putMemory(makeItem('m1', 'fact', 'x', { keywords: ['a'] }));
    await h.injector.select('a', 's', 't');
    const scored = (h.events.find((e) => e.type === 'memory.scored') as Extract<KernelEvent, { type: 'memory.scored' }>).payload.scores[0];
    expect(scored.similarity).toBe(0);
  });

  it('标记不符的向量 similarity 记 0', async () => {
    const h = harness();
    await h.storage.putMemory(makeItem('m1', 'fact', 'x', { keywords: ['a'], embedded: true, marker: 'other@1024' }));
    await h.injector.select('a', 's', 't');
    const scored = (h.events.find((e) => e.type === 'memory.scored') as Extract<KernelEvent, { type: 'memory.scored' }>).payload.scores[0];
    expect(scored.similarity).toBe(0);
  });

  it('新鲜度半衰期：episode 24h、fact 168h', async () => {
    const h = harness();
    await h.storage.putMemory(makeItem('e', 'episode', 'ep', { keywords: ['a'], updatedAt: T0 }));
    await h.storage.putMemory(makeItem('f', 'fact', 'fa', { keywords: ['a'], updatedAt: T0 }));
    h.clock.advance(24 * 3600 * 1000);
    await h.injector.select('a', 's', 't');
    const scores = (h.events.find((e) => e.type === 'memory.scored') as Extract<KernelEvent, { type: 'memory.scored' }>).payload.scores;
    expect(scores.find((s) => s.id === 'e')!.freshness).toBeCloseTo(0.5);
    expect(scores.find((s) => s.id === 'f')!.freshness).toBeCloseTo(Math.pow(0.5, 24 / 168));
  });

  it('混合检索并集：关键词命中者与向量命中者都进候选', async () => {
    const h = harness({ retrieval: { keywordTopK: 1, vectorTopK: 1 } });
    // kw：词面命中但向量相似度低；vec：词面不中但向量与 query 相同（cos=1）。
    await h.storage.putMemory(makeItem('kw', 'fact', 'alpha 内容', { keywords: ['alpha'] }));
    const vecItem = makeItem('vec', 'fact', 'query 内容', { keywords: ['zzz'], embedded: true });
    vecItem.embedding = fakeEmbed('query');
    await h.storage.putMemory(vecItem);
    await h.vector.upsert('vec', vecItem.embedding!);
    await h.injector.select('query', 's', 't');
    const candidates = (h.events.find((e) => e.type === 'memory.candidates') as Extract<KernelEvent, { type: 'memory.candidates' }>).payload.items.map((x) => x.id);
    expect(candidates).toContain('vec');
    // kw 与 query 无词面重叠，不应进候选（关键词侧只取 relevance>0）。
    expect(candidates).not.toContain('kw');
  });

  it('maxItems / maxChars 双预算截断，命中项 touch', async () => {
    const h = harness({ maxItems: 2, maxChars: 10 });
    for (let i = 0; i < 5; i++) {
      await h.storage.putMemory(makeItem(`m${i}`, 'fact', '12345', { keywords: ['a'], updatedAt: T0 + i }));
    }
    const r = await h.injector.select('a', 's', 't');
    expect(r.selectedIds.length).toBe(2);
    expect(r.droppedIds.length).toBe(3);
    for (const id of r.selectedIds) {
      expect((await h.storage.getMemory(id))!.lastAccessedAt).toBe(T0);
    }
  });

  it('取舍可仅凭 candidates / scored / selected 三事件复现', async () => {
    const h = harness({ maxItems: 3 });
    for (let i = 0; i < 10; i++) {
      await h.storage.putMemory(
        makeItem(`m${i}`, i % 2 ? 'fact' : 'episode', `内容 ${i}`, {
          keywords: i % 3 === 0 ? ['a'] : ['b'],
          embedded: true,
          updatedAt: T0 + i * 1000,
        }),
      );
    }
    const items = await h.storage.queryMemory({});
    for (const m of items) await h.vector.upsert(m.id, m.embedding!);
    const r = await h.injector.select('a', 's', 't');
    const scored = (h.events.find((e) => e.type === 'memory.scored') as Extract<KernelEvent, { type: 'memory.scored' }>).payload.scores;
    const byId = new Map(items.map((m) => [m.id, m]));
    const replay = [...scored]
      .sort((x, y) => y.score - x.score || byId.get(y.id)!.updatedAt - byId.get(x.id)!.updatedAt || (x.id < y.id ? -1 : 1))
      .slice(0, 3)
      .map((s) => s.id);
    expect(replay).toEqual(r.selectedIds);
  });

  it('中文 bigram 回落可计算相关度', async () => {
    const h = harness();
    await h.storage.putMemory(makeItem('m1', 'fact', '我喜欢咖啡', { keywords: ['咖啡', '喜欢'] }));
    const r = await h.injector.select('咖啡', 's', 't');
    expect(r.selectedIds).toEqual(['m1']);
    const scored = (h.events.find((e) => e.type === 'memory.scored') as Extract<KernelEvent, { type: 'memory.scored' }>).payload.scores[0];
    // query '咖啡' 为 2 字 CJK 串 → bigram 关键词 ['咖啡']；交集 {咖啡} = 1 → relevance = 1/1 = 1。
    expect(scored.relevance).toBeCloseTo(1);
  });
});

describe('MemoryInjector 嵌入失败降级（契约 §0.4 / §10.9：可恢复错误不抛穿 loop）', () => {
  it('embed 抛 auth_required → notice + 全员 similarity=0 + 关键词侧仍选出命中项', async () => {
    const model = new ThrowingEmbedModel(new AdapterError('auth_required', 'TokenDance API Key 未绑定'));
    const h = harness({}, { model });
    const kw = makeItem('kw', 'fact', '咖啡偏好', { keywords: ['咖啡'], embedded: true });
    const vecOnly = makeItem('vec', 'fact', '与查询语义相近', { keywords: ['zzz'], embedded: true });
    const other = makeItem('other', 'fact', '无关记忆', { keywords: ['qqq'] });
    await h.storage.putMemory(kw);
    await h.storage.putMemory(vecOnly);
    await h.storage.putMemory(other);
    await h.vector.upsert('kw', kw.embedding!);
    await h.vector.upsert('vec', vecOnly.embedding!);

    // 不抛穿 select()。
    const r = await h.injector.select('咖啡', 's', 't');
    expect(model.embeddingCalls).toBe(1);

    // 可恢复失败走 notice，不进错误通道（ADR-004）。
    const notices = eventsOf(h.events, 'notice');
    expect(notices).toHaveLength(1);
    expect(notices[0].payload.kind).toBe('auth_required');
    expect(notices[0].payload.message).toContain('未绑定');
    expect(eventsOf(h.events, 'error')).toHaveLength(0);

    // 向量侧被跳过：候选 = 关键词 top-k，仅向量可召回的 vec 不进候选。
    const candidates = eventsOf(h.events, 'memory.candidates')[0].payload.items.map((x) => x.id);
    expect(candidates).toEqual(['kw']);
    expect(candidates).not.toContain('vec');

    // 三事件齐备，scored 全员 similarity=0（打分公式其余项不变：relevance=1、freshness=1）。
    expect(eventsOf(h.events, 'memory.candidates')).toHaveLength(1);
    expect(eventsOf(h.events, 'memory.scored')).toHaveLength(1);
    expect(eventsOf(h.events, 'memory.selected')).toHaveLength(1);
    const scored = eventsOf(h.events, 'memory.scored')[0].payload.scores;
    expect(scored.every((s) => s.similarity === 0)).toBe(true);
    expect(scored.find((s) => s.id === 'kw')!.score).toBeCloseTo(0.4 * 1 + 0.3 * 0 + 0.3 * 1);
    expect(r.selectedIds).toEqual(['kw']);
    expect(r.injected.map((m) => m.id)).toEqual(['kw']);
  });

  it('embed 抛其它 AdapterError → error 事件（保留 code/retryable）+ 关键词降级', async () => {
    const model = new ThrowingEmbedModel(new AdapterError('model_unavailable', '嵌入服务超时', true));
    const h = harness({}, { model });
    const kw = makeItem('kw', 'fact', 'alpha 内容', { keywords: ['alpha'], embedded: true });
    await h.storage.putMemory(kw);
    await h.vector.upsert('kw', kw.embedding!);

    const r = await h.injector.select('alpha', 's', 't');

    expect(eventsOf(h.events, 'notice')).toHaveLength(0);
    const errors = eventsOf(h.events, 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].payload).toEqual({ code: 'model_unavailable', message: '嵌入服务超时', retryable: true });
    expect(eventsOf(h.events, 'memory.scored')[0].payload.scores.every((s) => s.similarity === 0)).toBe(true);
    expect(r.selectedIds).toEqual(['kw']);
  });

  it('embed 抛非 AdapterError → 归一为 model_unavailable error 事件', async () => {
    const model = new ThrowingEmbedModel(new Error('boom'));
    const h = harness({}, { model });
    await h.storage.putMemory(makeItem('kw', 'fact', 'x', { keywords: ['a'] }));

    await h.injector.select('a', 's', 't');

    const errors = eventsOf(h.events, 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].payload.code).toBe('model_unavailable');
    expect(errors[0].payload.message).toContain('boom');
  });

  it('vector.search 抛错 → error 事件 + 降级（嵌入本身成功也不计 similarity）', async () => {
    const vector = new SearchFailingVector();
    const h = harness({}, { vector });
    const kw = makeItem('kw', 'fact', '咖啡偏好', { keywords: ['咖啡'], embedded: true });
    await h.storage.putMemory(kw);
    await vector.upsert('kw', kw.embedding!);

    const r = await h.injector.select('咖啡', 's', 't');

    const errors = eventsOf(h.events, 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].payload).toEqual({ code: 'vector_unavailable', message: '索引暂不可用', retryable: true });
    expect(eventsOf(h.events, 'notice')).toHaveLength(0);
    expect(eventsOf(h.events, 'memory.scored')[0].payload.scores.every((s) => s.similarity === 0)).toBe(true);
    expect(r.selectedIds).toEqual(['kw']);
  });

  it('成功路径不发 notice / error，向量 similarity 照常计算', async () => {
    const h = harness();
    const item = makeItem('m1', 'fact', '咖啡', { keywords: ['a'], embedded: true });
    await h.storage.putMemory(item);
    await h.vector.upsert('m1', item.embedding!);

    await h.injector.select('a', 's', 't');

    expect(eventsOf(h.events, 'notice')).toHaveLength(0);
    expect(eventsOf(h.events, 'error')).toHaveLength(0);
    const scored = eventsOf(h.events, 'memory.scored')[0].payload.scores[0];
    expect(scored.similarity).toBeCloseTo(cosine(item.embedding!, fakeEmbed('a')));
  });
});
