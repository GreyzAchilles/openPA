import { AdapterError } from '@openpa/core';
import type { CapabilityDescriptor, DeviceCapabilityAdapter, InvokeResult, ToolCall } from '@openpa/core';

/** 契约 §5 第一批能力：日历读 + 闹钟/提醒。 */
export function defaultCalendarAlarmCapabilities(): CapabilityDescriptor[] {
  return [
    {
      name: 'calendar.read',
      description: '读取手机日历日程。date 缺省今天，days 缺省 1。',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'YYYY-MM-DD，默认今天' },
          days: { type: 'number', description: '天数，默认 1' },
        },
      },
      permissions: ['android.permission.READ_CALENDAR'],
      permissionState: 'not_requested',
    },
    {
      name: 'alarm.create',
      description: '创建闹钟/提醒。hour/minute 必填，message 可选，date 可选（YYYY-MM-DD）。',
      parameters: {
        type: 'object',
        properties: {
          hour: { type: 'number' },
          minute: { type: 'number' },
          message: { type: 'string' },
          date: { type: 'string', description: 'YYYY-MM-DD' },
        },
        required: ['hour', 'minute'],
      },
      permissions: ['com.android.alarm.permission.SET_ALARM'],
      permissionState: 'granted',
    },
  ];
}

export interface MockDeviceOptions {
  capabilities?: CapabilityDescriptor[];
  /** 可编程返回值。 */
  onInvoke?: (call: ToolCall) => InvokeResult | Promise<InvokeResult>;
  /** requestPermission 的结果（默认 granted）。 */
  permissionResponse?: 'granted' | 'denied';
}

/** Mock 设备能力（可编程权限状态与返回值），契约测试与 CLI 调试用。 */
export class MockDeviceCapabilityAdapter implements DeviceCapabilityAdapter {
  private caps: CapabilityDescriptor[];
  private onInvoke?: (call: ToolCall) => InvokeResult | Promise<InvokeResult>;
  private permissionResponse: 'granted' | 'denied';

  constructor(opts: MockDeviceOptions = {}) {
    this.caps = (opts.capabilities ?? defaultCalendarAlarmCapabilities()).map((c) => ({ ...c }));
    this.onInvoke = opts.onInvoke;
    this.permissionResponse = opts.permissionResponse ?? 'granted';
  }

  async listCapabilities(): Promise<CapabilityDescriptor[]> {
    return this.caps.map((c) => ({ ...c }));
  }

  async requestPermission(capability: string): Promise<'granted' | 'denied'> {
    const cap = this.caps.find((c) => c.name === capability);
    if (!cap) throw new AdapterError('capability_not_found', capability);
    cap.permissionState = this.permissionResponse;
    return this.permissionResponse;
  }

  async invoke(call: ToolCall): Promise<InvokeResult> {
    const cap = this.caps.find((c) => c.name === call.name);
    if (!cap) return { ok: false, error: { code: 'capability_not_found', message: call.name } };
    if (cap.permissionState !== 'granted') {
      return { ok: false, error: { code: 'permission_denied', message: call.name } };
    }
    if (this.onInvoke) return await this.onInvoke(call);
    return { ok: true, result: {} };
  }

  /** 测试辅助：直接设定某能力的权限状态。 */
  setPermissionState(capability: string, state: CapabilityDescriptor['permissionState']): void {
    const cap = this.caps.find((c) => c.name === capability);
    if (cap) cap.permissionState = state;
  }

  setPermissionResponse(state: 'granted' | 'denied'): void {
    this.permissionResponse = state;
  }
}
