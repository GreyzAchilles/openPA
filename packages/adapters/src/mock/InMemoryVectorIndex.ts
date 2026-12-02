import { AdapterError, cosine } from '@openpa/core';
import type { VectorHit, VectorIndexAdapter } from '@openpa/core';

/**
 * 暴力余弦向量索引（第一阶段不引向量数据库；万条 × 1024 维为十毫秒量级）。
 * Node / 测试 / WebView 共用；接口按向量库形状设计，将来换 HNSW / sqlite-vec 只换实现。
 */
export class InMemoryVectorIndex implements VectorIndexAdapter {
  readonly dim: number;
  private vectors = new Map<string, Float32Array>();

  constructor(dim = 1024) {
    this.dim = dim;
  }

  async upsert(id: string, vector: Float32Array): Promise<void> {
    if (vector.length !== this.dim) {
      throw new AdapterError('vector_dim_mismatch', `expected dim ${this.dim}, got ${vector.length}`);
    }
    this.vectors.set(id, new Float32Array(vector));
  }

  async search(vector: Float32Array, topK: number, filter?: { ids?: string[] }): Promise<VectorHit[]> {
    if (vector.length !== this.dim) {
      throw new AdapterError('vector_dim_mismatch', `expected dim ${this.dim}, got ${vector.length}`);
    }
    const allow = filter?.ids ? new Set(filter.ids) : null;
    const hits: VectorHit[] = [];
    for (const [id, v] of this.vectors) {
      if (allow && !allow.has(id)) continue;
      hits.push({ id, similarity: cosine(v, vector) });
    }
    hits.sort((a, b) => b.similarity - a.similarity || (a.id < b.id ? -1 : 1));
    return hits.slice(0, topK);
  }

  async remove(ids: string[]): Promise<void> {
    for (const id of ids) this.vectors.delete(id);
  }

  get size(): number {
    return this.vectors.size;
  }
}
