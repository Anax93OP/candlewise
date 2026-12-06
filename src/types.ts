export type Interval = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1D' | '1W' | '1M';

export type Market = 'crypto' | 'forex' | 'commodity' | 'us-stock' | 'psx' | 'listed';

export type ContractKind = 'spot' | 'perp' | 'delivery';

export type FuturesTenor = 'perp' | 'month' | 'next-month' | 'quarter' | 'next-quarter';

export interface FuturesRoute {
  margin: 'usdt' | 'coin';
  binance?: { market: 'usdm' | 'coinm'; symbol: string };
  bitget?: { symbol: string };
  bybit?: { category: 'linear' | 'inverse'; symbol: string };
  okx?: { instId: string };
}

export type ChartType = 'candles' | 'line' | 'heikin';

export interface SymbolInfo {
  id: string;
  market: Market;
  ticker: string;
  name: string;
  /** Decimal places for non-crypto quotes. Crypto precision follows the price. */
  digits: number;
  group: 'Crypto' | 'Forex' | 'Metals & energy' | 'US stocks' | 'Pakistan' | 'Listed futures' | 'Tracked perps';
  /** Omitted on spot and on listed contracts that have no feed. */
  contract?: ContractKind;
  tenor?: FuturesTenor;
  /** Phrase such as "tracks gold". Set on crypto-exchange perps of traditional assets. */
  tracks?: string;
  /** Venues that list this perp, in the order they are tried. */
  perpVenues?: string[];
  /** Unix seconds. Set for delivery contracts. */
  expiry?: number;
  route?: FuturesRoute;
  /** Shown instead of a chart. The text is the whole explanation. */
  unavailable?: string;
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
