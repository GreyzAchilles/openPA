import type { CapabilityDescriptor, DeviceCapabilityAdapter, InvokeResult, ToolCall } from '@openpa/core';
import type { BridgeClient } from './BridgeClient.js';

/** WebView 侧 DeviceCapabilityAdapter：device.* 经 Bridge 到 Kotlin（权限与系统能力）。 */
export class BridgeDeviceCapability implements DeviceCapabilityAdapter {
  constructor(private client: BridgeClient) {}

  async listCapabilities(): Promise<CapabilityDescriptor[]> {
    return await this.client.call<CapabilityDescriptor[]>('device.listCapabilities');
  }

  async requestPermission(capability: string): Promise<'granted' | 'denied'> {
    return await this.client.call<'granted' | 'denied'>('device.requestPermission', { capability });
  }

  async invoke(call: ToolCall): Promise<InvokeResult> {
    return await this.client.call<InvokeResult>('device.invoke', { call });
  }
}
