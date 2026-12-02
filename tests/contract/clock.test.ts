/**
 * ClockAdapter 契约测试（契约 v0.2.0 §3）。
 *
 * ClockAdapter 只有 now(): EpochMs 一个方法；SystemClock 为系统时钟，
 * FakeClock 为可手动推进的确定性测试时钟（不进内核实现，仅测试 / 演示用）。
 */
import { describe, expect, it } from 'vitest';

import { FakeClock, SystemClock } from '@openpa/adapters';
import type { ClockAdapter } from '@openpa/core';

const T0 = 1_700_000_000_000;

describe('FakeClock（可手动推进，确定性）', () => {
  it('缺省初始值 1_700_000_000_000，now() 稳定不自行前进', () => {
    const clock = new FakeClock();
    expect(clock.now()).toBe(1_700_000_000_000);
    expect(clock.now()).toBe(clock.now());
  });

  it('可指定初始值', () => {
    expect(new FakeClock(T0).now()).toBe(T0);
    expect(new FakeClock(0).now()).toBe(0);
  });

  it('advance 精确推进，now() 单调不减', () => {
    const clock = new FakeClock(T0);
    expect(clock.now()).toBe(T0);

    // 零推进保持不动。
    clock.advance(0);
    expect(clock.now()).toBe(T0);

    // 多段推进逐段精确、单调严格递增。
    let previous = clock.now();
    for (const step of [1, 999, 1000, 24 * 3600 * 1000]) {
      clock.advance(step);
      const current = clock.now();
      expect(current).toBeGreaterThan(previous);
      expect(current - previous).toBe(step);
      previous = current;
    }
    expect(clock.now()).toBe(T0 + 1 + 999 + 1000 + 24 * 3600 * 1000);
  });
});

describe('SystemClock（系统时间）', () => {
  it('now() 接近 Date.now()（容差断言）', () => {
    const clock = new SystemClock();

    const before = Date.now();
    const ts = clock.now();
    const after = Date.now();

    // 落在调用前后的系统时间区间内。
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
    // 与当前系统时间差在容差内。
    expect(Math.abs(Date.now() - ts)).toBeLessThanOrEqual(1000);
  });

  it('每次调用反映当前系统时间（不缓存旧值）', () => {
    const clock = new SystemClock();
    const first = clock.now();
    const second = clock.now();
    // 两次调用都贴近当前系统时间（容差 1s），说明没有缓存构造时的固定值。
    // 不跨调用断言单调性：系统时钟可能被 NTP 校时回拨，容差断言已足以验证契约。
    expect(Math.abs(Date.now() - first)).toBeLessThanOrEqual(1000);
    expect(Math.abs(Date.now() - second)).toBeLessThanOrEqual(1000);
    expect(clock.now()).toBeGreaterThan(0);
  });
});

describe('ClockAdapter 接口形状一致', () => {
  const factories: { name: string; make: () => ClockAdapter }[] = [
    { name: 'SystemClock', make: () => new SystemClock() },
    { name: 'FakeClock', make: () => new FakeClock(T0) },
  ];

  function expectClockShape(clock: ClockAdapter): void {
    // 接口唯一成员：now(): EpochMs。
    expect(typeof clock.now).toBe('function');
    const ts = clock.now();
    expect(typeof ts).toBe('number');
    expect(Number.isInteger(ts)).toBe(true);
    expect(ts).toBeGreaterThan(0);
  }

  it.each(factories)('$name 实现 ClockAdapter（now(): EpochMs）', ({ make }) => {
    expectClockShape(make());
  });
});
