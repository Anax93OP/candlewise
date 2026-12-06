import { bucketStart } from './intervals';
import type { Bar, Interval } from './types';

/**
 * Heikin Ashi. The first open is (open + close) / 2 of the real candle.
 * High and low include the real wick so the body stays inside the wick.
 */
export function heikinAshi(bars: Bar[]): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const bar = bars[i];
    const close = (bar.open + bar.high + bar.low + bar.close) / 4;
    const open = i === 0 ? (bar.open + bar.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    out.push({
      time: bar.time,
      open,
      close,
      high: Math.max(bar.high, open, close),
      low: Math.min(bar.low, open, close),
      volume: bar.volume,
    });
  }
  return out;
}

/** Group real bars into a higher timeframe. Volume is summed; it stays null if every bar lacks it. */
export function aggregateBars(bars: Bar[], interval: Interval): Bar[] {
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  const groups = new Map<number, Bar>();
  for (const bar of sorted) {
    const time = bucketStart(bar.time, interval);
    const prev = groups.get(time);
    if (!prev) {
      groups.set(time, { ...bar, time });
      continue;
    }
    prev.high = Math.max(prev.high, bar.high);
    prev.low = Math.min(prev.low, bar.low);
    prev.close = bar.close;
    if (prev.volume == null && bar.volume == null) prev.volume = null;
    else prev.volume = (prev.volume ?? 0) + (bar.volume ?? 0);
  }
  return [...groups.values()].sort((a, b) => a.time - b.time);
}

export interface BiquoteBar extends Bar {
  isOpen: boolean;
  tickVolume: number;
}

/**
 * Drop the feed's empty in-progress bar when the market is closed.
 * That bar is often a single tick with high = low, which is not the session candle.
 */
export function dropClosedPlaceholder(bars: BiquoteBar[], marketClosed: boolean): BiquoteBar[] {
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  if (!marketClosed) return sorted;
  while (sorted.length) {
    const last = sorted[sorted.length - 1];
    const flat = last.high === last.low && last.open === last.close;
    if (last.isOpen && last.tickVolume <= 2 && flat) sorted.pop();
    else break;
  }
  return sorted;
}

/**
 * Daily history from this feed can leave the newest session as an empty placeholder
 * while hourly bars for that same day are real. Hourly days replace the daily row.
 */
export function overlayDailyWithHourly(daily: Bar[], hourly: Bar[]): Bar[] {
  const merged = new Map<number, Bar>();
  for (const bar of daily) {
    const time = bucketStart(bar.time, '1D');
    merged.set(time, { ...bar, time });
  }
  const fromHours = aggregateBars(hourly, '1D');
  for (const bar of fromHours) merged.set(bar.time, bar);
  return [...merged.values()].sort((a, b) => a.time - b.time);
}

export function closesOf(bars: Bar[]): number[] {
  return bars.map((bar) => bar.close);
}
