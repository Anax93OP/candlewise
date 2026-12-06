import type { Bar } from '../types';

export type Series = (number | null)[];

export function closes(bars: Bar[]): number[] {
  return bars.map((bar) => bar.close);
}

export function volumes(bars: Bar[]): number[] {
  return bars.map((bar) => bar.volume ?? 0);
}

export function sma(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  if (period < 1) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** EMA seeded with the SMA of the first `period` values. k = 2 / (period + 1). */
export function ema(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder / RMA. Seed SMA, then (prev * (n - 1) + value) / n. */
export function rma(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i += 1) {
    prev = (prev * (period - 1) + values[i]) / period;
    out[i] = prev;
  }
  return out;
}

export function wma(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  if (period < 1) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    for (let j = 0; j < period; j += 1) sum += values[i - period + 1 + j] * (j + 1);
    out[i] = sum / denom;
  }
  return out;
}

export function hma(values: number[], period: number): Series {
  const half = Math.max(1, Math.round(period / 2));
  const root = Math.max(1, Math.round(Math.sqrt(period)));
  const fast = wma(values, half);
  const slow = wma(values, period);
  const raw: number[] = values.map((_, i) => {
    if (fast[i] == null || slow[i] == null) return NaN;
    return 2 * (fast[i] as number) - (slow[i] as number);
  });
  const valid = raw.map((value) => (Number.isFinite(value) ? value : 0));
  const smoothed = wma(valid, root);
  const out: Series = values.map(() => null);
  for (let i = 0; i < values.length; i += 1) {
    if (Number.isFinite(raw[i]) && i >= period + root - 2 && smoothed[i] != null) out[i] = smoothed[i];
  }
  return out;
}

export function dema(values: number[], period: number): Series {
  const e1 = ema(values, period);
  const e2 = emaNullable(e1, period);
  return values.map((_, i) => (e1[i] == null || e2[i] == null ? null : 2 * (e1[i] as number) - (e2[i] as number)));
}

export function tema(values: number[], period: number): Series {
  const e1 = ema(values, period);
  const e2 = emaNullable(e1, period);
  const e3 = emaNullable(e2, period);
  return values.map((_, i) => {
    if (e1[i] == null || e2[i] == null || e3[i] == null) return null;
    return 3 * (e1[i] as number) - 3 * (e2[i] as number) + (e3[i] as number);
  });
}

export function vwma(bars: Bar[], period: number): Series {
  const out: Series = bars.map(() => null);
  if (period < 1) return out;
  for (let i = period - 1; i < bars.length; i += 1) {
    let pv = 0;
    let vol = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const weight = bars[j].volume ?? 0;
      pv += bars[j].close * weight;
      vol += weight;
    }
    if (vol > 0) out[i] = pv / vol;
  }
  return out;
}

/** Population standard deviation (divide by n), matching common charting practice. */
export function stdev(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  const mid = sma(values, period);
  for (let i = period - 1; i < values.length; i += 1) {
    const mean = mid[i];
    if (mean == null) continue;
    let acc = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const d = values[j] - mean;
      acc += d * d;
    }
    out[i] = Math.sqrt(acc / period);
  }
  return out;
}

export function rsi(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  if (period < 1 || values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const change = values[i] - values[i - 1];
    if (change >= 0) gain += change;
    else loss -= change;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = rsiValue(avgGain, avgLoss);
  for (let i = period + 1; i < values.length; i += 1) {
    const change = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + (change > 0 ? change : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (change < 0 ? -change : 0)) / period;
    out[i] = rsiValue(avgGain, avgLoss);
  }
  return out;
}

function rsiValue(avgGain: number, avgLoss: number): number {
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

export function trueRange(bars: Bar[]): number[] {
  return bars.map((bar, i) => {
    if (i === 0) return bar.high - bar.low;
    const prev = bars[i - 1].close;
    return Math.max(bar.high - bar.low, Math.abs(bar.high - prev), Math.abs(bar.low - prev));
  });
}

export function atr(bars: Bar[], period: number): Series {
  return rma(trueRange(bars), period);
}

export function highest(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  for (let i = period - 1; i < values.length; i += 1) {
    let high = -Infinity;
    for (let j = i - period + 1; j <= i; j += 1) high = Math.max(high, values[j]);
    out[i] = high;
  }
  return out;
}

export function lowest(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  for (let i = period - 1; i < values.length; i += 1) {
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j += 1) low = Math.min(low, values[j]);
    out[i] = low;
  }
  return out;
}

export function roc(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  for (let i = period; i < values.length; i += 1) {
    const base = values[i - period];
    if (base !== 0) out[i] = ((values[i] - base) / base) * 100;
  }
  return out;
}

export function momentum(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  for (let i = period; i < values.length; i += 1) out[i] = values[i] - values[i - period];
  return out;
}

export function meanDev(values: number[], period: number): Series {
  const out: Series = values.map(() => null);
  const mid = sma(values, period);
  for (let i = period - 1; i < values.length; i += 1) {
    const mean = mid[i];
    if (mean == null) continue;
    let acc = 0;
    for (let j = i - period + 1; j <= i; j += 1) acc += Math.abs(values[j] - mean);
    out[i] = acc / period;
  }
  return out;
}

export function linregEnd(values: number[], period: number): { value: Series; stdev: Series } {
  const value: Series = values.map(() => null);
  const deviation: Series = values.map(() => null);
  if (period < 2) return { value, stdev: deviation };
  for (let end = period - 1; end < values.length; end += 1) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (let j = 0; j < period; j += 1) {
      const y = values[end - period + 1 + j];
      sumX += j;
      sumY += y;
      sumXY += j * y;
      sumXX += j * j;
    }
    const denom = period * sumXX - sumX * sumX;
    if (denom === 0) continue;
    const slope = (period * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / period;
    const fit = intercept + slope * (period - 1);
    let err = 0;
    for (let j = 0; j < period; j += 1) {
      const d = values[end - period + 1 + j] - (intercept + slope * j);
      err += d * d;
    }
    value[end] = fit;
    deviation[end] = Math.sqrt(err / period);
  }
  return { value, stdev: deviation };
}

/** EMA that skips nulls, so a second smoothing is not seeded on leading zeros. */
export function emaNullable(values: Series, period: number): Series {
  const finite: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    if (value != null && Number.isFinite(value)) {
      finite.push(value);
      index.push(i);
    }
  }
  const seeded = ema(finite, period);
  const out: Series = values.map(() => null);
  for (let i = 0; i < seeded.length; i += 1) {
    if (seeded[i] != null) out[index[i]] = seeded[i];
  }
  return out;
}

/** WMA that stays empty until the whole window is finite. */
export function wmaNullable(values: Series, period: number): Series {
  const out: Series = values.map(() => null);
  if (period < 1) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < period; j += 1) {
      const value = values[i - period + 1 + j];
      if (value == null || !Number.isFinite(value)) {
        ok = false;
        break;
      }
      sum += value * (j + 1);
    }
    if (ok) out[i] = sum / denom;
  }
  return out;
}
