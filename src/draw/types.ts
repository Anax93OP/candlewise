export type DrawTool = 'select' | 'trend' | 'hline' | 'vline' | 'ray' | 'fib' | 'rect' | 'text';

export type DrawingTool = Exclude<DrawTool, 'select'>;

export interface Anchor {
  time: number;
  price: number;
}

export interface Drawing {
  id: string;
  tool: DrawingTool;
  anchors: Anchor[];
  color: string;
  text?: string;
}

export interface DrawState {
  symbolId: string;
  drawings: Drawing[];
  selectedId: string | null;
}

export const TWO_POINT: ReadonlySet<DrawingTool> = new Set(['trend', 'ray', 'fib', 'rect']);

export const FIB_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;
