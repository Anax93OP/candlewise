import type { Bar } from '../types';

export type VolumeKind = 'exchange' | 'tick' | 'none';

export interface SeriesMeta {
  sourceName: string;
  label: string;
  detail: string;
  volumeKind: VolumeKind;
  ohlc: boolean;
  /** Mark price and funding, when the same venue published them. */
  aux?: string;
  /** Visible title such as "XAU/USDT perpetual on Bitget (tracks gold)". */
  headline?: string;
}

export type LiveEvent =
  | { type: 'bar'; bar: Bar }
  | { type: 'status'; label: string };

export interface LoadedSeries {
  bars: Bar[];
  meta: SeriesMeta;
  start: (onEvent: (event: LiveEvent) => void, signal: AbortSignal) => void;
}

export class FeedUnavailable extends Error {
  readonly unavailable = true;
}

export function idleStart(): void {
  /* No live subscription. */
}
