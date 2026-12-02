import type { KernelError } from './types.js';

/**
 * 适配器统一错误类型（core 内定义，各适配器复用）。
 * 适配器方法以 reject 抛 AdapterError；工具执行失败不抛穿 loop，
 * 以工具结果回注，由模型人格化回应。
 */
export class AdapterError extends Error implements KernelError {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message?: string, retryable = false) {
    super(message ?? code);
    this.name = 'AdapterError';
    this.code = code;
    this.retryable = retryable;
  }
}
