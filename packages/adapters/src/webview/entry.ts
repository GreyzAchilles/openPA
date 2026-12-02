/**
 * WebView bundle 入口（esbuild IIFE，M2 安卓壳加载）。
 * 职责：检测 Bridge → 组装 WebView 适配器 + 内核 → start → 挂到 window.openpa。
 * Bridge 未注入（普通浏览器调试）返回 null，由调用方降级 Mock。
 */
import { AgentKernel } from '@openpa/core';
import type { EngineBinding, PersonaConfig } from '@openpa/core';
import { IndexedDbStorage } from './IndexedDbStorage.js';
import { BridgeModel } from './BridgeModel.js';
import { BridgeDeviceCapability } from './BridgeDeviceCapability.js';
import { createWindowBridgeClient } from './BridgeClient.js';
import { SystemClock } from '../shared/SystemClock.js';
import { InMemoryVectorIndex } from '../mock/InMemoryVectorIndex.js';

export interface WebViewBootstrapOptions {
  persona: PersonaConfig;
  binding: EngineBinding;
  sessionId?: string;
}

export async function bootstrapOpenPA(opts: WebViewBootstrapOptions): Promise<AgentKernel | null> {
  const client = createWindowBridgeClient();
  if (!client) return null;
  if (!opts.binding.modelId) {
    throw new Error('EngineBinding.modelId required for tokendance engine (ADR-004)');
  }
  const kernel = new AgentKernel({
    storage: new IndexedDbStorage(),
    model: new BridgeModel(client, opts.binding.modelId, opts.binding.params),
    clock: new SystemClock(),
    vector: new InMemoryVectorIndex(),
    device: new BridgeDeviceCapability(client),
    persona: opts.persona,
    binding: opts.binding,
    sessionId: opts.sessionId,
  });
  await kernel.start();
  const w = globalThis as unknown as { window?: Record<string, unknown> };
  if (w.window) {
    w.window.openpa = { kernel, events: kernel.events, bridge: client };
  }
  return kernel;
}

export { createWindowBridgeClient } from './BridgeClient.js';
export * from './auth.js';
