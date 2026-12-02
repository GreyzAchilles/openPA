import type {
  ClockAdapter,
  EpochMs,
  InjectedMemory,
  InjectionPolicy,
  MemoryItem,
  ModelAdapter,
  SessionId,
  StorageAdapter,
  TurnId,
  VectorHit,
  VectorIndexAdapter,
} from '../types.js';
import type { EventBus } from '../events.js';
import { AdapterError } from '../errors.js';
import { cosine } from '../vectorMath.js';
import { extractKeywords, keywordOverlap } from '../text.js';

export interface InjectorDeps {
  storage: StorageAdapter;
  vector: VectorIndexAdapter;
  model: ModelAdapter;
  clock: ClockAdapter;
  policy: InjectionPolicy;
}

export interface SelectionResult {
  /** identity 层（恒注入，按声明顺序，不打分衰减）。 */
  identity: MemoryItem[];
  /** fact / episode 层打分入选者（score 降序）。 */
  selected: MemoryItem[];
  /** 事件 payload 用的注入清单（identity 记 score = 1）。 */
  injected: InjectedMemory[];
  selectedIds: string[];
  droppedIds: string[];
}

const HOUR_MS = 3_600_000;

/** 可恢复失败（ADR-004）：走 notice，不进错误通道。 */
const NOTICE_CODES = ['auth_required', 'top_up_balance', 'api_key_quota'] as const;
export type NoticeCode = (typeof NOTICE_CODES)[number];

function isNoticeCode(code: string): code is NoticeCode {
  return (NOTICE_CODES as readonly string[]).includes(code);
}

/**
 * 适配器失败统一分流（与 loop.ts 的 model.complete catch 同一口径）：
 * 非 AdapterError 归一为 model_unavailable；可恢复码发 notice，其余发 error。
 * 返回归一后的错误，供调用方决定降级方式（本函数永不抛）。
 */
export function emitAdapterFailure(
  bus: EventBus,
  base: { ts: EpochMs; sessionId: SessionId; turnId?: TurnId },
  err: unknown,
): AdapterError {
  const ae = err instanceof AdapterError ? err : new AdapterError('model_unavailable', String(err));
  if (isNoticeCode(ae.code)) {
    bus.emit({ ...base, type: 'notice', payload: { kind: ae.code, message: ae.message } });
  } else {
    bus.emit({ ...base, type: 'error', payload: { code: ae.code, message: ae.message, retryable: ae.retryable } });
  }
  return ae;
}

function excerpt(content: string): string {
  return content.length > 60 ? content.slice(0, 60) + '…' : content;
}

/**
 * MemoryInjector（招牌一，内核侧）：
 * - identity 恒注入（按 createdAt 声明顺序），不参与打分衰减，不占 fact/episode 预算。
 * - fact / episode：关键词 top-k（仅 relevance > 0 者）与向量 top-k 取并集为候选，
 *   三项打分（relevance / similarity / freshness），score 降序，maxItems / maxChars 双预算截断。
 * - 未向量化或标记不符的记忆 similarity 记 0（不惩罚，等待嵌入完成）。
 * - 全过程发 memory.candidates → memory.scored → memory.selected；命中项 touchMemory。
 * - 公式确定性，可仅凭三个事件复现取舍（M3 验收）。
 */
export class MemoryInjector {
  constructor(
    private deps: InjectorDeps,
    private bus: EventBus,
  ) {}

  async select(query: string, sessionId: SessionId, turnId: TurnId): Promise<SelectionResult> {
    const { storage, vector, model, clock, policy } = this.deps;
    const now = clock.now();
    const base = { ts: now, sessionId, turnId };

    const identity = (await storage.queryMemory({ layers: ['identity'] })).sort(
      (a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1),
    );

    const pool = await storage.queryMemory({ layers: ['fact', 'episode'] });
    const byId = new Map(pool.map((m) => [m.id, m]));
    const queryKeywords = extractKeywords(query);

    const relevanceOf = (item: MemoryItem): number => keywordOverlap(item.keywords, queryKeywords);

    // 关键词侧 top-k：只取有词面命中者（纯关键词召回要求匹配；语义侧由向量兜底）。
    const keywordTop = pool
      .map((item) => ({ item, relevance: relevanceOf(item) }))
      .filter((x) => x.relevance > 0)
      .sort((a, b) => b.relevance - a.relevance || b.item.updatedAt - a.item.updatedAt || (a.item.id < b.item.id ? -1 : 1))
      .slice(0, policy.retrieval.keywordTopK)
      .map((x) => x.item);

    // 向量侧 top-k：嵌入 / 索引适配器失败不得抛穿 loop（契约 §0.4 / §10.9）。
    // 降级为纯关键词检索：跳过向量侧（hits 视为空），全部候选 similarity 记 0
    // （契约 §8「未向量化的记忆 similarity 记 0」的语义延伸）；其余打分项与截断不变。
    let queryVec: Float32Array | null = null;
    let hits: VectorHit[] = [];
    try {
      const vecs = await model.embed([query]);
      queryVec = vecs[0] ?? null;
      if (!queryVec) throw new AdapterError('model_unavailable', '嵌入适配器未返回查询向量');
      hits = await vector.search(queryVec, policy.retrieval.vectorTopK);
    } catch (err) {
      emitAdapterFailure(this.bus, base, err);
      queryVec = null;
      hits = [];
    }

    const candidateIds = new Set<string>();
    for (const item of keywordTop) candidateIds.add(item.id);
    for (const hit of hits) if (byId.has(hit.id)) candidateIds.add(hit.id);
    const candidates = [...candidateIds].map((id) => byId.get(id)!).filter(Boolean);

    this.bus.emit({
      ...base,
      type: 'memory.candidates',
      payload: { items: candidates.map((m) => ({ id: m.id, layer: m.layer })) },
    });

    const scored = candidates.map((item) => {
      const relevance = relevanceOf(item);
      const similarity =
        queryVec && item.embedding && item.embeddingModel === model.embeddingModel
          ? cosine(item.embedding, queryVec)
          : 0;
      const layer = item.layer === 'fact' ? 'fact' : 'episode';
      const ageHours = Math.max(0, (now - item.updatedAt) / HOUR_MS);
      const freshness = Math.pow(0.5, ageHours / policy.halfLifeHours[layer]);
      const score =
        policy.weights.relevance * relevance +
        policy.weights.similarity * similarity +
        policy.weights.freshness * freshness;
      return { item, relevance, similarity, freshness, score };
    });

    this.bus.emit({
      ...base,
      type: 'memory.scored',
      payload: {
        scores: scored.map((s) => ({
          id: s.item.id,
          relevance: s.relevance,
          similarity: s.similarity,
          freshness: s.freshness,
          score: s.score,
        })),
      },
    });

    scored.sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt || (a.item.id < b.item.id ? -1 : 1));

    const selected: MemoryItem[] = [];
    let chars = 0;
    for (const s of scored) {
      if (selected.length >= policy.maxItems) break;
      if (chars + s.item.content.length > policy.maxChars) break;
      selected.push(s.item);
      chars += s.item.content.length;
    }
    const selectedIds = selected.map((m) => m.id);
    const selectedSet = new Set(selectedIds);
    const droppedIds = candidates.filter((m) => !selectedSet.has(m.id)).map((m) => m.id);

    this.bus.emit({ ...base, type: 'memory.selected', payload: { selectedIds, droppedIds } });

    if (selectedIds.length > 0) {
      await storage.touchMemory(selectedIds, now);
    }

    const injected: InjectedMemory[] = [
      ...identity.map((m) => ({ id: m.id, layer: m.layer, score: 1, excerpt: excerpt(m.content) })),
      ...selected.map((m) => {
        const s = scored.find((x) => x.item.id === m.id)!;
        return { id: m.id, layer: m.layer, score: s.score, excerpt: excerpt(m.content) };
      }),
    ];

    return { identity, selected, injected, selectedIds, droppedIds };
  }
}

/** 上下文记忆块渲染（确定性格式，进 system 消息）。 */
export function renderMemoryBlock(result: SelectionResult): string {
  const lines: string[] = ['', '', '## 记忆'];
  if (result.identity.length > 0) {
    lines.push('### 身份（恒注入）');
    for (const m of result.identity) lines.push(`- ${m.content}`);
  }
  if (result.selected.length > 0) {
    lines.push('### 此刻想起的事实与情境');
    for (const m of result.selected) lines.push(`- [${m.layer}] ${m.content}`);
  }
  if (result.identity.length === 0 && result.selected.length === 0) {
    lines.push('（暂无记忆）');
  }
  return lines.join('\n');
}
