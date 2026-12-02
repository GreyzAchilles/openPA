/**
 * @openpa/core —— 平台无关纯 TS 内核。
 * M1 契约 v0.2.0（冻结）：六接口 + Bridge 协议 + 人格 schema + 分层记忆注入 + echo loop。
 */

export * from './types.js';
export { AdapterError } from './errors.js';
export { EventBus } from './events.js';
export { extractKeywords, contentHash, keywordOverlap } from './text.js';
export { cosine } from './vectorMath.js';
export { FakeEmbedder, fakeEmbed, FAKE_EMBEDDING_MODEL } from './fakeEmbedder.js';
export { EchoEngine } from './echo.js';
export {
  DEFAULT_INJECTION,
  EXAMPLE_PERSONA,
  PersonaValidationError,
  validatePersonaConfig,
} from './persona.js';
export { MemoryInjector, renderMemoryBlock } from './memory/injector.js';
export type { InjectorDeps, SelectionResult } from './memory/injector.js';
export { EmbeddingQueue, EMBED_BATCH_LIMIT } from './memory/embeddingQueue.js';
export type { EmbeddingQueueDeps } from './memory/embeddingQueue.js';
export {
  MEMORY_WRITE_TOOL,
  buildDeviceToolSpecs,
  makeMemoryItem,
  memoryId,
  parseMemoryWriteArgs,
  toolError,
} from './tools.js';
export type { MemoryWriteArgs } from './tools.js';
export { AgentKernel } from './loop.js';
export type { KernelOptions } from './loop.js';
