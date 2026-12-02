import type { ClockAdapter, EpochMs } from '@openpa/core';

/** 测试时钟：可手动推进，验证新鲜度衰减。 */
export class FakeClock implements ClockAdapter {
  constructor(private current: EpochMs = 1_700_000_000_000) {}

  now(): EpochMs {
    return this.current;
  }

  advance(ms: EpochMs): void {
    this.current += ms;
  }

  set(ms: EpochMs): void {
    this.current = ms;
  }
}
