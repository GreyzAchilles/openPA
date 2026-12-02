import type {
  ClockAdapter,
  MemoryItem,
  ModelAdapter,
  SessionId,
  StorageAdapter,
  TurnId,
  VectorIndexAdapter,
} from '../types.js';
import type { EventBus } from '../events.js';
import { contentHash } from '../text.js';
import { emitAdapterFailure } from './injector.js';

export interface EmbeddingQueueDeps {
  model: ModelAdapter;
  storage: StorageAdapter;
  vector: VectorIndexAdapter;
  clock: ClockAdapter;
}

/** 单次嵌入上限（qwen3.7-text-embedding 批量限制），超出切块。 */
export const EMBED_BATCH_LIMIT = 20;

/**
 * 嵌入队列（ADR-002 决策 9）：
 * - memory.write 后记忆进未向量化队列；攒够 20 条切块，空闲触发 = turn 结束 checkpoint 时 flush
 *   （M1 确定性实现：内核不引定时器，flush 时机由 loop 控制，契约测试可复现）。
 * - 内容哈希缓存：仅 content 变化重算（M1 缓存驻内存，重启后由 syncIndex 重建）。
 * - 双写：Storage（MemoryItem.embedding + embeddingModel 标记）与 VectorIndex 同一 id 必须一致。
 * - syncIndex：启动时把标记相符的向量重灌索引（InMemory 索引易失）；标记不符/缺向量者清空索引项并重排队列
 *   （模型或维度变更 → 全量重建，判据是 embeddingModel 字符串比较）。
 * - 嵌入 / 索引适配器失败一律不抛穿（契约 §0.4 / §10.9）：失败批次重新入队，失败项跳过并报事件，
 *   由下次 flush / 下次启动重试；可恢复码（auth_required 等）走 notice，其余走 error。
 */
export class EmbeddingQueue {
  private pending = new Map<string, MemoryItem>();
  private cache = new Map<string, Float32Array>();

  constructor(
    private deps: EmbeddingQueueDeps,
    private bus: EventBus,
    private sessionId: SessionId,
  ) {}

  enqueue(item: MemoryItem): void {
    this.pending.set(item.id, item);
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  async flush(turnId?: TurnId): Promise<void> {
    if (this.pending.size === 0) return;
    const base = { ts: this.deps.clock.now(), sessionId: this.sessionId, turnId };
    const items = [...this.pending.values()];
    this.pending.clear();

    const resolved: { item: MemoryItem; vec: Float32Array; cached: boolean }[] = [];
    const misses: MemoryItem[] = [];
    for (const item of items) {
      const hit = this.cache.get(contentHash(item.content));
      if (hit) {
        resolved.push({ item, vec: hit, cached: true });
      } else {
        misses.push(item);
      }
    }
    for (let i = 0; i < misses.length; i += EMBED_BATCH_LIMIT) {
      const chunk = misses.slice(i, i + EMBED_BATCH_LIMIT);
      let vecs: Float32Array[];
      try {
        vecs = await this.deps.model.embed(chunk.map((m) => m.content));
      } catch (err) {
        // 失败批次重新入队（不清空），继续处理后续批次；下次 flush / 下轮 turn 重试。
        for (const item of chunk) this.pending.set(item.id, item);
        emitAdapterFailure(this.bus, base, err);
        continue;
      }
      chunk.forEach((item, j) => {
        const vec = vecs[j];
        this.cache.set(contentHash(item.content), vec);
        resolved.push({ item, vec, cached: false });
      });
    }

    const marker = this.deps.model.embeddingModel;
    // 只报告双写成功的项：失败项已报 error，不放进 memory.embedded（避免「已嵌入」的误导）。
    const written: string[] = [];
    let cachedWritten = 0;
    for (const { item, vec, cached } of resolved) {
      try {
        const updated: MemoryItem = { ...item, embedding: vec, embeddingModel: marker };
        await this.deps.storage.putMemory(updated);
        await this.deps.vector.upsert(item.id, vec);
        written.push(item.id);
        if (cached) cachedWritten++;
      } catch (err) {
        // 双写失败：保留原错误码发 error 后跳过该项（不重排，避免维度不符项无限循环）。
        emitAdapterFailure(this.bus, base, err);
      }
    }

    if (written.length === 0) return;
    this.bus.emit({
      ts: this.deps.clock.now(),
      sessionId: this.sessionId,
      turnId,
      type: 'memory.embedded',
      payload: { ids: written, embeddingModel: marker, cached: cachedWritten },
    });
  }

  /** 启动同步：重灌相符向量；不符者清索引 + 重排（全量重建）。 */
  async syncIndex(turnId?: TurnId): Promise<void> {
    const base = { ts: this.deps.clock.now(), sessionId: this.sessionId, turnId };
    const all = await this.deps.storage.queryMemory({});
    const marker = this.deps.model.embeddingModel;
    const stale: string[] = [];
    for (const item of all) {
      if (item.embedding && item.embeddingModel === marker) {
        try {
          await this.deps.vector.upsert(item.id, item.embedding);
        } catch (err) {
          // 索引重灌失败：该项按 stale 处理（清索引 + 重排），本次启动不因索引适配器错误 reject。
          emitAdapterFailure(this.bus, base, err);
          stale.push(item.id);
          this.enqueue(item);
        }
      } else {
        stale.push(item.id);
        this.enqueue(item);
      }
    }
    if (stale.length > 0) {
      try {
        await this.deps.vector.remove(stale);
      } catch (err) {
        emitAdapterFailure(this.bus, base, err);
      }
    }
    await this.flush(turnId);
  }
}
