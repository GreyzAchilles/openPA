/**
 * 确定性文本工具（零依赖）。
 * relevance 第一阶段方案（开放问题 2 定案）：关键词重叠 + 中文 bigram 回落。
 */

const ASCII_WORD = /[a-z0-9_]+/g;
const CJK_RUN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;

/**
 * 提取关键词：ASCII 按词（小写），CJK 连续串按字符 bigram（单字串回落 unigram）。
 * 去重、保序。写入侧（memory.write 缺省 keywords）与查询侧共用，保证重叠可计算。
 */
export function extractKeywords(text: string): string[] {
  const lower = text.toLowerCase();
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (k: string): void => {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  };
  for (const m of lower.matchAll(ASCII_WORD)) push(m[0]);
  for (const m of lower.matchAll(CJK_RUN)) {
    const run = m[0];
    if (run.length === 1) {
      push(run);
    } else {
      for (let i = 0; i + 1 < run.length; i++) push(run.slice(i, i + 2));
    }
  }
  return out;
}

/** FNV-1a 32-bit 内容哈希（hex）。确定性，用于嵌入缓存键与记忆 id。 */
export function contentHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** 关键词重叠度：|keywords(item) ∩ keywords(query)| / max(1, |keywords(query)|)。 */
export function keywordOverlap(itemKeywords: string[], queryKeywords: string[]): number {
  if (queryKeywords.length === 0) return 0;
  const itemSet = new Set(itemKeywords);
  let hits = 0;
  for (const q of new Set(queryKeywords)) {
    if (itemSet.has(q)) hits++;
  }
  return hits / Math.max(1, queryKeywords.length);
}
