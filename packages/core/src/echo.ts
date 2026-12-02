import type { EchoScript, ModelAdapter, ModelRequest, ModelResponse } from './types.js';
import { FAKE_EMBEDDING_MODEL, FakeEmbedder } from './fakeEmbedder.js';

/**
 * echo 假引擎（契约测试的确定性基础）：
 * - 默认响应 content = "[echo] " + 最后一条 user 消息，toolCalls = []，finishReason = 'stop'。
 * - 支持注入脚本 EchoScript = ModelResponse[]：按序消费，用于测试多轮工具链；脚本耗尽回落默认 echo。
 * - embed 用 FakeEmbedder；embeddingModel 标记 'fake-embedder@1024'。
 * - 无网络、无随机、同输入同输出。
 */
export class EchoEngine implements ModelAdapter {
  readonly engineId = 'echo';
  readonly embeddingModel = FAKE_EMBEDDING_MODEL;

  private script: ModelResponse[];
  private embedder = new FakeEmbedder();

  constructor(script: EchoScript = []) {
    this.script = [...script];
  }

  async complete(req: ModelRequest): Promise<ModelResponse> {
    const next = this.script.shift();
    if (next) return next;
    const lastUser = [...req.messages].reverse().find((m) => m.role === 'user');
    return {
      content: '[echo] ' + (lastUser?.content ?? ''),
      toolCalls: [],
      finishReason: 'stop',
    };
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    return this.embedder.embed(texts);
  }
}
