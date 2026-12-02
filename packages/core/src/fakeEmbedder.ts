import { contentHash } from './text.js';

/**
 * echo 引擎的嵌入标记（v0.2.0 冻结澄清）：假向量不得携带真实模型标记，
 * 否则切换真实引擎时字符串比较相等、不触发重建，假向量会污染真实索引。
 */
export const FAKE_EMBEDDING_MODEL = 'fake-embedder@1024';

/**
 * FakeEmbedder：内容哈希确定性造 dim 维单位向量。
 * 同输入同输出，无网络、无随机源（mulberry32 以内容哈希为种子）。
 * 契约测试的确定性基础，与 echo 引擎同一套路。
 */
export function fakeEmbed(text: string, dim = 1024): Float32Array {
  let s = parseInt(contentHash(text), 16) >>> 0;
  const rand = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const v = new Float32Array(dim);
  let norm = 0;
  for (let i = 0; i < dim; i++) {
    const x = rand() * 2 - 1;
    v[i] = x;
    norm += x * x;
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < dim; i++) v[i] /= norm;
  return v;
}

export class FakeEmbedder {
  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((t) => fakeEmbed(t));
  }
}
