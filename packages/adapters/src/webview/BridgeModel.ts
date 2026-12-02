import { AdapterError } from '@openpa/core';
import type { ModelAdapter, ModelRequest, ModelResponse } from '@openpa/core';
import type { BridgeClient } from './BridgeClient.js';
import { TOKENDANCE_EMBEDDING_MARKER, TOKENDANCE_EMBEDDING_MODEL, EMBEDDING_DIM } from '../node/TokenDanceModel.js';

/**
 * WebView 侧 ModelAdapter：complete / embed 经 Bridge net.* 转发 Kotlin 侧 OkHttp
 * （规避 WebView CORS；密钥不离开原生侧，ADR-004）。
 * 未绑定凭据时 Kotlin 侧 net.complete 回 auth_required 错误，内核映射为 notice。
 */
export class BridgeModel implements ModelAdapter {
  readonly engineId = 'tokendance';
  readonly embeddingModel = TOKENDANCE_EMBEDDING_MARKER;

  constructor(
    private client: BridgeClient,
    private modelId: string,
    private params?: { temperature?: number; maxOutputTokens?: number },
  ) {}

  async complete(req: ModelRequest): Promise<ModelResponse> {
    return await this.client.call<ModelResponse>('net.complete', {
      req,
      modelId: this.modelId,
      params: this.params,
    });
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length > 20) throw new RangeError('embed batch exceeds 20; caller must chunk (契约 §2)');
    const res = await this.client.call<{ vectors: number[][] }>('net.embed', {
      texts,
      modelId: TOKENDANCE_EMBEDDING_MODEL,
    });
    return res.vectors.map((v) => {
      if (v.length !== EMBEDDING_DIM) {
        throw new AdapterError('model_bad_response', `embedding dim != ${EMBEDDING_DIM}`);
      }
      return new Float32Array(v);
    });
  }
}
