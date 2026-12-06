import {
  atr,
  closes,
  dema,
  ema,
  emaNullable,
  highest,
  hma,
  linregEnd,
  lowest,
  meanDev,
  momentum,
  rma,
  roc,
  rsi,
  sma,
  stdev,
  tema,
  trueRange,
  vwma,
  wma,
  wmaNullable,
  type Series,
} from './math';
import type { Bar } from '../types';
import type { IndicatorDef, IndicatorInstance, IndicatorResult, PlotPoint, PlotSeries } from './types';

const p = (key: string, label: string, def: number, min: number, max: number, step = 1) => ({ key, label, def, min, max, step });
const o = (key: string, label: string, color: string, style?: PlotSeries['style']) => ({ key, label, color, style });

function num(params: Record<string, number>, key: string, fallback: number): number {
  const value = params[key];
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function aligned(bars: Bar[], values: Series): PlotPoint[] {
  const points: PlotPoint[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const value = values[i];
    if (value != null && Number.isFinite(value)) points.push({ time: bars[i].time, value });
  }
  return points;
}

function pack(
  bars: Bar[],
  outputs: { key: string; label: string; color: string; style?: PlotSeries['style'] }[],
  colors: Record<string, string>,
  values: Record<string, Series>,
  extra?: Partial<IndicatorResult>,
): IndicatorResult {
  return {
    series: outputs.map((output) => ({
      key: output.key,
      label: output.label,
      color: colors[output.key] || output.color,
      style: output.style ?? 'line',
      points: aligned(bars, values[output.key] ?? []),
    })),
    guides: extra?.guides ?? [],
    scale: extra?.scale,
    levels: extra?.levels,
  };
}

function medianStep(bars: Bar[]): number {
  if (bars.length < 2) return 60;
  const deltas: number[] = [];
  for (let i = 1; i < Math.min(bars.length, 30); i += 1) deltas.push(bars[i].time - bars[i - 1].time);
  deltas.sort((a, b) => a - b);
  return deltas[Math.floor(deltas.length / 2)] || 60;
}

function dayOf(time: number): number {
  return Math.floor(time / 86400);
}

export const INDICATORS: IndicatorDef[] = [
  overlay('sma', 'SMA', [p('length', 'Length', 20, 1, 400)], [o('ma', 'SMA', '#5cc8ff')], (bars, params, colors) => {
    const length = num(params, 'length', 20);
    return pack(bars, defOutputs('sma'), colors, { ma: sma(closes(bars), length) });
  }),
  overlay('ema', 'EMA', [p('length', 'Length', 20, 1, 400)], [o('ma', 'EMA', '#e2b340')], (bars, params, colors) => pack(bars, defOutputs('ema'), colors, { ma: ema(closes(bars), num(params, 'length', 20)) })),
  overlay('wma', 'WMA', [p('length', 'Length', 20, 1, 400)], [o('ma', 'WMA', '#7dd3a8')], (bars, params, colors) => pack(bars, defOutputs('wma'), colors, { ma: wma(closes(bars), num(params, 'length', 20)) })),
  overlay('hma', 'HMA', [p('length', 'Length', 20, 2, 400)], [o('ma', 'HMA', '#f0a202')], (bars, params, colors) => pack(bars, defOutputs('hma'), colors, { ma: hma(closes(bars), num(params, 'length', 20)) })),
  overlay('dema', 'DEMA', [p('length', 'Length', 20, 1, 400)], [o('ma', 'DEMA', '#c084fc')], (bars, params, colors) => pack(bars, defOutputs('dema'), colors, { ma: dema(closes(bars), num(params, 'length', 20)) })),
  overlay('tema', 'TEMA', [p('length', 'Length', 20, 1, 400)], [o('ma', 'TEMA', '#fb7185')], (bars, params, colors) => pack(bars, defOutputs('tema'), colors, { ma: tema(closes(bars), num(params, 'length', 20)) })),
  overlay('vwma', 'VWMA', [p('length', 'Length', 20, 1, 400)], [o('ma', 'VWMA', '#38bdf8')], (bars, params, colors) => pack(bars, defOutputs('vwma'), colors, { ma: vwma(bars, num(params, 'length', 20)) })),
  overlay('smma', 'SMMA / RMA', [p('length', 'Length', 20, 1, 400)], [o('ma', 'RMA', '#a3e635')], (bars, params, colors) => pack(bars, defOutputs('smma'), colors, { ma: rma(closes(bars), num(params, 'length', 20)) })),
  overlay('bb', 'Bollinger Bands', [p('length', 'Length', 20, 2, 400), p('mult', 'Stdev', 2, 0.1, 6, 0.1)], [o('mid', 'Basis', '#94a3b8'), o('upper', 'Upper', '#38bdf8'), o('lower', 'Lower', '#38bdf8')], (bars, params, colors) => {
    const length = num(params, 'length', 20);
    const mult = params.mult > 0 ? params.mult : 2;
    const src = closes(bars);
    const mid = sma(src, length);
    const dev = stdev(src, length);
    const upper = src.map((_, i) => (mid[i] == null || dev[i] == null ? null : (mid[i] as number) + mult * (dev[i] as number)));
    const lower = src.map((_, i) => (mid[i] == null || dev[i] == null ? null : (mid[i] as number) - mult * (dev[i] as number)));
    return pack(bars, defOutputs('bb'), colors, { mid, upper, lower });
  }),
  overlay('keltner', 'Keltner Channels', [p('length', 'EMA', 20, 1, 400), p('atr', 'ATR', 10, 1, 200), p('mult', 'Mult', 2, 0.1, 6, 0.1)], [o('mid', 'Mid', '#94a3b8'), o('upper', 'Upper', '#f59e0b'), o('lower', 'Lower', '#f59e0b')], (bars, params, colors) => {
    const mid = ema(closes(bars), num(params, 'length', 20));
    const range = atr(bars, num(params, 'atr', 10));
    const mult = params.mult > 0 ? params.mult : 2;
    const upper = bars.map((_, i) => (mid[i] == null || range[i] == null ? null : (mid[i] as number) + mult * (range[i] as number)));
    const lower = bars.map((_, i) => (mid[i] == null || range[i] == null ? null : (mid[i] as number) - mult * (range[i] as number)));
    return pack(bars, defOutputs('keltner'), colors, { mid, upper, lower });
  }),
  overlay('donchian', 'Donchian Channels', [p('length', 'Length', 20, 1, 400)], [o('mid', 'Mid', '#94a3b8'), o('upper', 'Upper', '#22d3ee'), o('lower', 'Lower', '#22d3ee')], (bars, params, colors) => {
    const length = num(params, 'length', 20);
    const upper = highest(bars.map((bar) => bar.high), length);
    const lower = lowest(bars.map((bar) => bar.low), length);
    const mid = bars.map((_, i) => (upper[i] == null || lower[i] == null ? null : ((upper[i] as number) + (lower[i] as number)) / 2));
    return pack(bars, defOutputs('donchian'), colors, { mid, upper, lower });
  }),
  overlay('envelopes', 'Envelopes', [p('length', 'Length', 20, 1, 400), p('pct', 'Percent', 2.5, 0.1, 20, 0.1)], [o('mid', 'Mid', '#94a3b8'), o('upper', 'Upper', '#a78bfa'), o('lower', 'Lower', '#a78bfa')], (bars, params, colors) => {
    const mid = sma(closes(bars), num(params, 'length', 20));
    const pct = (params.pct > 0 ? params.pct : 2.5) / 100;
    const upper = mid.map((value) => (value == null ? null : value * (1 + pct)));
    const lower = mid.map((value) => (value == null ? null : value * (1 - pct)));
    return pack(bars, defOutputs('envelopes'), colors, { mid, upper, lower });
  }),
  overlay('vwap', 'VWAP', [p('mult', 'Band stdev', 1, 0, 5, 0.1)], [o('vwap', 'VWAP', '#f8fafc'), o('upper', 'Upper', '#64748b'), o('lower', 'Lower', '#64748b')], (bars, params, colors) => {
    const mult = Number.isFinite(params.mult) ? params.mult : 1;
    const vwap = sessionVwap(bars);
    const bands = vwapBands(bars, vwap, mult);
    return pack(bars, defOutputs('vwap'), colors, { vwap, upper: bands.upper, lower: bands.lower });
  }),
  overlay('avwap', 'Anchored VWAP', [p('anchor', 'Anchor bar', 0, 0, 5000)], [o('vwap', 'AVWAP', '#fde68a'), o('upper', 'Upper', '#a16207'), o('lower', 'Lower', '#a16207')], (bars, params, colors) => {
    const anchor = Math.max(0, Math.min(bars.length - 1, Math.floor(params.anchor || 0)));
    const vwap = anchoredVwap(bars, anchor);
    const bands = vwapBands(bars, vwap, 1, anchor);
    return pack(bars, defOutputs('avwap'), colors, { vwap, upper: bands.upper, lower: bands.lower });
  }),
  overlay('ichimoku', 'Ichimoku Cloud', [p('tenkan', 'Tenkan', 9, 1, 100), p('kijun', 'Kijun', 26, 1, 200), p('senkou', 'Senkou', 52, 1, 400)], [o('tenkan', 'Tenkan', '#38bdf8'), o('kijun', 'Kijun', '#f43f5e'), o('spanA', 'Span A', '#4ade80'), o('spanB', 'Span B', '#fb7185'), o('chikou', 'Chikou', '#a78bfa')], (bars, params, colors) => ichimoku(bars, params, colors)),
  overlay('psar', 'Parabolic SAR', [p('step', 'Step', 0.02, 0.001, 0.2, 0.001), p('max', 'Max', 0.2, 0.01, 1, 0.01)], [o('sar', 'SAR', '#f97316', 'points')], (bars, params, colors) => pack(bars, defOutputs('psar'), colors, { sar: psar(bars, params.step > 0 ? params.step : 0.02, params.max > 0 ? params.max : 0.2) })),
  overlay('supertrend', 'Supertrend', [p('length', 'ATR', 10, 1, 100), p('mult', 'Mult', 3, 0.1, 10, 0.1)], [o('st', 'Supertrend', '#34d399')], (bars, params, colors) => pack(bars, defOutputs('supertrend'), colors, { st: supertrend(bars, num(params, 'length', 10), params.mult > 0 ? params.mult : 3) })),
  overlay('pivots', 'Pivot Points', [p('mode', 'Mode 0/1/2', 0, 0, 2)], [o('p', 'P', '#e2e8f0')], (bars, params) => ({ series: [], guides: [], levels: pivotLevels(bars, Math.round(params.mode || 0)) })),
  overlay('zigzag', 'ZigZag', [p('dev', 'Deviation %', 5, 0.2, 30, 0.1)], [o('zz', 'ZigZag', '#f8fafc')], (bars, params, colors) => ({
    series: [{ key: 'zz', label: 'ZigZag', color: colors.zz || '#f8fafc', style: 'line', points: zigzag(bars, params.dev > 0 ? params.dev : 5) }],
    guides: [],
  })),
  overlay('linreg', 'Linear Regression', [p('length', 'Length', 50, 5, 400), p('mult', 'Channel', 2, 0, 5, 0.1)], [o('mid', 'Reg', '#e2e8f0'), o('upper', 'Upper', '#64748b'), o('lower', 'Lower', '#64748b')], (bars, params, colors) => {
    const length = num(params, 'length', 50);
    const mult = Number.isFinite(params.mult) ? params.mult : 2;
    const fit = linregEnd(closes(bars), length);
    const upper = fit.value.map((value, i) => (value == null || fit.stdev[i] == null ? null : value + mult * (fit.stdev[i] as number)));
    const lower = fit.value.map((value, i) => (value == null || fit.stdev[i] == null ? null : value - mult * (fit.stdev[i] as number)));
    return pack(bars, defOutputs('linreg'), colors, { mid: fit.value, upper, lower });
  }),
  pane('macd', 'MACD', [p('fast', 'Fast', 12, 1, 100), p('slow', 'Slow', 26, 2, 200), p('signal', 'Signal', 9, 1, 100)], [o('macd', 'MACD', '#38bdf8'), o('signal', 'Signal', '#f59e0b'), o('hist', 'Hist', '#94a3b8', 'histogram')], (bars, params, colors) => {
    const src = closes(bars);
    const fast = ema(src, num(params, 'fast', 12));
    const slow = ema(src, num(params, 'slow', 26));
    const macd = src.map((_, i) => (fast[i] == null || slow[i] == null ? null : (fast[i] as number) - (slow[i] as number)));
    const signal = emaNullable(macd, num(params, 'signal', 9));
    const hist = macd.map((value, i) => (value == null || signal[i] == null ? null : value - (signal[i] as number)));
    return pack(bars, defOutputs('macd'), colors, { macd, signal, hist });
  }),
  pane('rsi', 'RSI', [p('length', 'Length', 14, 2, 100)], [o('rsi', 'RSI', '#c084fc')], (bars, params, colors) => pack(bars, defOutputs('rsi'), colors, { rsi: rsi(closes(bars), num(params, 'length', 14)) }, { guides: [30, 70], scale: { min: 0, max: 100 } })),
  pane('stoch', 'Stochastic', [p('length', '%K', 14, 1, 100), p('k', 'Smooth K', 3, 1, 20), p('d', 'Smooth D', 3, 1, 20)], [o('k', '%K', '#e2b340'), o('d', '%D', '#5cc8ff')], (bars, params, colors) => {
    const raw = stochasticRaw(bars, num(params, 'length', 14));
    const k = smaNullable(raw, num(params, 'k', 3));
    const d = smaNullable(k, num(params, 'd', 3));
    return pack(bars, defOutputs('stoch'), colors, { k, d }, { guides: [20, 80], scale: { min: 0, max: 100 } });
  }),
  pane('stochrsi', 'Stochastic RSI', [p('rsi', 'RSI', 14, 2, 100), p('stoch', 'Stoch', 14, 2, 100), p('k', 'Smooth K', 3, 1, 20), p('d', 'Smooth D', 3, 1, 20)], [o('k', '%K', '#e2b340'), o('d', '%D', '#5cc8ff')], (bars, params, colors) => {
    const raw = stochOf(rsi(closes(bars), num(params, 'rsi', 14)), num(params, 'stoch', 14));
    const k = smaNullable(raw, num(params, 'k', 3));
    const d = smaNullable(k, num(params, 'd', 3));
    return pack(bars, defOutputs('stochrsi'), colors, { k, d }, { guides: [20, 80], scale: { min: 0, max: 100 } });
  }),
  pane('cci', 'CCI', [p('length', 'Length', 20, 2, 200)], [o('cci', 'CCI', '#67e8f9')], (bars, params, colors) => pack(bars, defOutputs('cci'), colors, { cci: cci(bars, num(params, 'length', 20)) }, { guides: [100, -100] })),
  pane('willr', 'Williams %R', [p('length', 'Length', 14, 1, 100)], [o('wr', '%R', '#f472b6')], (bars, params, colors) => pack(bars, defOutputs('willr'), colors, { wr: williams(bars, num(params, 'length', 14)) }, { guides: [-20, -80], scale: { min: -100, max: 0 } })),
  pane('roc', 'ROC', [p('length', 'Length', 9, 1, 200)], [o('roc', 'ROC', '#86efac')], (bars, params, colors) => pack(bars, defOutputs('roc'), colors, { roc: roc(closes(bars), num(params, 'length', 9)) }, { guides: [0] })),
  pane('mom', 'Momentum', [p('length', 'Length', 10, 1, 200)], [o('mom', 'Mom', '#fde68a')], (bars, params, colors) => pack(bars, defOutputs('mom'), colors, { mom: momentum(closes(bars), num(params, 'length', 10)) }, { guides: [0] })),
  pane('atr', 'ATR', [p('length', 'Length', 14, 1, 100)], [o('atr', 'ATR', '#fb923c')], (bars, params, colors) => pack(bars, defOutputs('atr'), colors, { atr: atr(bars, num(params, 'length', 14)) })),
  pane('adx', 'ADX / DMI', [p('length', 'Length', 14, 2, 100)], [o('adx', 'ADX', '#f8fafc'), o('plus', '+DI', '#4ade80'), o('minus', '-DI', '#f87171')], (bars, params, colors) => pack(bars, defOutputs('adx'), colors, dmi(bars, num(params, 'length', 14)), { guides: [20, 40], scale: { min: 0, max: 100 } })),
  pane('aroon', 'Aroon', [p('length', 'Length', 25, 2, 200)], [o('up', 'Up', '#4ade80'), o('down', 'Down', '#f87171')], (bars, params, colors) => pack(bars, defOutputs('aroon'), colors, aroon(bars, num(params, 'length', 25)), { guides: [70, 30], scale: { min: 0, max: 100 } })),
  pane('obv', 'OBV', [], [o('obv', 'OBV', '#93c5fd')], (bars, _params, colors) => pack(bars, defOutputs('obv'), colors, { obv: obv(bars) })),
  pane('mfi', 'MFI', [p('length', 'Length', 14, 2, 100)], [o('mfi', 'MFI', '#c4b5fd')], (bars, params, colors) => pack(bars, defOutputs('mfi'), colors, { mfi: mfi(bars, num(params, 'length', 14)) }, { guides: [20, 80], scale: { min: 0, max: 100 } })),
  pane('cmf', 'CMF', [p('length', 'Length', 20, 2, 100)], [o('cmf', 'CMF', '#67e8f9')], (bars, params, colors) => pack(bars, defOutputs('cmf'), colors, { cmf: cmf(bars, num(params, 'length', 20)) }, { guides: [0] })),
  pane('ad', 'Accumulation/Distribution', [], [o('ad', 'A/D', '#86efac')], (bars, _params, colors) => pack(bars, defOutputs('ad'), colors, { ad: adLine(bars) })),
  pane('chaikin', 'Chaikin Oscillator', [p('fast', 'Fast', 3, 1, 40), p('slow', 'Slow', 10, 2, 80)], [o('osc', 'Chaikin', '#f9a8d4')], (bars, params, colors) => {
    const line = adLine(bars);
    const fast = emaNullable(line, num(params, 'fast', 3));
    const slow = emaNullable(line, num(params, 'slow', 10));
    const osc = line.map((_, i) => (line[i] == null || fast[i] == null || slow[i] == null ? null : (fast[i] as number) - (slow[i] as number)));
    return pack(bars, defOutputs('chaikin'), colors, { osc }, { guides: [0] });
  }),
  pane('trix', 'TRIX', [p('length', 'Length', 15, 2, 100)], [o('trix', 'TRIX', '#fdba74')], (bars, params, colors) => pack(bars, defOutputs('trix'), colors, { trix: trix(closes(bars), num(params, 'length', 15)) }, { guides: [0] })),
  pane('uo', 'Ultimate Oscillator', [p('a', 'Fast', 7, 1, 50), p('b', 'Mid', 14, 2, 80), p('c', 'Slow', 28, 3, 120)], [o('uo', 'UO', '#a5b4fc')], (bars, params, colors) => pack(bars, defOutputs('uo'), colors, { uo: ultimate(bars, num(params, 'a', 7), num(params, 'b', 14), num(params, 'c', 28)) }, { guides: [30, 70], scale: { min: 0, max: 100 } })),
  pane('ao', 'Awesome Oscillator', [p('fast', 'Fast', 5, 1, 40), p('slow', 'Slow', 34, 2, 100)], [o('ao', 'AO', '#86efac', 'histogram')], (bars, params, colors) => pack(bars, defOutputs('ao'), colors, { ao: awesome(bars, num(params, 'fast', 5), num(params, 'slow', 34)) }, { guides: [0] })),
  pane('elderray', 'Elder Ray', [p('length', 'EMA', 13, 1, 100)], [o('bull', 'Bull', '#4ade80'), o('bear', 'Bear', '#f87171')], (bars, params, colors) => {
    const basis = ema(closes(bars), num(params, 'length', 13));
    const bull = bars.map((bar, i) => (basis[i] == null ? null : bar.high - (basis[i] as number)));
    const bear = bars.map((bar, i) => (basis[i] == null ? null : bar.low - (basis[i] as number)));
    return pack(bars, defOutputs('elderray'), colors, { bull, bear }, { guides: [0] });
  }),
  pane('hv', 'Historical Volatility', [p('length', 'Length', 10, 2, 200), p('annual', 'Annual bars', 252, 1, 365)], [o('hv', 'HV %', '#fcd34d')], (bars, params, colors) => pack(bars, defOutputs('hv'), colors, { hv: historicalVol(closes(bars), num(params, 'length', 10), num(params, 'annual', 252)) })),
  pane('bbpct', 'Bollinger %B', [p('length', 'Length', 20, 2, 200), p('mult', 'Stdev', 2, 0.1, 6, 0.1)], [o('pctb', '%B', '#7dd3fc')], (bars, params, colors) => pack(bars, defOutputs('bbpct'), colors, { pctb: percentB(closes(bars), num(params, 'length', 20), params.mult > 0 ? params.mult : 2) }, { guides: [0, 1] })),
  pane('bbw', 'Bollinger Bandwidth', [p('length', 'Length', 20, 2, 200), p('mult', 'Stdev', 2, 0.1, 6, 0.1)], [o('width', 'Width', '#67e8f9')], (bars, params, colors) => pack(bars, defOutputs('bbw'), colors, { width: bandwidth(closes(bars), num(params, 'length', 20), params.mult > 0 ? params.mult : 2) })),
  pane('volma', 'Volume MA', [p('length', 'Length', 20, 1, 200)], [o('ma', 'Vol MA', '#94a3b8')], (bars, params, colors) => pack(bars, defOutputs('volma'), colors, { ma: sma(bars.map((bar) => bar.volume ?? 0), num(params, 'length', 20)) })),
  pane('eom', 'Ease of Movement', [p('length', 'Length', 14, 1, 100)], [o('eom', 'EOM', '#d8b4fe')], (bars, params, colors) => pack(bars, defOutputs('eom'), colors, { eom: smaNullable(easeOfMovement(bars), num(params, 'length', 14)) }, { guides: [0] })),
  pane('fi', 'Force Index', [p('length', 'EMA', 13, 1, 100)], [o('fi', 'FI', '#f9a8d4', 'histogram')], (bars, params, colors) => pack(bars, defOutputs('fi'), colors, { fi: forceIndex(bars, num(params, 'length', 13)) }, { guides: [0] })),
  pane('chop', 'Choppiness Index', [p('length', 'Length', 14, 2, 100)], [o('chop', 'CHOP', '#fde68a')], (bars, params, colors) => pack(bars, defOutputs('chop'), colors, { chop: choppiness(bars, num(params, 'length', 14)) }, { guides: [38.2, 61.8], scale: { min: 0, max: 100 } })),
  pane('dpo', 'DPO', [p('length', 'Length', 20, 2, 200)], [o('dpo', 'DPO', '#a5b4fc')], (bars, params, colors) => pack(bars, defOutputs('dpo'), colors, { dpo: dpo(closes(bars), num(params, 'length', 20)) }, { guides: [0] })),
  pane('kst', 'KST', [p('r1', 'ROC1', 10, 2, 80), p('r2', 'ROC2', 15, 2, 100), p('r3', 'ROC3', 20, 2, 120), p('r4', 'ROC4', 30, 2, 160), p('s1', 'SMA1', 10, 1, 40), p('s4', 'SMA4', 15, 1, 40), p('sig', 'Signal', 9, 1, 40)], [o('kst', 'KST', '#38bdf8'), o('signal', 'Signal', '#f59e0b')], (bars, params, colors) => pack(bars, defOutputs('kst'), colors, kst(closes(bars), params), { guides: [0] })),
  pane('tsi', 'TSI', [p('long', 'Long', 25, 2, 100), p('short', 'Short', 13, 2, 50), p('signal', 'Signal', 7, 1, 30)], [o('tsi', 'TSI', '#67e8f9'), o('signal', 'Signal', '#f59e0b')], (bars, params, colors) => pack(bars, defOutputs('tsi'), colors, tsi(closes(bars), num(params, 'long', 25), num(params, 'short', 13), num(params, 'signal', 7)), { guides: [0] })),
  pane('coppock', 'Coppock', [p('wma', 'WMA', 10, 1, 40), p('long', 'Long ROC', 14, 2, 80), p('short', 'Short ROC', 11, 2, 80)], [o('coppock', 'Coppock', '#fcd34d')], (bars, params, colors) => pack(bars, defOutputs('coppock'), colors, { coppock: coppock(closes(bars), num(params, 'wma', 10), num(params, 'long', 14), num(params, 'short', 11)) }, { guides: [0] })),
  pane('vortex', 'Vortex', [p('length', 'Length', 14, 2, 100)], [o('plus', '+VI', '#4ade80'), o('minus', '-VI', '#f87171')], (bars, params, colors) => pack(bars, defOutputs('vortex'), colors, vortex(bars, num(params, 'length', 14)), { guides: [1] })),
  pane('mass', 'Mass Index', [p('ema', 'EMA', 9, 2, 40), p('sum', 'Sum', 25, 2, 80)], [o('mass', 'Mass', '#f9a8d4')], (bars, params, colors) => pack(bars, defOutputs('mass'), colors, { mass: massIndex(bars, num(params, 'ema', 9), num(params, 'sum', 25)) }, { guides: [27] })),
  pane('fisher', 'Fisher Transform', [p('length', 'Length', 9, 2, 80)], [o('fisher', 'Fisher', '#67e8f9'), o('signal', 'Trigger', '#f59e0b')], (bars, params, colors) => pack(bars, defOutputs('fisher'), colors, fisher(bars, num(params, 'length', 9)), { guides: [0] })),
];

const byId = new Map(INDICATORS.map((def) => [def.id, def]));

export function indicatorDef(id: string): IndicatorDef | undefined {
  return byId.get(id);
}

export function makeInstance(defId: string): IndicatorInstance | null {
  const def = byId.get(defId);
  if (!def) return null;
  const params: Record<string, number> = {};
  const colors: Record<string, string> = {};
  for (const param of def.params) params[param.key] = param.def;
  for (const output of def.outputs) colors[output.key] = output.color;
  return {
    id: `${defId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    defId,
    params,
    colors,
    visible: true,
  };
}

export function indicatorTitle(instance: IndicatorInstance): string {
  const def = byId.get(instance.defId);
  if (!def) return instance.defId;
  const bits = def.params.map((param) => formatParam(instance.params[param.key] ?? param.def));
  return bits.length ? `${def.name} ${bits.join(' ')}` : def.name;
}

export function isInstance(value: unknown): value is IndicatorInstance {
  if (!value || typeof value !== 'object') return false;
  const row = value as IndicatorInstance;
  return typeof row.id === 'string' && typeof row.defId === 'string' && byId.has(row.defId) && row.params != null && row.colors != null;
}

function formatParam(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 1000) / 1000);
}

function defOutputs(id: string) {
  return byId.get(id)?.outputs ?? INDICATORS.find((def) => def.id === id)?.outputs ?? [];
}

function overlay(id: string, name: string, params: IndicatorDef['params'], outputs: IndicatorDef['outputs'], compute: IndicatorDef['compute']): IndicatorDef {
  return { id, name, kind: 'overlay', params, outputs, compute };
}

function pane(id: string, name: string, params: IndicatorDef['params'], outputs: IndicatorDef['outputs'], compute: IndicatorDef['compute']): IndicatorDef {
  return { id, name, kind: 'pane', params, outputs, compute };
}

function smaNullable(values: Series, period: number): Series {
  const out: Series = values.map(() => null);
  if (period < 1) return out;
  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    let ok = true;
    for (let j = i - period + 1; j <= i; j += 1) {
      if (values[j] == null) {
        ok = false;
        break;
      }
      sum += values[j] as number;
    }
    if (ok) out[i] = sum / period;
  }
  return out;
}

function stochasticRaw(bars: Bar[], period: number): Series {
  const out: Series = bars.map(() => null);
  let prev = 50;
  for (let i = period - 1; i < bars.length; i += 1) {
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j += 1) {
      high = Math.max(high, bars[j].high);
      low = Math.min(low, bars[j].low);
    }
    const range = high - low;
    if (range === 0) out[i] = prev;
    else {
      out[i] = ((bars[i].close - low) / range) * 100;
      prev = out[i] as number;
    }
  }
  return out;
}

function stochOf(values: Series, period: number): Series {
  const out: Series = values.map(() => null);
  let prev = 50;
  for (let i = period - 1; i < values.length; i += 1) {
    let high = -Infinity;
    let low = Infinity;
    let ok = true;
    for (let j = i - period + 1; j <= i; j += 1) {
      if (values[j] == null) {
        ok = false;
        break;
      }
      high = Math.max(high, values[j] as number);
      low = Math.min(low, values[j] as number);
    }
    if (!ok) continue;
    const range = high - low;
    if (range === 0) out[i] = prev;
    else {
      out[i] = (((values[i] as number) - low) / range) * 100;
      prev = out[i] as number;
    }
  }
  return out;
}

function sessionVwap(bars: Bar[]): Series {
  const out: Series = bars.map(() => null);
  let day = -1;
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const next = dayOf(bars[i].time);
    if (next !== day) {
      day = next;
      pv = 0;
      vol = 0;
    }
    const weight = bars[i].volume && bars[i].volume! > 0 ? bars[i].volume! : 1;
    const typical = (bars[i].high + bars[i].low + bars[i].close) / 3;
    pv += typical * weight;
    vol += weight;
    out[i] = pv / vol;
  }
  return out;
}

function anchoredVwap(bars: Bar[], anchor: number): Series {
  const out: Series = bars.map(() => null);
  let pv = 0;
  let vol = 0;
  for (let i = anchor; i < bars.length; i += 1) {
    const weight = bars[i].volume && bars[i].volume! > 0 ? bars[i].volume! : 1;
    const typical = (bars[i].high + bars[i].low + bars[i].close) / 3;
    pv += typical * weight;
    vol += weight;
    out[i] = pv / vol;
  }
  return out;
}

function vwapBands(bars: Bar[], vwap: Series, mult: number, start = 0): { upper: Series; lower: Series } {
  const upper: Series = bars.map(() => null);
  const lower: Series = bars.map(() => null);
  if (mult <= 0) return { upper, lower };
  let day = -1;
  let count = 0;
  let sum = 0;
  let sumSq = 0;
  for (let i = start; i < bars.length; i += 1) {
    const next = dayOf(bars[i].time);
    if (start === 0 && next !== day) {
      day = next;
      count = 0;
      sum = 0;
      sumSq = 0;
    }
    const typical = (bars[i].high + bars[i].low + bars[i].close) / 3;
    count += 1;
    sum += typical;
    sumSq += typical * typical;
    if (vwap[i] == null || count < 2) continue;
    const variance = Math.max(0, sumSq / count - (sum / count) ** 2);
    const dev = Math.sqrt(variance) * mult;
    upper[i] = (vwap[i] as number) + dev;
    lower[i] = (vwap[i] as number) - dev;
  }
  return { upper, lower };
}

function ichimoku(bars: Bar[], params: Record<string, number>, colors: Record<string, string>): IndicatorResult {
  const tenkanN = num(params, 'tenkan', 9);
  const kijunN = num(params, 'kijun', 26);
  const senkouN = num(params, 'senkou', 52);
  const highs = bars.map((bar) => bar.high);
  const lows = bars.map((bar) => bar.low);
  const mid = (high: Series, low: Series) => bars.map((_, i) => (high[i] == null || low[i] == null ? null : ((high[i] as number) + (low[i] as number)) / 2));
  const tenkan = mid(highest(highs, tenkanN), lowest(lows, tenkanN));
  const kijun = mid(highest(highs, kijunN), lowest(lows, kijunN));
  const spanBraw = mid(highest(highs, senkouN), lowest(lows, senkouN));
  const spanAraw = bars.map((_, i) => (tenkan[i] == null || kijun[i] == null ? null : ((tenkan[i] as number) + (kijun[i] as number)) / 2));
  const shift = kijunN;
  const step = medianStep(bars);
  const future = (values: Series) => {
    const points: PlotPoint[] = [];
    for (let i = 0; i < values.length; i += 1) {
      if (values[i] == null) continue;
      const at = i + shift;
      const time = at < bars.length ? bars[at].time : bars[bars.length - 1].time + (at - (bars.length - 1)) * step;
      points.push({ time, value: values[i] as number });
    }
    return points;
  };
  const chikou: PlotPoint[] = [];
  for (let i = shift; i < bars.length; i += 1) chikou.push({ time: bars[i - shift].time, value: bars[i].close });
  const outputs = defOutputs('ichimoku');
  return {
    series: [
      { key: 'tenkan', label: 'Tenkan', color: colors.tenkan || outputs[0].color, style: 'line', points: aligned(bars, tenkan) },
      { key: 'kijun', label: 'Kijun', color: colors.kijun || outputs[1].color, style: 'line', points: aligned(bars, kijun) },
      { key: 'spanA', label: 'Span A', color: colors.spanA || outputs[2].color, style: 'line', points: future(spanAraw) },
      { key: 'spanB', label: 'Span B', color: colors.spanB || outputs[3].color, style: 'line', points: future(spanBraw) },
      { key: 'chikou', label: 'Chikou', color: colors.chikou || outputs[4].color, style: 'line', points: chikou },
    ],
    guides: [],
  };
}

function psar(bars: Bar[], step: number, maxAf: number): Series {
  const out: Series = bars.map(() => null);
  if (bars.length < 3) return out;
  let up = bars[1].close >= bars[0].close;
  let sar = up ? Math.min(bars[0].low, bars[1].low) : Math.max(bars[0].high, bars[1].high);
  let ep = up ? Math.max(bars[0].high, bars[1].high) : Math.min(bars[0].low, bars[1].low);
  let af = step;
  out[1] = sar;
  for (let i = 2; i < bars.length; i += 1) {
    sar += af * (ep - sar);
    if (up) {
      sar = Math.min(sar, bars[i - 1].low, bars[i - 2].low);
      if (bars[i].low < sar) {
        up = false;
        sar = ep;
        ep = bars[i].low;
        af = step;
      } else if (bars[i].high > ep) {
        ep = bars[i].high;
        af = Math.min(maxAf, af + step);
      }
    } else {
      sar = Math.max(sar, bars[i - 1].high, bars[i - 2].high);
      if (bars[i].high > sar) {
        up = true;
        sar = ep;
        ep = bars[i].high;
        af = step;
      } else if (bars[i].low < ep) {
        ep = bars[i].low;
        af = Math.min(maxAf, af + step);
      }
    }
    out[i] = sar;
  }
  return out;
}

function supertrend(bars: Bar[], period: number, mult: number): Series {
  const range = atr(bars, period);
  const out: Series = bars.map(() => null);
  let upper = 0;
  let lower = 0;
  let upTrend = true;
  for (let i = 0; i < bars.length; i += 1) {
    if (range[i] == null) continue;
    const mid = (bars[i].high + bars[i].low) / 2;
    let nextUpper = mid + mult * (range[i] as number);
    let nextLower = mid - mult * (range[i] as number);
    if (i > 0 && out[i - 1] != null) {
      if (!(nextUpper < upper || bars[i - 1].close > upper)) nextUpper = upper;
      if (!(nextLower > lower || bars[i - 1].close < lower)) nextLower = lower;
      if (upTrend && bars[i].close < nextLower) upTrend = false;
      else if (!upTrend && bars[i].close > nextUpper) upTrend = true;
    }
    upper = nextUpper;
    lower = nextLower;
    out[i] = upTrend ? lower : upper;
  }
  return out;
}

function pivotLevels(bars: Bar[], mode: number): { price: number; title: string }[] {
  const prev = previousPeriod(bars);
  if (!prev) return [];
  const { h, l, c } = prev;
  const range = h - l;
  const pivot = (h + l + c) / 3;
  if (mode === 1) {
    return [
      { title: 'P', price: pivot },
      { title: 'R1', price: pivot + 0.382 * range },
      { title: 'R2', price: pivot + 0.618 * range },
      { title: 'R3', price: pivot + range },
      { title: 'S1', price: pivot - 0.382 * range },
      { title: 'S2', price: pivot - 0.618 * range },
      { title: 'S3', price: pivot - range },
    ];
  }
  if (mode === 2) {
    return [
      { title: 'R1', price: c + range * 1.1 / 12 },
      { title: 'R2', price: c + range * 1.1 / 6 },
      { title: 'R3', price: c + range * 1.1 / 4 },
      { title: 'R4', price: c + range * 1.1 / 2 },
      { title: 'S1', price: c - range * 1.1 / 12 },
      { title: 'S2', price: c - range * 1.1 / 6 },
      { title: 'S3', price: c - range * 1.1 / 4 },
      { title: 'S4', price: c - range * 1.1 / 2 },
    ];
  }
  return [
    { title: 'P', price: pivot },
    { title: 'R1', price: 2 * pivot - l },
    { title: 'R2', price: pivot + range },
    { title: 'R3', price: h + 2 * (pivot - l) },
    { title: 'S1', price: 2 * pivot - h },
    { title: 'S2', price: pivot - range },
    { title: 'S3', price: l - 2 * (h - pivot) },
  ];
}

function previousPeriod(bars: Bar[]): { h: number; l: number; c: number } | null {
  if (bars.length < 2) return null;
  const last = dayOf(bars[bars.length - 1].time);
  let target = -1;
  for (let i = bars.length - 1; i >= 0; i -= 1) {
    const day = dayOf(bars[i].time);
    if (day < last) {
      target = day;
      break;
    }
  }
  if (target < 0) {
    const bar = bars[bars.length - 2];
    return { h: bar.high, l: bar.low, c: bar.close };
  }
  let h = -Infinity;
  let l = Infinity;
  let c = 0;
  for (const bar of bars) {
    if (dayOf(bar.time) !== target) continue;
    h = Math.max(h, bar.high);
    l = Math.min(l, bar.low);
    c = bar.close;
  }
  return { h, l, c };
}

function zigzag(bars: Bar[], deviation: number): PlotPoint[] {
  if (!bars.length) return [];
  const dev = deviation / 100;
  const points: PlotPoint[] = [{ time: bars[0].time, value: bars[0].close }];
  let trend = 0;
  let extreme = bars[0].close;
  let extremeTime = bars[0].time;
  for (let i = 1; i < bars.length; i += 1) {
    if (trend >= 0 && bars[i].high >= extreme) {
      extreme = bars[i].high;
      extremeTime = bars[i].time;
    }
    if (trend <= 0 && bars[i].low <= extreme) {
      extreme = bars[i].low;
      extremeTime = bars[i].time;
    }
    if (trend >= 0 && bars[i].low <= extreme * (1 - dev) && extreme > 0) {
      pushPivot(points, extremeTime, extreme);
      trend = -1;
      extreme = bars[i].low;
      extremeTime = bars[i].time;
    } else if (trend <= 0 && bars[i].high >= extreme * (1 + dev)) {
      pushPivot(points, extremeTime, extreme);
      trend = 1;
      extreme = bars[i].high;
      extremeTime = bars[i].time;
    }
  }
  pushPivot(points, extremeTime, extreme);
  return points;
}

function pushPivot(points: PlotPoint[], time: number, value: number): void {
  const last = points[points.length - 1];
  if (last && last.time === time) last.value = value;
  else if (!last || time > last.time) points.push({ time, value });
}

function cci(bars: Bar[], period: number): Series {
  const tp = bars.map((bar) => (bar.high + bar.low + bar.close) / 3);
  const mid = sma(tp, period);
  const dev = meanDev(tp, period);
  return tp.map((_, i) => (mid[i] == null || dev[i] == null || dev[i] === 0 ? null : (tp[i] - (mid[i] as number)) / (0.015 * (dev[i] as number))));
}

function williams(bars: Bar[], period: number): Series {
  const out: Series = bars.map(() => null);
  for (let i = period - 1; i < bars.length; i += 1) {
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j += 1) {
      high = Math.max(high, bars[j].high);
      low = Math.min(low, bars[j].low);
    }
    const range = high - low;
    out[i] = range === 0 ? 0 : ((high - bars[i].close) / range) * -100;
  }
  return out;
}

function dmi(bars: Bar[], period: number): Record<string, Series> {
  const tr = trueRange(bars);
  const plus: number[] = bars.map(() => 0);
  const minus: number[] = bars.map(() => 0);
  for (let i = 1; i < bars.length; i += 1) {
    const up = bars[i].high - bars[i - 1].high;
    const down = bars[i - 1].low - bars[i].low;
    plus[i] = up > down && up > 0 ? up : 0;
    minus[i] = down > up && down > 0 ? down : 0;
  }
  const smTr = rma(tr, period);
  const smPlus = rma(plus, period);
  const smMinus = rma(minus, period);
  const plusDi = bars.map((_, i) => (smTr[i] == null || smTr[i] === 0 || smPlus[i] == null ? null : 100 * (smPlus[i] as number) / (smTr[i] as number)));
  const minusDi = bars.map((_, i) => (smTr[i] == null || smTr[i] === 0 || smMinus[i] == null ? null : 100 * (smMinus[i] as number) / (smTr[i] as number)));
  const dx = bars.map((_, i) => {
    if (plusDi[i] == null || minusDi[i] == null) return 0;
    const sum = (plusDi[i] as number) + (minusDi[i] as number);
    if (sum === 0) return 0;
    return 100 * Math.abs((plusDi[i] as number) - (minusDi[i] as number)) / sum;
  });
  const adx = rma(dx, period).map((value, i) => (plusDi[i] == null ? null : value));
  return { adx, plus: plusDi, minus: minusDi };
}

function aroon(bars: Bar[], period: number): Record<string, Series> {
  const up: Series = bars.map(() => null);
  const down: Series = bars.map(() => null);
  for (let i = period; i < bars.length; i += 1) {
    let highAt = 0;
    let lowAt = 0;
    for (let j = 0; j <= period; j += 1) {
      if (bars[i - period + j].high >= bars[i - period + highAt].high) highAt = j;
      if (bars[i - period + j].low <= bars[i - period + lowAt].low) lowAt = j;
    }
    up[i] = (highAt / period) * 100;
    down[i] = (lowAt / period) * 100;
  }
  return { up, down };
}

function moneyFlowMultiplier(bar: Bar): number {
  const range = bar.high - bar.low;
  if (range === 0) return 0;
  return ((bar.close - bar.low) - (bar.high - bar.close)) / range;
}

function obv(bars: Bar[]): Series {
  const out: Series = bars.map(() => null);
  let total = 0;
  out[0] = 0;
  for (let i = 1; i < bars.length; i += 1) {
    const vol = bars[i].volume ?? 0;
    if (bars[i].close > bars[i - 1].close) total += vol;
    else if (bars[i].close < bars[i - 1].close) total -= vol;
    out[i] = total;
  }
  return out;
}

function mfi(bars: Bar[], period: number): Series {
  const out: Series = bars.map(() => null);
  const flow = bars.map((bar) => ((bar.high + bar.low + bar.close) / 3) * (bar.volume ?? 0));
  for (let i = period; i < bars.length; i += 1) {
    let pos = 0;
    let neg = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const typical = (bars[j].high + bars[j].low + bars[j].close) / 3;
      const prev = (bars[j - 1].high + bars[j - 1].low + bars[j - 1].close) / 3;
      if (typical > prev) pos += flow[j];
      else if (typical < prev) neg += flow[j];
    }
    out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
  }
  return out;
}

function cmf(bars: Bar[], period: number): Series {
  const out: Series = bars.map(() => null);
  for (let i = period - 1; i < bars.length; i += 1) {
    let mfv = 0;
    let vol = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const weight = bars[j].volume ?? 0;
      mfv += moneyFlowMultiplier(bars[j]) * weight;
      vol += weight;
    }
    if (vol > 0) out[i] = mfv / vol;
  }
  return out;
}

function adLine(bars: Bar[]): Series {
  const out: Series = bars.map(() => null);
  let total = 0;
  for (let i = 0; i < bars.length; i += 1) {
    total += moneyFlowMultiplier(bars[i]) * (bars[i].volume ?? 0);
    out[i] = total;
  }
  return out;
}

function trix(values: number[], period: number): Series {
  const e1 = ema(values, period);
  const e2 = emaNullable(e1, period);
  const e3 = emaNullable(e2, period);
  const out: Series = values.map(() => null);
  for (let i = 1; i < values.length; i += 1) {
    if (e3[i] == null || e3[i - 1] == null || e3[i - 1] === 0) continue;
    out[i] = (((e3[i] as number) - (e3[i - 1] as number)) / (e3[i - 1] as number)) * 100;
  }
  return out;
}

function ultimate(bars: Bar[], a: number, b: number, c: number): Series {
  const bp: number[] = [];
  const tr: number[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const prev = i === 0 ? bars[0].close : bars[i - 1].close;
    bp.push(bars[i].close - Math.min(bars[i].low, prev));
    tr.push(Math.max(bars[i].high, prev) - Math.min(bars[i].low, prev));
  }
  const out: Series = bars.map(() => null);
  const avg = (len: number, i: number) => {
    let buy = 0;
    let range = 0;
    for (let j = i - len + 1; j <= i; j += 1) {
      buy += bp[j];
      range += tr[j];
    }
    return range === 0 ? 0 : buy / range;
  };
  for (let i = c - 1; i < bars.length; i += 1) {
    out[i] = 100 * (4 * avg(a, i) + 2 * avg(b, i) + avg(c, i)) / 7;
  }
  return out;
}

function awesome(bars: Bar[], fast: number, slow: number): Series {
  const median = bars.map((bar) => (bar.high + bar.low) / 2);
  const a = sma(median, fast);
  const b = sma(median, slow);
  return median.map((_, i) => (a[i] == null || b[i] == null ? null : (a[i] as number) - (b[i] as number)));
}

function historicalVol(values: number[], period: number, annual: number): Series {
  const logs: number[] = values.map(() => 0);
  for (let i = 1; i < values.length; i += 1) {
    logs[i] = values[i - 1] > 0 && values[i] > 0 ? Math.log(values[i] / values[i - 1]) : 0;
  }
  const dev = stdev(logs, period);
  return dev.map((value, i) => (i < period || value == null ? null : value * Math.sqrt(annual) * 100));
}

function percentB(values: number[], period: number, mult: number): Series {
  const mid = sma(values, period);
  const dev = stdev(values, period);
  return values.map((value, i) => {
    if (mid[i] == null || dev[i] == null || dev[i] === 0) return null;
    const upper = (mid[i] as number) + mult * (dev[i] as number);
    const lower = (mid[i] as number) - mult * (dev[i] as number);
    return (value - lower) / (upper - lower);
  });
}

function bandwidth(values: number[], period: number, mult: number): Series {
  const mid = sma(values, period);
  const dev = stdev(values, period);
  return values.map((_, i) => (mid[i] == null || mid[i] === 0 || dev[i] == null ? null : (2 * mult * (dev[i] as number)) / (mid[i] as number)));
}

function easeOfMovement(bars: Bar[]): Series {
  const out: Series = bars.map(() => null);
  for (let i = 1; i < bars.length; i += 1) {
    const mid = (bars[i].high + bars[i].low) / 2;
    const prev = (bars[i - 1].high + bars[i - 1].low) / 2;
    const range = bars[i].high - bars[i].low;
    const vol = bars[i].volume ?? 0;
    if (range === 0 || vol === 0) {
      out[i] = 0;
      continue;
    }
    const box = (vol / 1e4) / range;
    out[i] = box === 0 ? 0 : (mid - prev) / box;
  }
  return out;
}

function forceIndex(bars: Bar[], period: number): Series {
  const raw = bars.map((bar, i) => (i === 0 ? 0 : (bar.close - bars[i - 1].close) * (bar.volume ?? 0)));
  return ema(raw, period);
}

function choppiness(bars: Bar[], period: number): Series {
  const tr = trueRange(bars);
  const out: Series = bars.map(() => null);
  for (let i = period - 1; i < bars.length; i += 1) {
    let sum = 0;
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j += 1) {
      sum += tr[j];
      high = Math.max(high, bars[j].high);
      low = Math.min(low, bars[j].low);
    }
    const range = high - low;
    if (range === 0) continue;
    out[i] = 100 * Math.log10(sum / range) / Math.log10(period);
  }
  return out;
}

function dpo(values: number[], period: number): Series {
  const shift = Math.floor(period / 2) + 1;
  const mid = sma(values, period);
  const out: Series = values.map(() => null);
  for (let i = shift; i < values.length; i += 1) {
    if (mid[i] != null) out[i] = values[i - shift] - (mid[i] as number);
  }
  return out;
}

function kst(values: number[], params: Record<string, number>): Record<string, Series> {
  const r1 = num(params, 'r1', 10);
  const r2 = num(params, 'r2', 15);
  const r3 = num(params, 'r3', 20);
  const r4 = num(params, 'r4', 30);
  const s1 = num(params, 's1', 10);
  const s4 = num(params, 's4', 15);
  const sigN = num(params, 'sig', 9);
  const a = smaNullable(roc(values, r1), s1);
  const b = smaNullable(roc(values, r2), s1);
  const c = smaNullable(roc(values, r3), s1);
  const d = smaNullable(roc(values, r4), s4);
  const line = values.map((_, i) => (a[i] == null || b[i] == null || c[i] == null || d[i] == null
    ? null
    : (a[i] as number) + 2 * (b[i] as number) + 3 * (c[i] as number) + 4 * (d[i] as number)));
  return { kst: line, signal: smaNullable(line, sigN) };
}

function tsi(values: number[], long: number, short: number, signalLen: number): Record<string, Series> {
  const change: Series = values.map((value, i) => (i === 0 ? null : value - values[i - 1]));
  const abs = change.map((value) => (value == null ? null : Math.abs(value)));
  const smooth = emaNullable(emaNullable(change, long), short);
  const smoothAbs = emaNullable(emaNullable(abs, long), short);
  const line = values.map((_, i) => (smooth[i] == null || smoothAbs[i] == null || smoothAbs[i] === 0 ? null : 100 * (smooth[i] as number) / (smoothAbs[i] as number)));
  return { tsi: line, signal: emaNullable(line, signalLen) };
}

function coppock(values: number[], wmaLength: number, long: number, short: number): Series {
  const longRoc = roc(values, long);
  const shortRoc = roc(values, short);
  const sum = values.map((_, i) => (longRoc[i] == null || shortRoc[i] == null ? null : (longRoc[i] as number) + (shortRoc[i] as number)));
  return wmaNullable(sum, wmaLength);
}

function vortex(bars: Bar[], period: number): Record<string, Series> {
  const plus: Series = bars.map(() => null);
  const minus: Series = bars.map(() => null);
  const tr = trueRange(bars);
  for (let i = period; i < bars.length; i += 1) {
    let vmPlus = 0;
    let vmMinus = 0;
    let trSum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      vmPlus += Math.abs(bars[j].high - bars[j - 1].low);
      vmMinus += Math.abs(bars[j].low - bars[j - 1].high);
      trSum += tr[j];
    }
    if (trSum === 0) continue;
    plus[i] = vmPlus / trSum;
    minus[i] = vmMinus / trSum;
  }
  return { plus, minus };
}

function massIndex(bars: Bar[], emaLength: number, sumLength: number): Series {
  const range = bars.map((bar) => bar.high - bar.low);
  const e1 = ema(range, emaLength);
  const e2 = emaNullable(e1, emaLength);
  const ratio = range.map((_, i) => (e1[i] == null || e2[i] == null || e2[i] === 0 ? null : (e1[i] as number) / (e2[i] as number)));
  const out: Series = bars.map(() => null);
  for (let i = sumLength - 1; i < bars.length; i += 1) {
    let sum = 0;
    let ok = true;
    for (let j = i - sumLength + 1; j <= i; j += 1) {
      if (ratio[j] == null) {
        ok = false;
        break;
      }
      sum += ratio[j] as number;
    }
    if (ok) out[i] = sum;
  }
  return out;
}

function fisher(bars: Bar[], period: number): Record<string, Series> {
  const fisherOut: Series = bars.map(() => null);
  const signal: Series = bars.map(() => null);
  let value = 0;
  let prevFish = 0;
  const highs = bars.map((bar) => bar.high);
  const lows = bars.map((bar) => bar.low);
  const hh = highest(highs, period);
  const ll = lowest(lows, period);
  for (let i = period - 1; i < bars.length; i += 1) {
    const high = hh[i];
    const low = ll[i];
    if (high == null || low == null) continue;
    const range = high - low;
    const mid = (bars[i].high + bars[i].low) / 2;
    const raw = range === 0 ? 0 : (mid - low) / range - 0.5;
    value = Math.max(-0.999, Math.min(0.999, 0.66 * raw + 0.67 * value));
    const fish = 0.5 * Math.log((1 + value) / (1 - value)) + 0.5 * prevFish;
    signal[i] = prevFish;
    fisherOut[i] = fish;
    prevFish = fish;
  }
  return { fisher: fisherOut, signal };
}
