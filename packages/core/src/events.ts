import type { KernelEvent, ObservableEventStream, Unsubscribe } from './types.js';

/**
 * 事件单向广播，无回执。订阅者异常隔离（try/catch），不影响内核 loop。
 * 调试页 / CLI 只见 ObservableEventStream（subscribe），禁止反读内核内部结构。
 */
export class EventBus implements ObservableEventStream {
  private listeners = new Set<(event: KernelEvent) => void>();

  subscribe(listener: (event: KernelEvent) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** 内核侧发射入口；不暴露在 ObservableEventStream 接口上。 */
  emit(event: KernelEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch {
        // 订阅者异常隔离：观察者的错误不得影响内核。
      }
    }
  }
}
