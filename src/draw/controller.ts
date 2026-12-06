import type { IChartApi, ISeriesApi, Logical, SeriesType, Time } from 'lightweight-charts';
import type { Bar } from '../types';
import { hitDrawing, logicalToTime, shiftAnchors, snapToBar, timeToLogical, type HitPart, type Plotter } from './geometry';
import { DrawingOverlay } from './overlay';
import { normalizeDrawings } from './persist';
import { TWO_POINT, type Anchor, type DrawState, type DrawTool, type Drawing, type DrawingTool } from './types';

const HIT = 8;

interface Drag {
  id: string;
  part: HitPart;
  origin: Anchor[];
  start: Anchor;
}

export class DrawingController {
  private readonly overlay: DrawingOverlay;
  private items: Drawing[] = [];
  private selectedId: string | null = null;
  private draft: Drawing | null = null;
  private drag: Drag | null = null;
  private symbolId = '';
  private locked = false;
  private tool: DrawTool = 'select';
  private magnet = false;
  private color = '#e2b340';
  private label = 'Text';
  private lastAnchor: Anchor | null = null;
  private bound: ISeriesApi<SeriesType, Time> | null = null;
  private listener: ((state: DrawState) => void) | null = null;
  private listening = false;

  constructor(
    private readonly chart: IChartApi,
    private readonly host: HTMLElement,
    private readonly series: () => ISeriesApi<SeriesType, Time> | null,
    private readonly bars: () => Bar[],
  ) {
    this.overlay = new DrawingOverlay(
      () => this.items,
      () => this.draft,
      () => this.selectedId,
      () => this.tool === 'select',
      () => this.bars().map((bar) => bar.time),
    );
    this.host.addEventListener('mousedown', this.onMouseDown, true);
    document.addEventListener('keydown', this.onKeyDown);
  }

  attach(series: ISeriesApi<SeriesType, Time>): void {
    if (this.bound === series) {
      this.overlay.refresh();
      return;
    }
    this.detach();
    series.attachPrimitive(this.overlay);
    this.bound = series;
    this.overlay.refresh();
  }

  detach(): void {
    if (!this.bound) return;
    this.bound.detachPrimitive(this.overlay);
    this.bound = null;
  }

  arm(symbolId: string): void {
    this.symbolId = symbolId;
    this.locked = true;
    this.drag = null;
    this.draft = null;
    this.unbindDrag();
    this.overlay.refresh();
  }

  show(symbolId: string, drawings: Drawing[]): void {
    if (this.symbolId && this.symbolId !== symbolId) return;
    this.symbolId = symbolId;
    this.locked = false;
    this.items = normalizeDrawings(drawings);
    this.selectedId = null;
    this.draft = null;
    this.drag = null;
    this.overlay.refresh();
  }

  onChange(listener: (state: DrawState) => void): void {
    this.listener = listener;
  }

  setTool(tool: DrawTool): void {
    this.tool = tool;
    this.draft = null;
    this.host.style.cursor = tool === 'select' ? '' : 'crosshair';
    this.overlay.refresh();
  }

  setMagnet(on: boolean): void {
    this.magnet = on;
  }

  setColor(color: string): void {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
    this.color = color;
    if (!this.selectedId) return;
    this.items = this.items.map((item) => (item.id === this.selectedId ? { ...item, color } : item));
    this.emit();
    this.overlay.refresh();
  }

  setLabel(label: string): void {
    this.label = label.slice(0, 80);
    const selected = this.items.find((item) => item.id === this.selectedId);
    if (!selected || selected.tool !== 'text') return;
    this.items = this.items.map((item) => (item.id === selected.id ? { ...item, text: this.label.trim() || 'Text' } : item));
    this.emit();
    this.overlay.refresh();
  }

  removeSelected(): void {
    if (!this.selectedId) return;
    this.items = this.items.filter((item) => item.id !== this.selectedId);
    this.selectedId = null;
    this.emit();
    this.overlay.refresh();
  }

  clear(): void {
    this.items = [];
    this.selectedId = null;
    this.draft = null;
    this.emit();
    this.overlay.refresh();
  }

  private onMouseDown = (event: MouseEvent): void => {
    if (event.button !== 0 || this.locked) return;
    const anchor = this.anchorFrom(event);
    const at = this.localPoint(event);
    if (!anchor || !at) return;
    if (this.tool === 'select') {
      const hit = this.hitAt(at.x, at.y);
      if (!hit) {
        if (this.selectedId) {
          this.selectedId = null;
          this.emit();
          this.overlay.refresh();
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const drawing = this.items.find((item) => item.id === hit.id);
      if (!drawing) return;
      this.selectedId = hit.id;
      this.drag = { id: hit.id, part: hit.part, origin: drawing.anchors.map((item) => ({ ...item })), start: anchor };
      this.bindDrag();
      this.emit();
      this.overlay.refresh();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!TWO_POINT.has(this.tool as DrawingTool)) {
      this.commit(createDrawing(this.tool as DrawingTool, [anchor], this.color, this.label));
      return;
    }
    this.draft = createDrawing(this.tool as DrawingTool, [anchor, anchor], this.color, this.label);
    this.bindDrag();
    this.overlay.refresh();
  };

  private onMouseMove = (event: MouseEvent): void => {
    const anchor = this.anchorFrom(event);
    if (!anchor) return;
    if (this.drag) {
      this.applyDrag(anchor);
      this.overlay.refresh();
      return;
    }
    if (this.draft) {
      this.draft = { ...this.draft, anchors: [this.draft.anchors[0], anchor] };
      this.overlay.refresh();
    }
  };

  private onMouseUp = (event: MouseEvent): void => {
    const anchor = this.anchorFrom(event) ?? this.lastAnchor;
    if (this.drag) {
      if (anchor) this.applyDrag(anchor);
      this.drag = null;
      this.unbindDrag();
      this.emit();
      this.overlay.refresh();
      return;
    }
    if (!this.draft) return;
    const start = this.draft.anchors[0];
    const end = anchor ?? this.draft.anchors[1];
    const moved = this.pixelDistance(start, end) >= 4;
    const drawing = this.draft;
    this.draft = null;
    this.unbindDrag();
    if (moved) this.commit({ ...drawing, anchors: [start, end] });
    else this.overlay.refresh();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Delete') return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
    if (!this.selectedId) return;
    event.preventDefault();
    this.removeSelected();
  };

  private commit(drawing: Drawing): void {
    this.items = [...this.items, drawing].slice(-200);
    this.selectedId = drawing.id;
    this.emit();
    this.overlay.refresh();
  }

  private applyDrag(anchor: Anchor): void {
    if (!this.drag) return;
    const times = this.bars().map((bar) => bar.time);
    const next = this.drag.part === 'body'
      ? shiftAnchors(this.drag.origin, times, this.drag.start, anchor)
      : this.drag.origin.map((item, index) => (index === (this.drag?.part === 'a' ? 0 : 1) ? anchor : item));
    this.items = this.items.map((item) => (item.id === this.drag?.id ? { ...item, anchors: next } : item));
  }

  private hitAt(x: number, y: number): { id: string; part: HitPart } | null {
    const plot = this.plotter();
    const pane = this.pane();
    if (!plot || !pane) return null;
    const selected = this.items.find((item) => item.id === this.selectedId);
    if (selected) {
      const part = hitDrawing(selected, plot, x, y, pane, HIT, true);
      if (part === 'a' || part === 'b') return { id: selected.id, part };
    }
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const part = hitDrawing(this.items[i], plot, x, y, pane, HIT, false);
      if (part) return { id: this.items[i].id, part: 'body' };
    }
    return null;
  }

  private anchorFrom(event: MouseEvent): Anchor | null {
    const at = this.localPoint(event);
    const series = this.series();
    if (!at || !series) return null;
    const logical = this.chart.timeScale().coordinateToLogical(at.x);
    const rawPrice = series.coordinateToPrice(at.y);
    if (logical == null || rawPrice == null) return null;
    const times = this.bars().map((bar) => bar.time);
    let anchor: Anchor = { time: logicalToTime(times, logical), price: Number(rawPrice) };
    if (this.magnet) anchor = snapToBar(this.bars(), anchor.time, anchor.price);
    this.lastAnchor = anchor;
    return anchor;
  }

  private localPoint(event: MouseEvent): { x: number; y: number } | null {
    const rect = this.host.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const pane = this.pane();
    if (!pane || x < 0 || y < 0 || x > pane.width || y > pane.height) return null;
    return { x, y };
  }

  private pane(): { width: number; height: number } | null {
    const width = this.chart.timeScale().width();
    const height = this.chart.panes()[0]?.getHeight() ?? 0;
    if (width <= 0 || height <= 0) return null;
    return { width, height };
  }

  private plotter(): Plotter | null {
    const series = this.series();
    if (!series) return null;
    const times = this.bars().map((bar) => bar.time);
    const xAt = (time: number) => {
      const x = this.chart.timeScale().logicalToCoordinate(timeToLogical(times, time) as Logical);
      return x == null ? null : x;
    };
    const yAt = (price: number) => {
      const y = series.priceToCoordinate(price);
      return y == null ? null : y;
    };
    return {
      xAt,
      yAt,
      xy: (anchor) => {
        const x = xAt(anchor.time);
        const y = yAt(anchor.price);
        return x == null || y == null ? null : { x, y };
      },
    };
  }

  private pixelDistance(start: Anchor, end: Anchor): number {
    const plot = this.plotter();
    if (!plot) return 0;
    const a = plot.xy(start);
    const b = plot.xy(end);
    if (!a || !b) return 0;
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  private bindDrag(): void {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
  }

  private unbindDrag(): void {
    if (!this.listening) return;
    this.listening = false;
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
  }

  private emit(): void {
    this.listener?.({
      symbolId: this.symbolId,
      drawings: this.items.map((item) => ({ ...item, anchors: item.anchors.map((anchor) => ({ ...anchor })) })),
      selectedId: this.selectedId,
    });
  }
}

function createDrawing(tool: DrawingTool, anchors: Anchor[], color: string, label: string): Drawing {
  const drawing: Drawing = {
    id: `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    tool,
    anchors: anchors.map((anchor) => ({ ...anchor })),
    color,
  };
  if (tool === 'text') drawing.text = label.trim().slice(0, 80) || 'Text';
  return drawing;
}
