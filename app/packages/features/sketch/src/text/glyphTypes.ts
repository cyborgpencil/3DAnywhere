export type StrokePoint = readonly [number, number];

export type GlyphStroke = {
  readonly pts: readonly StrokePoint[];
  readonly closed?: boolean | undefined;
};

export type GlyphStrokeDef = {
  readonly advance: number;
  readonly strokes: readonly GlyphStroke[];
};

export function open(pts: readonly StrokePoint[]): GlyphStroke {
  return { pts, closed: false };
}

export function loop(pts: readonly StrokePoint[]): GlyphStroke {
  return { pts, closed: true };
}

export function dot(x: number, y: number): GlyphStroke {
  return open([
    [x, y - 0.015],
    [x, y + 0.015],
  ]);
}
