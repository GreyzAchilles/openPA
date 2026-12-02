import { describe, expect, it } from 'vitest';
import { AdapterError } from '@openpa/core';
import type { CapabilityDescriptor, InvokeResult, ToolCall } from '@openpa/core';
import {
  BridgeDeviceCapability,
  MockDeviceCapabilityAdapter,
  defaultCalendarAlarmCapabilities,
} from '@openpa/adapters';
import { FakeBridge } from '../helpers.js';

const CALENDAR_CALL: ToolCall = {
  id: 'call_1',
  name: 'calendar.read',
  arguments: { days: 2 },
};

function calendarCall(): ToolCall {
  return { ...CALENDAR_CALL, arguments: { ...CALENDAR_CALL.arguments } };
}

function assertDescriptorShape(desc: CapabilityDescriptor): void {
  expect(typeof desc.name).toBe('string');
  expect(desc.name.length).toBeGreaterThan(0);
  expect(typeof desc.description).toBe('string');
  expect(desc.description.length).toBeGreaterThan(0);
  expect(desc.parameters).toMatchObject({ type: 'object' });
  expect(Array.isArray(desc.permissions)).toBe(true);
  expect(desc.permissions.length).toBeGreaterThan(0);
  expect(['granted', 'denied', 'not_requested']).toContain(desc.permissionState);
}

/* ------------------------------------------------------------------ */
/* MockDeviceCapabilityAdapter —— 缺省日历 + 闹钟描述符                 */
/* ------------------------------------------------------------------ */

describe('MockDeviceCapabilityAdapter：缺省描述符列表（契约 §5）', () => {
  it('calendar.read / alarm.create，字段形状与权限标识正确', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    const caps = await adapter.listCapabilities();

    expect(caps.map((c) => c.name)).toEqual(['calendar.read', 'alarm.create']);
    caps.forEach(assertDescriptorShape);

    const calendar = caps[0];
    expect(calendar.parameters).toMatchObject({
      type: 'object',
      properties: {
        date: { type: 'string' },
        days: { type: 'number' },
      },
    });
    // 契约 §5：date / days 均为可选（无 required）。
    expect(calendar.parameters).not.toHaveProperty('required');
    expect(calendar.permissions).toEqual(['android.permission.READ_CALENDAR']);
    expect(calendar.permissionState).toBe('not_requested');

    const alarm = caps[1];
    expect(alarm.parameters).toMatchObject({
      type: 'object',
      properties: {
        hour: { type: 'number' },
        minute: { type: 'number' },
        message: { type: 'string' },
        date: { type: 'string' },
      },
      required: ['hour', 'minute'],
    });
    expect(alarm.permissions).toEqual(['com.android.alarm.permission.SET_ALARM']);
    expect(alarm.permissionState).toBe('granted');
  });

  it('defaultCalendarAlarmCapabilities 每次返回独立副本', () => {
    const first = defaultCalendarAlarmCapabilities();
    first[0].name = 'mutated';
    first[0].permissionState = 'granted';
    const second = defaultCalendarAlarmCapabilities();
    expect(second[0].name).toBe('calendar.read');
    expect(second[0].permissionState).toBe('not_requested');
  });

  it('listCapabilities 返回副本，外部修改不影响内部状态', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    const first = await adapter.listCapabilities();
    first[0].name = 'hacked';
    first[0].permissionState = 'granted';

    const second = await adapter.listCapabilities();
    expect(second[0].name).toBe('calendar.read');
    expect(second[0].permissionState).toBe('not_requested');
  });
});

describe('MockDeviceCapabilityAdapter：权限流与 invoke 结果形状', () => {
  it('requestPermission 缺省 granted，并回写描述符状态', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    await expect(adapter.requestPermission('calendar.read')).resolves.toBe('granted');
    const caps = await adapter.listCapabilities();
    expect(caps[0].permissionState).toBe('granted');
  });

  it('permissionResponse=denied：返回 denied、状态回写，invoke 以 InvokeResult 回注（不抛）', async () => {
    const adapter = new MockDeviceCapabilityAdapter({ permissionResponse: 'denied' });
    await expect(adapter.requestPermission('calendar.read')).resolves.toBe('denied');

    const caps = await adapter.listCapabilities();
    expect(caps[0].permissionState).toBe('denied');

    await expect(adapter.invoke(calendarCall())).resolves.toEqual({
      ok: false,
      error: { code: 'permission_denied', message: 'calendar.read' },
    });
  });

  it('未知能力 requestPermission 抛 AdapterError(capability_not_found)', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    const error = await adapter.requestPermission('contacts.read').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdapterError);
    expect((error as AdapterError).code).toBe('capability_not_found');
  });

  it('invoke 未知能力以 InvokeResult 回注，不抛穿', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    await expect(
      adapter.invoke({ id: 'c1', name: 'contacts.read', arguments: {} }),
    ).resolves.toEqual({
      ok: false,
      error: { code: 'capability_not_found', message: 'contacts.read' },
    });
  });

  it('未授权能力 invoke → permission_denied；缺省 granted 的 alarm.create 正常执行', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    await expect(adapter.invoke(calendarCall())).resolves.toEqual({
      ok: false,
      error: { code: 'permission_denied', message: 'calendar.read' },
    });
    await expect(
      adapter.invoke({ id: 'c2', name: 'alarm.create', arguments: { hour: 7, minute: 30 } }),
    ).resolves.toEqual({ ok: true, result: {} });
  });

  it('已授权时 onInvoke 可编程返回（支持 async）', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    adapter.setPermissionState('calendar.read', 'granted');

    const programmed: InvokeResult = { ok: true, result: { events: [{ title: '评审', start: 1, end: 2 }] } };
    let seen: ToolCall | undefined;
    const withHook = new MockDeviceCapabilityAdapter({
      onInvoke: async (call) => {
        seen = call;
        return programmed;
      },
    });
    withHook.setPermissionState('calendar.read', 'granted');

    await expect(withHook.invoke(calendarCall())).resolves.toEqual(programmed);
    expect(seen).toEqual(calendarCall());
  });

  it('setPermissionResponse 可切换后续权限结果', async () => {
    const adapter = new MockDeviceCapabilityAdapter();
    adapter.setPermissionResponse('denied');
    await expect(adapter.requestPermission('calendar.read')).resolves.toBe('denied');
    adapter.setPermissionResponse('granted');
    await expect(adapter.requestPermission('calendar.read')).resolves.toBe('granted');
  });
});

/* ------------------------------------------------------------------ */
/* BridgeDeviceCapability —— device.* 经 Bridge（FakeBridge）           */
/* ------------------------------------------------------------------ */

describe('BridgeDeviceCapability：device.* 方法名/参数映射', () => {
  it('listCapabilities 经 device.listCapabilities（无 params），结果原样回传', async () => {
    const bridge = new FakeBridge();
    const caps = defaultCalendarAlarmCapabilities();
    bridge.handlers.set('device.listCapabilities', () => caps);
    const adapter = new BridgeDeviceCapability(bridge.client);

    const got = await adapter.listCapabilities();
    expect(got).toEqual(caps);
    got.forEach(assertDescriptorShape);

    const req = bridge.lastReq();
    expect(req).toMatchObject({ v: 1, kind: 'req', method: 'device.listCapabilities' });
    expect(req.params).toBeUndefined();
  });

  it('requestPermission 经 device.requestPermission 传 { capability }，返回 denied', async () => {
    const bridge = new FakeBridge();
    let seen: Record<string, unknown> | undefined;
    bridge.handlers.set('device.requestPermission', (params) => {
      seen = params;
      return 'denied';
    });
    const adapter = new BridgeDeviceCapability(bridge.client);

    await expect(adapter.requestPermission('calendar.read')).resolves.toBe('denied');
    expect(bridge.lastReq()).toMatchObject({ method: 'device.requestPermission' });
    expect(seen).toEqual({ capability: 'calendar.read' });
  });

  it('invoke 经 device.invoke 传 { call }，InvokeResult 原样回传', async () => {
    const bridge = new FakeBridge();
    const call = calendarCall();
    const result: InvokeResult = { ok: true, result: { events: [{ title: '评审', start: 1, end: 2 }] } };
    let seen: Record<string, unknown> | undefined;
    bridge.handlers.set('device.invoke', (params) => {
      seen = params;
      return result;
    });
    const adapter = new BridgeDeviceCapability(bridge.client);

    await expect(adapter.invoke(call)).resolves.toEqual(result);
    expect(bridge.lastReq()).toMatchObject({ method: 'device.invoke' });
    expect(seen).toEqual({ call });
  });

  it('权限拒绝以 InvokeResult 回传（适配器不抛，错误回注由 loop 负责）', async () => {
    const bridge = new FakeBridge();
    const denied: InvokeResult = { ok: false, error: { code: 'permission_denied', message: '用户拒绝' } };
    bridge.handlers.set('device.invoke', () => denied);
    const adapter = new BridgeDeviceCapability(bridge.client);

    await expect(adapter.invoke(calendarCall())).resolves.toEqual(denied);
  });

  it('Bridge 层错误响应 → 适配器抛 AdapterError(native_error)', async () => {
    const bridge = new FakeBridge();
    const adapter = new BridgeDeviceCapability(bridge.client);
    const pending = adapter.invoke(calendarCall());
    const id = bridge.lastReq().id;

    bridge.respondError(id, 'native_error', 'CalendarProvider 不可用');
    const error = await pending.catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AdapterError);
    expect((error as AdapterError).code).toBe('native_error');
    expect((error as AdapterError).message).toBe('CalendarProvider 不可用');
  });

  it('Bridge 超时 → AdapterError(bridge_timeout)（fireTimer，无真实等待）', async () => {
    const bridge = new FakeBridge();
    const adapter = new BridgeDeviceCapability(bridge.client);
    const pending = adapter.listCapabilities();

    expect(bridge.timers).toHaveLength(1);
    expect(bridge.timers[0].ms).toBe(10_000);
    bridge.fireTimer(0);

    const error = await pending.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdapterError);
    expect((error as AdapterError).code).toBe('bridge_timeout');
  });
});
