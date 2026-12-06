import type { Bar } from '../types';

export interface IndicatorParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  def: number;
}

export interface IndicatorOutput {
  key: string;
  label: string;
  color: string;
  style?: 'line' | 'histogram' | 'points';
}

export interface PlotPoint {
  time: number;
  value: number;
}

export interface PlotSeries {
  key: string;
  label: string;
  color: string;
  style: 'line' | 'histogram' | 'points';
  points: PlotPoint[];
}

export interface PriceLevel {
  price: number;
  title: string;
}

export interface IndicatorResult {
  series: PlotSeries[];
  guides: number[];
  /** Fixed pane scale, when the oscillator has a natural range. */
  scale?: { min: number; max: number };
  /** Horizontal levels drawn on the price series (pivot points). */
  levels?: PriceLevel[];
}

export interface IndicatorDef {
  id: string;
  name: string;
  kind: 'overlay' | 'pane';
  params: IndicatorParam[];
  outputs: IndicatorOutput[];
  guides?: number[];
  scale?: { min: number; max: number };
  compute: (bars: Bar[], params: Record<string, number>, colors: Record<string, string>) => IndicatorResult;
}

export interface IndicatorInstance {
  id: string;
  defId: string;
  params: Record<string, number>;
  colors: Record<string, string>;
  visible: boolean;
}
