export type Interval = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1D' | '1W' | '1M';

export type Market = 'crypto' | 'forex' | 'commodity' | 'us-stock' | 'psx';

export type ChartType = 'candles' | 'line' | 'heikin';

export interface SymbolInfo {
  id: string;
  market: Market;
  ticker: string;
  name: string;
  /** Decimal places for non-crypto quotes. Crypto precision follows the price. */
  digits: number;
  group: 'Crypto' | 'Forex' | 'Metals & energy' | 'US stocks' | 'Pakistan';
}

export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Null when the source does not publish volume. Never invent a zero. */
  volume: number | null;
}

export interface ApiKeys {
  twelveData: string;
  finnhub: string;
  alphaVantage: string;
}

export interface IndicatorToggles {
  rsi: boolean;
  stoch: boolean;
  stochRsi: boolean;
}

export interface Quote {
  price: number;
  changePercent: number | null;
  /** Exchange timestamp, milliseconds. */
  at: number;
  closed: boolean;
}
