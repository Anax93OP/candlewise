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
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { DrawingController } from '../draw/controller';
import type { DrawState, DrawTool, Drawing } from '../draw/types';
import { formatPrice, formatTick, formatUtc, formatVolume } from '../format';
import { indicatorDef } from '../indicator/defs';
import type { IndicatorInstance, PlotSeries } from '../indicator/types';
import { heikinAshi } from '../transforms';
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
  indicators: IndicatorInstance[];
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
  private plots: DrawnPlot[] = [];
  private indexByTime = new Map<number, number>();
  private legend: HTMLElement;
  private draw: DrawingController;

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
    this.draw = new DrawingController(this.chart, host, () => this.price, () => this.shownBars());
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
    this.paintTip();
    this.paintLegend(this.bars.length - 1);
  }

  destroy(): void {
    this.draw.detach();
    this.chart.remove();
  }

  armDrawings(symbolId: string): void {
    this.draw.arm(symbolId);
  }

  showDrawings(symbolId: string, drawings: Drawing[]): void {
    this.draw.show(symbolId, drawings);
  }

  onDrawings(listener: (state: DrawState) => void): void {
    this.draw.onChange(listener);
  }

  setDrawTool(tool: DrawTool): void {
    this.draw.setTool(tool);
  }

  setDrawMagnet(on: boolean): void {
    this.draw.setMagnet(on);
  }

  setDrawColor(color: string): void {
    this.draw.setColor(color);
  }

  setDrawLabel(label: string): void {
    this.draw.setLabel(label);
  }

  deleteSelectedDrawing(): void {
    this.draw.removeSelected();
  }

  clearDrawings(): void {
    this.draw.clear();
  }

  private rebuild(preserveRange: boolean): void {
    const range = preserveRange ? this.chart.timeScale().getVisibleLogicalRange() : null;
    this.clearSeries();
    if (!this.model || this.bars.length === 0) {
      this.legend.replaceChildren();
      return;
    }
    this.indexByTime = new Map(this.bars.map((bar, index) => [bar.time, index]));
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

    this.mountIndicators(theme);
    if (this.price) this.draw.attach(this.price);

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
    this.refreshPlots(false);
  }

  private mountIndicators(theme: ChartTheme): void {
    this.plots = [];
    if (!this.model || !this.price) return;
    let pane = 1;
    for (const instance of this.model.indicators) {
      if (!instance.visible) continue;
      const def = indicatorDef(instance.defId);
      if (!def) continue;
      const result = def.compute(this.bars, instance.params, instance.colors);
      const paneIndex = def.kind === 'pane' ? pane : 0;
      if (def.kind === 'pane') pane += 1;
      let guided = false;
      for (const series of result.series) {
        const drawn = this.addPlot(series, paneIndex, theme, result.scale);
        this.plots.push(drawn);
        if (!guided && def.kind === 'pane' && result.guides.length && drawn.series.seriesType() === 'Line') {
          addGuides(drawn.series as ISeriesApi<'Line'>, result.guides, theme.guide);
          guided = true;
        }
      }
      if (result.levels?.length) {
        for (const level of result.levels) {
          this.price.createPriceLine({
            price: level.price,
            color: theme.guide,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: level.title,
          });
        }
      }
    }
  }

  private addPlot(plot: PlotSeries, pane: number, theme: ChartTheme, scale?: { min: number; max: number }): DrawnPlot {
    const style = plot.style ?? 'line';
    if (style === 'histogram') {
      const series = this.chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        priceLineVisible: false,
        lastValueVisible: false,
      }, pane);
      series.setData(histogramPoints(plot, theme.down));
      return { label: plot.label, series, color: plot.color, style: 'histogram', replace: false };
    }
    const series = this.chart.addSeries(LineSeries, {
      color: plot.color,
      lineWidth: 2,
      lineVisible: style !== 'points',
      pointMarkersVisible: style === 'points',
      priceLineVisible: false,
      lastValueVisible: pane > 0,
      priceFormat: { type: 'price', precision: pane > 0 ? 2 : 4, minMove: pane > 0 ? 0.01 : 0.0001 },
      autoscaleInfoProvider: scale ? () => ({ priceRange: { minValue: scale.min, maxValue: scale.max } }) : undefined,
    }, pane);
    series.setData(uniquePoints(plot.points));
    if (pane > 0) series.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0.12 } });
    return { label: plot.label, series, color: plot.color, style: 'line', replace: plot.key === 'zz' || plot.key === 'spanA' || plot.key === 'spanB' || plot.key === 'chikou' };
  }

  private refreshPlots(replaceAll: boolean): void {
    if (!this.model) return;
    const down = this.model.theme.down;
    const range = this.chart.timeScale().getVisibleLogicalRange();
    let cursor = 0;
    for (const instance of this.model.indicators) {
      if (!instance.visible) continue;
      const def = indicatorDef(instance.defId);
      if (!def) continue;
      const result = def.compute(this.bars, instance.params, instance.colors);
      for (const series of result.series) {
        const drawn = this.plots[cursor];
        cursor += 1;
        if (!drawn) continue;
        const points = uniquePoints(series.points);
        if (drawn.style === 'histogram') {
          const colored = points.map((point) => ({ ...point, color: point.value >= 0 ? series.color : down }));
          if (replaceAll || drawn.replace || colored.length === 0) drawn.series.setData(colored);
          else drawn.series.update(colored[colored.length - 1]);
          continue;
        }
        if (replaceAll || drawn.replace || points.length === 0) {
          drawn.series.setData(points);
          continue;
        }
        const last = points[points.length - 1];
        if (last) drawn.series.update(last);
      }
    }
    if (range && this.plots.some((plot) => plot.replace)) this.chart.timeScale().setVisibleLogicalRange(range);
  }

  private clearSeries(): void {
    this.draw.detach();
    for (const plot of this.plots) this.chart.removeSeries(plot.series);
    this.plots = [];
    if (this.price) this.chart.removeSeries(this.price);
    if (this.volume) this.chart.removeSeries(this.volume);
    this.price = null;
    this.volume = null;
    const panes = this.chart.panes();
    for (let i = panes.length - 1; i > 0; i -= 1) this.chart.removePane(i);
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
    this.legend.append(row);
  }
}

interface DrawnPlot {
  label: string;
  series: ISeriesApi<'Line'> | ISeriesApi<'Histogram'>;
  color: string;
  style: 'line' | 'histogram';
  replace: boolean;
}

function histogramPoints(plot: PlotSeries, down: string): { time: UTCTimestamp; value: number; color: string }[] {
  return uniquePoints(plot.points).map((point) => ({
    ...point,
    color: point.value >= 0 ? plot.color : down,
  }));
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

function uniquePoints(points: { time: number; value: number }[]): { time: UTCTimestamp; value: number }[] {
  const map = new Map<number, number>();
  for (const point of points) map.set(point.time, point.value);
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([time, value]) => ({ time: stamp(time), value }));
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
