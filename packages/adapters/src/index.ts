/**
 * @openpa/adapters —— 适配器实现。
 * node：FileStorage / TokenDanceModel（直连，密钥走环境变量，CLI 调试）。
 * webview：IndexedDbStorage / BridgeModel / BridgeDeviceCapability / auth.*（经 net.* / auth.*）。
 * mock：FakeClock / MockDeviceCapability / InMemoryVectorIndex / FakeEmbedder（契约测试共用）。
 */

export { SystemClock } from './shared/SystemClock.js';

export { FileStorage } from './node/FileStorage.js';
export {
  TokenDanceModel,
  TOKENDANCE_BASE_URL,
  TOKENDANCE_EMBEDDING_MODEL,
  TOKENDANCE_EMBEDDING_MARKER,
  EMBEDDING_DIM,
} from './node/TokenDanceModel.js';
export type { TokenDanceOptions } from './node/TokenDanceModel.js';

export { IndexedDbStorage } from './webview/IndexedDbStorage.js';
export { BridgeClient, createWindowBridgeClient, METHOD_TIMEOUTS } from './webview/BridgeClient.js';
export type { BridgeScheduler } from './webview/BridgeClient.js';
export { BridgeModel } from './webview/BridgeModel.js';
export { BridgeDeviceCapability } from './webview/BridgeDeviceCapability.js';
export { authStatus, authSetApiKey, authBeginOAuth, authExchange, authRevoke } from './webview/auth.js';

export { FakeClock } from './mock/FakeClock.js';
export { InMemoryVectorIndex } from './mock/InMemoryVectorIndex.js';
export {
  MockDeviceCapabilityAdapter,
  defaultCalendarAlarmCapabilities,
} from './mock/MockDeviceCapability.js';
export type { MockDeviceOptions } from './mock/MockDeviceCapability.js';

// FakeEmbedder 唯一实现在 core（契约 §9 core 与 mock 共用），此处 re-export 方便测试引用。
export { FakeEmbedder, fakeEmbed, FAKE_EMBEDDING_MODEL } from '@openpa/core';
