import type { Bar } from './types';

/**
 * Wilder RSI.
 * Seed with a simple average of the first `period` changes, then
 * avg = (prev * (period - 1) + current) / period.
 * Flat series (no gain and no loss) is 50. All gains is 100. All losses is 0.
 */
export function rsi(closes: number[], period: number): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null);
  if (period < 1 || closes.length <= period) return out;

  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const change = closes[i] - closes[i - 1];
    if (change >= 0) gain += change;
    else loss -= change;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = rsiFromAverages(avgGain, avgLoss);

  for (let i = period + 1; i < closes.length; i += 1) {
    const change = closes[i] - closes[i - 1];
    const g = change > 0 ? change : 0;
    const l = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = rsiFromAverages(avgGain, avgLoss);
  }
  return out;
}

function rsiFromAverages(avgGain: number, avgLoss: number): number {
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export interface Oscillator {
  k: (number | null)[];
  d: (number | null)[];
}

/**
 * Slow stochastic (period, %K smoothing, %D smoothing).
 * Raw %K = (close - lowest low) / (highest high - lowest low) * 100.
 * When the range is 0 the previous raw value is kept (or 50 before any print).
 * %K is an SMA of raw %K. %D is an SMA of %K.
 */
export function stochastic(bars: Bar[], period: number, kSmooth: number, dSmooth: number): Oscillator {
  const raw: (number | null)[] = bars.map(() => null);
  let prev = 50;
  for (let i = period - 1; i < bars.length; i += 1) {
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j += 1) {
      high = Math.max(high, bars[j].high);
      low = Math.min(low, bars[j].low);
    }
    const range = high - low;
    if (range === 0) raw[i] = prev;
    else {
      raw[i] = ((bars[i].close - low) / range) * 100;
      prev = raw[i] as number;
    }
  }
  const k = sma(raw, kSmooth);
  const d = sma(k, dSmooth);
  return { k, d };
}

/** Stochastic applied to RSI. Defaults used by the app are (14, 14, 3, 3). */
export function stochasticRsi(
  closes: number[],
  rsiPeriod: number,
  stochPeriod: number,
  kSmooth: number,
  dSmooth: number,
): Oscillator {
  const rsiValues = rsi(closes, rsiPeriod);
  const raw: (number | null)[] = closes.map(() => null);
  let prev = 50;
  for (let i = 0; i < closes.length; i += 1) {
    const start = i - stochPeriod + 1;
    if (start < 0) continue;
    let high = -Infinity;
    let low = Infinity;
    let complete = true;
    for (let j = start; j <= i; j += 1) {
      const value = rsiValues[j];
      if (value == null) {
        complete = false;
        break;
      }
      high = Math.max(high, value);
      low = Math.min(low, value);
    }
    if (!complete || rsiValues[i] == null) continue;
    const range = high - low;
    if (range === 0) raw[i] = prev;
    else {
      raw[i] = ((rsiValues[i] as number) - low) / range * 100;
      prev = raw[i] as number;
    }
  }
  const k = sma(raw, kSmooth);
  const d = sma(k, dSmooth);
  return { k, d };
}

function sma(values: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = values.map(() => null);
  if (period < 1) return out;
  for (let i = 0; i < values.length; i += 1) {
    if (i < period - 1) continue;
    let sum = 0;
    let ok = true;
    for (let j = i - period + 1; j <= i; j += 1) {
      const value = values[j];
      if (value == null) {
        ok = false;
        break;
      }
      sum += value;
    }
    if (ok) out[i] = sum / period;
  }
  return out;
}
