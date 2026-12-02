import type { ClockAdapter, EpochMs } from '@openpa/core';

/** 系统时钟（Node / WebView 通用）。内核不直接调 Date.now()，一切时间经此适配器。 */
export class SystemClock implements ClockAdapter {
  now(): EpochMs {
    return Date.now();
  }
}
