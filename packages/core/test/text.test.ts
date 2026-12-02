import { describe, expect, it } from 'vitest';
import { contentHash, extractKeywords, keywordOverlap } from '@openpa/core';

describe('extractKeywords（开放问题 2 定案：关键词 + 中文 bigram 回落）', () => {
  it('ASCII 按词提取并小写', () => {
    expect(extractKeywords('Hello World hello')).toEqual(['hello', 'world']);
  });

  it('中文连续串按字符 bigram', () => {
    expect(extractKeywords('我喜欢咖啡')).toEqual(['我喜', '喜欢', '欢咖', '咖啡']);
  });

  it('中文单字回落 unigram', () => {
    expect(extractKeywords('茶')).toEqual(['茶']);
  });

  it('中英混合', () => {
    expect(extractKeywords('买 Coffee 咖啡豆')).toEqual(['coffee', '买', '咖啡', '啡豆']);
  });

  it('空文本返回空数组', () => {
    expect(extractKeywords('')).toEqual([]);
    expect(extractKeywords('!!! ???')).toEqual([]);
  });
});

describe('contentHash', () => {
  it('确定性：同输入同输出', () => {
    expect(contentHash('灰子喜欢咖啡')).toBe(contentHash('灰子喜欢咖啡'));
  });
  it('不同输入不同输出（抽样）', () => {
    expect(contentHash('a')).not.toBe(contentHash('b'));
  });
  it('8 位 hex', () => {
    expect(contentHash('x')).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('keywordOverlap', () => {
  it('relevance = |交集| / max(1, |query|)', () => {
    expect(keywordOverlap(['a', 'b'], ['a', 'b', 'c'])).toBeCloseTo(2 / 3);
    expect(keywordOverlap(['x'], ['a', 'b'])).toBe(0);
    expect(keywordOverlap(['a'], [])).toBe(0);
  });
});
