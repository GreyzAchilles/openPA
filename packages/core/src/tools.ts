import type { CapabilityDescriptor, InvokeResult, MemoryItem, MemoryLayer, SessionId, ToolSpec, TurnId } from './types.js';
import { contentHash, extractKeywords } from './text.js';

/** 第一阶段记忆写入只有一条路：内置工具 memory.write（模型/用户显式触发）。 */
export const MEMORY_WRITE_TOOL: ToolSpec = {
  name: 'memory.write',
  description:
    '写入一条长期记忆。identity=身份（恒注入，不衰减）；fact=事实（半衰期长）；episode=情境（半衰期短）。keywords 缺省时自动提取。',
  parameters: {
    type: 'object',
    properties: {
      layer: { type: 'string', enum: ['identity', 'fact', 'episode'], description: '记忆层' },
      content: { type: 'string', description: '记忆文本' },
      keywords: { type: 'array', items: { type: 'string' }, description: '可选关键词' },
    },
    required: ['layer', 'content'],
  },
};

const LAYERS: MemoryLayer[] = ['identity', 'fact', 'episode'];

export interface MemoryWriteArgs {
  layer: MemoryLayer;
  content: string;
  keywords?: string[];
}

/** 参数校验：非法以工具错误回注，不抛穿 loop。 */
export function parseMemoryWriteArgs(args: Record<string, unknown>): MemoryWriteArgs | { error: string } {
  const layer = args.layer;
  const content = args.content;
  if (typeof layer !== 'string' || !LAYERS.includes(layer as MemoryLayer)) {
    return { error: 'layer 必须是 identity / fact / episode 之一' };
  }
  if (typeof content !== 'string' || content.length === 0) {
    return { error: 'content 必须是非空字符串' };
  }
  let keywords: string[] | undefined;
  if (args.keywords !== undefined) {
    if (!Array.isArray(args.keywords) || args.keywords.some((k) => typeof k !== 'string')) {
      return { error: 'keywords 必须是字符串数组' };
    }
    keywords = args.keywords as string[];
  }
  return { layer: layer as MemoryLayer, content, keywords };
}

/** 记忆 id 由 layer + content 哈希决定（确定性；同层同内容 upsert 天然去重）。 */
export function memoryId(layer: MemoryLayer, content: string): string {
  return 'mem_' + contentHash(layer + ':' + content);
}

export function makeMemoryItem(
  args: MemoryWriteArgs,
  now: number,
  sessionId: SessionId,
  turnId: TurnId,
  existing: MemoryItem | null,
): MemoryItem {
  return {
    id: memoryId(args.layer, args.content),
    layer: args.layer,
    content: args.content,
    keywords: args.keywords ?? extractKeywords(args.content),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    source: { sessionId, turnId },
  };
}

/** 内核工具注册表：人格 capabilities 白名单 ∩ 设备实际可用 → ToolSpec。 */
export function buildDeviceToolSpecs(descriptors: CapabilityDescriptor[], whitelist: string[]): ToolSpec[] {
  const allowed = new Set(whitelist);
  return descriptors
    .filter((d) => allowed.has(d.name))
    .map((d) => ({ name: d.name, description: d.description, parameters: d.parameters }));
}

export function toolError(code: string, message: string): InvokeResult {
  return { ok: false, error: { code, message } };
}
