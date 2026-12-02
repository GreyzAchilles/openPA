import { describe, expect, it } from 'vitest';
import { AdapterError } from '@openpa/core';
import type { BridgeMessage } from '@openpa/core';
import { BridgeClient, METHOD_TIMEOUTS } from '@openpa/adapters';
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
