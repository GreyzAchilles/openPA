import type {
  CapabilityDescriptor,
  ChatMessage,
  ClockAdapter,
  DeviceCapabilityAdapter,
  EngineBinding,
  InvokeResult,
  KernelEvent,
  LoopHooks,
  ModelAdapter,
  ModelRequest,
  ModelResponse,
  PersonaConfig,
  SessionId,
  StorageAdapter,
  ToolCall,
  ToolSpec,
  TurnId,
  VectorIndexAdapter,
} from './types.js';
import { AdapterError } from './errors.js';
import { EventBus } from './events.js';
import { validatePersonaConfig } from './persona.js';
import { MemoryInjector, renderMemoryBlock } from './memory/injector.js';
import { EmbeddingQueue } from './memory/embeddingQueue.js';
import {
  MEMORY_WRITE_TOOL,
  buildDeviceToolSpecs,
  makeMemoryItem,
  memoryId,
  parseMemoryWriteArgs,
  toolError,
} from './tools.js';

export interface KernelOptions {
  storage: StorageAdapter;
  model: ModelAdapter;
  clock: ClockAdapter;
  vector: VectorIndexAdapter;
  device?: DeviceCapabilityAdapter;
  persona: PersonaConfig;
  binding: EngineBinding;
  sessionId?: SessionId;
  /** 决策 20：maxSteps 16–24；缺省 16，越界收敛到区间。 */
  maxSteps?: number;
  hooks?: LoopHooks;
  bus?: EventBus;
}

/** 可恢复失败与凭据缺失的人格化引导文案（模型不可用时内核兜底发言）。 */
function guidanceText(code: string): string {
  switch (code) {
    case 'auth_required':
      return '我还没有绑定 TokenDance 账号，暂时无法思考。请在设置里填入 API Key 或完成授权，我就能继续帮你。';
    case 'top_up_balance':
      return 'TokenDance 余额不足了，充值后我就能继续（原 Key 仍有效，充完可直接重试）。';
    case 'api_key_quota':
      return '本周期的额度用完了，等额度重置或重新授权后我再继续。';
    case 'auth_invalid':
      return '我的授权失效了，需要重新绑定 TokenDance 账号才能继续。';
    default:
      return `抱歉，模型调用出了问题（${code}），这次没能完成。稍后再试试？`;
  }
}

/**
 * AgentKernel —— 多轮 agent loop（决策 5 / 20）：
 * 上下文组装 → 模型调用 → 工具调用 → 结果回注；单会话单任务槽；
 * 工具错误不抛穿 loop；工具后检查点落库；一次运行一条（用户可见）助手消息；
 * 四钩子 beforeModel / afterModel / beforeTool / afterTool。
 * 观察只出不进：外部只见 events（ObservableEventStream）。
 */
export class AgentKernel {
  readonly events: EventBus;
  readonly sessionId: SessionId;

  private transcript: ChatMessage[] = [];
  private running = false;
  private turnSeq = 0;
  private deviceDescriptors: CapabilityDescriptor[] = [];
  private injector!: MemoryInjector;
  private queue: EmbeddingQueue;
  private maxSteps: number;
  private started = false;

  constructor(private opts: KernelOptions) {
    this.events = opts.bus ?? new EventBus();
    this.sessionId = opts.sessionId ?? 'session_default';
    this.maxSteps = Math.min(24, Math.max(16, opts.maxSteps ?? 16));
    // injector 延迟到 start() 校验人格之后构建：构造期不读未校验的 persona（缺 memoryPolicy 的坏 JSON
    // 由 start() 给 PersonaValidationError，而非构造器 TypeError）；缺省 injection 子字段用校验补齐后的值。
    this.queue = new EmbeddingQueue(
      { model: opts.model, storage: opts.storage, vector: opts.vector, clock: opts.clock },
      this.events,
      this.sessionId,
    );
  }

  /** 启动：校验人格（非法拒绝启动）、恢复转录、登记人格与绑定、同步向量索引。 */
  async start(): Promise<void> {
    const persona = validatePersonaConfig(this.opts.persona);
    this.opts.persona = persona;
    this.injector = new MemoryInjector(
      {
        storage: this.opts.storage,
        vector: this.opts.vector,
        model: this.opts.model,
        clock: this.opts.clock,
        policy: persona.memoryPolicy.injection,
      },
      this.events,
    );
    const saved = await this.opts.storage.loadState<ChatMessage[]>(`session:${this.sessionId}:transcript`);
    this.transcript = saved ?? [];
    await this.opts.storage.saveState(`agent:persona:${persona.id}`, persona);
    await this.opts.storage.saveState('agent:personaBinding', this.opts.binding);
    if (this.opts.device) {
      this.deviceDescriptors = await this.opts.device.listCapabilities();
    }
    await this.queue.syncIndex();
    this.started = true;
  }

  /** 运行一轮。返回该轮唯一的助手消息文本。并发调用拒绝（单任务槽）。 */
  async run(userMessage: string): Promise<string> {
    if (!this.started) throw new AdapterError('kernel_not_started', 'call start() before run()');
    if (this.running) throw new AdapterError('turn_in_progress', '单会话单任务槽：已有一轮在运行', true);
    this.running = true;
    const turnId: TurnId = `turn_${this.opts.clock.now()}_${++this.turnSeq}`;
    const emit = (type: KernelEvent['type'], payload: unknown): void => {
      this.events.emit({ ts: this.opts.clock.now(), sessionId: this.sessionId, turnId, type, payload } as KernelEvent);
    };

    try {
      emit('turn.started', { userMessage });
      this.transcript.push({ role: 'user', content: userMessage });
      const tools = this.buildToolSpecs();

      let finalContent = '';
      let toolRounds = 0;
      let done = false;
      let steps = 0;

      while (steps < this.maxSteps && !done) {
        steps++;
        const selection = await this.injector.select(userMessage, this.sessionId, turnId);
        const systemContent = this.opts.persona.systemPrompt + renderMemoryBlock(selection);
        const messages: ChatMessage[] = [{ role: 'system', content: systemContent }, ...this.transcript];
        emit('context.assembled', { injected: selection.injected, messageCount: messages.length });

        const req: ModelRequest = { messages, tools, params: this.opts.binding.params };
        await this.opts.hooks?.beforeModel?.(messages, req);
        emit('model.requested', {
          engineId: this.opts.model.engineId,
          messageCount: messages.length,
          toolCount: tools.length,
        });

        let res: ModelResponse;
        try {
          res = await this.opts.model.complete(req);
        } catch (err) {
          const ae = err instanceof AdapterError ? err : new AdapterError('model_unavailable', String(err));
          if (ae.code === 'auth_required' || ae.code === 'top_up_balance' || ae.code === 'api_key_quota') {
            // 可恢复失败不进错误通道（ADR-004）：notice + 人格化引导。
            emit('notice', { kind: ae.code, message: ae.message });
          } else {
            emit('error', { code: ae.code, message: ae.message, retryable: ae.retryable });
          }
          finalContent = guidanceText(ae.code);
          this.transcript.push({ role: 'assistant', content: finalContent });
          done = true;
          break;
        }

        await this.opts.hooks?.afterModel?.(res);
        emit('model.responded', {
          engineId: this.opts.model.engineId,
          finishReason: res.finishReason,
          toolCallCount: res.toolCalls.length,
        });

        if (res.toolCalls.length === 0) {
          finalContent = res.content ?? '';
          this.transcript.push({ role: 'assistant', content: finalContent });
          done = true;
          break;
        }

        // 工具轮：assistant(toolCalls) → 逐个执行 → tool 结果回注 → 检查点落库。
        this.transcript.push({ role: 'assistant', content: res.content ?? '', toolCalls: res.toolCalls });
        for (const call of res.toolCalls) {
          emit('tool.started', { callId: call.id, name: call.name });
          await this.opts.hooks?.beforeTool?.(call);
          const result = await this.executeTool(call, turnId);
          emit('tool.finished', {
            callId: call.id,
            name: call.name,
            ok: result.ok,
            ...(result.ok ? {} : { error: result.error }),
          });
          this.transcript.push({ role: 'tool', toolCallId: call.id, content: JSON.stringify(result) });
          await this.checkpoint();
          // 检查点先于 afterTool：钩子触发时 loadState 已含本次 tool 消息（Progress「工具后检查点」已定案语义）。
          await this.opts.hooks?.afterTool?.(call, result);
        }
        toolRounds++;
        if (res.finishReason === 'stop') {
          finalContent = res.content ?? '';
          done = true;
        }
      }

      if (!done) {
        // maxSteps 护栏：loop 不崩，收尾说明。
        finalContent = `达到单轮步数上限（maxSteps=${this.maxSteps}），任务未完成，先停在这里。`;
        this.transcript.push({ role: 'assistant', content: finalContent });
      }

      // 空闲触发：turn 结束 flush 嵌入队列（攒批 ≤20 已在队列内切块）。
      await this.queue.flush(turnId);
      await this.checkpoint();
      emit('turn.finished', { assistantMessage: finalContent, toolRounds });
      return finalContent;
    } finally {
      this.running = false;
    }
  }

  private buildToolSpecs(): ToolSpec[] {
    const deviceSpecs = this.opts.device
      ? buildDeviceToolSpecs(this.deviceDescriptors, this.opts.persona.capabilities)
      : [];
    return [MEMORY_WRITE_TOOL, ...deviceSpecs];
  }

  private async executeTool(call: ToolCall, turnId: TurnId): Promise<InvokeResult> {
    try {
      if (call.name === MEMORY_WRITE_TOOL.name) {
        return await this.execMemoryWrite(call, turnId);
      }
      const desc = this.deviceDescriptors.find((d) => d.name === call.name);
      if (!desc || !this.opts.device || !this.opts.persona.capabilities.includes(call.name)) {
        return toolError('capability_not_found', `未知能力：${call.name}`);
      }
      if (desc.permissionState !== 'granted') {
        const state = await this.opts.device.requestPermission(call.name);
        desc.permissionState = state;
        if (state !== 'granted') {
          return toolError('permission_denied', `权限被拒绝：${call.name}`);
        }
      }
      return await this.opts.device.invoke(call);
    } catch (err) {
      // 工具错误不抛穿 loop：一律以结果回注。
      const ae = err instanceof AdapterError ? err : null;
      return toolError(ae?.code ?? 'native_error', ae?.message ?? String(err));
    }
  }

  private async execMemoryWrite(call: ToolCall, turnId: TurnId): Promise<InvokeResult> {
    const parsed = parseMemoryWriteArgs(call.arguments);
    if ('error' in parsed) {
      return toolError('invalid_arguments', parsed.error);
    }
    const id = memoryId(parsed.layer, parsed.content);
    const existing = await this.opts.storage.getMemory(id);
    const item = makeMemoryItem(parsed, this.opts.clock.now(), this.sessionId, turnId, existing);
    await this.opts.storage.putMemory(item);
    this.events.emit({
      ts: this.opts.clock.now(),
      sessionId: this.sessionId,
      turnId,
      type: 'memory.written',
      payload: { id: item.id, layer: item.layer },
    });
    this.queue.enqueue(item);
    return { ok: true, result: { id: item.id, layer: item.layer } };
  }

  private async checkpoint(): Promise<void> {
    await this.opts.storage.saveState(`session:${this.sessionId}:transcript`, this.transcript);
  }
}
