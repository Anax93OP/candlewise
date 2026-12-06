import { describe, expect, it } from 'vitest';
import { contractLabel } from './format';
import { symbolFromOkx, type OkxInstrument } from './futures-catalog';

const quarter: OkxInstrument = {
  instId: 'BTC-USD_UM-270326',
  instFamily: 'BTC-USD_UM',
  alias: 'quarter',
  state: 'live',
  ctType: 'linear',
  expTime: String(Date.UTC(2027, 2, 26, 8)),
};

describe('symbolFromOkx', () => {
  it('maps a USDT-margined quarterly to Binance and OKX ids', () => {
    const symbol = symbolFromOkx(quarter);
    expect(symbol?.contract).toBe('delivery');
    expect(symbol?.tenor).toBe('quarter');
    expect(symbol?.ticker).toBe('BTC/USDT');
    expect(symbol?.route?.binance).toEqual({ market: 'usdm', symbol: 'BTCUSDT_270326' });
    expect(symbol?.route?.okx?.instId).toBe('BTC-USD_UM-270326');
    expect(symbol?.route?.margin).toBe('usdt');
    expect(contractLabel(symbol!)).toBe('Quarterly · 26 Mar 2027');
  });

  it('maps a coin-margined perpetual to the Binance COIN-M symbol', () => {
    const symbol = symbolFromOkx({ instId: 'BTC-USD-SWAP', state: 'live' });
    expect(symbol?.contract).toBe('perp');
    expect(symbol?.ticker).toBe('BTC/USD');
    expect(symbol?.route?.binance).toEqual({ market: 'coinm', symbol: 'BTCUSD_PERP' });
    expect(symbol?.route?.bybit).toEqual({ category: 'inverse', symbol: 'BTCUSD' });
    expect(contractLabel(symbol!)).toBe('Perp');
  });

  it('ignores contracts that are not crypto futures we list', () => {
    expect(symbolFromOkx({
      instId: 'XAU-USD_UM-270326',
      instFamily: 'XAU-USD_UM',
      alias: 'quarter',
      state: 'live',
      expTime: quarter.expTime,
    })).toBeNull();
    expect(symbolFromOkx({ instId: 'AAPL-USDT-SWAP', state: 'live' })).toBeNull();
  });
});
