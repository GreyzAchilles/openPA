import { describe, expect, it } from 'vitest';
import { AdapterError, EchoEngine, FAKE_EMBEDDING_MODEL, fakeEmbed } from '@openpa/core';
import type { ChatMessage, ModelRequest, ModelResponse, ToolSpec } from '@openpa/core';
import {
  BridgeModel,
  EMBEDDING_DIM,
  TOKENDANCE_BASE_URL,
  TOKENDANCE_EMBEDDING_MARKER,
  TOKENDANCE_EMBEDDING_MODEL,
  TokenDanceModel,
} from '@openpa/adapters';
import { FakeBridge } from '../helpers.js';

const SECRET = 'sk-contract-test-DO-NOT-LEAK';

interface FetchCall {
  url: string;
  init: RequestInit;
}

interface StubResponseInit {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

/**
 * 契约测试专用响应替身：只实现 TokenDanceModel 会触碰的字段
 * （status / ok / headers.get / json），从而保证零真实网络。
 */
function stubResponse({ status = 200, body = {}, headers = {} }: StubResponseInit = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headers[name] ?? null },
    json: async () => body,
  } as unknown as Response;
}

function stubFetch(
  handler: (call: FetchCall, index: number) => Response | Promise<Response>,
): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (input: unknown, init?: RequestInit) => {
    const call: FetchCall = { url: String(input), init: init ?? {} };
    calls.push(call);
    return await handler(call, calls.length - 1);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function bodyOf(call: FetchCall): Record<string, unknown> {
  return JSON.parse(String(call.init.body)) as Record<string, unknown>;
}

function headersOf(call: FetchCall): Record<string, string> {
  return call.init.headers as unknown as Record<string, string>;
}

interface ModelOverrides {
  apiKey?: string;
  baseUrl?: string;
  embeddingDimensionsParam?: 'dimensions' | 'dimension';
  retryDelaysMs?: number[];
}

/** 全部测试统一 stub fetchImpl + retryDelaysMs:[0,0,0]，不发真实请求、不真实等待。 */
function makeModel(fetchImpl: typeof fetch, overrides: ModelOverrides = {}): TokenDanceModel {
  return new TokenDanceModel({
    modelId: 'test-model',
    apiKey: overrides.apiKey ?? SECRET,
    fetchImpl,
    retryDelaysMs: overrides.retryDelaysMs ?? [0, 0, 0],
    ...(overrides.baseUrl !== undefined ? { baseUrl: overrides.baseUrl } : {}),
    ...(overrides.embeddingDimensionsParam !== undefined
      ? { embeddingDimensionsParam: overrides.embeddingDimensionsParam }
      : {}),
  });
}

async function expectAdapterError(promise: Promise<unknown>, code: string): Promise<AdapterError> {
  const error = await promise.then(
    () => {
      throw new Error(`期望 AdapterError('${code}')，实际成功返回`);
    },
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(AdapterError);
  const adapterError = error as AdapterError;
  expect(adapterError.code).toBe(code);
  return adapterError;
}

const okChatBody = {
  id: 'chatcmpl-ok',
  choices: [{ message: { role: 'assistant', content: '恢复' }, finish_reason: 'stop' }],
};

/* ------------------------------------------------------------------ */
/* EchoEngine —— 契约 §2 echo 行为规范                                 */
/* ------------------------------------------------------------------ */

describe('EchoEngine（契约 §2：脚本消费、chat/embed 形状、引擎标记）', () => {
  it('engineId=echo，embeddingModel=fake-embedder@1024', () => {
    const echo = new EchoEngine();
    expect(echo.engineId).toBe('echo');
    expect(echo.embeddingModel).toBe(FAKE_EMBEDDING_MODEL);
    expect(echo.embeddingModel).toBe('fake-embedder@1024');
  });

  it('默认 chat 形状：content / toolCalls / finishReason', async () => {
    const res = await new EchoEngine().complete({
      messages: [
        { role: 'system', content: '人设' },
        { role: 'user', content: '第一问' },
        { role: 'assistant', content: '答' },
        { role: 'user', content: '今天几号' },
      ],
    });
    expect(res).toEqual({ content: '[echo] 今天几号', toolCalls: [], finishReason: 'stop' });
  });

  it('脚本按序消费；耗尽后回落默认 echo', async () => {
    const script: ModelResponse[] = [
      {
        content: null,
        toolCalls: [{ id: 'call_1', name: 'memory.write', arguments: { layer: 'fact', content: '灰子喜欢咖啡' } }],
        finishReason: 'tool_calls',
      },
      { content: '收到', toolCalls: [], finishReason: 'stop' },
    ];
    const echo = new EchoEngine(script);
    const req: ModelRequest = { messages: [{ role: 'user', content: '记一下' }] };

    const first = await echo.complete(req);
    expect(first).toEqual(script[0]);
    expect(first.toolCalls).toHaveLength(1);

    const second = await echo.complete(req);
    expect(second).toEqual(script[1]);

    const third = await echo.complete(req);
    expect(third).toEqual({ content: '[echo] 记一下', toolCalls: [], finishReason: 'stop' });
  });

  it('embed 形状：Float32Array×n、1024 维、与 fakeEmbed 逐值一致', async () => {
    const echo = new EchoEngine();
    const texts = ['灰子喜欢咖啡', '明天下午三点开会'];
    const vectors = await echo.embed(texts);
    expect(vectors).toHaveLength(texts.length);
    texts.forEach((text, i) => {
      expect(vectors[i]).toBeInstanceOf(Float32Array);
      expect(vectors[i].length).toBe(EMBEDDING_DIM);
      expect(Array.from(vectors[i])).toEqual(Array.from(fakeEmbed(text)));
    });
  });

  it('embed 同输入同输出、空输入返回空数组', async () => {
    const echo = new EchoEngine();
    const [a] = await echo.embed(['同一句']);
    const [b] = await echo.embed(['同一句']);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(await echo.embed([])).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* TokenDanceModel —— OpenAI 兼容映射（stub fetch，绝不外呼）           */
/* ------------------------------------------------------------------ */

describe('TokenDanceModel：OpenAI 兼容请求/响应映射（stub fetch，零真实请求）', () => {
  it('messages / tools / temperature / maxOutputTokens 映射，tool_calls 解析', async () => {
    const responseJson = {
      id: 'chatcmpl-1',
      choices: [
        {
          message: {
            role: 'assistant',
            content: '好的',
            tool_calls: [
              {
                id: 'call_1',
                type: 'function',
                function: { name: 'calendar.read', arguments: '{"days":2}' },
              },
            ],
          },
          finish_reason: 'tool_calls',
        },
      ],
    };
    const { fetchImpl, calls } = stubFetch(() => stubResponse({ body: responseJson }));
    const model = makeModel(fetchImpl);

    const messages: ChatMessage[] = [
      { role: 'system', content: '人设' },
      { role: 'user', content: '明天有安排吗' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'call_0', name: 'calendar.read', arguments: { days: 1 } }] },
      { role: 'tool', content: '{"ok":true,"result":{}}', toolCallId: 'call_0' },
    ];
    const tools: ToolSpec[] = [
      { name: 'calendar.read', description: '读日程', parameters: { type: 'object', properties: {} } },
    ];

    const res = await model.complete({
      messages,
      tools,
      params: { temperature: 0.4, maxOutputTokens: 512 },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${TOKENDANCE_BASE_URL}/chat/completions`);
    expect(calls[0].init.method).toBe('POST');
    expect(headersOf(calls[0])['Content-Type']).toBe('application/json');
    expect(headersOf(calls[0]).Authorization).toBe(`Bearer ${SECRET}`);

    const body = bodyOf(calls[0]);
    expect(body.model).toBe('test-model');
    expect(body.messages).toEqual([
      { role: 'system', content: '人设' },
      { role: 'user', content: '明天有安排吗' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          { id: 'call_0', type: 'function', function: { name: 'calendar.read', arguments: '{"days":1}' } },
        ],
      },
      { role: 'tool', tool_call_id: 'call_0', content: '{"ok":true,"result":{}}' },
    ]);
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: { name: 'calendar.read', description: '读日程', parameters: { type: 'object', properties: {} } },
      },
    ]);
    expect(body.temperature).toBe(0.4);
    expect(body.max_tokens).toBe(512);

    expect(res.content).toBe('好的');
    expect(res.toolCalls).toEqual([{ id: 'call_1', name: 'calendar.read', arguments: { days: 2 } }]);
    expect(res.finishReason).toBe('tool_calls');
    expect(res.raw).toEqual(responseJson);
  });

  it('baseUrl 可配置且去除尾斜杠', async () => {
    const { fetchImpl, calls } = stubFetch(() => stubResponse({ body: okChatBody }));
    const model = makeModel(fetchImpl, { baseUrl: 'https://proxy.example/gw/' });
    await model.complete({ messages: [{ role: 'user', content: 'hi' }] });
    expect(calls[0].url).toBe('https://proxy.example/gw/chat/completions');
  });

  it('finish_reason：length 保留，其余（含缺失）回落 stop；content 可为 null', async () => {
    const cases: [string | undefined, 'stop' | 'length'][] = [
      ['length', 'length'],
      ['content_filter', 'stop'],
      [undefined, 'stop'],
    ];
    for (const [rawFinish, expected] of cases) {
      const { fetchImpl } = stubFetch(() =>
        stubResponse({ body: { choices: [{ message: { content: null }, finish_reason: rawFinish }] } }),
      );
      const res = await makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] });
      expect(res.finishReason).toBe(expected);
      expect(res.content).toBeNull();
      expect(res.toolCalls).toEqual([]);
    }
  });

  it('tool_calls arguments 非法 JSON → model_bad_response', async () => {
    const { fetchImpl } = stubFetch(() =>
      stubResponse({
        body: {
          choices: [
            {
              message: {
                content: null,
                tool_calls: [{ id: 'c1', function: { name: 'calendar.read', arguments: '{oops' } }],
              },
              finish_reason: 'tool_calls',
            },
          ],
        },
      }),
    );
    const err = await expectAdapterError(
      makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_bad_response',
    );
    expect(err.message).toContain('arguments');
  });

  it('tool_calls 缺 id/name → model_bad_response', async () => {
    const { fetchImpl } = stubFetch(() =>
      stubResponse({
        body: {
          choices: [
            {
              message: { content: null, tool_calls: [{ function: { name: 'x', arguments: '{}' } }] },
              finish_reason: 'tool_calls',
            },
          ],
        },
      }),
    );
    await expectAdapterError(
      makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_bad_response',
    );
  });

  it('choice/message 缺失 → model_bad_response', async () => {
    const { fetchImpl } = stubFetch(() => stubResponse({ body: { choices: [] } }));
    await expectAdapterError(
      makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_bad_response',
    );
  });
});

describe('TokenDance-Recovery-Action 分流（ADR-004，按冻结契约）', () => {
  const cases: [string, string][] = [
    ['top_up_balance', 'top_up_balance'],
    ['api_key_quota', 'api_key_quota'],
    ['reauthorize_api_key', 'auth_invalid'],
  ];

  for (const [header, expectedCode] of cases) {
    it(`${header} → AdapterError('${expectedCode}')，不重试`, async () => {
      const { fetchImpl, calls } = stubFetch(() =>
        stubResponse({ status: 402, headers: { 'TokenDance-Recovery-Action': header } }),
      );
      const err = await expectAdapterError(
        makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
        expectedCode,
      );
      expect(err.retryable).toBe(false);
      expect(calls).toHaveLength(1);
    });
  }

  it('HTTP 401 / 403 → model_unauthorized，不重试', async () => {
    for (const status of [401, 403]) {
      const { fetchImpl, calls } = stubFetch(() => stubResponse({ status }));
      const err = await expectAdapterError(
        makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
        'model_unauthorized',
      );
      expect(err.retryable).toBe(false);
      expect(calls).toHaveLength(1);
    }
  });
});

describe('429 与网络错误：指数退避重试 3 次（retryDelaysMs:[0,0,0]）', () => {
  it('429 连续失败 → 共 4 次尝试后抛 model_unavailable(retryable)', async () => {
    const { fetchImpl, calls } = stubFetch(() => stubResponse({ status: 429 }));
    const err = await expectAdapterError(
      makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_unavailable',
    );
    expect(calls).toHaveLength(4); // 1 次初始 + 3 次重试
    expect(err.retryable).toBe(true);
    expect(err.message).toContain('429');
  });

  it('429 后恢复：第 3 次成功则正常返回', async () => {
    let n = 0;
    const { fetchImpl, calls } = stubFetch(() =>
      ++n < 3 ? stubResponse({ status: 429 }) : stubResponse({ body: okChatBody }),
    );
    const res = await makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] });
    expect(calls).toHaveLength(3);
    expect(res.content).toBe('恢复');
  });

  it('网络错误连续失败 → 共 4 次尝试后抛 model_unavailable(retryable)', async () => {
    const { fetchImpl, calls } = stubFetch(() => {
      throw new TypeError('fetch failed: ECONNRESET');
    });
    const err = await expectAdapterError(
      makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_unavailable',
    );
    expect(calls).toHaveLength(4);
    expect(err.retryable).toBe(true);
    expect(err.message).toContain('ECONNRESET');
  });

  it('网络错误后恢复：重试成功不抛', async () => {
    let n = 0;
    const { fetchImpl, calls } = stubFetch(() => {
      if (++n === 1) throw new TypeError('fetch failed: blip');
      return stubResponse({ body: okChatBody });
    });
    const res = await makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] });
    expect(calls).toHaveLength(2);
    expect(res.content).toBe('恢复');
  });

  it('用户取消（AbortError）不重试，直接 model_unavailable(retryable=false)', async () => {
    const { fetchImpl, calls } = stubFetch(() => {
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    });
    const err = await expectAdapterError(
      makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_unavailable',
    );
    expect(calls).toHaveLength(1);
    expect(err.message).toBe('request cancelled');
    expect(err.retryable).toBe(false);
  });

  it('超时（TimeoutError）→ model_timeout，不重试', async () => {
    const { fetchImpl, calls } = stubFetch(() => {
      throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    });
    const err = await expectAdapterError(
      makeModel(fetchImpl).complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_timeout',
    );
    expect(calls).toHaveLength(1);
    expect(err.message).toContain('timed out');
  });
});

describe('凭据缺失（ADR-004）：无 API Key → auth_required，不发请求', () => {
  it('complete 抛 auth_required', async () => {
    const { fetchImpl, calls } = stubFetch(() => stubResponse({}));
    const model = makeModel(fetchImpl, { apiKey: '' });
    const err = await expectAdapterError(
      model.complete({ messages: [{ role: 'user', content: 'x' }] }),
      'auth_required',
    );
    expect(err.retryable).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('embed 抛 auth_required', async () => {
    const { fetchImpl, calls } = stubFetch(() => stubResponse({}));
    const model = makeModel(fetchImpl, { apiKey: '' });
    await expectAdapterError(model.embed(['a']), 'auth_required');
    expect(calls).toHaveLength(0);
  });
});

describe('embed：dimensions 参数（开放问题 7 开关）与批量上限', () => {
  const embeddingOf = (text: string): number[] => Array.from(fakeEmbed(text));

  it('缺省 dimensions 参数，返回 Float32Array', async () => {
    const texts = ['a', 'b'];
    const { fetchImpl, calls } = stubFetch(() =>
      stubResponse({ body: { data: texts.map((t) => ({ embedding: embeddingOf(t) })) } }),
    );
    const model = makeModel(fetchImpl);
    const vectors = await model.embed(texts);

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${TOKENDANCE_BASE_URL}/embeddings`);
    const body = bodyOf(calls[0]);
    expect(body).toEqual({
      model: TOKENDANCE_EMBEDDING_MODEL,
      input: texts,
      dimensions: EMBEDDING_DIM,
    });
    expect(body).not.toHaveProperty('dimension');

    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toBeInstanceOf(Float32Array);
    expect(vectors[0].length).toBe(EMBEDDING_DIM);
    expect(Array.from(vectors[0])).toEqual(embeddingOf(texts[0]));
  });

  it('embeddingDimensionsParam=dimension → 改用 dimension 字段（开关行为，非真实请求）', async () => {
    const texts = ['a'];
    const { fetchImpl, calls } = stubFetch(() =>
      stubResponse({ body: { data: texts.map((t) => ({ embedding: embeddingOf(t) })) } }),
    );
    const model = makeModel(fetchImpl, { embeddingDimensionsParam: 'dimension' });
    await model.embed(texts);

    const body = bodyOf(calls[0]);
    expect(body).toEqual({
      model: TOKENDANCE_EMBEDDING_MODEL,
      input: texts,
      dimension: EMBEDDING_DIM,
    });
    expect(body).not.toHaveProperty('dimensions');
  });

  it('批量 20 条可发送，21 条在发请求前拒绝（RangeError）', async () => {
    const { fetchImpl, calls } = stubFetch((call) => {
      const input = bodyOf(call).input as string[];
      return stubResponse({ body: { data: input.map((t) => ({ embedding: embeddingOf(t) })) } });
    });
    const model = makeModel(fetchImpl);

    await expect(model.embed(Array.from({ length: 21 }, (_, i) => `t${i}`))).rejects.toBeInstanceOf(RangeError);
    expect(calls).toHaveLength(0);

    const twenty = await model.embed(Array.from({ length: 20 }, (_, i) => `t${i}`));
    expect(twenty).toHaveLength(20);
    expect(calls).toHaveLength(1);
  });

  it('响应 data 数量不符 → model_bad_response', async () => {
    const { fetchImpl } = stubFetch(() =>
      stubResponse({ body: { data: [{ embedding: embeddingOf('a') }] } }),
    );
    await expectAdapterError(makeModel(fetchImpl).embed(['a', 'b']), 'model_bad_response');
  });

  it('响应向量维度不等于 1024 → model_bad_response', async () => {
    const { fetchImpl } = stubFetch(() =>
      stubResponse({ body: { data: [{ embedding: new Array(1023).fill(0) }] } }),
    );
    await expectAdapterError(makeModel(fetchImpl).embed(['a']), 'model_bad_response');
  });
});

describe('凭据边界（ADR-004 §2）：密钥只出现在请求头', () => {
  it('密钥不进 URL / body / 错误信息', async () => {
    const { fetchImpl, calls } = stubFetch(() => stubResponse({ status: 401 }));
    const model = makeModel(fetchImpl);
    const err = await expectAdapterError(
      model.complete({ messages: [{ role: 'user', content: 'x' }] }),
      'model_unauthorized',
    );

    const call = calls[0];
    expect(headersOf(call).Authorization).toBe(`Bearer ${SECRET}`);
    expect(call.url).not.toContain(SECRET);
    expect(String(call.init.body)).not.toContain(SECRET);
    expect(err.message).not.toContain(SECRET);
    expect(err.stack ?? '').not.toContain(SECRET);
  });
});

/* ------------------------------------------------------------------ */
/* BridgeModel —— WebView 侧经 net.* 转发（FakeBridge，无真实 Bridge）  */
/* ------------------------------------------------------------------ */

describe('BridgeModel（契约 §2/§6：complete/embed 经 net.*）', () => {
  function makeBridgeModel(params?: { temperature?: number; maxOutputTokens?: number }) {
    const bridge = new FakeBridge();
    return { bridge, model: new BridgeModel(bridge.client, 'test-model', params) };
  }

  it('engineId / embeddingModel 与真实引擎标记一致', () => {
    const { model } = makeBridgeModel();
    expect(model.engineId).toBe('tokendance');
    expect(model.embeddingModel).toBe(TOKENDANCE_EMBEDDING_MARKER);
  });

  it('complete 经 net.complete 发送 { req, modelId, params } 并回传响应', async () => {
    const { bridge, model } = makeBridgeModel({ temperature: 0.2, maxOutputTokens: 128 });
    const req: ModelRequest = {
      messages: [{ role: 'user', content: '你好' }],
      tools: [{ name: 't', description: 'd', parameters: { type: 'object' } }],
      params: { temperature: 0.2, maxOutputTokens: 128 },
    };
    const response: ModelResponse = {
      content: '嗨',
      toolCalls: [{ id: 'call_1', name: 'calendar.read', arguments: { days: 1 } }],
      finishReason: 'tool_calls',
      raw: { from: 'kotlin' },
    };
    let seen: Record<string, unknown> | undefined;
    bridge.handlers.set('net.complete', (params) => {
      seen = params;
      return response;
    });

    await expect(model.complete(req)).resolves.toEqual(response);

    const msg = bridge.lastReq();
    expect(msg).toMatchObject({ v: 1, kind: 'req', method: 'net.complete' });
    expect(msg.id).toBe('b1');
    expect(seen).toEqual({
      req,
      modelId: 'test-model',
      params: { temperature: 0.2, maxOutputTokens: 128 },
    });
  });

  it('complete 的 Bridge 错误响应映射为 AdapterError（如 auth_required）', async () => {
    const { bridge, model } = makeBridgeModel();
    const pending = model.complete({ messages: [{ role: 'user', content: 'x' }] });
    const id = bridge.lastReq().id;
    bridge.respondError(id, 'auth_required', '未绑定 TokenDance');
    const err = await pending.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AdapterError);
    expect((err as AdapterError).code).toBe('auth_required');
    expect((err as AdapterError).message).toBe('未绑定 TokenDance');
  });

  it('embed 经 net.embed 发送 texts/modelId，并把 number[][] 转 Float32Array', async () => {
    const { bridge, model } = makeBridgeModel();
    const texts = ['a', 'b'];
    const vectors = texts.map((t) => Array.from(fakeEmbed(t)));
    let seen: Record<string, unknown> | undefined;
    bridge.handlers.set('net.embed', (params) => {
      seen = params;
      return { vectors };
    });

    const out = await model.embed(texts);
    expect(bridge.lastReq()).toMatchObject({ method: 'net.embed' });
    expect(seen).toEqual({ texts, modelId: TOKENDANCE_EMBEDDING_MODEL });

    expect(out).toHaveLength(2);
    expect(out[0]).toBeInstanceOf(Float32Array);
    expect(out[0].length).toBe(EMBEDDING_DIM);
    expect(Array.from(out[0])).toEqual(vectors[0]);
  });

  it('批量 >20 在发 Bridge 消息前拒绝', async () => {
    const { bridge, model } = makeBridgeModel();
    await expect(model.embed(Array.from({ length: 21 }, (_, i) => `t${i}`))).rejects.toBeInstanceOf(RangeError);
    expect(bridge.sent).toHaveLength(0);
  });

  it('Kotlin 返回的向量维度不符 → model_bad_response', async () => {
    const { bridge, model } = makeBridgeModel();
    bridge.handlers.set('net.embed', () => ({ vectors: [new Array(1023).fill(0)] }));
    const err = await expectAdapterError(model.embed(['a']), 'model_bad_response');
    expect(err.message).toContain('1024');
  });
});
