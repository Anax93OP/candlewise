import { describe, expect, it } from 'vitest';
import { clipRay, fibPrice, hitDrawing, logicalToTime, shiftAnchors, snapToBar, timeToLogical, type Plotter } from './geometry';
import type { Drawing } from './types';

const times = [0, 3600, 7200, 10800];

describe('coordinate mapping', () => {
  it('interpolates between bars and extrapolates outside them', () => {
    expect(timeToLogical(times, 3600)).toBeCloseTo(1);
    expect(timeToLogical(times, 5400)).toBeCloseTo(1.5);
    expect(logicalToTime(times, 1.5)).toBeCloseTo(5400);
    expect(timeToLogical(times, -3600)).toBeCloseTo(-1);
    expect(logicalToTime(times, -1)).toBeCloseTo(-3600);
    expect(timeToLogical(times, 14400)).toBeCloseTo(4);
    expect(logicalToTime(times, 4)).toBeCloseTo(14400);
  });

  it('places the same timestamp on a coarser bar scale', () => {
    const daily = [0, 86400];
    expect(timeToLogical(daily, 3600)).toBeCloseTo(3600 / 86400);
    expect(logicalToTime(daily, timeToLogical(daily, 3600))).toBeCloseTo(3600);
  });

  it('moves every anchor by the same logical and price delta', () => {
    const moved = shiftAnchors(
      [{ time: 0, price: 10 }, { time: 3600, price: 12 }],
      times,
      { time: 0, price: 10 },
      { time: 3600, price: 14 },
    );
    expect(moved[0]).toEqual({ time: 3600, price: 14 });
    expect(moved[1]).toEqual({ time: 7200, price: 16 });
  });
});

describe('snap and fibonacci', () => {
  it('snaps to the nearest bar time and OHLC', () => {
    const snapped = snapToBar([
      { time: 0, open: 10, high: 12, low: 8, close: 11 },
      { time: 100, open: 20, high: 21, low: 19, close: 20 },
    ], 10, 11.6);
    expect(snapped).toEqual({ time: 0, price: 12 });
  });

  it('uses the standard retracement ratios', () => {
    expect(fibPrice(100, 80, 0)).toBe(100);
    expect(fibPrice(100, 80, 0.5)).toBe(90);
    expect(fibPrice(100, 80, 0.618)).toBeCloseTo(87.64);
    expect(fibPrice(100, 80, 1)).toBe(80);
  });
});

describe('hit testing', () => {
  const plot: Plotter = {
    xy: (anchor) => ({ x: anchor.time, y: anchor.price }),
    xAt: (time) => time,
    yAt: (price) => price,
  };
  const pane = { width: 100, height: 50 };

  it('hits a trend segment and prefers a selected handle', () => {
    const trend = drawing('trend', [{ time: 0, price: 0 }, { time: 10, price: 0 }]);
    expect(hitDrawing(trend, plot, 5, 2, pane, 3, false)).toBe('body');
    expect(hitDrawing(trend, plot, 5, 8, pane, 3, false)).toBeNull();
    expect(hitDrawing(trend, plot, 0, 0, pane, 3, true)).toBe('a');
  });

  it('hits a horizontal line, a vertical line, and a ray past its second point', () => {
    expect(hitDrawing(drawing('hline', [{ time: 4, price: 10 }]), plot, 80, 12, pane, 3, false)).toBe('body');
    expect(hitDrawing(drawing('vline', [{ time: 20, price: 10 }]), plot, 21, 40, pane, 3, false)).toBe('body');
    const ray = drawing('ray', [{ time: 0, price: 10 }, { time: 10, price: 10 }]);
    expect(hitDrawing(ray, plot, 50, 11, pane, 3, false)).toBe('body');
    expect(hitDrawing(ray, plot, -10, 10, pane, 3, false)).toBeNull();
  });

  it('hits the inside of a rectangle and its corner handle', () => {
    const rect = drawing('rect', [{ time: 0, price: 0 }, { time: 20, price: 10 }]);
    expect(hitDrawing(rect, plot, 10, 5, pane, 3, false)).toBe('body');
    expect(hitDrawing(rect, plot, 0, 0, pane, 3, true)).toBe('a');
  });

  it('clips a ray to the pane edge', () => {
    expect(clipRay(0, 10, 10, 10, pane)).toEqual({ x: 100, y: 10 });
  });
});

function drawing(tool: Drawing['tool'], anchors: Drawing['anchors']): Drawing {
  return { id: tool, tool, anchors, color: '#e2b340' };
}
