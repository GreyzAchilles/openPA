/**
 * VectorIndexAdapter 契约测试（契约 v0.2.0 §1.5）。
 *
 * 实现：InMemoryVectorIndex（暴力余弦，Node / 测试 / WebView 共用）。
 * 实现细节：constructor(dim = 1024)，dim 可显式构造；契约的正式取值为 1024。
 * 低维实例只为手算期望值，不影响 1024 缺省维度的契约断言。
 */
import { describe, expect, it } from 'vitest';

import { InMemoryVectorIndex } from '@openpa/adapters';
import { AdapterError } from '@openpa/core';

/** 分量为 0/1 的轴向量，便于解析计算。 */
function basis(dim: number, index: number): Float32Array {
  const vector = new Float32Array(dim);
  vector[index] = 1;
  return vector;
}

/** 用 filter.ids 把检索限定到单条，取回该条与查询向量的余弦。 */
async function similarityTo(index: InMemoryVectorIndex, id: string, query: Float32Array): Promise<number> {
  const hits = await index.search(query, 10, { ids: [id] });
  expect(hits.map((hit) => hit.id)).toEqual([id]);
  return hits[0].similarity;
}

describe('InMemoryVectorIndex（契约 §1.5）', () => {
  it('dim：缺省 1024（契约取值），构造方式允许显式指定', () => {
    expect(new InMemoryVectorIndex().dim).toBe(1024);
    expect(new InMemoryVectorIndex(4).dim).toBe(4);
  });

  it('余弦相似度已知值：正交 0 / 同向 1 / 反向 -1 / 45° / 3-4-5 / 同向缩放', async () => {
    const index = new InMemoryVectorIndex(4);
    await index.upsert('e0', Float32Array.from([1, 0, 0, 0]));
    await index.upsert('e1', Float32Array.from([0, 1, 0, 0]));
    await index.upsert('neg', Float32Array.from([-1, 0, 0, 0]));
    await index.upsert('diag', Float32Array.from([1, 1, 0, 0]));
    await index.upsert('tri', Float32Array.from([3, 4, 0, 0]));
    await index.upsert('tri2', Float32Array.from([0, 4, 3, 0]));
    await index.upsert('scaled', Float32Array.from([2, 4, 6, 0]));

    const e0 = Float32Array.from([1, 0, 0, 0]);
    expect(await similarityTo(index, 'e0', e0)).toBeCloseTo(1, 6);
    expect(await similarityTo(index, 'e1', e0)).toBeCloseTo(0, 6);
    expect(await similarityTo(index, 'neg', e0)).toBeCloseTo(-1, 6);
    // cos45° = 1/√2
    expect(await similarityTo(index, 'diag', e0)).toBeCloseTo(Math.SQRT1_2, 6);
    // 3-4-5 三角形：cos = 16/25 = 0.64
    expect(await similarityTo(index, 'tri', Float32Array.from([0, 4, 3, 0]))).toBeCloseTo(16 / 25, 6);
    expect(await similarityTo(index, 'tri', e0)).toBeCloseTo(3 / 5, 6);
    // 同向缩放不影响余弦。
    expect(await similarityTo(index, 'scaled', Float32Array.from([1, 2, 3, 0]))).toBeCloseTo(1, 6);

    // 相似度值域 [-1, 1]。
    for (const hit of await index.search(Float32Array.from([1, 1, 1, 0]), 10)) {
      expect(hit.similarity).toBeGreaterThanOrEqual(-1);
      expect(hit.similarity).toBeLessThanOrEqual(1);
    }
  });

  it('1024 维单位向量：同向 1、正交 0', async () => {
    const index = new InMemoryVectorIndex();
    const e0 = basis(1024, 0);
    const e1 = basis(1024, 1);
    await index.upsert('a', e0);
    await index.upsert('b', e1);

    const hits = await index.search(e0, 10);
    expect(hits.map((hit) => hit.id)).toEqual(['a', 'b']);
    expect(hits[0].similarity).toBeCloseTo(1, 6);
    expect(hits[1].similarity).toBeCloseTo(0, 6);
  });

  it('topK 截断并按相似度降序（topK > 条目数返回全部）', async () => {
    const index = new InMemoryVectorIndex(3);
    const query = Float32Array.from([1, 0, 0]);
    await index.upsert('best', Float32Array.from([1, 0, 0]));
    await index.upsert('mid', Float32Array.from([1, 1, 0]));
    await index.upsert('low', Float32Array.from([0, 1, 0]));
    await index.upsert('worst', Float32Array.from([-1, 0, 0]));

    const all = await index.search(query, 10);
    expect(all.map((hit) => hit.id)).toEqual(['best', 'mid', 'low', 'worst']);
    expect(all.map((hit) => hit.similarity)).toHaveLength(4);
    expect(all[0].similarity).toBeCloseTo(1, 6);
    expect(all[1].similarity).toBeCloseTo(Math.SQRT1_2, 6);
    expect(all[2].similarity).toBeCloseTo(0, 6);
    expect(all[3].similarity).toBeCloseTo(-1, 6);
    for (let i = 1; i < all.length; i++) {
      expect(all[i].similarity).toBeLessThanOrEqual(all[i - 1].similarity);
    }

    const top2 = await index.search(query, 2);
    expect(top2.map((hit) => hit.id)).toEqual(['best', 'mid']);
    expect(top2).toHaveLength(2);

    expect(await index.search(query, 0)).toEqual([]);
  });

  it('filter.ids 限定检索范围', async () => {
    const index = new InMemoryVectorIndex(2);
    const query = Float32Array.from([1, 0]);
    await index.upsert('a', Float32Array.from([1, 0]));
    await index.upsert('b', Float32Array.from([0, 1]));
    await index.upsert('c', Float32Array.from([1, 0]));

    expect((await index.search(query, 10)).map((hit) => hit.id).sort()).toEqual(['a', 'b', 'c']);
    expect((await index.search(query, 10, { ids: ['b', 'c'] })).map((hit) => hit.id)).toEqual(['c', 'b']);
    expect(await index.search(query, 10, { ids: ['never-written'] })).toEqual([]);
  });

  it('remove 后不再命中，其它 id 保留', async () => {
    const index = new InMemoryVectorIndex(2);
    await index.upsert('a', Float32Array.from([1, 0]));
    await index.upsert('b', Float32Array.from([0, 1]));

    await index.remove(['a']);
    expect((await index.search(Float32Array.from([1, 0]), 10)).map((hit) => hit.id)).toEqual(['b']);
    expect(await index.search(Float32Array.from([1, 0]), 10, { ids: ['a'] })).toEqual([]);
  });

  it('同 id upsert 覆盖旧向量（不产生重复条目）', async () => {
    const index = new InMemoryVectorIndex(2);
    await index.upsert('x', Float32Array.from([1, 0]));
    await index.upsert('x', Float32Array.from([0, 1]));

    const towardNew = await index.search(Float32Array.from([0, 1]), 10);
    expect(towardNew).toHaveLength(1);
    expect(towardNew[0].id).toBe('x');
    expect(towardNew[0].similarity).toBeCloseTo(1, 6);

    // 旧方向已不再命中（相似度为 0 而非旧值 1），证明是覆盖不是追加。
    const towardOld = await index.search(Float32Array.from([1, 0]), 10);
    expect(towardOld).toHaveLength(1);
    expect(towardOld[0].id).toBe('x');
    expect(towardOld[0].similarity).toBeCloseTo(0, 6);
  });

  it('写入维度不符抛 AdapterError(vector_dim_mismatch)，且不写入', async () => {
    const index = new InMemoryVectorIndex(1024);
    const error: unknown = await index.upsert('bad', new Float32Array(4)).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(AdapterError);
    expect((error as AdapterError).code).toBe('vector_dim_mismatch');
    expect(await index.search(new Float32Array(1024), 10)).toEqual([]);

    // 低维实例同样按自身 dim 校验。
    const small = new InMemoryVectorIndex(4);
    const smallError: unknown = await small.upsert('bad', new Float32Array(3)).catch((err: unknown) => err);
    expect(smallError).toBeInstanceOf(AdapterError);
    expect((smallError as AdapterError).code).toBe('vector_dim_mismatch');
  });
});
