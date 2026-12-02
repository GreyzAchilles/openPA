/**
 * WebView bundle 入口（esbuild IIFE，M2 安卓壳加载）。
 * 职责：检测 Bridge → 组装 WebView 适配器 + 内核 → start → 挂到 window.openpa。
 * Bridge 未注入（普通浏览器调试）返回 null，由调用方降级 Mock。
 */
import { AgentKernel, EchoEngine } from '@openpa/core';
import type { EngineBinding, ModelAdapter, PersonaConfig } from '@openpa/core';
import { IndexedDbStorage } from './IndexedDbStorage.js';
import { BridgeModel } from './BridgeModel.js';
import { BridgeDeviceCapability } from './BridgeDeviceCapability.js';
import { createWindowBridgeClient } from './BridgeClient.js';
import type { BridgeClient } from './BridgeClient.js';
import { SystemClock } from '../shared/SystemClock.js';
import { InMemoryVectorIndex } from '../mock/InMemoryVectorIndex.js';

export interface WebViewBootstrapOptions {
  persona: PersonaConfig;
  binding: EngineBinding;
  sessionId?: string;
}

/**
 * 按 EngineBinding 选择模型适配器（M2 PRD §3.4，胶水层分支，非契约变更）：
 * - 'echo'：EchoEngine（自带 FakeEmbedder），不要求 modelId，不发起任何网络请求；
 * - 'tokendance'：现行为不变，BridgeModel + modelId 必填校验；
 * - 其它：抛明确 Error（配置错误早失败，不静默回退）。
 */
function createModel(client: BridgeClient, binding: EngineBinding): ModelAdapter {
  switch (binding.engineId) {
    case 'echo':
      return new EchoEngine();
    case 'tokendance':
      if (!binding.modelId) {
        throw new Error('EngineBinding.modelId required for tokendance engine (ADR-004)');
      }
      return new BridgeModel(client, binding.modelId, binding.params);
    default:
      throw new Error(
        `Unknown EngineBinding.engineId: ${JSON.stringify(binding.engineId)}（支持 'echo' / 'tokendance'）`,
      );
  }
}

export async function bootstrapOpenPA(opts: WebViewBootstrapOptions): Promise<AgentKernel | null> {
  const client = createWindowBridgeClient();
  if (!client) return null;
  const model = createModel(client, opts.binding);
  const kernel = new AgentKernel({
    storage: new IndexedDbStorage(),
    model,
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

/**
 * bundle 全局暴露：esbuild IIFE 默认不挂全局名，而第一屏 UI 需在普通 <script> 中
 * 取到 bootstrapOpenPA。仅浏览器环境挂 window.openpaBootstrap（Node 测试环境无 window，不污染全局）。
 * 这是 M2 第一屏的最小暴露面；kernel / events / bridge 仍只在 bootstrap 成功后挂到 window.openpa。
 */
const bundleHost = globalThis as unknown as {
  window?: { openpaBootstrap?: typeof bootstrapOpenPA };
};
if (bundleHost.window) {
  bundleHost.window.openpaBootstrap = bootstrapOpenPA;
}
