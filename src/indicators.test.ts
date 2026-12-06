import { describe, expect, it } from 'vitest';
import { rsi, stochastic, stochasticRsi } from './indicators';
import type { Bar } from './types';

describe('rsi', () => {
  it('matches Wilder smoothing on a short series', () => {
    const values = rsi([1, 2, 3, 2, 4], 3);
    expect(values[3]).toBeCloseTo(66.6666667, 5);
    expect(values[4]).toBeCloseTo(83.3333333, 5);
  });

  it('is 100 when every change is a gain and 0 when every change is a loss', () => {
    expect(rsi([1, 2, 3, 4], 3)[3]).toBe(100);
    expect(rsi([4, 3, 2, 1], 3)[3]).toBe(0);
  });

  it('is 50 when price does not move', () => {
    expect(rsi([5, 5, 5, 5], 3)[3]).toBe(50);
  });
});

describe('stochastic', () => {
  const bars: Bar[] = [
    { time: 1, open: 10, high: 12, low: 8, close: 11, volume: 1 },
    { time: 2, open: 11, high: 14, low: 10, close: 13, volume: 1 },
    { time: 3, open: 13, high: 15, low: 12, close: 12, volume: 1 },
    { time: 4, open: 12, high: 16, low: 11, close: 15, volume: 1 },
    { time: 5, open: 15, high: 17, low: 14, close: 16, volume: 1 },
  ];

  it('keeps %K and %D inside 0 to 100', () => {
    const result = stochastic(bars, 3, 3, 3);
    for (const value of [...result.k, ...result.d]) {
      if (value == null) continue;
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
    expect(result.k[4]).not.toBeNull();
  });

  it('computes raw slow %K from the high-low range', () => {
    const result = stochastic(bars, 3, 1, 1);
    // Window ending at index 2: high 15, low 8, close 12 → (12-8)/(15-8)*100
    expect(result.k[2]).toBeCloseTo((4 / 7) * 100, 5);
    expect(result.d[2]).toBeCloseTo((4 / 7) * 100, 5);
  });
});

describe('stochastic rsi', () => {
  it('stays inside 0 to 100 once it has enough history', () => {
    const closes = [1, 2, 3, 2, 4, 5, 3, 4, 6, 5, 7, 8, 6, 7, 9, 8, 10, 9, 11, 12];
    const result = stochasticRsi(closes, 3, 3, 3, 3);
    const printed = result.k.filter((value) => value != null);
    expect(printed.length).toBeGreaterThan(0);
    for (const value of [...result.k, ...result.d]) {
      if (value == null) continue;
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
  });
});
