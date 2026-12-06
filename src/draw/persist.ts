import { openCandleDb } from '../store';
import { TWO_POINT, type Drawing, type DrawingTool } from './types';

export interface DrawingKv {
  get(symbolId: string): Promise<unknown>;
  set(symbolId: string, value: unknown): Promise<void>;
}

const TOOLS = new Set<DrawingTool>(['trend', 'hline', 'vline', 'ray', 'fib', 'rect', 'text']);

export function normalizeDrawings(raw: unknown): Drawing[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const drawings: Drawing[] = [];
  for (const row of raw) {
    const drawing = normalizeOne(row);
    if (!drawing || seen.has(drawing.id)) continue;
    seen.add(drawing.id);
    drawings.push(drawing);
  }
  return drawings.slice(-200);
}

export async function readDrawings(kv: DrawingKv, symbolId: string): Promise<Drawing[]> {
  return normalizeDrawings(await kv.get(symbolId));
}

export async function writeDrawings(kv: DrawingKv, symbolId: string, drawings: Drawing[]): Promise<void> {
  await kv.set(symbolId, normalizeDrawings(drawings));
}

export async function loadDrawings(symbolId: string): Promise<Drawing[]> {
  try {
    const db = await openCandleDb();
    const raw = await idbGet(db, symbolId);
    db.close();
    return normalizeDrawings(raw);
  } catch {
    return [];
  }
}

export async function saveDrawings(symbolId: string, drawings: Drawing[]): Promise<void> {
  const clean = normalizeDrawings(drawings);
  try {
    const db = await openCandleDb();
    await idbSet(db, symbolId, clean);
    db.close();
  } catch {
    /* A quota or private-mode failure leaves the in-memory drawings on the chart. */
  }
}

function normalizeOne(row: unknown): Drawing | null {
  if (!row || typeof row !== 'object') return null;
  const value = row as Partial<Drawing>;
  if (typeof value.id !== 'string' || !value.id) return null;
  if (typeof value.tool !== 'string' || !TOOLS.has(value.tool as DrawingTool)) return null;
  const tool = value.tool as DrawingTool;
  const anchors = normalizeAnchors(value.anchors);
  const needed = TWO_POINT.has(tool) ? 2 : 1;
  if (anchors.length < needed) return null;
  const color = typeof value.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.color) ? value.color : '#e2b340';
  const drawing: Drawing = { id: value.id, tool, anchors: anchors.slice(0, needed), color };
  if (tool === 'text') drawing.text = typeof value.text === 'string' && value.text.trim() ? value.text.trim().slice(0, 80) : 'Text';
  return drawing;
}

function normalizeAnchors(raw: unknown): Drawing['anchors'] {
  if (!Array.isArray(raw)) return [];
  const anchors: Drawing['anchors'] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const anchor = row as { time?: unknown; price?: unknown };
    if (typeof anchor.time !== 'number' || typeof anchor.price !== 'number') continue;
    if (!Number.isFinite(anchor.time) || !Number.isFinite(anchor.price)) continue;
    anchors.push({ time: anchor.time, price: anchor.price });
  }
  return anchors;
}

function idbGet(db: IDBDatabase, symbolId: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = db.transaction('drawings', 'readonly').objectStore('drawings').get(symbolId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function idbSet(db: IDBDatabase, symbolId: string, drawings: Drawing[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drawings', 'readwrite');
    tx.objectStore('drawings').put(drawings, symbolId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
