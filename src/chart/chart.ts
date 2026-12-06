import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  createChart,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { formatPrice, formatTick, formatUtc, formatVolume } from '../format';
import { rsi, stochastic, stochasticRsi } from '../indicators';
import { closesOf, heikinAshi } from '../transforms';
import type { Bar, ChartType } from '../types';
import type { VolumeKind } from '../data/types';

export interface ChartTheme {
  background: string;
  text: string;
  grid: string;
  border: string;
  up: string;
  down: string;
  volumeUp: string;
  volumeDown: string;
  rsi: string;
  k: string;
  d: string;
  guide: string;
}

export interface ChartModel {
  bars: Bar[];
  chartType: ChartType;
  ohlc: boolean;
  volumeKind: VolumeKind;
  digits: number;
  indicators: { rsi: boolean; stoch: boolean; stochRsi: boolean };
  theme: ChartTheme;
}

export function themeColors(mode: 'dark' | 'light'): ChartTheme {
  if (mode === 'light') {
    return {
      background: '#ffffff',
      text: '#1c2834',
      grid: '#e6edf3',
      border: '#d5dee8',
      up: '#0b8f5a',
      down: '#d1253d',
      volumeUp: 'rgba(11, 143, 90, 0.45)',
      volumeDown: 'rgba(209, 37, 61, 0.45)',
      rsi: '#7c3aed',
      k: '#9a6b00',
      d: '#0369a1',
      guide: '#8aa0b4',
    };
  }
  return {
    background: '#121920',
    text: '#d5e2ee',
    grid: '#1c2833',
    border: '#2a3a4a',
    up: '#2fce8a',
    down: '#ff5b6e',
    volumeUp: 'rgba(47, 206, 138, 0.45)',
    volumeDown: 'rgba(255, 91, 110, 0.45)',
    rsi: '#c084fc',
    k: '#e2b340',
    d: '#5cc8ff',
    guide: '#607588',
  };
}

type PriceSeries = ISeriesApi<'Candlestick'> | ISeriesApi<'Line'>;

export class ChartView {
  private chart: IChartApi;
  private bars: Bar[] = [];
  private model: ChartModel | null = null;
  private price: PriceSeries | null = null;
  private volume: ISeriesApi<'Histogram'> | null = null;
  private rsiLine: ISeriesApi<'Line'> | null = null;
  private stochK: ISeriesApi<'Line'> | null = null;
  private stochD: ISeriesApi<'Line'> | null = null;
  private stochRsiK: ISeriesApi<'Line'> | null = null;
  private stochRsiD: ISeriesApi<'Line'> | null = null;
  private rsiValues: (number | null)[] = [];
  private stoch = { k: [] as (number | null)[], d: [] as (number | null)[] };
  private stochRsi = { k: [] as (number | null)[], d: [] as (number | null)[] };
  private indexByTime = new Map<number, number>();
  private legend: HTMLElement;

  constructor(host: HTMLElement, legend: HTMLElement, theme: ChartTheme) {
    this.legend = legend;
    this.chart = createChart(host, {
      autoSize: true,
      layout: {
        attributionLogo: false,
        background: { type: ColorType.Solid, color: theme.background },
        textColor: theme.text,
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: 11,
        panes: {
          separatorColor: theme.border,
          separatorHoverColor: theme.guide,
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: theme.grid },
        horzLines: { color: theme.grid },
      },
      rightPriceScale: { borderColor: theme.border },
      timeScale: {
        borderColor: theme.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        tickMarkFormatter: (time: Time, type: TickMarkType) => formatTick(time, type === TickMarkType.Time || type === TickMarkType.TimeWithSeconds),
      },
      localization: { timeFormatter: (time: Time) => formatUtc(time) },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: { vertTouchDrag: false },
    });
    this.chart.subscribeCrosshairMove((param) => {
      if (!this.model) return;
      const time = typeof param.time === 'number' ? param.time : null;
      const index = time == null ? null : this.indexByTime.get(time);
      if (index == null) this.paintLegend(this.bars.length - 1);
      else this.paintLegend(index);
    });
  }

  setModel(model: ChartModel, preserveRange: boolean): void {
    this.model = model;
    this.bars = model.bars.slice();
    this.rebuild(preserveRange);
  }

  applyTheme(theme: ChartTheme): void {
    if (!this.model) return;
    this.model = { ...this.model, theme };
    this.chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: theme.background },
        textColor: theme.text,
        panes: { separatorColor: theme.border, separatorHoverColor: theme.guide },
      },
      grid: { vertLines: { color: theme.grid }, horzLines: { color: theme.grid } },
      rightPriceScale: { borderColor: theme.border },
      timeScale: { borderColor: theme.border },
    });
    this.rebuild(true);
  }

  applyBar(bar: Bar): void {
    if (!this.bars.length || !this.model) return;
    const last = this.bars[this.bars.length - 1];
    if (bar.time < last.time) return;
    if (bar.time === last.time) this.bars[this.bars.length - 1] = bar;
    else this.bars.push(bar);
    this.indexByTime.set(bar.time, this.bars.length - 1);
    this.computeIndicators();
    this.paintTip();
    this.paintLegend(this.bars.length - 1);
  }

  destroy(): void {
    this.chart.remove();
  }

  private rebuild(preserveRange: boolean): void {
    const range = preserveRange ? this.chart.timeScale().getVisibleLogicalRange() : null;
    this.clearSeries();
    if (!this.model || this.bars.length === 0) {
      this.legend.replaceChildren();
      return;
    }
    this.indexByTime = new Map(this.bars.map((bar, index) => [bar.time, index]));
    this.computeIndicators();
    const theme = this.model.theme;
    const shown = this.shownBars();
    const digits = this.model.digits;
    const priceFormat = { type: 'price' as const, precision: digits, minMove: 10 ** -digits };

    if (this.effectiveType() === 'line') {
      this.price = this.chart.addSeries(LineSeries, {
        color: theme.k,
        lineWidth: 2,
        priceFormat,
        priceLineVisible: true,
        lastValueVisible: true,
      }, 0);
      this.price.setData(shown.map((bar) => ({ time: stamp(bar.time), value: bar.close })));
    } else {
      this.price = this.chart.addSeries(CandlestickSeries, {
        upColor: theme.up,
        downColor: theme.down,
        borderUpColor: theme.up,
        borderDownColor: theme.down,
        wickUpColor: theme.up,
        wickDownColor: theme.down,
        priceFormat,
      }, 0);
      this.price.setData(shown.map((bar) => candlePoint(bar, theme)));
    }

    if (this.model.volumeKind !== 'none') {
      this.volume = this.chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        priceLineVisible: false,
        lastValueVisible: false,
      }, 0);
      this.volume.setData(volumePoints(shown, this.effectiveType(), theme));
      this.chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.75, bottom: 0 },
        visible: false,
      });
      this.price.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.28 } });
    } else {
      this.price.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.08 } });
    }

    let pane = 1;
    if (this.model.indicators.rsi) {
      this.rsiLine = this.addOscillator(theme.rsi, pane);
      this.rsiLine.setData(linePoints(this.bars, this.rsiValues));
      addGuides(this.rsiLine, [30, 70], theme.guide);
      pane += 1;
    }
    if (this.model.indicators.stoch) {
      this.stochK = this.addOscillator(theme.k, pane);
      this.stochD = this.chart.addSeries(LineSeries, oscillatorOptions(theme.d), pane);
      this.stochK.setData(linePoints(this.bars, this.stoch.k));
      this.stochD.setData(linePoints(this.bars, this.stoch.d));
      addGuides(this.stochK, [20, 80], theme.guide);
      pane += 1;
    }
    if (this.model.indicators.stochRsi) {
      this.stochRsiK = this.addOscillator(theme.k, pane);
      this.stochRsiD = this.chart.addSeries(LineSeries, oscillatorOptions(theme.d), pane);
      this.stochRsiK.setData(linePoints(this.bars, this.stochRsi.k));
      this.stochRsiD.setData(linePoints(this.bars, this.stochRsi.d));
      addGuides(this.stochRsiK, [20, 80], theme.guide);
    }

    const panes = this.chart.panes();
    panes[0]?.setStretchFactor(3.2);
    for (let i = 1; i < panes.length; i += 1) panes[i].setStretchFactor(1);

    if (range) this.chart.timeScale().setVisibleLogicalRange(range);
    else this.chart.timeScale().fitContent();
    this.paintLegend(this.bars.length - 1);
  }

  private paintTip(): void {
    if (!this.model || !this.price) return;
    const shown = this.shownBars();
    const bar = shown[shown.length - 1];
    if (!bar) return;
    const theme = this.model.theme;
    const time = stamp(bar.time);
    if (this.effectiveType() === 'line') {
      (this.price as ISeriesApi<'Line'>).update({ time, value: bar.close });
    } else {
      (this.price as ISeriesApi<'Candlestick'>).update(candlePoint(bar, theme));
    }
    if (this.volume && bar.volume != null) {
      const prev = shown.length > 1 ? shown[shown.length - 2] : null;
      const up = this.effectiveType() === 'line' ? (prev ? bar.close >= prev.close : true) : bar.close >= bar.open;
      this.volume.update({ time, value: bar.volume, color: up ? theme.volumeUp : theme.volumeDown });
    }
    const index = this.bars.length - 1;
    this.updateOscillator(this.rsiLine, this.rsiValues, index, time);
    this.updateOscillator(this.stochK, this.stoch.k, index, time);
    this.updateOscillator(this.stochD, this.stoch.d, index, time);
    this.updateOscillator(this.stochRsiK, this.stochRsi.k, index, time);
    this.updateOscillator(this.stochRsiD, this.stochRsi.d, index, time);
  }

  private updateOscillator(
    series: ISeriesApi<'Line'> | null,
    values: (number | null)[],
    index: number,
    time: UTCTimestamp,
  ): void {
    const value = values[index];
    if (!series || value == null) return;
    series.update({ time, value });
  }

  private addOscillator(color: string, pane: number): ISeriesApi<'Line'> {
    const series = this.chart.addSeries(LineSeries, oscillatorOptions(color), pane);
    series.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0.12 } });
    return series;
  }

  private clearSeries(): void {
    for (const series of [
      this.price,
      this.volume,
      this.rsiLine,
      this.stochK,
      this.stochD,
      this.stochRsiK,
      this.stochRsiD,
    ]) {
      if (series) this.chart.removeSeries(series);
    }
    this.price = null;
    this.volume = null;
    this.rsiLine = null;
    this.stochK = null;
    this.stochD = null;
    this.stochRsiK = null;
    this.stochRsiD = null;
    const panes = this.chart.panes();
    for (let i = panes.length - 1; i > 0; i -= 1) this.chart.removePane(i);
  }

  private computeIndicators(): void {
    const closes = closesOf(this.bars);
    this.rsiValues = this.model?.indicators.rsi ? rsi(closes, 14) : [];
    this.stoch = this.model?.indicators.stoch ? stochastic(this.bars, 14, 3, 3) : { k: [], d: [] };
    this.stochRsi = this.model?.indicators.stochRsi ? stochasticRsi(closes, 14, 14, 3, 3) : { k: [], d: [] };
  }

  private shownBars(): Bar[] {
    if (this.effectiveType() === 'heikin') return heikinAshi(this.bars);
    return this.bars;
  }

  private effectiveType(): ChartType {
    if (!this.model?.ohlc) return 'line';
    return this.model.chartType;
  }

  private paintLegend(index: number): void {
    const shown = this.shownBars();
    const bar = shown[index];
    this.legend.replaceChildren();
    if (!bar || !this.model) return;
    const digits = this.model.digits;
    const row = document.createElement('div');
    row.className = 'legend-row';
    if (this.effectiveType() === 'line') {
      row.append(piece('Close', formatPrice(bar.close, digits)));
    } else {
      row.append(
        piece('O', formatPrice(bar.open, digits)),
        piece('H', formatPrice(bar.high, digits)),
        piece('L', formatPrice(bar.low, digits)),
        piece('C', formatPrice(bar.close, digits)),
      );
    }
    if (bar.volume != null && this.model.volumeKind !== 'none') {
      row.append(piece(this.model.volumeKind === 'tick' ? 'Tick vol' : 'Vol', formatVolume(bar.volume)));
    } else if (this.model.volumeKind === 'none') {
      row.append(piece('Vol', 'not provided'));
    }
    const osc = document.createElement('div');
    osc.className = 'legend-row';
    const rsiValue = this.rsiValues[index];
    if (rsiValue != null && this.model.indicators.rsi) osc.append(piece('RSI', rsiValue.toFixed(1)));
    if (this.model.indicators.stoch) {
      const k = this.stoch.k[index];
      const d = this.stoch.d[index];
      if (k != null) osc.append(piece('%K', k.toFixed(1)));
      if (d != null) osc.append(piece('%D', d.toFixed(1)));
    }
    if (this.model.indicators.stochRsi) {
      const k = this.stochRsi.k[index];
      const d = this.stochRsi.d[index];
      if (k != null) osc.append(piece('StochRSI %K', k.toFixed(1)));
      if (d != null) osc.append(piece('StochRSI %D', d.toFixed(1)));
    }
    this.legend.append(row);
    if (osc.childNodes.length) this.legend.append(osc);
  }
}

function piece(label: string, value: string): HTMLElement {
  const span = document.createElement('span');
  const name = document.createElement('span');
  name.className = 'legend-label';
  name.textContent = label;
  const number = document.createElement('span');
  number.className = 'num';
  number.textContent = value;
  span.append(name, number);
  return span;
}

function stamp(time: number): UTCTimestamp {
  return time as UTCTimestamp;
}

function candlePoint(bar: Bar, theme: ChartTheme): CandlestickData {
  const up = bar.close >= bar.open;
  const color = up ? theme.up : theme.down;
  return {
    time: stamp(bar.time),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    color,
    borderColor: color,
    wickColor: color,
  };
}

function volumePoints(bars: Bar[], type: ChartType, theme: ChartTheme): HistogramData[] {
  const points: HistogramData[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const bar = bars[i];
    if (bar.volume == null) continue;
    const prev = i > 0 ? bars[i - 1] : null;
    const up = type === 'line' ? (prev ? bar.close >= prev.close : true) : bar.close >= bar.open;
    points.push({
      time: stamp(bar.time),
      value: bar.volume,
      color: up ? theme.volumeUp : theme.volumeDown,
    });
  }
  return points;
}

function linePoints(bars: Bar[], values: (number | null)[]): LineData[] {
  const points: LineData[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const value = values[i];
    if (value == null) continue;
    points.push({ time: stamp(bars[i].time), value });
  }
  return points;
}

function oscillatorOptions(color: string) {
  return {
    color,
    lineWidth: 2 as const,
    priceLineVisible: false,
    lastValueVisible: true,
    autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
    priceFormat: { type: 'price' as const, precision: 1, minMove: 0.1 },
  };
}

function addGuides(series: ISeriesApi<'Line'>, prices: number[], color: string): void {
  for (const price of prices) {
    series.createPriceLine({
      price,
      color,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });
  }
}
