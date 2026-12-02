import { describe, expect, it } from 'vitest';
import { AdapterError } from '@openpa/core';
import type { BridgeMessage } from '@openpa/core';
import { BridgeClient, createWindowBridgeClient, METHOD_TIMEOUTS } from '@openpa/adapters';
import type { BridgeScheduler } from '@openpa/adapters';
import { FakeBridge } from '../helpers.js';

/** FakeBridge 手动调度替身：测试内再声明一次，便于「send 抛错」等自建 client 场景。 */
function manualScheduler(): {
  scheduler: BridgeScheduler;
  timers: { fn: () => void; ms: number; cleared: boolean }[];
} {
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = [];
  const scheduler: BridgeScheduler = {
    set: (fn, ms) => {
      const timer = { fn, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clear: (handle) => {
      (handle as { cleared: boolean }).cleared = true;
    },
  };
  return { scheduler, timers };
}

function reqMessages(sent: BridgeMessage[]): Extract<BridgeMessage, { kind: 'req' }>[] {
  return sent.filter((m): m is Extract<BridgeMessage, { kind: 'req' }> => m.kind === 'req');
}

async function rejection(promise: Promise<unknown>): Promise<AdapterError> {
  const error = await promise.then(
    () => {
      throw new Error('期望 reject，实际 resolve');
    },
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(AdapterError);
  return error as AdapterError;
}

/* ------------------------------------------------------------------ */
/* v1 消息形状（契约 §6）                                              */
/* ------------------------------------------------------------------ */

describe('Bridge 协议 v1 消息形状（JSON 字符串、req/res/evt）', () => {
  it('req 形状：v/kind/id/method；无 params 时 JSON 省略该字段', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('device.listCapabilities');

    expect(bridge.sent).toHaveLength(1);
    expect(bridge.sent[0]).toEqual({
      v: 1,
      kind: 'req',
      id: 'b1',
      method: 'device.listCapabilities',
    });

    bridge.respond('b1', 'ok');
    await expect(pending).resolves.toBe('ok');
  });

  it('req 带 params 时原样传输；id 递增且唯一', async () => {
    const bridge = new FakeBridge();
    const first = bridge.client.call('device.requestPermission', { capability: 'calendar.read' });
    const second = bridge.client.call('auth.status');

    expect(bridge.sent[0]).toEqual({
      v: 1,
      kind: 'req',
      id: 'b1',
      method: 'device.requestPermission',
      params: { capability: 'calendar.read' },
    });
    expect(bridge.sent[1]).toEqual({ v: 1, kind: 'req', id: 'b2', method: 'auth.status' });

    bridge.respond('b1', 'denied');
    bridge.respond('b2', null);
    await expect(first).resolves.toBe('denied');
    await expect(second).resolves.toBeNull();
  });

  it('res 形状：ok:true + result 原样回传', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<{ events: string[] }>('device.invoke', {
      call: { id: 'c1', name: 'calendar.read', arguments: { days: 1 } },
    });
    bridge.client.handleMessage(
      JSON.stringify({ v: 1, kind: 'res', id: 'b1', ok: true, result: { events: ['评审'] } }),
    );
    await expect(pending).resolves.toEqual({ events: ['评审'] });
  });

  it('evt 形状：派发 event/payload（无 id）', () => {
    const bridge = new FakeBridge();
    const seen: [string, unknown][] = [];
    bridge.client.onEvent((event, payload) => {
      seen.push([event, payload]);
    });

    bridge.client.handleMessage(
      JSON.stringify({ v: 1, kind: 'evt', event: 'model.responded', payload: { finishReason: 'stop' } }),
    );
    expect(seen).toEqual([['model.responded', { finishReason: 'stop' }]]);
  });
});

/* ------------------------------------------------------------------ */
/* id 关联（并发多请求）                                               */
/* ------------------------------------------------------------------ */

describe('id 关联：并发多请求各自对应自己的响应', () => {
  it('乱序返回不串台', async () => {
    const bridge = new FakeBridge();
    const first = bridge.client.call<string>('net.complete', { req: { messages: [] } });
    const second = bridge.client.call<string>('net.embed', { texts: ['a'] });
    const third = bridge.client.call<string>('auth.status');

    const reqs = reqMessages(bridge.sent);
    expect(reqs.map((r) => r.id)).toEqual(['b1', 'b2', 'b3']);

    bridge.respond('b3', 'third');
    bridge.respond('b1', 'first');
    bridge.respond('b2', 'second');

    await expect(first).resolves.toBe('first');
    await expect(second).resolves.toBe('second');
    await expect(third).resolves.toBe('third');
  });

  it('未知 id 的响应被忽略；非法 JSON 输入不抛错', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');

    expect(() => bridge.respond('b999', 'ghost')).not.toThrow();
    expect(() => bridge.client.handleMessage('not-json')).not.toThrow();

    bridge.respond('b1', 'real');
    await expect(pending).resolves.toBe('real');
  });

  it('同一 id 重复响应不影响已结算请求', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    bridge.respond('b1', 'once');
    await expect(pending).resolves.toBe('once');
    expect(() => bridge.respond('b1', 'again')).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/* 按方法超时（FakeBridge.fireTimer，禁真实定时器）                     */
/* ------------------------------------------------------------------ */

describe('按方法超时 → AdapterError(bridge_timeout)', () => {
  it('METHOD_TIMEOUTS 与契约 §6 表一致', () => {
    expect(METHOD_TIMEOUTS).toEqual({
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
    });
  });

  it('fireTimer 触发超时：reject bridge_timeout，迟到响应被忽略', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call('device.requestPermission', { capability: 'calendar.read' });

    expect(bridge.timers).toHaveLength(1);
    expect(bridge.timers[0].ms).toBe(120_000);

    bridge.fireTimer(0);
    const err = await rejection(pending);
    expect(err.code).toBe('bridge_timeout');
    expect(err.message).toBe('device.requestPermission timed out after 120000ms');

    expect(() => bridge.respond('b1', 'granted')).not.toThrow();
  });

  it('各方法使用各自超时值（net.embed 60s / auth.status 5s）', () => {
    const bridge = new FakeBridge();
    bridge.client.call('net.embed', { texts: [] }).catch(() => undefined);
    bridge.client.call('auth.status').catch(() => undefined);

    expect(bridge.timers.map((t) => t.ms)).toEqual([60_000, 5_000]);
    bridge.fireTimer(0);
    bridge.fireTimer(1);
  });

  it('未知方法回落 10s 缺省超时', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call('custom.method');
    expect(bridge.timers[0].ms).toBe(10_000);
    bridge.fireTimer(0);
    const err = await rejection(pending);
    expect(err.code).toBe('bridge_timeout');
  });
});

/* ------------------------------------------------------------------ */
/* send 抛错 → bridge_unavailable                                     */
/* ------------------------------------------------------------------ */

describe('send 抛错（Bridge 未注入）→ AdapterError(bridge_unavailable)', () => {
  it('同步抛错映射为 bridge_unavailable，并清理定时器', async () => {
    const { scheduler, timers } = manualScheduler();
    const client = new BridgeClient(() => {
      throw new Error('OpenPABridge not injected');
    }, scheduler);

    const err = await rejection(client.call('device.listCapabilities'));
    expect(err.code).toBe('bridge_unavailable');
    expect(err.message).toContain('OpenPABridge not injected');
    expect(timers).toHaveLength(1);
    expect(timers[0].cleared).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* evt 推送隔离                                                        */
/* ------------------------------------------------------------------ */

describe('evt 推送：订阅者异常隔离、可取消订阅', () => {
  it('一个订阅者抛错不影响其他订阅者', () => {
    const bridge = new FakeBridge();
    const received: unknown[] = [];
    bridge.client.onEvent(() => {
      throw new Error('bad listener');
    });
    bridge.client.onEvent((event, payload) => {
      received.push({ event, payload });
    });

    expect(() => bridge.pushEvent('turn.finished', { assistantMessage: 'x' })).not.toThrow();
    expect(received).toEqual([{ event: 'turn.finished', payload: { assistantMessage: 'x' } }]);

    bridge.pushEvent('notice', { kind: 'auth_required' });
    expect(received).toHaveLength(2);
  });

  it('退订后不再收到事件；重复退订安全', () => {
    const bridge = new FakeBridge();
    const received: string[] = [];
    const unsubscribe = bridge.client.onEvent((event) => {
      received.push(event);
    });

    bridge.pushEvent('notice', { kind: 'top_up_balance' });
    unsubscribe();
    unsubscribe();
    bridge.pushEvent('notice', { kind: 'api_key_quota' });

    expect(received).toEqual(['notice']);
  });

  it('evt 不结算在途请求', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    bridge.pushEvent('notice', { kind: 'auth_required' });
    bridge.respond('b1', 'credential');
    await expect(pending).resolves.toBe('credential');
  });
});

/* ------------------------------------------------------------------ */
/* 错误响应 ok:false → AdapterError                                    */
/* ------------------------------------------------------------------ */

describe('错误响应 ok:false → AdapterError 映射', () => {
  it('code / message / retryable 原样映射（缺省 retryable=false）', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call('device.invoke', {
      call: { id: 'c1', name: 'calendar.read', arguments: {} },
    });
    bridge.respondError('b1', 'permission_denied', '用户拒绝');

    const err = await rejection(pending);
    expect(err.code).toBe('permission_denied');
    expect(err.message).toBe('用户拒绝');
    expect(err.retryable).toBe(false);
  });

  it('retryable 字段透传', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call('net.complete', { req: { messages: [] } });
    bridge.client.handleMessage(
      JSON.stringify({
        v: 1,
        kind: 'res',
        id: 'b1',
        ok: false,
        error: { code: 'model_unavailable', message: '上游 5xx', retryable: true },
      }),
    );

    const err = await rejection(pending);
    expect(err.code).toBe('model_unavailable');
    expect(err.retryable).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* 畸形消息防护（backlog B2）：静默忽略、绝不抛穿                      */
/* ------------------------------------------------------------------ */

describe('畸形消息防护（backlog B2）：静默忽略、绝不抛穿', () => {
  /** 记录 Promise 结算状态；allowMicrotasks() 后读取（resolve/reject 同步触发，反应在微任务）。 */
  function watch(promise: Promise<unknown>): () => string {
    let state = 'pending';
    promise.then(
      () => {
        state = 'resolved';
      },
      () => {
        state = 'rejected';
      },
    );
    return () => state;
  }

  function allowMicrotasks(): Promise<void> {
    return Promise.resolve();
  }

  it('v!==1 的 res / evt 被忽略（v=2 不结算在途请求、不派发事件）', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    const state = watch(pending);
    const seen: string[] = [];
    bridge.client.onEvent((event) => {
      seen.push(event);
    });

    expect(() =>
      bridge.client.handleMessage(JSON.stringify({ v: 2, kind: 'res', id: 'b1', ok: true, result: 'v2' })),
    ).not.toThrow();
    expect(() =>
      bridge.client.handleMessage(JSON.stringify({ v: 2, kind: 'evt', event: 'notice', payload: {} })),
    ).not.toThrow();

    await allowMicrotasks();
    expect(state()).toBe('pending');
    expect(bridge.timers[0].cleared).toBe(false);
    expect(seen).toEqual([]);

    bridge.respond('b1', 'v1');
    await expect(pending).resolves.toBe('v1');
  });

  it('非对象 JSON（数字 / 字符串 / null / 布尔 / 数组）一律忽略', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    const state = watch(pending);

    for (const json of ['123', '"str"', 'null', 'true', '[]', '{}']) {
      expect(() => bridge.client.handleMessage(json)).not.toThrow();
    }

    await allowMicrotasks();
    expect(state()).toBe('pending');
    bridge.respond('b1', 'real');
    await expect(pending).resolves.toBe('real');
  });

  it('ok:false 缺 error：忽略且不抛，在途请求继续等待（定时器不清理）', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call('device.invoke', {
      call: { id: 'c1', name: 'calendar.read', arguments: {} },
    });
    const state = watch(pending);

    expect(() =>
      bridge.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id: 'b1', ok: false })),
    ).not.toThrow();

    await allowMicrotasks();
    expect(state()).toBe('pending');
    expect(bridge.timers[0].cleared).toBe(false);

    bridge.respondError('b1', 'permission_denied', '用户拒绝');
    const err = await rejection(pending);
    expect(err.code).toBe('permission_denied');
  });

  it('error 缺 code / message 或两者非字符串：忽略（不结算在途请求）', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    const state = watch(pending);

    const badErrors: unknown[] = [
      {},
      { code: 'native_error' },
      { message: 'msg only' },
      { code: 42, message: 'bad code' },
      { code: 'native_error', message: 42 },
      { code: null, message: null },
    ];
    for (const error of badErrors) {
      expect(() =>
        bridge.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id: 'b1', ok: false, error })),
      ).not.toThrow();
    }

    await allowMicrotasks();
    expect(state()).toBe('pending');
    expect(bridge.timers[0].cleared).toBe(false);

    bridge.respond('b1', 'still-alive');
    await expect(pending).resolves.toBe('still-alive');
  });

  it('res 缺 id 或 id 非字符串：忽略', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    const state = watch(pending);

    const missingId = { v: 1, kind: 'res', ok: true, result: 'ghost' };
    const badId = { v: 1, kind: 'res', id: 42, ok: true, result: 'ghost' };
    const nullId = { v: 1, kind: 'res', id: null, ok: false, error: { code: 'c', message: 'm' } };
    expect(() => bridge.client.handleMessage(JSON.stringify(missingId))).not.toThrow();
    expect(() => bridge.client.handleMessage(JSON.stringify(badId))).not.toThrow();
    expect(() => bridge.client.handleMessage(JSON.stringify(nullId))).not.toThrow();

    await allowMicrotasks();
    expect(state()).toBe('pending');
    bridge.respond('b1', 'ok');
    await expect(pending).resolves.toBe('ok');
  });

  it('ok 非布尔（字符串 / 数字 / null / 缺失）：忽略', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    const state = watch(pending);

    const badOks: unknown[] = ['true', 1, 0, null];
    for (const ok of badOks) {
      expect(() =>
        bridge.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id: 'b1', ok, result: 'x' })),
      ).not.toThrow();
      expect(() =>
        bridge.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id: 'b1', ok, error: { code: 'c', message: 'm' } })),
      ).not.toThrow();
    }
    expect(() =>
      bridge.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id: 'b1', result: 'x' })),
    ).not.toThrow();

    await allowMicrotasks();
    expect(state()).toBe('pending');
    bridge.respond('b1', 'real');
    await expect(pending).resolves.toBe('real');
  });

  it('evt 缺 event 或 event 非字符串：不派发、不抛', () => {
    const bridge = new FakeBridge();
    const seen: [string, unknown][] = [];
    bridge.client.onEvent((event, payload) => {
      seen.push([event, payload]);
    });

    const badEvents: unknown[] = [
      { v: 1, kind: 'evt', payload: { a: 1 } },
      { v: 1, kind: 'evt', event: 42, payload: {} },
      { v: 1, kind: 'evt', event: null, payload: {} },
    ];
    for (const msg of badEvents) {
      expect(() => bridge.client.handleMessage(JSON.stringify(msg))).not.toThrow();
    }
    expect(seen).toEqual([]);

    bridge.pushEvent('notice', { kind: 'top_up_balance' });
    expect(seen).toEqual([['notice', { kind: 'top_up_balance' }]]);
  });

  it('kind 非 res / evt（含 req 回灌、未知 kind）：忽略', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<string>('auth.status');
    const state = watch(pending);

    for (const kind of ['req', 'unknown', '']) {
      expect(() =>
        bridge.client.handleMessage(
          JSON.stringify({ v: 1, kind, id: 'b1', ok: true, result: 'x', event: 'e' }),
        ),
      ).not.toThrow();
    }

    await allowMicrotasks();
    expect(state()).toBe('pending');
    bridge.respond('b1', 'real');
    await expect(pending).resolves.toBe('real');
  });

  it('合法 ok:true 缺 result：按 undefined resolve（现行为保留）', async () => {
    const bridge = new FakeBridge();
    const pending = bridge.client.call<undefined>('auth.status');
    bridge.client.handleMessage(JSON.stringify({ v: 1, kind: 'res', id: 'b1', ok: true }));
    await expect(pending).resolves.toBeUndefined();
    expect(bridge.timers[0].cleared).toBe(true);
  });

  it('合法 ok:false 仍正常 reject（对照）：retryable 布尔透传，缺省 / 非法值回落 false', async () => {
    const bridge = new FakeBridge();

    const withRetryable = bridge.client.call('net.complete', { req: { messages: [] } });
    bridge.client.handleMessage(
      JSON.stringify({
        v: 1,
        kind: 'res',
        id: 'b1',
        ok: false,
        error: { code: 'model_unavailable', message: '上游 5xx', retryable: true },
      }),
    );
    const retryableErr = await rejection(withRetryable);
    expect(retryableErr.code).toBe('model_unavailable');
    expect(retryableErr.message).toBe('上游 5xx');
    expect(retryableErr.retryable).toBe(true);

    const missingRetryable = bridge.client.call('auth.status');
    bridge.client.handleMessage(
      JSON.stringify({
        v: 1,
        kind: 'res',
        id: 'b2',
        ok: false,
        error: { code: 'auth_invalid', message: 'HTTP 403' },
      }),
    );
    expect((await rejection(missingRetryable)).retryable).toBe(false);

    const badRetryable = bridge.client.call('auth.revoke');
    bridge.client.handleMessage(
      JSON.stringify({
        v: 1,
        kind: 'res',
        id: 'b3',
        ok: false,
        error: { code: 'native_error', message: 'x', retryable: 'yes' },
      }),
    );
    expect((await rejection(badRetryable)).retryable).toBe(false);
  });
});

/**
 * M2 真机回归（lead 修，2026-12-02）：createWindowBridgeClient 的 send 回调必须
 * 保持接收者绑定——Android @JavascriptInterface 原生方法脱离注入对象调用会报
 * "Java bridge method can't be invoked on a non-injected object"。
 * Node 替身若不用 this 则测不出，故此处替身显式依赖接收者。
 */
describe('createWindowBridgeClient：接收者绑定（M2 真机回归）', () => {
  interface BridgeWindow {
    OpenPABridge: { postMessage: (json: string) => void };
    __openpaOnBridgeMessage?: (json: string) => void;
  }

  function withWindow<T>(win: BridgeWindow, fn: () => T): T {
    const holder = globalThis as unknown as { window?: unknown };
    const had = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const saved = holder.window;
    holder.window = win;
    try {
      return fn();
    } finally {
      if (had) holder.window = saved;
      else delete holder.window;
    }
  }

  /** 替身：记录接收者并同步回 res（模拟 Kotlin evaluateJavascript 回传）。 */
  function respondingBridge(onCall: (receiver: unknown) => void): BridgeWindow {
    const win = {} as BridgeWindow;
    win.OpenPABridge = {
      postMessage(json: string): void {
        onCall(this);
        const msg = JSON.parse(json) as Extract<BridgeMessage, { kind: 'req' }>;
        win.__openpaOnBridgeMessage?.(
          JSON.stringify({ v: 1, kind: 'res', id: msg.id, ok: true, result: 'pong' }),
        );
      },
    };
    return win;
  }

  it('postMessage 以注入对象为接收者调用（this === window.OpenPABridge）', async () => {
    let receiver: unknown;
    const win = respondingBridge((r) => {
      receiver = r;
    });
    await withWindow(win, async () => {
      const client = createWindowBridgeClient();
      expect(client).not.toBeNull();
      await expect(client!.call('device.listCapabilities')).resolves.toBe('pong');
      expect(receiver).toBe(win.OpenPABridge);
    });
  });

  it('接收者依赖型替身（模拟原生绑定）：脱绑调用会抛错，修复后 call 成功', async () => {
    const win = {} as BridgeWindow;
    const nativeLike = {
      bindingToken: 'native-binding',
      postMessage(json: string): void {
        // 原生桥语义：this 不是注入对象即失败（脱绑调用时 this 为 undefined）。
        const token = (this as { bindingToken?: string } | undefined)?.bindingToken;
        if (token !== 'native-binding') {
          throw new Error("Java bridge method can't be invoked on a non-injected object");
        }
        const msg = JSON.parse(json) as Extract<BridgeMessage, { kind: 'req' }>;
        win.__openpaOnBridgeMessage?.(
          JSON.stringify({ v: 1, kind: 'res', id: msg.id, ok: true, result: 'pong' }),
        );
      },
    };
    win.OpenPABridge = nativeLike;
    await withWindow(win, async () => {
      const client = createWindowBridgeClient();
      expect(client).not.toBeNull();
      await expect(client!.call('auth.status')).resolves.toBe('pong');
    });
  });

  it('Bridge 未注入 / postMessage 非函数：仍返回 null（降级口径不变）', () => {
    const holder = globalThis as unknown as { window?: unknown };
    const had = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const saved = holder.window;
    try {
      holder.window = {};
      expect(createWindowBridgeClient()).toBeNull();
      holder.window = { OpenPABridge: { postMessage: 'not-a-function' } };
      expect(createWindowBridgeClient()).toBeNull();
    } finally {
      if (had) holder.window = saved;
      else delete holder.window;
    }
  });
});
