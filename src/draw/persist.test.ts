import { describe, expect, it } from 'vitest';
import { normalizeDrawings, readDrawings, writeDrawings, type DrawingKv } from './persist';
import type { Drawing } from './types';

describe('drawing persistence', () => {
  it('round-trips anchors, color, and text per symbol', async () => {
    const kv = memory();
    const trend = drawing('trend', [{ time: 1_700_000_000, price: 100 }, { time: 1_700_003_600, price: 110 }]);
    const note = drawing('text', [{ time: 1_700_000_000, price: 105 }], 'Support');
    await writeDrawings(kv, 'crypto:BTCUSDT', [trend, note]);
    await writeDrawings(kv, 'crypto:ETHUSDT', [drawing('hline', [{ time: 10, price: 2000 }])]);

    const btc = await readDrawings(kv, 'crypto:BTCUSDT');
    expect(btc.map((item) => item.tool)).toEqual(['trend', 'text']);
    expect(btc[0].anchors[1]).toEqual({ time: 1_700_003_600, price: 110 });
    expect(btc[0].color).toBe('#38bdf8');
    expect(btc[1].text).toBe('Support');
    expect(await readDrawings(kv, 'crypto:ETHUSDT')).toHaveLength(1);

    await writeDrawings(kv, 'crypto:BTCUSDT', []);
    expect(await readDrawings(kv, 'crypto:BTCUSDT')).toEqual([]);
    expect(await readDrawings(kv, 'crypto:ETHUSDT')).toHaveLength(1);
  });

  it('drops unknown tools and incomplete points', () => {
    const kept = normalizeDrawings([
      { id: 'ok', tool: 'ray', color: 'nope', anchors: [{ time: 1, price: 2 }, { time: 3, price: 4 }] },
      { id: 'signal', tool: 'buy', anchors: [{ time: 1, price: 2 }] },
      { id: 'short', tool: 'fib', anchors: [{ time: 1, price: 2 }] },
      { id: 'bad', tool: 'hline', anchors: [{ time: Number.NaN, price: 1 }] },
    ]);
    expect(kept.map((item) => item.id)).toEqual(['ok']);
    expect(kept[0].color).toBe('#e2b340');
  });
});

function memory(): DrawingKv {
  const rows = new Map<string, unknown>();
  return {
    get: async (symbolId) => rows.get(symbolId),
    set: async (symbolId, value) => { rows.set(symbolId, value); },
  };
}

function drawing(tool: Drawing['tool'], anchors: Drawing['anchors'], text?: string): Drawing {
  return { id: `${tool}-${anchors[0].time}`, tool, anchors, color: '#38bdf8', text };
}
