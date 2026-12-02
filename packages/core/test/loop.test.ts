/**
 * packages/core/test/loop.test.ts
 *
 * AgentKernel（packages/core/src/loop.ts）行为测试，逐项对应 Progress.md
 *「M1 收尾 → 补完测试」第 4 条：
 * 1. maxSteps 护栏：缺省 16；配置收敛到 16–24（源码：Math.min(24, Math.max(16, v ?? 16))）；
 *    达到上限时 loop 正常收尾、不抛穿。
 * 2. 单任务槽：turn 进行中再发起 turn → AdapterError('turn_in_progress') 拒绝（源码不另发事件）。
 * 3. 四钩子 beforeModel / afterModel / beforeTool / afterTool 的调用次序与入参。
 * 4. 工具后检查点：每次工具执行后 checkpoint 落库（同一轮内第二次 afterTool 已能读到前一条 tool 消息）。
 * 5. 工具错误不抛穿 loop：工具抛错 / 未知能力 / 权限拒绝 → 以工具结果回注 → loop 正常收尾。
 * 6. 非法 memory.write 参数：校验失败以工具结果（invalid_arguments）回注，不崩。
 * 7. 非法人格配置：start() 拒绝并给明确 PersonaValidationError。
 *
 * 确定性约束：FakeClock（时间静止）+ EchoEngine 脚本 + TestMemoryStorage，
 * 无真实定时器 / 网络 / Date.now 依赖；事件断言统一走 collectEvents。
 *
 * 说明（非断言）：源码在 afterTool 钩子之后才把本次 tool 消息 push 进 transcript 并 checkpoint，
 * 因此第 4 项用「同一轮内前一条 tool 消息已落库」来验证“每次工具执行后落检查点”这一已定案语义
 * （见最终报告中的源码顺序说明）。
 */
import { describe, expect, it } from 'vitest';
import {
  AdapterError,
  AgentKernel,
  DEFAULT_INJECTION,
  EchoEngine,
  EventBus,
  EXAMPLE_PERSONA,
  PersonaValidationError,
  memoryId,
} from '@openpa/core';
import type {
  ChatMessage,
  DeviceCapabilityAdapter,
  EngineBinding,
  InvokeResult,
  KernelEvent,
  KernelOptions,
  LoopHooks,
  MemoryLayer,
  ModelAdapter,
  ModelRequest,
  ModelResponse,
  PersonaConfig,
  ToolCall,
} from '@openpa/core';
import { FakeClock, InMemoryVectorIndex, MockDeviceCapabilityAdapter } from '@openpa/adapters';
import { TestMemoryStorage, collectEvents } from '../../../tests/helpers.js';

const SESSION_ID = 'session_loop_test';
const T0 = 1_700_000_000_000;
const TRANSCRIPT_KEY = `session:${SESSION_ID}:transcript`;
const HOOK_NAMES = new Set(['beforeModel', 'afterModel', 'beforeTool', 'afterTool']);

type EventOf<T extends KernelEvent['type']> = Extract<KernelEvent, { type: T }>;

function eventsOf<T extends KernelEvent['type']>(events: KernelEvent[], type: T): EventOf<T>[] {
  return events.filter((event) => event.type === type) as EventOf<T>[];
}

interface HarnessOptions {
  script?: ModelResponse[];
  maxSteps?: number;
  /** 故意给 unknown：非法人格用例需要把坏 JSON 塞进来。 */
  persona?: unknown;
  hooks?: LoopHooks;
  device?: DeviceCapabilityAdapter;
  model?: ModelAdapter;
  binding?: EngineBinding;
  clock?: FakeClock;
  storage?: TestMemoryStorage;
  vector?: InMemoryVectorIndex;
  bus?: EventBus;
}

function makeHarness(options: HarnessOptions = {}) {
  const storage = options.storage ?? new TestMemoryStorage();
  const vector = options.vector ?? new InMemoryVectorIndex();
  const clock = options.clock ?? new FakeClock(T0);
  const model = options.model ?? new EchoEngine(options.script ?? []);
  const bus = options.bus ?? new EventBus();
  const events = collectEvents(bus);
  const binding: EngineBinding = options.binding ?? { engineId: model.engineId, modelId: 'echo-test' };

  const kernelOptions: KernelOptions = {
    storage,
    model,
    clock,
    vector,
    persona: (options.persona ?? EXAMPLE_PERSONA) as PersonaConfig,
    binding,
    sessionId: SESSION_ID,
    bus,
  };
  if (options.maxSteps !== undefined) kernelOptions.maxSteps = options.maxSteps;
  if (options.hooks !== undefined) kernelOptions.hooks = options.hooks;
  if (options.device !== undefined) kernelOptions.device = options.device;

  const kernel = new AgentKernel(kernelOptions);
  return { storage, vector, clock, model, bus, events, kernel, binding };
}

async function loadTranscript(storage: TestMemoryStorage): Promise<ChatMessage[]> {
  return (await storage.loadState<ChatMessage[]>(TRANSCRIPT_KEY)) ?? [];
}

function memoryWriteCall(id: string, content: string, layer: MemoryLayer = 'fact'): ToolCall {
  return { id, name: 'memory.write', arguments: { layer, content } };
}

function toolResponse(calls: ToolCall[], content: string | null = null): ModelResponse {
  return { content, toolCalls: calls, finishReason: 'tool_calls' };
}

function stopResponse(content: string): ModelResponse {
  return { content, toolCalls: [], finishReason: 'stop' };
}

/** 连续 N 步都是工具调用（每一步一次 memory.write），用于撞 maxSteps 护栏。 */
function toolLoopScript(steps: number): ModelResponse[] {
  return Array.from({ length: steps }, (_, i) => toolResponse([memoryWriteCall(`call_${i}`, `第 ${i} 步`)]));
}

/* ------------------------------------------------------------------ */
/* 1. maxSteps 护栏                                                     */
/* ------------------------------------------------------------------ */

describe('maxSteps 护栏（缺省 16；配置收敛到 16–24）', () => {
  it('缺省 16 步：到达上限后 loop 正常收尾，不抛穿', async () => {
    const h = makeHarness({ script: toolLoopScript(30) });
    await h.kernel.start();

    const finalContent = await h.kernel.run('一直做');

    expect(finalContent).toContain('达到单轮步数上限');
    expect(finalContent).toContain('maxSteps=16');
    // 一步一次模型调用；上限 16 → 16 次 requested / 16 次工具执行，然后收尾。
    expect(eventsOf(h.events, 'model.requested')).toHaveLength(16);
    expect(eventsOf(h.events, 'tool.started')).toHaveLength(16);
    expect(eventsOf(h.events, 'tool.finished')).toHaveLength(16);
    expect(eventsOf(h.events, 'error')).toHaveLength(0);

    const finished = eventsOf(h.events, 'turn.finished');
    expect(finished).toHaveLength(1);
    expect(finished[0].payload).toEqual({ assistantMessage: finalContent, toolRounds: 16 });
  });

  const MAX_STEP_CASES: Array<[string, number, number]> = [
    ['低于区间收敛到下限 16', 1, 16],
    ['区间内保持配置值', 20, 20],
    ['高于区间收敛到上限 24', 100, 24],
    ['下限边界 16 保持', 16, 16],
    ['上限边界 24 保持', 24, 24],
  ];

  it.each(MAX_STEP_CASES)('%s：生效上限处收尾', async (_name, configured, effective) => {
    const h = makeHarness({ script: toolLoopScript(effective + 5), maxSteps: configured });
    await h.kernel.start();

    const finalContent = await h.kernel.run('跑');

    expect(eventsOf(h.events, 'model.requested')).toHaveLength(effective);
    expect(finalContent).toContain(`maxSteps=${effective}`);
    expect(eventsOf(h.events, 'turn.finished')).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ */
/* 2. 单任务槽并发拒绝                                                   */
/* ------------------------------------------------------------------ */

describe('单任务槽（决策 20：单会话单任务槽）', () => {
  it('turn 进行中再发起 turn → AdapterError(turn_in_progress)，且不产生第二个 turn', async () => {
    const h = makeHarness();
    await h.kernel.start();

    // run() 在第一个 await 之前就把 running 置真，故同步发起第二轮必然命中槽位。
    const first = h.kernel.run('第一轮');
    const rejected = await h.kernel.run('第二轮').catch((err: unknown) => err);

    expect(rejected).toBeInstanceOf(AdapterError);
    const adapterError = rejected as AdapterError;
    expect(adapterError.code).toBe('turn_in_progress');
    expect(adapterError.retryable).toBe(true);
    expect(adapterError.message).toContain('单任务槽');

    await expect(first).resolves.toBe('[echo] 第一轮');

    // 被拒绝的轮次没有 turn.started / turn.finished（源码只抛错误，不发事件）。
    const started = eventsOf(h.events, 'turn.started');
    expect(started).toHaveLength(1);
    expect(started[0].payload.userMessage).toBe('第一轮');
    expect(eventsOf(h.events, 'turn.finished')).toHaveLength(1);

    // 上一轮结束后槽位释放（finally），可再次运行。
    await expect(h.kernel.run('第三轮')).resolves.toBe('[echo] 第三轮');
    expect(eventsOf(h.events, 'turn.started')).toHaveLength(2);
  });
});

/* ------------------------------------------------------------------ */
/* 3. 四钩子顺序与入参                                                   */
/* ------------------------------------------------------------------ */

describe('四钩子 beforeModel / afterModel / beforeTool / afterTool', () => {
  it('调用次序：模型 → 工具 → 模型；入参为内核组装后的上下文与原始调用/结果', async () => {
    const writeCall: ToolCall = {
      id: 'call_1',
      name: 'memory.write',
      arguments: { layer: 'fact', content: '灰子喜欢咖啡' },
    };
    const firstResponse = toolResponse([writeCall], '我记一下');
    const secondResponse = stopResponse('记住了');

    const log: string[] = [];
    const beforeModelArgs: { messages: ChatMessage[]; req: ModelRequest }[] = [];
    const afterModelArgs: ModelResponse[] = [];
    const beforeToolArgs: ToolCall[] = [];
    const afterToolArgs: { call: ToolCall; result: InvokeResult }[] = [];
    const hooks: LoopHooks = {
      beforeModel(messages, req) {
        log.push('beforeModel');
        beforeModelArgs.push({ messages, req });
      },
      afterModel(res) {
        log.push('afterModel');
        afterModelArgs.push(res);
      },
      beforeTool(call) {
        log.push('beforeTool');
        beforeToolArgs.push(call);
      },
      afterTool(call, result) {
        log.push('afterTool');
        afterToolArgs.push({ call, result });
      },
    };
    const h = makeHarness({
      script: [firstResponse, secondResponse],
      hooks,
      binding: { engineId: 'echo', modelId: 'echo-test', params: { temperature: 0.2, maxOutputTokens: 256 } },
    });
    h.bus.subscribe((event) => log.push(event.type));

    await h.kernel.start();
    const finalContent = await h.kernel.run('你好');

    expect(finalContent).toBe('记住了');
    // 钩子整体次序：第一轮模型前后 + 工具前后；第二轮模型前后。
    expect(log.filter((entry) => HOOK_NAMES.has(entry))).toEqual([
      'beforeModel',
      'afterModel',
      'beforeTool',
      'afterTool',
      'beforeModel',
      'afterModel',
    ]);
    // 与事件交错的精确次序（memory.* 与钩子次序无关，过滤掉）。
    expect(log.filter((entry) => !entry.startsWith('memory.'))).toEqual([
      'turn.started',
      'context.assembled',
      'beforeModel',
      'model.requested',
      'afterModel',
      'model.responded',
      'tool.started',
      'beforeTool',
      'tool.finished',
      'afterTool',
      'context.assembled',
      'beforeModel',
      'model.requested',
      'afterModel',
      'model.responded',
      'turn.finished',
    ]);

    // beforeModel(messages, req)：完整上下文 = system（人格 + 记忆块）+ 转录；req.messages 同一引用。
    expect(beforeModelArgs).toHaveLength(2);
    const first = beforeModelArgs[0];
    expect(first.messages.map((message) => message.role)).toEqual(['system', 'user']);
    expect(first.messages[0].content.startsWith(EXAMPLE_PERSONA.systemPrompt)).toBe(true);
    expect(first.messages[0].content).toContain('## 记忆');
    expect(first.messages[1]).toEqual({ role: 'user', content: '你好' });
    expect(first.req.messages).toBe(first.messages);
    expect(first.req.tools?.map((tool) => tool.name)).toEqual(['memory.write']);
    expect(first.req.params).toEqual({ temperature: 0.2, maxOutputTokens: 256 });

    // 第二轮 beforeModel 已看到 assistant(toolCalls) + tool 结果（回注）。
    const second = beforeModelArgs[1];
    expect(second.messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    const toolMessage = second.messages[second.messages.length - 1];
    expect(toolMessage.toolCallId).toBe('call_1');
    expect(JSON.parse(toolMessage.content)).toEqual({
      ok: true,
      result: { id: memoryId('fact', '灰子喜欢咖啡'), layer: 'fact' },
    });

    // afterModel(res)：拿到适配器原样返回的 ModelResponse。
    expect(afterModelArgs).toEqual([firstResponse, secondResponse]);

    // beforeTool(call) / afterTool(call, result)：call 为原 ToolCall，result 为工具执行结果。
    expect(beforeToolArgs).toEqual([writeCall]);
    expect(afterToolArgs).toHaveLength(1);
    expect(afterToolArgs[0].call).toEqual(writeCall);
    expect(afterToolArgs[0].result).toEqual({
      ok: true,
      result: { id: memoryId('fact', '灰子喜欢咖啡'), layer: 'fact' },
    });

    // 所有事件都带 FakeClock 时间戳 / 会话 id / 同一 turnId。
    expect(h.events.length).toBeGreaterThan(0);
    for (const event of h.events) {
      expect(event.ts).toBe(T0);
      expect(event.sessionId).toBe(SESSION_ID);
      expect(event.turnId).toBeDefined();
    }
    expect(new Set(h.events.map((event) => event.turnId)).size).toBe(1);

    expect(eventsOf(h.events, 'memory.written')).toEqual([
      expect.objectContaining({ payload: { id: memoryId('fact', '灰子喜欢咖啡'), layer: 'fact' } }),
    ]);
    expect(h.storage.memories.has(memoryId('fact', '灰子喜欢咖啡'))).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* 4. 工具后检查点                                                       */
/* ------------------------------------------------------------------ */

describe('工具后检查点落库（决策 20）', () => {
  it('每次工具执行后 checkpoint：afterTool 触发时 loadState 已含本次 tool 消息', async () => {
    const callA = memoryWriteCall('call_a', '第一条记忆');
    const callB = memoryWriteCall('call_b', '第二条记忆');
    const script: ModelResponse[] = [
      toolResponse([callA, callB], '记两条'),
      stopResponse('都记好了'),
    ];

    const storage = new TestMemoryStorage();
    const snapshotsInAfterTool: (ChatMessage[] | null)[] = [];
    const afterToolResults: InvokeResult[] = [];
    const hooks: LoopHooks = {
      async afterTool(_call, result) {
        afterToolResults.push(result);
        // 快照化：TestMemoryStorage 直接存引用，避免后续 transcript 变长影响断言。
        const saved = await storage.loadState<ChatMessage[]>(TRANSCRIPT_KEY);
        snapshotsInAfterTool.push(saved ? saved.map((message) => ({ ...message })) : null);
      },
    };

    const h = makeHarness({ script, hooks, storage });
    await h.kernel.start();
    const finalContent = await h.kernel.run('帮我记两条');

    expect(finalContent).toBe('都记好了');
    expect(eventsOf(h.events, 'memory.written')).toHaveLength(2);

    // 第一条工具的 afterTool：call_a 的 tool 消息已随本次工具后检查点落库（检查点先于 afterTool，
    // Progress「工具后检查点（afterTool 时 loadState 已含 tool 消息）」已定案语义；lead 修正源码顺序后同步本断言）。
    expect(snapshotsInAfterTool).toHaveLength(2);
    expect((snapshotsInAfterTool[0] ?? []).filter((message) => message.role === 'tool').map((message) => message.toolCallId)).toEqual([
      'call_a',
    ]);
    // 第二条工具的 afterTool：call_a 与 call_b 的 tool 消息均已落库。
    const persistedAtSecond = snapshotsInAfterTool[1] ?? [];
    expect(persistedAtSecond.filter((message) => message.role === 'tool').map((message) => message.toolCallId)).toEqual([
      'call_a',
      'call_b',
    ]);

    // turn 结束后的持久化转录：user → assistant(toolCalls) → tool → tool → assistant（一次运行一条可见助手消息）。
    const persisted = await loadTranscript(storage);
    expect(persisted.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'tool', 'assistant']);
    expect(persisted[1].toolCalls?.map((call) => call.id)).toEqual(['call_a', 'call_b']);
    expect(persisted.filter((message) => message.role === 'tool').map((message) => message.toolCallId)).toEqual([
      'call_a',
      'call_b',
    ]);
    for (const message of persisted.filter((item) => item.role === 'tool')) {
      const parsed = JSON.parse(message.content) as InvokeResult;
      expect(parsed.ok).toBe(true);
    }

    expect(afterToolResults.map((result) => (result.ok ? result.result : null))).toEqual([
      { id: memoryId('fact', '第一条记忆'), layer: 'fact' },
      { id: memoryId('fact', '第二条记忆'), layer: 'fact' },
    ]);
    expect(eventsOf(h.events, 'memory.embedded')).toEqual([
      expect.objectContaining({
        payload: {
          ids: [memoryId('fact', '第一条记忆'), memoryId('fact', '第二条记忆')],
          embeddingModel: 'fake-embedder@1024',
          cached: 0,
        },
      }),
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* 5. 工具错误不抛穿 loop                                                */
/* ------------------------------------------------------------------ */

describe('工具错误不抛穿 loop（一律以工具结果回注）', () => {
  it('设备工具抛错（非 AdapterError）→ native_error 回注，loop 正常收尾', async () => {
    const device = new MockDeviceCapabilityAdapter({
      onInvoke: () => {
        throw new Error('日历服务崩了');
      },
    });
    const toolCall: ToolCall = { id: 'cal_1', name: 'calendar.read', arguments: { date: '2026-12-02' } };
    const script: ModelResponse[] = [toolResponse([toolCall]), stopResponse('日历没读出来，稍后再试？')];
    const requests: ChatMessage[][] = [];
    const hooks: LoopHooks = {
      beforeModel(messages) {
        requests.push(messages);
      },
    };
    const h = makeHarness({ script, hooks, device });
    await h.kernel.start();

    const finalContent = await h.kernel.run('看看今天日程');

    expect(finalContent).toBe('日历没读出来，稍后再试？');
    const finished = eventsOf(h.events, 'tool.finished');
    expect(finished).toHaveLength(1);
    expect(finished[0].payload.ok).toBe(false);
    expect(finished[0].payload.error).toMatchObject({ code: 'native_error' });
    expect(finished[0].payload.error?.message).toContain('日历服务崩了');
    // 非 AdapterError 归一为 native_error，且不重试、不抛穿。
    expect(eventsOf(h.events, 'error')).toHaveLength(0);
    expect(eventsOf(h.events, 'turn.finished')).toHaveLength(1);

    // 错误以 tool 消息回注进下一轮模型上下文。
    expect(requests).toHaveLength(2);
    const toolMessage = requests[1][requests[1].length - 1];
    expect(toolMessage.role).toBe('tool');
    expect(toolMessage.toolCallId).toBe('cal_1');
    expect(JSON.parse(toolMessage.content)).toMatchObject({ ok: false, error: { code: 'native_error' } });

    const persisted = await loadTranscript(h.storage);
    expect(persisted.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(JSON.parse(persisted[2].content)).toMatchObject({ ok: false, error: { code: 'native_error' } });
  });

  it('未知 / 白名单外能力 → capability_not_found 回注，loop 正常收尾', async () => {
    const toolCall: ToolCall = { id: 'cal_1', name: 'calendar.read', arguments: {} };
    const h = makeHarness({ script: [toolResponse([toolCall]), stopResponse('这个能力我现在没有。')] });
    await h.kernel.start();

    const finalContent = await h.kernel.run('读一下日程');

    expect(finalContent).toBe('这个能力我现在没有。');
    const finished = eventsOf(h.events, 'tool.finished');
    expect(finished).toHaveLength(1);
    expect(finished[0].payload.ok).toBe(false);
    expect(finished[0].payload.error).toMatchObject({ code: 'capability_not_found' });
    expect(eventsOf(h.events, 'error')).toHaveLength(0);
  });

  it('权限被拒绝 → permission_denied 回注，loop 正常收尾（契约 §10 场景 6）', async () => {
    const device = new MockDeviceCapabilityAdapter({ permissionResponse: 'denied' });
    const toolCall: ToolCall = { id: 'cal_1', name: 'calendar.read', arguments: {} };
    const h = makeHarness({
      script: [toolResponse([toolCall]), stopResponse('没有日历权限，去设置里开一下？')],
      device,
    });
    await h.kernel.start();

    const finalContent = await h.kernel.run('读一下日程');

    expect(finalContent).toBe('没有日历权限，去设置里开一下？');
    const finished = eventsOf(h.events, 'tool.finished');
    expect(finished).toHaveLength(1);
    expect(finished[0].payload.ok).toBe(false);
    expect(finished[0].payload.error).toMatchObject({ code: 'permission_denied' });
    expect(eventsOf(h.events, 'error')).toHaveLength(0);

    const persisted = await loadTranscript(h.storage);
    expect(persisted.some((message) => message.role === 'tool')).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* 6. 非法 memory.write 参数                                             */
/* ------------------------------------------------------------------ */

describe('非法 memory.write 参数（校验失败以工具结果回注，不崩）', () => {
  const INVALID_ARGS: Array<[string, Record<string, unknown>, string]> = [
    ['layer 不在枚举内', { layer: 'bogus', content: 'x' }, 'layer'],
    ['缺 layer', { content: 'x' }, 'layer'],
    ['content 为空串', { layer: 'fact', content: '' }, 'content'],
    ['keywords 含非字符串', { layer: 'fact', content: 'x', keywords: ['ok', 1] }, 'keywords'],
  ];

  it.each(INVALID_ARGS)('%s → invalid_arguments 回注，无记忆写入、无错误通道事件', async (_name, args, field) => {
    const toolCall: ToolCall = { id: 'write_1', name: 'memory.write', arguments: args };
    const script: ModelResponse[] = [toolResponse([toolCall]), stopResponse('参数不对，我确认下再记。')];
    const requests: ChatMessage[][] = [];
    const hooks: LoopHooks = {
      beforeModel(messages) {
        requests.push(messages);
      },
    };
    const h = makeHarness({ script, hooks });
    await h.kernel.start();

    const finalContent = await h.kernel.run('记一下');

    expect(finalContent).toBe('参数不对，我确认下再记。');
    const finished = eventsOf(h.events, 'tool.finished');
    expect(finished).toHaveLength(1);
    expect(finished[0].payload.ok).toBe(false);
    expect(finished[0].payload.error?.code).toBe('invalid_arguments');
    expect(finished[0].payload.error?.message).toContain(field);

    // 校验失败：不写记忆、不产生 memory 事件、不进错误通道，loop 正常收尾。
    expect(h.storage.memories.size).toBe(0);
    expect(eventsOf(h.events, 'memory.written')).toHaveLength(0);
    expect(eventsOf(h.events, 'error')).toHaveLength(0);
    expect(eventsOf(h.events, 'turn.finished')).toHaveLength(1);
    expect(eventsOf(h.events, 'turn.finished')[0].payload.toolRounds).toBe(1);

    // 错误以工具结果回注为下一轮模型的 tool 消息。
    expect(requests).toHaveLength(2);
    const toolMessage = requests[1][requests[1].length - 1];
    expect(toolMessage.role).toBe('tool');
    expect(toolMessage.toolCallId).toBe('write_1');
    expect(JSON.parse(toolMessage.content)).toMatchObject({
      ok: false,
      error: { code: 'invalid_arguments' },
    });
  });
});

/* ------------------------------------------------------------------ */
/* 7. 非法人格配置                                                       */
/* ------------------------------------------------------------------ */

describe('非法人格配置（ADR-003：start() 拒绝并给明确错误）', () => {
  const INVALID_PERSONAS: Array<[string, unknown, string]> = [
    ['schemaVersion 非 1', { ...EXAMPLE_PERSONA, schemaVersion: 2 }, 'schemaVersion'],
    ['capabilities 非数组', { ...EXAMPLE_PERSONA, capabilities: 'calendar.read' }, 'capabilities'],
    ['displayName 为空', { ...EXAMPLE_PERSONA, displayName: '' }, 'displayName'],
    ['systemPrompt 缺失', { ...EXAMPLE_PERSONA, systemPrompt: undefined }, 'systemPrompt'],
    [
      '注入权重和不为 1',
      {
        ...EXAMPLE_PERSONA,
        memoryPolicy: {
          injection: { ...DEFAULT_INJECTION, weights: { relevance: 0.5, similarity: 0.3, freshness: 0.3 } },
        },
      },
      '之和必须为 1',
    ],
  ];

  it.each(INVALID_PERSONAS)('%s → start() 拒绝，错误信息带字段路径', async (_name, persona, expected) => {
    const h = makeHarness({ persona });

    const startError = await h.kernel.start().catch((err: unknown) => err);

    expect(startError).toBeInstanceOf(PersonaValidationError);
    expect((startError as Error).message).toContain(expected);
    // 校验先于任何落库 / 事件：人格与绑定 state 均未写，started 保持 false。
    expect(h.storage.state.size).toBe(0);
    expect(h.events).toHaveLength(0);
    // 未启动的内核 run() 明确拒绝。
    const runError = await h.kernel.run('你好').catch((err: unknown) => err);
    expect(runError).toBeInstanceOf(AdapterError);
    expect((runError as AdapterError).code).toBe('kernel_not_started');
  });

  it('合法人格 start() 通过：校验后落库人格与绑定，run() 可用', async () => {
    const h = makeHarness();
    await h.kernel.start();

    expect(h.storage.state.get(`agent:persona:${EXAMPLE_PERSONA.id}`)).toEqual(EXAMPLE_PERSONA);
    expect(h.storage.state.get('agent:personaBinding')).toEqual({ engineId: 'echo', modelId: 'echo-test' });

    await expect(h.kernel.run('你好')).resolves.toBe('[echo] 你好');
    expect(eventsOf(h.events, 'turn.started')).toHaveLength(1);
    expect(eventsOf(h.events, 'turn.finished')).toEqual([
      expect.objectContaining({ payload: { assistantMessage: '[echo] 你好', toolRounds: 0 } }),
    ]);
  });
});
