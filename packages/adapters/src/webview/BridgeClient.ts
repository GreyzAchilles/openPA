import { AdapterError } from '@openpa/core';
import type { BridgeMessage, Unsubscribe } from '@openpa/core';

/** 契约 §6：各 method 超时。 */
export const METHOD_TIMEOUTS: Record<string, number> = {
  'device.listCapabilities': 10_000,
  'device.requestPermission': 120_000,
  'device.invoke': 10_000,
  'net.complete': 120_000,
  'net.embed': 60_000,
  'auth.status': 5_000,
  'auth.setApiKey': 5_000,
  'auth.beginOAuth': 10_000,
  'auth.exchange': 30_000,
  'auth.revoke': 5_000,
};

export interface BridgeScheduler {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const defaultScheduler: BridgeScheduler = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as Parameters<typeof clearTimeout>[0]),
};

/**
 * Bridge 消息协议 v1（冻结）：JSON 字符串、请求-响应按 id 关联、Kotlin 可主动推 evt。
 * TS → Kotlin：window.OpenPABridge.postMessage(json)（@JavascriptInterface）。
 * Kotlin → TS：evaluateJavascript("window.__openpaOnBridgeMessage(<json>)")。
 * 超时 → AdapterError('bridge_timeout')；send 抛错（Bridge 未注入）→ bridge_unavailable。
 */
export class BridgeClient {
  private seq = 0;
  private pending = new Map<
    string,
    { resolve: (v: unknown) => void; reject: (e: AdapterError) => void; timer: unknown }
  >();
  private eventListeners = new Set<(event: string, payload: unknown) => void>();

  constructor(
    private send: (json: string) => void,
    private scheduler: BridgeScheduler = defaultScheduler,
    private timeouts: Record<string, number> = METHOD_TIMEOUTS,
  ) {}

  call<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    const id = `b${++this.seq}`;
    return new Promise<T>((resolve, reject) => {
      const ms = this.timeouts[method] ?? 10_000;
      const timer = this.scheduler.set(() => {
        this.pending.delete(id);
        reject(new AdapterError('bridge_timeout', `${method} timed out after ${ms}ms`));
      }, ms);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      const msg: BridgeMessage = { v: 1, kind: 'req', id, method, params };
      try {
        this.send(JSON.stringify(msg));
      } catch (err) {
        this.scheduler.clear(timer);
        this.pending.delete(id);
        reject(new AdapterError('bridge_unavailable', String(err)));
      }
    });
  }

  /** Kotlin → TS 入口（window.__openpaOnBridgeMessage 挂到这里）。 */
  handleMessage(json: string): void {
    let msg: BridgeMessage;
    try {
      msg = JSON.parse(json) as BridgeMessage;
    } catch {
      return;
    }
    if (msg.kind === 'res') {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      this.scheduler.clear(p.timer);
      if (msg.ok) {
        p.resolve(msg.result);
      } else {
        p.reject(new AdapterError(msg.error.code, msg.error.message, msg.error.retryable));
      }
    } else if (msg.kind === 'evt') {
      for (const l of [...this.eventListeners]) {
        try {
          l(msg.event, msg.payload);
        } catch {
          // 订阅者异常隔离。
        }
      }
    }
  }

  onEvent(listener: (event: string, payload: unknown) => void): Unsubscribe {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }
}

/** WebView 环境工厂：Bridge 未注入返回 null（CLI / 浏览器调试降级为 Mock）。 */
export function createWindowBridgeClient(): BridgeClient | null {
  const w = globalThis as unknown as {
    window?: { OpenPABridge?: { postMessage?: (json: string) => void }; __openpaOnBridgeMessage?: (json: string) => void };
  };
  const post = w.window?.OpenPABridge?.postMessage;
  if (!w.window || typeof post !== 'function') return null;
  const client = new BridgeClient((json) => post(json));
  w.window.__openpaOnBridgeMessage = (json: string) => client.handleMessage(json);
  return client;
}
