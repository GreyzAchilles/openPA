import 'fake-indexeddb/auto';

/**
 * WebView bundle 入口契约测试（M2 PRD §3.4，胶水层，不改冻结契约）：
 * - engineId === 'echo' → EchoEngine，无 modelId 要求，kernel.run 返回 "[echo] " + 输入；
 * - engineId === 'tokendance' → 现行为不变：无 modelId 抛错，有 modelId 走 net.complete；
 * - 未知 engineId → 抛明确 Error；
 * - Bridge 未注入（无 window.OpenPABridge）→ 返回 null，由 UI 降级提示。
 *
 * 测试替身：fake-indexeddb 提供全局 indexedDB（每个用例共用 'openpa' 库，单文件内串行执行）；
 * window.OpenPABridge 用最小 Kotlin 侧模拟——收 req 后经 __openpaOnBridgeMessage 异步回 res。
 * 无真实网络、无真实定时器依赖（BridgeClient 的 timer 在收到响应时立即清理）。
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EXAMPLE_PERSONA } from '@openpa/core';
import type { BridgeMessage, CapabilityDescriptor, KernelEvent } from '@openpa/core';

import { bootstrapOpenPA } from '../../packages/adapters/src/webview/entry.js';

interface OpenPAWindow {
  OpenPABridge: { postMessage: (json: string) => void };
  __openpaOnBridgeMessage?: (json: string) => void;
  openpa?: {
    kernel: {
      run: (text: string) => Promise<string>;
      events: { subscribe: (listener: (event: KernelEvent) => void) => () => void };
    };
    events: { subscribe: (listener: (event: KernelEvent) => void) => () => void };
    bridge: { call: <T>(method: string, params?: Record<string, unknown>) => Promise<T> };
  };
  openpaBootstrap?: unknown;
}

/** 契约 §5 形状的两个能力描述符（Kotlin 侧 M2 真实返回的形状）。 */
const DESCRIPTORS: CapabilityDescriptor[] = [
  {
    name: 'calendar.read',
    description: '读取指定日期的日历事件',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD，默认今天' },
        days: { type: 'number', description: '读取天数，默认 1' },
      },
    },
    permissions: ['android.permission.READ_CALENDAR'],
    permissionState: 'granted',
  },
  {
    name: 'alarm.create',
    description: '创建系统闹钟',
    parameters: {
      type: 'object',
      properties: {
        hour: { type: 'number' },
        minute: { type: 'number' },
        message: { type: 'string' },
      },
      required: ['hour', 'minute'],
    },
    permissions: ['com.android.alarm.permission.SET_ALARM'],
    permissionState: 'granted',
  },
];

let hadWindow = false;
let savedWindow: unknown;

function windowHolder(): { window?: unknown } {
  return globalThis as unknown as { window?: unknown };
}

/**
 * 装上最小 Kotlin 侧 Bridge 模拟并返回收到的 req 列表。
 * device.listCapabilities 回真实形状描述符；其余方法回 native_error（M2 未实现口径）。
 */
function installWindowBridge(): { win: OpenPAWindow; requests: BridgeMessage[] } {
  const requests: BridgeMessage[] = [];
  const win = {} as OpenPAWindow;

  win.OpenPABridge = {
    postMessage(json: string): void {
      const msg = JSON.parse(json) as BridgeMessage;
      requests.push(msg);
      if (msg.kind !== 'req') return;
      const response =
        msg.method === 'device.listCapabilities'
          ? { v: 1, kind: 'res', id: msg.id, ok: true, result: DESCRIPTORS }
          : {
              v: 1,
              kind: 'res',
              id: msg.id,
              ok: false,
              error: { code: 'native_error', message: `${msg.method} 尚未实现（M3/M4）`, retryable: false },
            };
      // 模拟 Kotlin evaluateJavascript 异步回传：先让 __openpaOnBridgeMessage 就位。
      queueMicrotask(() => win.__openpaOnBridgeMessage?.(JSON.stringify(response)));
    },
  };

  windowHolder().window = win;
  return { win, requests };
}

function persona(): typeof EXAMPLE_PERSONA {
  return structuredClone(EXAMPLE_PERSONA);
}

function reqsOf(requests: BridgeMessage[]): Extract<BridgeMessage, { kind: 'req' }>[] {
  return requests.filter((m): m is Extract<BridgeMessage, { kind: 'req' }> => m.kind === 'req');
}

beforeEach(() => {
  hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  savedWindow = windowHolder().window;
  delete windowHolder().window;
});

afterEach(() => {
  if (hadWindow) {
    windowHolder().window = savedWindow;
  } else {
    delete windowHolder().window;
  }
});

describe('bootstrapOpenPA：engineId 分支（M2 PRD §3.4）', () => {
  it('echo：无 modelId 可 bootstrap，kernel.run 返回 echo 回复且不发 net.* 请求', async () => {
    const { win, requests } = installWindowBridge();

    const kernel = await bootstrapOpenPA({ persona: persona(), binding: { engineId: 'echo' } });
    expect(kernel).not.toBeNull();

    const events: KernelEvent[] = [];
    kernel!.events.subscribe((event) => events.push(event));
    await expect(kernel!.run('你好')).resolves.toBe('[echo] 你好');

    const finished = events.find((event) => event.type === 'turn.finished');
    expect(finished).toMatchObject({
      payload: { assistantMessage: '[echo] 你好', toolRounds: 0 },
    });
    // echo 分支只经 Bridge 读能力描述符（kernel.start 需要），绝不发模型 / 嵌入请求。
    expect(reqsOf(requests).map((req) => req.method)).toEqual(['device.listCapabilities']);

    // bootstrap 成功后 window.openpa 公开面（kernel / events / bridge）齐备。
    expect(win.openpa?.kernel).toBe(kernel);
    expect(win.openpa?.events).toBeDefined();
    expect(win.openpa?.bridge).toBeDefined();
  });

  it('tokendance：缺 modelId 抛错（现行为不变），且不发起任何 Bridge 请求', async () => {
    const { requests } = installWindowBridge();

    await expect(
      bootstrapOpenPA({ persona: persona(), binding: { engineId: 'tokendance' } }),
    ).rejects.toThrow('EngineBinding.modelId required for tokendance engine (ADR-004)');
    expect(requests).toEqual([]);
  });

  it('tokendance：有 modelId 时维持 BridgeModel 路径，net.complete 携带 modelId', async () => {
    const { requests } = installWindowBridge();

    const kernel = await bootstrapOpenPA({
      persona: persona(),
      binding: { engineId: 'tokendance', modelId: 'td-model-1' },
    });
    expect(kernel).not.toBeNull();

    const reply = await kernel!.run('hi');
    // Bridge 模拟对 net.complete 回 native_error，内核按错误通道人格化兜底（loop 不抛穿）。
    expect(reply).toContain('native_error');

    const complete = reqsOf(requests).find((req) => req.method === 'net.complete');
    expect(complete).toBeDefined();
    expect(complete).toMatchObject({ params: { modelId: 'td-model-1' } });
  });

  it('未知 engineId：抛明确 Error（含 engineId 与支持列表）', async () => {
    const { requests } = installWindowBridge();

    await expect(
      bootstrapOpenPA({ persona: persona(), binding: { engineId: 'not-a-real-engine' } }),
    ).rejects.toThrow(/Unknown EngineBinding\.engineId.*not-a-real-engine.*echo.*tokendance/);
    expect(requests).toEqual([]);
  });

  it('Bridge 未注入：返回 null（UI 据此显示降级提示，不抛错）', async () => {
    const kernel = await bootstrapOpenPA({ persona: persona(), binding: { engineId: 'echo' } });
    expect(kernel).toBeNull();
  });
});
