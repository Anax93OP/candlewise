import { describe, expect, it } from 'vitest';
import { contractLabel } from './format';
import { matchTracked, toSymbol } from './tracked-perps';

describe('tracked perps', () => {
  it('builds a gold perp from Bitget and OKX without calling it COMEX', () => {
    const symbol = toSymbol({
      base: 'XAU',
      bitget: { symbol: 'XAUUSDT', digits: 2 },
      okx: { instId: 'XAU-USDT-SWAP' },
    });
    expect(symbol?.ticker).toBe('XAU/USDT');
    expect(symbol?.name).toContain('tracks gold');
    expect(symbol?.name).not.toContain('COMEX');
    expect(symbol?.perpVenues).toEqual(['Bitget', 'OKX']);
    expect(symbol?.route?.bitget?.symbol).toBe('XAUUSDT');
    expect(symbol?.route?.okx?.instId).toBe('XAU-USDT-SWAP');
    expect(contractLabel(symbol!)).toBe('Perp · Bitget · OKX');
  });

  it('puts Binance first in the venue tag when that venue lists the contract', () => {
    const symbol = toSymbol({
      base: 'TSLA',
      binance: { market: 'usdm', symbol: 'TSLAUSDT' },
      bitget: { symbol: 'TSLAUSDT', digits: 2 },
    });
    expect(symbol?.perpVenues?.[0]).toBe('Binance');
    expect(symbol?.tracks).toContain('TSLA');
    expect(contractLabel(symbol!)).toBe('Perp · Binance · Bitget');
  });

  it('links COMEX gold to the XAU perp and not to a token', () => {
    const xau = toSymbol({ base: 'XAU', bitget: { symbol: 'XAUUSDT', digits: 2 } })!;
    const xaut = toSymbol({ base: 'XAUT', bitget: { symbol: 'XAUTUSDT', digits: 2 } })!;
    expect(matchTracked([xaut, xau], 'GC')?.id).toBe('track:XAUUSDT');
  });
});
