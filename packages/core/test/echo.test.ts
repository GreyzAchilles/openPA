import { describe, expect, it } from 'vitest';
import { EchoEngine, FAKE_EMBEDDING_MODEL, fakeEmbed } from '@openpa/core';
import type { ModelResponse } from '@openpa/core';

describe('EchoEngine（契约 §2 echo 行为规范）', () => {
  it('默认响应 = "[echo] " + 最后一条 user 消息', async () => {
    const echo = new EchoEngine();
    const res = await echo.complete({
      messages: [
        { role: 'system', content: 's' },
        { role: 'user', content: '第一句' },
        { role: 'assistant', content: 'a' },
        { role: 'user', content: '你好' },
      ],
    });
    expect(res).toEqual({ content: '[echo] 你好', toolCalls: [], finishReason: 'stop' });
  });

  it('无 user 消息时回落空串', async () => {
    const res = await new EchoEngine().complete({ messages: [{ role: 'system', content: 's' }] });
    expect(res.content).toBe('[echo] ');
  });

  it('脚本按序消费，耗尽回落默认 echo', async () => {
    const script: ModelResponse[] = [
      { content: null, toolCalls: [{ id: 'c1', name: 'memory.write', arguments: {} }], finishReason: 'tool_calls' },
      { content: '第二轮', toolCalls: [], finishReason: 'stop' },
    ];
    const echo = new EchoEngine(script);
    const r1 = await echo.complete({ messages: [{ role: 'user', content: 'x' }] });
    expect(r1.finishReason).toBe('tool_calls');
    const r2 = await echo.complete({ messages: [{ role: 'user', content: 'x' }] });
    expect(r2.content).toBe('第二轮');
    const r3 = await echo.complete({ messages: [{ role: 'user', content: 'x' }] });
    expect(r3.content).toBe('[echo] x');
  });

  it('engineId 与 embeddingModel 标记', () => {
    const echo = new EchoEngine();
    expect(echo.engineId).toBe('echo');
    expect(echo.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    expect(FAKE_EMBEDDING_MODEL).toBe('fake-embedder@1024');
  });
});

describe('FakeEmbedder（确定性哈希造向量）', () => {
  it('同输入同输出', async () => {
    const echo = new EchoEngine();
    const [a] = await echo.embed(['灰子喜欢咖啡']);
    const [b] = await echo.embed(['灰子喜欢咖啡']);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('不同输入不同输出', () => {
    expect(Array.from(fakeEmbed('a'))).not.toEqual(Array.from(fakeEmbed('b')));
  });

  it('1024 维单位向量', () => {
    const v = fakeEmbed('测试');
    expect(v).toBeInstanceOf(Float32Array);
    expect(v.length).toBe(1024);
    let norm = 0;
    for (const x of v) norm += x * x;
    expect(Math.sqrt(norm)).toBeCloseTo(1, 5);
  });
});
