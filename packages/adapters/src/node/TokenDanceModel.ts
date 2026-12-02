import { AdapterError } from '@openpa/core';
import type { ChatMessage, ModelAdapter, ModelRequest, ModelResponse, ToolCall, ToolSpec } from '@openpa/core';

export const TOKENDANCE_BASE_URL = 'https://tokendance.space/gateway/v1';
export const TOKENDANCE_EMBEDDING_MODEL = 'qwen3.7-text-embedding';
export const TOKENDANCE_EMBEDDING_MARKER = 'qwen3.7-text-embedding@1024';
export const EMBEDDING_DIM = 1024;

export interface TokenDanceOptions {
  /** ADR-004：modelId 在 EngineBinding 中指定，构造时传入。 */
  modelId: string;
  /** 缺省读环境变量 TOKENDANCE_API_KEY（CLI 调试；密钥不进仓库）。 */
  apiKey?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** 429 / 网络错误指数退避（3 次，1s/2s/4s；取消不重试）。测试可注入 [0,0,0]。 */
  retryDelaysMs?: number[];
  timeoutMs?: number;
  /**
   * 开放问题 7（挂起，待灰子实测）：维度参数名 dimensions vs dimension。
   * 先按 OpenAI 标准 'dimensions' 实现，实测后可配置切换，不改契约。
   */
  embeddingDimensionsParam?: 'dimensions' | 'dimension';
}

function toOpenAIMessage(m: ChatMessage): Record<string, unknown> {
  if (m.role === 'tool') {
    return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  }
  if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
    return {
      role: 'assistant',
      content: m.content,
      tool_calls: m.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
      })),
    };
  }
  return { role: m.role, content: m.content };
}

function toOpenAITool(t: ToolSpec): Record<string, unknown> {
  return { type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } };
}

function mapToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((tc) => {
    const r = tc as { id?: string; function?: { name?: string; arguments?: string } };
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(r.function?.arguments ?? '{}') as Record<string, unknown>;
    } catch {
      throw new AdapterError('model_bad_response', 'tool_calls arguments not valid JSON');
    }
    if (!r.id || !r.function?.name) {
      throw new AdapterError('model_bad_response', 'tool_calls missing id/name');
    }
    return { id: r.id, name: r.function.name, arguments: args };
  });
}

function mapChatResponse(json: unknown): ModelResponse {
  const j = json as { choices?: { message?: { content?: string | null; tool_calls?: unknown }; finish_reason?: string }[] };
  const choice = j.choices?.[0];
  if (!choice?.message) throw new AdapterError('model_bad_response', 'missing choices[0].message');
  const finish = choice.finish_reason;
  const finishReason = finish === 'tool_calls' || finish === 'length' ? finish : 'stop';
  return {
    content: choice.message.content ?? null,
    toolCalls: mapToolCalls(choice.message.tool_calls),
    finishReason,
    raw: json,
  };
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * TokenDance 单一出口（ADR-004）：OpenAI Chat Completions 兼容客户端。
 * 无方言分支、无多供应商抽象。错误按 TokenDance-Recovery-Action 响应头分流：
 * reauthorize_api_key → auth_invalid（错误通道）；top_up_balance / api_key_quota →
 * 同名 AdapterError（内核映射为 notice，可恢复失败不进错误通道）。
 * WebView 环境不经此实现（走 BridgeModel → Kotlin OkHttp）；本实现供 CLI / Node 直连。
 */
export class TokenDanceModel implements ModelAdapter {
  readonly engineId = 'tokendance';
  readonly embeddingModel = TOKENDANCE_EMBEDDING_MARKER;

  private modelId: string;
  private apiKey: string | undefined;
  private baseUrl: string;
  private fetchImpl: typeof fetch;
  private retryDelaysMs: number[];
  private timeoutMs: number;
  private dimensionsParam: 'dimensions' | 'dimension';

  constructor(opts: TokenDanceOptions) {
    this.modelId = opts.modelId;
    this.apiKey = opts.apiKey ?? process.env.TOKENDANCE_API_KEY;
    this.baseUrl = (opts.baseUrl ?? TOKENDANCE_BASE_URL).replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.retryDelaysMs = opts.retryDelaysMs ?? [1000, 2000, 4000];
    this.timeoutMs = opts.timeoutMs ?? 120_000;
    this.dimensionsParam = opts.embeddingDimensionsParam ?? 'dimensions';
  }

  async complete(req: ModelRequest): Promise<ModelResponse> {
    if (!this.apiKey) throw new AdapterError('auth_required', 'TokenDance API Key 未绑定');
    const body: Record<string, unknown> = {
      model: this.modelId,
      messages: req.messages.map(toOpenAIMessage),
    };
    if (req.tools && req.tools.length > 0) body.tools = req.tools.map(toOpenAITool);
    if (req.params?.temperature !== undefined) body.temperature = req.params.temperature;
    if (req.params?.maxOutputTokens !== undefined) body.max_tokens = req.params.maxOutputTokens;
    const json = await this.post('/chat/completions', body);
    return mapChatResponse(json);
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (!this.apiKey) throw new AdapterError('auth_required', 'TokenDance API Key 未绑定');
    if (texts.length === 0) return [];
    if (texts.length > 20) throw new RangeError('embed batch exceeds 20; caller must chunk (契约 §2)');
    const body: Record<string, unknown> = {
      model: TOKENDANCE_EMBEDDING_MODEL,
      input: texts,
      [this.dimensionsParam]: EMBEDDING_DIM,
    };
    const json = (await this.post('/embeddings', body)) as { data?: { embedding?: number[] }[] };
    if (!Array.isArray(json.data) || json.data.length !== texts.length) {
      throw new AdapterError('model_bad_response', 'embeddings data length mismatch');
    }
    return json.data.map((d) => {
      if (!Array.isArray(d.embedding) || d.embedding.length !== EMBEDDING_DIM) {
        throw new AdapterError('model_bad_response', `embedding dim != ${EMBEDDING_DIM}`);
      }
      return new Float32Array(d.embedding);
    });
  }

  private async post(path: string, body: Record<string, unknown>): Promise<unknown> {
    const url = this.baseUrl + path;
    let attempt = 0;
    for (;;) {
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'TimeoutError') {
          throw new AdapterError('model_timeout', `request timed out after ${this.timeoutMs}ms`);
        }
        // 只重试网络错误；用户取消不重试。
        if (err instanceof Error && err.name === 'AbortError') {
          throw new AdapterError('model_unavailable', 'request cancelled', false);
        }
        if (attempt < this.retryDelaysMs.length) {
          await sleep(this.retryDelaysMs[attempt++]);
          continue;
        }
        throw new AdapterError('model_unavailable', String(err), true);
      }

      const recovery = res.headers.get('TokenDance-Recovery-Action');
      if (recovery === 'top_up_balance') throw new AdapterError('top_up_balance', '余额不足，Key 仍有效', false);
      if (recovery === 'api_key_quota') throw new AdapterError('api_key_quota', '周期额度用尽', false);
      if (recovery === 'reauthorize_api_key') throw new AdapterError('auth_invalid', '需要重新授权', false);

      if (res.status === 401 || res.status === 403) {
        throw new AdapterError('model_unauthorized', `HTTP ${res.status}`);
      }
      if (res.status === 429) {
        if (attempt < this.retryDelaysMs.length) {
          await sleep(this.retryDelaysMs[attempt++]);
          continue;
        }
        throw new AdapterError('model_unavailable', 'HTTP 429 (retries exhausted)', true);
      }
      if (!res.ok) {
        throw new AdapterError('model_unavailable', `HTTP ${res.status}`, res.status >= 500);
      }
      try {
        return await res.json();
      } catch {
        throw new AdapterError('model_bad_response', 'response body not valid JSON');
      }
    }
  }
}
