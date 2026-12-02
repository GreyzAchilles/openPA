import type {
  BridgeMessage,
  EpochMs,
  KernelEvent,
  MemoryItem,
  MemoryLayer,
  MemoryQuery,
  StorageAdapter,
} from '@openpa/core';
import { AdapterError, EventBus, fakeEmbed } from '@openpa/core';
import { BridgeClient } from '@openpa/adapters';
import type { BridgeScheduler } from '@openpa/adapters';

/** 测试用内存存储（仅单元测试；契约测试跑真实实现 FileStorage / IndexedDbStorage）。 */
export class TestMemoryStorage implements StorageAdapter {
  memories = new Map<string, MemoryItem>();
  state = new Map<string, unknown>();

  async putMemory(item: MemoryItem): Promise<void> {
    this.memories.set(item.id, { ...item });
  }
  async getMemory(id: string): Promise<MemoryItem | null> {
    return this.memories.get(id) ?? null;
  }
  async deleteMemory(id: string): Promise<void> {
    this.memories.delete(id);
  }
  async queryMemory(query: MemoryQuery): Promise<MemoryItem[]> {
    let items = [...this.memories.values()];
    if (query.layers) items = items.filter((m) => query.layers!.includes(m.layer));
    if (query.updatedAfter !== undefined) items = items.filter((m) => m.updatedAt > query.updatedAfter!);
    items.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
    return query.limit !== undefined ? items.slice(0, query.limit) : items;
  }
  async touchMemory(ids: string[], at: EpochMs): Promise<void> {
    for (const id of ids) {
      const m = this.memories.get(id);
      if (m) this.memories.set(id, { ...m, lastAccessedAt: at });
    }
  }
  async loadState<T>(key: string): Promise<T | null> {
    return (this.state.get(key) as T) ?? null;
  }
  async saveState<T>(key: string, value: T): Promise<void> {
    this.state.set(key, value);
  }
}

export function makeItem(
  id: string,
  layer: MemoryLayer,
  content: string,
  opts: { keywords?: string[]; updatedAt?: EpochMs; createdAt?: EpochMs; embedded?: boolean; marker?: string } = {},
): MemoryItem {
  const at = opts.updatedAt ?? 1_700_000_000_000;
  const item: MemoryItem = {
    id,
    layer,
    content,
    keywords: opts.keywords ?? [],
    createdAt: opts.createdAt ?? at,
    updatedAt: at,
  };
  if (opts.embedded) {
    item.embedding = fakeEmbed(content);
    item.embeddingModel = opts.marker ?? 'fake-embedder@1024';
  }
  return item;
}

export function collectEvents(bus: EventBus): KernelEvent[] {
  const events: KernelEvent[] = [];
  bus.subscribe((e) => events.push(e));
  return events;
}

/** 手动调度的 Bridge 测试替身：不依赖真实定时器。 */
export class FakeBridge {
  sent: BridgeMessage[] = [];
  client: BridgeClient;
  timers: { fn: () => void; ms: number; cleared: boolean }[] = [];
  handlers = new Map<string, (params: Record<string, unknown> | undefined) => unknown>();

  constructor() {
    const scheduler: BridgeScheduler = {
      set: (fn, ms) => {
        const t = { fn, ms, cleared: false };
        this.timers.push(t);
        return t;
      },
      clear: (h) => {
        (h as { cleared: boolean }).cleared = true;
      },
    };
    this.client = new BridgeClient((json) => {
      const msg = JSON.parse(json) as BridgeMessage;
      this.sent.push(msg);
      if (msg.kind === 'req') {
        const handler = this.handlers.get(msg.method);
        if (handler) {
          // 同步自动应答（测试便利）。
          const result = handler(msg.params);
          queueMicrotask(() => this.respond(msg.id, result));
        }
      }
    }, scheduler);
  }

  respond(id: string, result: unknown): void {
    this.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id, ok: true, result }));
  }

  respondError(id: string, code: string, message = code): void {
    this.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id, ok: false, error: { code, message } }));
  }

  pushEvent(event: string, payload: unknown): void {
    this.client.handleMessage(JSON.stringify({ v: 1, kind: 'evt', event, payload }));
  }

  lastReq(): BridgeMessage & { kind: 'req' } {
    const reqs = this.sent.filter((m) => m.kind === 'req');
    return reqs[reqs.length - 1] as BridgeMessage & { kind: 'req' };
  }

  fireTimer(index: number): void {
    this.timers[index].fn();
  }
}

export { AdapterError };
