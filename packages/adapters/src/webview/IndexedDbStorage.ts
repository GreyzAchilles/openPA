import { AdapterError } from '@openpa/core';
import type { EpochMs, MemoryItem, MemoryQuery, StorageAdapter } from '@openpa/core';

/**
 * WebView 侧存储（开放问题 1 定案：IndexedDB，纯 TS，不占 M3 原生工时）。
 * Float32Array 经 structured clone 按二进制存储（契约：落盘必须 Float32Array）。
 * 凭据禁令：本适配器不得读写任何凭据；凭据只经 Bridge auth.* 进出 Kotlin 侧加密存储。
 * 契约测试经 fake-indexeddb 跑同一套件。
 */
export class IndexedDbStorage implements StorageAdapter {
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(
    private dbName = 'openpa',
    private version = 1,
  ) {}

  private open(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        let req: IDBOpenDBRequest;
        try {
          req = indexedDB.open(this.dbName, this.version);
        } catch (err) {
          reject(new AdapterError('storage_unavailable', String(err)));
          return;
        }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('memory')) db.createObjectStore('memory', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('state')) db.createObjectStore('state', { keyPath: 'key' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(new AdapterError('storage_unavailable', String(req.error)));
        req.onblocked = () => reject(new AdapterError('storage_unavailable', 'indexeddb open blocked'));
      });
    }
    return this.dbPromise;
  }

  private async store(name: 'memory' | 'state', mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const db = await this.open();
    return db.transaction(name, mode).objectStore(name);
  }

  private req<T>(r: IDBRequest<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(new AdapterError('storage_unavailable', String(r.error)));
    });
  }

  async putMemory(item: MemoryItem): Promise<void> {
    const store = await this.store('memory', 'readwrite');
    await this.req(store.put(item));
  }

  async getMemory(id: string): Promise<MemoryItem | null> {
    const store = await this.store('memory', 'readonly');
    const item = await this.req(store.get(id) as IDBRequest<MemoryItem | undefined>);
    return item ?? null;
  }

  async deleteMemory(id: string): Promise<void> {
    const store = await this.store('memory', 'readwrite');
    await this.req(store.delete(id));
  }

  async queryMemory(query: MemoryQuery): Promise<MemoryItem[]> {
    const store = await this.store('memory', 'readonly');
    const all = await this.req(store.getAll() as IDBRequest<MemoryItem[]>);
    const items = all.filter((item) => {
      if (query.layers && !query.layers.includes(item.layer)) return false;
      if (query.updatedAfter !== undefined && item.updatedAt <= query.updatedAfter) return false;
      return true;
    });
    items.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
    return query.limit !== undefined ? items.slice(0, query.limit) : items;
  }

  async touchMemory(ids: string[], at: EpochMs): Promise<void> {
    for (const id of ids) {
      const item = await this.getMemory(id);
      if (!item) continue;
      await this.putMemory({ ...item, lastAccessedAt: at });
    }
  }

  async loadState<T>(key: string): Promise<T | null> {
    const store = await this.store('state', 'readonly');
    const row = await this.req(store.get(key) as IDBRequest<{ key: string; value: T } | undefined>);
    return row ? row.value : null;
  }

  async saveState<T>(key: string, value: T): Promise<void> {
    const store = await this.store('state', 'readwrite');
    await this.req(store.put({ key, value }));
  }
}
