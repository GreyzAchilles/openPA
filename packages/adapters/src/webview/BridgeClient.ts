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

/** 契约 §6：协议版本冻结为 1，不兼容变更走 ADR。 */
const BRIDGE_PROTOCOL_VERSION = 1;

/** 消息必须是普通 JSON 对象（数组 / null / 原始值均不是合法消息）。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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

  /**
   * Kotlin → TS 入口（window.__openpaOnBridgeMessage 挂到这里）。
   * 防护口径（backlog B2，与 Kotlin 壳 BridgeDispatcher 对齐）：JSON 解析失败、非对象、
   * v≠1、未知 kind、res/evt 字段畸形一律静默丢弃，绝不抛穿；合法消息行为不变。
   */
  handleMessage(json: string): void {
    let raw: unknown;
    try {
      raw = JSON.parse(json);
    } catch {
      return;
    }
    if (!isRecord(raw)) return;
    if (raw.v !== BRIDGE_PROTOCOL_VERSION) return;
    if (raw.kind === 'res') {
      this.handleResponse(raw);
    } else if (raw.kind === 'evt') {
      this.handleEvent(raw);
    }
  }

  /** res：id 必须为字符串；ok 必须为布尔；ok:false 的 error 必须带字符串 code / message。 */
  private handleResponse(msg: Record<string, unknown>): void {
    const id = msg.id;
    if (typeof id !== 'string') return;
    const p = this.pending.get(id);
    if (!p) return;

    const ok = msg.ok;
    if (typeof ok !== 'boolean') return;

    if (ok) {
      this.pending.delete(id);
      this.scheduler.clear(p.timer);
      p.resolve(msg.result);
      return;
    }

    const error = msg.error;
    if (!isRecord(error)) return;
    if (typeof error.code !== 'string' || typeof error.message !== 'string') return;

    this.pending.delete(id);
    this.scheduler.clear(p.timer);
    const retryable = typeof error.retryable === 'boolean' ? error.retryable : undefined;
    p.reject(new AdapterError(error.code, error.message, retryable));
  }

  /** evt：event 必须为字符串；订阅者异常隔离保持不变。 */
  private handleEvent(msg: Record<string, unknown>): void {
    const event = msg.event;
    if (typeof event !== 'string') return;
    const payload = msg.payload;
    for (const l of [...this.eventListeners]) {
      try {
        l(event, payload);
      } catch {
        // 订阅者异常隔离。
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
  const bridge = w.window?.OpenPABridge;
  const post = bridge?.postMessage;
  if (!w.window || !bridge || typeof post !== 'function') return null;
  // Android @JavascriptInterface 原生方法必须在注入对象上调用（接收者绑定）：
  // 摘下方法脱绑调用 post(json) 会丢 this，真机报 "Java bridge method can't be
  // invoked on a non-injected object"（M2 真机验收发现，Node 替身测不出）。
  const client = new BridgeClient((json) => post.call(bridge, json));
  w.window.__openpaOnBridgeMessage = (json: string) => client.handleMessage(json);
  return client;
}
