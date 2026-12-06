import type { Bar } from '../types';

export type VolumeKind = 'exchange' | 'tick' | 'none';

export interface SeriesMeta {
  sourceName: string;
  label: string;
  detail: string;
  volumeKind: VolumeKind;
  ohlc: boolean;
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
