import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AdapterError } from '@openpa/core';
import type { EpochMs, MemoryItem, MemoryQuery, StorageAdapter } from '@openpa/core';

/**
 * Node 文件存储（CLI 调试用）。
 * 契约：只存取不打分；不得读写任何凭据（凭据只经 Bridge auth.* 进出 Kotlin 侧）。
 * Float32Array 落盘：JSON 信封 + base64（保持二进制紧凑，避免 number[] 膨胀）。
 */
export class FileStorage implements StorageAdapter {
  constructor(private dir: string) {}

  private memoriesDir(): string {
    return join(this.dir, 'memories');
  }

  private stateDir(): string {
    return join(this.dir, 'state');
  }

  private async ensureDirs(): Promise<void> {
    try {
      await mkdir(this.memoriesDir(), { recursive: true });
      await mkdir(this.stateDir(), { recursive: true });
    } catch (err) {
      throw new AdapterError('storage_unavailable', `cannot create storage dirs: ${String(err)}`);
    }
  }

  private memoryPath(id: string): string {
    return join(this.memoriesDir(), encodeURIComponent(id) + '.json');
  }

  private statePath(key: string): string {
    return join(this.stateDir(), encodeURIComponent(key) + '.json');
  }

  private serialize(item: MemoryItem): string {
    const embedding = item.embedding
      ? {
          __f32: Buffer.from(item.embedding.buffer, item.embedding.byteOffset, item.embedding.byteLength).toString(
            'base64',
          ),
        }
      : undefined;
    return JSON.stringify({ ...item, embedding });
  }

  private deserialize(json: string): MemoryItem {
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(json) as Record<string, unknown>;
    } catch (err) {
      throw new AdapterError('storage_corrupt', `memory record not valid JSON: ${String(err)}`);
    }
    const emb = raw.embedding as { __f32?: string } | undefined;
    let embedding: Float32Array | undefined;
    if (emb && typeof emb.__f32 === 'string') {
      const bytes = Buffer.from(emb.__f32, 'base64');
      const ab = new ArrayBuffer(bytes.length);
      new Uint8Array(ab).set(bytes);
      embedding = new Float32Array(ab);
    }
    return { ...(raw as unknown as MemoryItem), embedding };
  }

  async putMemory(item: MemoryItem): Promise<void> {
    await this.ensureDirs();
    try {
      await writeFile(this.memoryPath(item.id), this.serialize(item), 'utf8');
    } catch (err) {
      throw new AdapterError('storage_unavailable', String(err));
    }
  }

  async getMemory(id: string): Promise<MemoryItem | null> {
    try {
      const json = await readFile(this.memoryPath(id), 'utf8');
      return this.deserialize(json);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      if (err instanceof AdapterError) throw err;
      throw new AdapterError('storage_unavailable', String(err));
    }
  }

  async deleteMemory(id: string): Promise<void> {
    try {
      await unlink(this.memoryPath(id));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw new AdapterError('storage_unavailable', String(err));
    }
  }

  async queryMemory(query: MemoryQuery): Promise<MemoryItem[]> {
    await this.ensureDirs();
    let names: string[];
    try {
      names = await readdir(this.memoriesDir());
    } catch (err) {
      throw new AdapterError('storage_unavailable', String(err));
    }
    const items: MemoryItem[] = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const json = await readFile(join(this.memoriesDir(), name), 'utf8');
      const item = this.deserialize(json);
      if (query.layers && !query.layers.includes(item.layer)) continue;
      if (query.updatedAfter !== undefined && item.updatedAt <= query.updatedAfter) continue;
      items.push(item);
    }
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
    try {
      const json = await readFile(this.statePath(key), 'utf8');
      return JSON.parse(json) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      if (err instanceof SyntaxError) throw new AdapterError('storage_corrupt', String(err));
      throw new AdapterError('storage_unavailable', String(err));
    }
  }

  async saveState<T>(key: string, value: T): Promise<void> {
    await this.ensureDirs();
    try {
      await writeFile(this.statePath(key), JSON.stringify(value), 'utf8');
    } catch (err) {
      throw new AdapterError('storage_unavailable', String(err));
    }
  }
}
