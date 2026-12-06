import { describe, expect, it } from 'vitest';
import { aggregateBars, dropClosedPlaceholder, heikinAshi, overlayDailyWithHourly, type BiquoteBar } from './transforms';
import type { Bar } from './types';

describe('heikin ashi', () => {
  it('uses the standard first-bar seed and previous HA open', () => {
    const bars: Bar[] = [
      { time: 1, open: 10, high: 12, low: 8, close: 11, volume: 3 },
      { time: 2, open: 11, high: 14, low: 10, close: 13, volume: 4 },
    ];
    const ha = heikinAshi(bars);
    expect(ha[0].close).toBeCloseTo(10.25);
    expect(ha[0].open).toBeCloseTo(10.5);
    expect(ha[0].high).toBe(12);
    expect(ha[0].low).toBe(8);
    expect(ha[1].close).toBe(12);
    expect(ha[1].open).toBeCloseTo(10.375);
    expect(ha[1].high).toBe(14);
    expect(ha[1].low).toBe(10);
    expect(ha[1].volume).toBe(4);
  });
});

describe('aggregate and biquote cleanup', () => {
  it('drops a flat placeholder only when the market is closed', () => {
    const bars: BiquoteBar[] = [
      { time: 1, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10, isOpen: false, tickVolume: 10 },
      { time: 2, open: 1.5, high: 1.5, low: 1.5, close: 1.5, volume: 1, isOpen: true, tickVolume: 1 },
    ];
    expect(dropClosedPlaceholder(bars, true)).toHaveLength(1);
    expect(dropClosedPlaceholder(bars, false)).toHaveLength(2);
  });

  it('replaces a daily row with the hourly session for that day', () => {
    const day = Date.UTC(2026, 11, 4) / 1000;
    const daily: Bar[] = [{ time: day, open: 1, high: 1, low: 1, close: 1, volume: 1 }];
    const hourly: Bar[] = [
      { time: day + 3600, open: 10, high: 12, low: 9, close: 11, volume: 2 },
      { time: day + 7200, open: 11, high: 14, low: 10, close: 13, volume: 3 },
    ];
    const merged = overlayDailyWithHourly(daily, hourly);
    expect(merged).toHaveLength(1);
    expect(merged[0].open).toBe(10);
    expect(merged[0].high).toBe(14);
    expect(merged[0].low).toBe(9);
    expect(merged[0].close).toBe(13);
    expect(merged[0].volume).toBe(5);
  });

  it('builds a Monday-based week from daily closes', () => {
    const monday = Date.UTC(2026, 11, 7) / 1000;
    const tuesday = monday + 86400;
    const bars: Bar[] = [
      { time: monday, open: 1, high: 3, low: 1, close: 2, volume: 1 },
      { time: tuesday, open: 2, high: 4, low: 1.5, close: 3, volume: null },
    ];
    const week = aggregateBars(bars, '1W');
    expect(week).toHaveLength(1);
    expect(week[0].time).toBe(monday);
    expect(week[0].open).toBe(1);
    expect(week[0].close).toBe(3);
    expect(week[0].high).toBe(4);
    expect(week[0].low).toBe(1);
    expect(week[0].volume).toBe(1);
  });
});
