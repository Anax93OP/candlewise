import { describe, expect, it } from 'vitest';
import { atr, ema, rsi, sma, stdev } from './math';
import { indicatorDef } from './defs';
import type { Bar } from '../types';

const closes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('moving averages', () => {
  it('computes SMA(3)', () => {
    const values = sma(closes, 3);
    expect(values[2]).toBeCloseTo(2);
    expect(values[3]).toBeCloseTo(3);
    expect(values[9]).toBeCloseTo(9);
  });

  it('seeds EMA(3) with the first SMA and then applies k = 0.5', () => {
    const values = ema(closes, 3);
    expect(values[2]).toBeCloseTo(2);
    expect(values[3]).toBeCloseTo(3);
    expect(values[4]).toBeCloseTo(4);
    expect(values[9]).toBeCloseTo(9);
  });
});

describe('rsi', () => {
  it('matches the Wilder values used by the original oscillator', () => {
    const values = rsi([1, 2, 3, 2, 4], 3);
    expect(values[3]).toBeCloseTo(66.6666667, 5);
    expect(values[4]).toBeCloseTo(83.3333333, 5);
  });
});

describe('bollinger', () => {
  it('uses a population standard deviation', () => {
    const dev = stdev([1, 2, 3], 3);
    expect(dev[2]).toBeCloseTo(Math.sqrt(2 / 3), 6);
    const result = indicatorDef('bb')!.compute(barsFrom([1, 2, 3]), { length: 3, mult: 2 }, {});
    const upper = result.series.find((series) => series.key === 'upper')!.points.at(-1)!.value;
    expect(upper).toBeCloseTo(2 + 2 * Math.sqrt(2 / 3), 6);
  });
});

describe('atr and pivots', () => {
  it('wilder-smooths true range', () => {
    const values = atr([
      bar(0, 10, 8, 9),
      bar(60, 11, 9, 10),
      bar(120, 12, 7, 8),
    ], 2);
    expect(values[1]).toBeCloseTo((2 + 2) / 2, 6);
  });

  it('uses the standard floor pivot', () => {
    const result = indicatorDef('pivots')!.compute([
      bar(0, 10, 4, 8),
      bar(86400, 11, 5, 9),
    ], { mode: 0 }, {});
    const pivot = result.levels?.find((level) => level.title === 'P')?.price;
    expect(pivot).toBeCloseTo((10 + 4 + 8) / 3, 6);
    const r1 = result.levels?.find((level) => level.title === 'R1')?.price;
    expect(r1).toBeCloseTo(2 * ((10 + 4 + 8) / 3) - 4, 6);
  });
});

describe('nested averages and oscillators', () => {
  it('seeds DEMA on the first EMA, not on leading zeros', () => {
    const result = indicatorDef('dema')!.compute(barsFrom(closes), { length: 3 }, {});
    expect(result.series[0].points.at(-1)!.value).toBeCloseTo(10, 6);
  });

  it('seeds the MACD signal on the MACD line', () => {
    const result = indicatorDef('macd')!.compute(barsFrom(closes), { fast: 3, slow: 5, signal: 3 }, {});
    const macd = result.series.find((series) => series.key === 'macd')!.points;
    const signal = result.series.find((series) => series.key === 'signal')!.points;
    expect(macd.find((point) => point.time === 4 * 60)!.value).toBeCloseTo(1, 6);
    expect(signal.find((point) => point.time === 6 * 60)!.value).toBeCloseTo(1, 6);
    expect(signal.some((point) => point.time < 6 * 60)).toBe(false);
  });

  it('plots DPO as a displaced close minus the current SMA', () => {
    const result = indicatorDef('dpo')!.compute(barsFrom(closes), { length: 4 }, {});
    const points = result.series[0].points;
    expect(points.find((point) => point.time === 3 * 60)!.value).toBeCloseTo(1 - 2.5, 6);
    expect(points.at(-1)!.value).toBeCloseTo(7 - 8.5, 6);
  });

  it('lets Aroon reach 0 when the extreme is a full period back', () => {
    const result = indicatorDef('aroon')!.compute([
      bar(0, 5, 4, 4.5),
      bar(60, 3, 1, 2),
      bar(120, 4, 2, 3),
    ], { length: 2 }, {});
    const up = result.series.find((series) => series.key === 'up')!.points.at(-1)!.value;
    const down = result.series.find((series) => series.key === 'down')!.points.at(-1)!.value;
    expect(up).toBeCloseTo(0, 6);
    expect(down).toBeCloseTo(50, 6);
  });
});

describe('registry', () => {
  it('ships the requested studies', () => {
    const ids = [
      'sma', 'ema', 'wma', 'hma', 'dema', 'tema', 'vwma', 'smma', 'bb', 'keltner', 'donchian', 'envelopes',
      'vwap', 'avwap', 'ichimoku', 'psar', 'supertrend', 'pivots', 'zigzag', 'linreg', 'macd', 'rsi', 'stoch',
      'stochrsi', 'cci', 'willr', 'roc', 'mom', 'atr', 'adx', 'aroon', 'obv', 'mfi', 'cmf', 'ad', 'chaikin',
      'trix', 'uo', 'ao', 'elderray', 'hv', 'bbpct', 'bbw', 'volma', 'eom', 'fi', 'chop', 'dpo', 'kst', 'tsi',
      'coppock', 'vortex', 'mass', 'fisher',
    ];
    for (const id of ids) expect(indicatorDef(id), id).toBeTruthy();
  });
});

function barsFrom(values: number[]): Bar[] {
  return values.map((close, index) => bar(index * 60, close + 1, close - 1, close));
}

function bar(time: number, high: number, low: number, close: number): Bar {
  return { time, open: close, high, low, close, volume: 1 };
}
