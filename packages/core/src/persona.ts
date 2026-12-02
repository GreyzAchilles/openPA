import type { InjectionPolicy, PersonaConfig } from './types.js';

/** 默认注入策略（契约 §7 示例值）。 */
export const DEFAULT_INJECTION: InjectionPolicy = {
  maxItems: 8,
  maxChars: 1200,
  weights: { relevance: 0.4, similarity: 0.3, freshness: 0.3 },
  halfLifeHours: { fact: 168, episode: 24 },
  retrieval: { keywordTopK: 16, vectorTopK: 16 },
};

/** 契约 §7 示例人格（CLI 缺省）。 */
export const EXAMPLE_PERSONA: PersonaConfig = {
  schemaVersion: 1,
  id: 'openpa-assistant',
  displayName: '小帕',
  systemPrompt:
    '你是小帕，灰子的私人助理。语气简洁温和，先给结论再给细节。不确定的事直说，不编造。涉及手机操作时先说明要做什么再调用工具。',
  memoryPolicy: { injection: DEFAULT_INJECTION },
  capabilities: ['calendar.read', 'alarm.create'],
};

export class PersonaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PersonaValidationError';
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function reqString(obj: Record<string, unknown>, key: string, path: string): string {
  const v = obj[key];
  if (typeof v !== 'string' || v.length === 0) {
    throw new PersonaValidationError(`${path}.${key} 必须是非空字符串`);
  }
  return v;
}

function optNumber(obj: Record<string, unknown>, key: string, path: string, fallback: number, min: number): number {
  const v = obj[key];
  if (v === undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min) {
    throw new PersonaValidationError(`${path}.${key} 必须是 >= ${min} 的有限数字`);
  }
  return v;
}

function optInt(obj: Record<string, unknown>, key: string, path: string, fallback: number, min: number): number {
  const v = optNumber(obj, key, path, fallback, min);
  if (!Number.isInteger(v)) {
    throw new PersonaValidationError(`${path}.${key} 必须是整数`);
  }
  return v;
}

function validateInjection(input: unknown, path: string): InjectionPolicy {
  if (input === undefined) return { ...DEFAULT_INJECTION, weights: { ...DEFAULT_INJECTION.weights }, halfLifeHours: { ...DEFAULT_INJECTION.halfLifeHours }, retrieval: { ...DEFAULT_INJECTION.retrieval } };
  if (!isRecord(input)) throw new PersonaValidationError(`${path} 必须是对象`);
  const d = DEFAULT_INJECTION;
  const maxItems = optInt(input, 'maxItems', path, d.maxItems, 1);
  const maxChars = optInt(input, 'maxChars', path, d.maxChars, 1);

  let weights = { ...d.weights };
  if (input.weights !== undefined) {
    if (!isRecord(input.weights)) throw new PersonaValidationError(`${path}.weights 必须是对象`);
    const w = input.weights;
    const relevance = optNumber(w, 'relevance', `${path}.weights`, NaN, 0);
    const similarity = optNumber(w, 'similarity', `${path}.weights`, NaN, 0);
    const freshness = optNumber(w, 'freshness', `${path}.weights`, NaN, 0);
    if ([relevance, similarity, freshness].some((x) => Number.isNaN(x))) {
      throw new PersonaValidationError(`${path}.weights 必须同时给出 relevance / similarity / freshness`);
    }
    if (relevance > 1 || similarity > 1 || freshness > 1) {
      throw new PersonaValidationError(`${path}.weights 各项必须在 [0,1]`);
    }
    if (Math.abs(relevance + similarity + freshness - 1) > 1e-6) {
      throw new PersonaValidationError(`${path}.weights 三项之和必须为 1`);
    }
    weights = { relevance, similarity, freshness };
  }

  let halfLifeHours = { ...d.halfLifeHours };
  if (input.halfLifeHours !== undefined) {
    if (!isRecord(input.halfLifeHours)) throw new PersonaValidationError(`${path}.halfLifeHours 必须是对象`);
    const h = input.halfLifeHours;
    halfLifeHours = {
      fact: optNumber(h, 'fact', `${path}.halfLifeHours`, d.halfLifeHours.fact, Number.EPSILON),
      episode: optNumber(h, 'episode', `${path}.halfLifeHours`, d.halfLifeHours.episode, Number.EPSILON),
    };
  }

  let retrieval = { ...d.retrieval };
  if (input.retrieval !== undefined) {
    if (!isRecord(input.retrieval)) throw new PersonaValidationError(`${path}.retrieval 必须是对象`);
    const r = input.retrieval;
    retrieval = {
      keywordTopK: optInt(r, 'keywordTopK', `${path}.retrieval`, d.retrieval.keywordTopK, 1),
      vectorTopK: optInt(r, 'vectorTopK', `${path}.retrieval`, d.retrieval.vectorTopK, 1),
    };
  }

  return { maxItems, maxChars, weights, halfLifeHours, retrieval };
}

/**
 * 手写零依赖校验器（ADR-003）：非法配置拒绝启动并给明确错误。
 * 缺省的 memoryPolicy / injection 子字段按契约默认值补齐；给出但类型/取值非法一律拒绝。
 */
export function validatePersonaConfig(input: unknown): PersonaConfig {
  if (!isRecord(input)) throw new PersonaValidationError('人格配置必须是 JSON 对象');
  if (input.schemaVersion !== 1) {
    throw new PersonaValidationError(`schemaVersion 必须为 1（收到 ${JSON.stringify(input.schemaVersion)}）`);
  }
  const id = reqString(input, 'id', 'persona');
  const displayName = reqString(input, 'displayName', 'persona');
  const systemPrompt = reqString(input, 'systemPrompt', 'persona');

  let injection = DEFAULT_INJECTION;
  if (input.memoryPolicy !== undefined) {
    if (!isRecord(input.memoryPolicy)) throw new PersonaValidationError('persona.memoryPolicy 必须是对象');
    injection = validateInjection(input.memoryPolicy.injection, 'persona.memoryPolicy.injection');
  } else {
    injection = validateInjection(undefined, 'persona.memoryPolicy.injection');
  }

  if (!Array.isArray(input.capabilities) || input.capabilities.some((c) => typeof c !== 'string')) {
    throw new PersonaValidationError('persona.capabilities 必须是字符串数组（设备能力白名单）');
  }

  return {
    schemaVersion: 1,
    id,
    displayName,
    systemPrompt,
    memoryPolicy: { injection },
    capabilities: [...(input.capabilities as string[])],
  };
}
