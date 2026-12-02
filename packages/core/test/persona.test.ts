import { describe, expect, it } from 'vitest';
import { DEFAULT_INJECTION, EXAMPLE_PERSONA, PersonaValidationError, validatePersonaConfig } from '@openpa/core';

describe('validatePersonaConfig（ADR-003：零依赖手写校验，非法拒绝启动）', () => {
  it('契约示例人格通过', () => {
    const p = validatePersonaConfig(EXAMPLE_PERSONA);
    expect(p.id).toBe('openpa-assistant');
    expect(p.memoryPolicy.injection).toEqual(DEFAULT_INJECTION);
  });

  it('JSON 往返后通过', () => {
    const p = validatePersonaConfig(JSON.parse(JSON.stringify(EXAMPLE_PERSONA)));
    expect(p.displayName).toBe('小帕');
  });

  it('缺省 memoryPolicy 补默认值', () => {
    const p = validatePersonaConfig({
      schemaVersion: 1,
      id: 'x',
      displayName: 'X',
      systemPrompt: 's',
      capabilities: [],
    });
    expect(p.memoryPolicy.injection).toEqual(DEFAULT_INJECTION);
  });

  it.each([
    ['非对象', 'nope'],
    ['schemaVersion 错', { ...EXAMPLE_PERSONA, schemaVersion: 2 }],
    ['缺 id', { ...EXAMPLE_PERSONA, id: '' }],
    ['缺 systemPrompt', { ...EXAMPLE_PERSONA, systemPrompt: undefined }],
    ['capabilities 非数组', { ...EXAMPLE_PERSONA, capabilities: 'calendar.read' }],
    ['capabilities 含非字符串', { ...EXAMPLE_PERSONA, capabilities: [1] }],
  ])('拒绝：%s', (_name, input) => {
    expect(() => validatePersonaConfig(input)).toThrow(PersonaValidationError);
  });

  it('权重和不为 1 拒绝', () => {
    const bad = {
      ...EXAMPLE_PERSONA,
      memoryPolicy: {
        injection: { ...DEFAULT_INJECTION, weights: { relevance: 0.5, similarity: 0.3, freshness: 0.3 } },
      },
    };
    expect(() => validatePersonaConfig(bad)).toThrow(/之和必须为 1/);
  });

  it('权重缺项拒绝', () => {
    const bad = {
      ...EXAMPLE_PERSONA,
      memoryPolicy: { injection: { ...DEFAULT_INJECTION, weights: { relevance: 0.4 } } },
    };
    expect(() => validatePersonaConfig(bad)).toThrow(PersonaValidationError);
  });

  it('maxItems 非正整数拒绝', () => {
    const bad = {
      ...EXAMPLE_PERSONA,
      memoryPolicy: { injection: { ...DEFAULT_INJECTION, maxItems: 0 } },
    };
    expect(() => validatePersonaConfig(bad)).toThrow(PersonaValidationError);
  });

  it('错误信息带字段路径', () => {
    try {
      validatePersonaConfig({ ...EXAMPLE_PERSONA, displayName: 42 });
      expect.unreachable();
    } catch (err) {
      expect((err as Error).message).toContain('displayName');
    }
  });
});
