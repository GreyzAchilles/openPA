import 'fake-indexeddb/auto';

/**
 * StorageAdapter 契约测试（契约 v0.2.0 §1）。
 *
 * 同一套件参数化跑两个真实实现：
 * - FileStorage：node:fs + mkdtemp 临时目录（afterEach 清理）；
 * - IndexedDbStorage：fake-indexeddb 提供全局 indexedDB，每用例独立 dbName 防串扰。
 *
 * 断言以冻结契约为准。§1 未冻结 queryMemory 的返回顺序；两个实现对 order 的处理
 * 一致（updatedAt 降序、id 升序），故 limit / 全量查询按该跨实现一致行为断言，
 * 并在用例中注明，不把顺序当成契约新增条款。
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FileStorage, IndexedDbStorage } from '@openpa/adapters';
import type { EpochMs, MemoryItem, StorageAdapter } from '@openpa/core';

import { makeItem } from '../helpers.js';

const T0: EpochMs = 1_700_000_000_000;

interface StorageFixture {
  storage: StorageAdapter;
  /** 同一目录 / 同一 dbName 上的第二个实例（模拟重启后的新实例）。 */
  reopen(): StorageAdapter;
  cleanup(): Promise<void>;
}

interface StorageImpl {
  name: string;
  setup(): Promise<StorageFixture>;
}

/** IndexedDB 库名序号：同一测试文件内保证每用例唯一。 */
let dbSeq = 0;

const storageImpls: StorageImpl[] = [
  {
    name: 'FileStorage（node:fs 临时目录）',
    async setup() {
      const dir = await mkdtemp(join(tmpdir(), 'openpa-contract-storage-'));
      return {
        storage: new FileStorage(dir),
        reopen: () => new FileStorage(dir),
        cleanup: () => rm(dir, { recursive: true, force: true }),
      };
    },
  },
  {
    name: 'IndexedDbStorage（fake-indexeddb）',
    async setup() {
      // fake-indexeddb 的后端在同一进程内共享：每个用例必须换库名，避免用例间串扰。
      const dbName = `openpa-contract-storage-${++dbSeq}`;
      return {
        storage: new IndexedDbStorage(dbName),
        reopen: () => new IndexedDbStorage(dbName),
        cleanup: async () => {
          // 独立库名即隔离。连接未关闭时 deleteDatabase 会一直 blocked，故不删库。
        },
      };
    },
  },
];

function idsOf(items: MemoryItem[]): string[] {
  return items.map((item) => item.id);
}

function bytesOf(view: Float32Array): number[] {
  return Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
}

/** 1024 维、含正负与多量级的确定性向量（经 float32 舍入后作为逐位比较基准）。 */
function contractEmbedding(): Float32Array {
  const vector = new Float32Array(1024);
  for (let i = 0; i < vector.length; i++) vector[i] = Math.fround(((i % 13) - 6) / 7);
  return vector;
}

describe.each(storageImpls)('StorageAdapter 契约 — $name', ({ setup }) => {
  let fixture: StorageFixture | undefined;
  let storage: StorageAdapter;

  beforeEach(async () => {
    fixture = await setup();
    storage = fixture.storage;
  });

  afterEach(async () => {
    await fixture?.cleanup();
  });

  /** 四层混合数据集：updatedAt 递增 1s，用于 query 过滤与 limit。 */
  async function seedMemories(): Promise<void> {
    await storage.putMemory(makeItem('a', 'identity', '身份', { updatedAt: T0 }));
    await storage.putMemory(makeItem('b', 'fact', '事实较早', { updatedAt: T0 + 1000 }));
    await storage.putMemory(makeItem('c', 'episode', '情境较晚', { updatedAt: T0 + 2000 }));
    await storage.putMemory(makeItem('d', 'fact', '事实最新', { updatedAt: T0 + 3000 }));
  }

  it('putMemory 按 id upsert：同 id 覆盖不重复', async () => {
    await storage.putMemory(makeItem('mem_1', 'fact', '旧内容', { updatedAt: T0, keywords: ['旧'] }));
    await storage.putMemory(
      makeItem('mem_1', 'fact', '新内容', { updatedAt: T0 + 1000, keywords: ['新'], createdAt: T0 }),
    );

    const got = await storage.getMemory('mem_1');
    expect(got).not.toBeNull();
    expect(got!.content).toBe('新内容');
    expect(got!.keywords).toEqual(['新']);
    expect(got!.updatedAt).toBe(T0 + 1000);

    const all = await storage.queryMemory({});
    expect(all.filter((item) => item.id === 'mem_1')).toHaveLength(1);
    expect(all).toHaveLength(1);
  });

  it('getMemory 未命中返回 null；空存储 queryMemory 返回 []', async () => {
    expect(await storage.getMemory('never-written')).toBeNull();
    expect(await storage.queryMemory({})).toEqual([]);
  });

  it('deleteMemory 删除后不可读、不再出现在查询中', async () => {
    await storage.putMemory(makeItem('mem_del', 'episode', '待删'));
    await storage.putMemory(makeItem('mem_keep', 'episode', '保留'));

    await storage.deleteMemory('mem_del');
    expect(await storage.getMemory('mem_del')).toBeNull();
    expect(idsOf(await storage.queryMemory({}))).toEqual(['mem_keep']);

    // 删除不存在的 id 不产生错误（幂等删除）。
    await expect(storage.deleteMemory('never-written')).resolves.toBeUndefined();
  });

  it('queryMemory 按 layers 过滤（缺省 = 全部层）', async () => {
    await seedMemories();

    expect(idsOf(await storage.queryMemory({})).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(idsOf(await storage.queryMemory({ layers: ['fact'] })).sort()).toEqual(['b', 'd']);
    expect(idsOf(await storage.queryMemory({ layers: ['identity', 'episode'] })).sort()).toEqual(['a', 'c']);
    expect(await storage.queryMemory({ layers: [] })).toEqual([]);
  });

  it('queryMemory 按 updatedAfter 过滤（严格大于）', async () => {
    await seedMemories();

    expect(idsOf(await storage.queryMemory({ updatedAfter: T0 })).sort()).toEqual(['b', 'c', 'd']);
    // 边界值本身不返回（> 而非 >=）。
    expect(idsOf(await storage.queryMemory({ updatedAfter: T0 + 1000 })).sort()).toEqual(['c', 'd']);
    expect(idsOf(await storage.queryMemory({ updatedAfter: T0 + 2000 })).sort()).toEqual(['d']);
    expect(await storage.queryMemory({ updatedAfter: T0 + 3000 })).toEqual([]);
  });

  it('queryMemory limit 截断，取 updatedAt 最新者', async () => {
    await seedMemories();

    // 顺序非 §1 冻结条款；此处锚定两实现一致的 updatedAt 降序（Progress.md 排序约定）。
    expect(idsOf(await storage.queryMemory({}))).toEqual(['d', 'c', 'b', 'a']);
    expect(idsOf(await storage.queryMemory({ limit: 2 }))).toEqual(['d', 'c']);
    // limit 大于总数时返回全部。
    expect(idsOf(await storage.queryMemory({ limit: 10 }))).toEqual(['d', 'c', 'b', 'a']);
  });

  it('touchMemory 批量更新 lastAccessedAt，不改其它字段', async () => {
    await storage.putMemory(makeItem('mem_1', 'fact', '一', { updatedAt: T0 }));
    await storage.putMemory(makeItem('mem_2', 'fact', '二', { updatedAt: T0 }));
    await storage.putMemory(makeItem('mem_3', 'episode', '三', { updatedAt: T0 }));

    const at = T0 + 90_000;
    await storage.touchMemory(['mem_1', 'mem_3', 'never-written'], at);

    expect((await storage.getMemory('mem_1'))?.lastAccessedAt).toBe(at);
    expect((await storage.getMemory('mem_3'))?.lastAccessedAt).toBe(at);
    expect((await storage.getMemory('mem_2'))?.lastAccessedAt).toBeUndefined();
    // touch 不创建不存在的记录，也不改动被 touch 记录的正文。
    expect(await storage.getMemory('never-written')).toBeNull();
    expect((await storage.getMemory('mem_1'))?.content).toBe('一');

    // 查询取回的是更新后的记录。
    const queried = await storage.queryMemory({});
    expect(queried.find((item) => item.id === 'mem_1')?.lastAccessedAt).toBe(at);
  });

  it('Float32Array embedding 落盘往返：仍是 Float32Array 且数值逐位一致', async () => {
    const embedding = contractEmbedding();
    const item = makeItem('mem_vec', 'fact', '带 1024 维向量', { updatedAt: T0 });
    item.embedding = embedding;
    item.embeddingModel = 'fake-embedder@1024';
    await storage.putMemory(item);

    const got = await storage.getMemory('mem_vec');
    expect(got).not.toBeNull();
    expect(got!.embedding).toBeInstanceOf(Float32Array);
    expect(got!.embedding!.length).toBe(1024);
    // 数值逐位一致（含符号 / 量级），且底层字节完全相同。
    expect(Array.from(got!.embedding!)).toEqual(Array.from(embedding));
    expect(bytesOf(got!.embedding!)).toEqual(bytesOf(embedding));
    // 模型与维度绑定标记随记录往返。
    expect(got!.embeddingModel).toBe('fake-embedder@1024');

    // queryMemory 读回同样保持 Float32Array 与逐位一致。
    const filtered = await storage.queryMemory({ layers: ['fact'] });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].embedding).toBeInstanceOf(Float32Array);
    expect(bytesOf(filtered[0].embedding!)).toEqual(bytesOf(embedding));

    // 无 embedding 的记录不凭空带出向量。
    await storage.putMemory(makeItem('mem_plain', 'fact', '无向量', { updatedAt: T0 + 1 }));
    expect((await storage.getMemory('mem_plain'))?.embedding).toBeUndefined();
  });

  it('saveState / loadState：JSON 往返、缺失返回 null、同 key 覆盖', async () => {
    const transcript = {
      schemaVersion: 1,
      sessionId: 's1',
      messages: [
        { role: 'system', content: '你是小帕' },
        { role: 'user', content: '你好' },
        { role: 'assistant', content: '[echo] 你好' },
      ],
      personaBinding: { engineId: 'echo', modelId: 'echo@1', params: { temperature: 0.4 } },
      flags: [true, false, null],
      counts: { turns: 2, toolRounds: 0 },
    };

    expect(await storage.loadState('session:s1:transcript')).toBeNull();
    await storage.saveState('session:s1:transcript', transcript);
    expect(await storage.loadState('session:s1:transcript')).toEqual(transcript);

    await storage.saveState('session:s1:transcript', { replaced: true });
    expect(await storage.loadState('session:s1:transcript')).toEqual({ replaced: true });
  });

  it('跨实例恢复：新实例 loadState 与 queryMemory 取回先前数据', async () => {
    const first = makeItem('mem_a', 'fact', '事实', { updatedAt: T0, embedded: true });
    const second = makeItem('mem_b', 'episode', '情境', { updatedAt: T0 + 1000, embedded: true });
    await storage.putMemory(first);
    await storage.putMemory(second);
    await storage.saveState('agent:personaBinding', { engineId: 'echo', modelId: 'echo@1' });

    const reopened = fixture!.reopen();
    expect(await reopened.loadState('agent:personaBinding')).toEqual({ engineId: 'echo', modelId: 'echo@1' });

    const items = await reopened.queryMemory({});
    expect(idsOf(items)).toEqual(['mem_b', 'mem_a']);
    expect(items[0].embedding).toBeInstanceOf(Float32Array);
    expect(Array.from(items[0].embedding!)).toEqual(Array.from(second.embedding!));

    // 同一后端共享写入：新实例的写对原实例可见。
    await reopened.putMemory(makeItem('mem_c', 'fact', '第三', { updatedAt: T0 + 2000 }));
    expect((await storage.getMemory('mem_c'))?.content).toBe('第三');
    expect(idsOf(await storage.queryMemory({}))).toEqual(['mem_c', 'mem_b', 'mem_a']);
  });
});
