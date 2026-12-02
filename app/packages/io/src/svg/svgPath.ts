import type { SvgPt } from './svgMath';

/** A path curve in SVG user space, before the element transform. */

export type UserCurve =
  | { readonly kind: 'line'; readonly a: SvgPt; readonly b: SvgPt }
  | {
      readonly kind: 'cubic';
      readonly a: SvgPt;
      readonly c1: SvgPt;
      readonly c2: SvgPt;
      readonly b: SvgPt;
    }
  | { readonly kind: 'quad'; readonly a: SvgPt; readonly c: SvgPt; readonly b: SvgPt }
  | {
      readonly kind: 'earc';
      readonly a: SvgPt;
      readonly rx: number;
      readonly ry: number;
      readonly rotDeg: number;
      readonly large: boolean;
      readonly sweep: boolean;
      readonly b: SvgPt;
    };

export type UserSubpath = {
  readonly curves: readonly UserCurve[];
  readonly closed: boolean;
};

type PathToken =
  { readonly kind: 'cmd'; readonly cmd: string } | { readonly kind: 'n'; readonly n: number };

type Pen = {
  x: number;
  y: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  qx: number;
  qy: number;
  hasCubic: boolean;
  hasQuad: boolean;
  curves: UserCurve[];
  closed: boolean;
};

const NUMBER_RE = /^[+-]?(?:\d+\.\d+|\d+\.|\.\d+|\d+)(?:[eE][+-]?\d+)?/;

const ARITY: Readonly<Record<string, number>> = {
  M: 2,
  m: 2,
  L: 2,
  l: 2,
  H: 1,
  h: 1,
  V: 1,
  v: 1,
  C: 6,
  c: 6,
  S: 4,
  s: 4,
  Q: 4,
  q: 4,
  T: 2,
  t: 2,
  A: 7,
  a: 7,
  Z: 0,
  z: 0,
};

function lexPath(d: string): PathToken[] {
  const tokens: PathToken[] = [];
  let i = 0;
  while (i < d.length) {
    const ch = d[i] ?? '';
    if (/[a-zA-Z]/.test(ch)) {
      tokens.push({ kind: 'cmd', cmd: ch });
      i += 1;
      continue;
    }
    if (ch === ',' || ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r') {
      i += 1;
      continue;
    }
    const match = NUMBER_RE.exec(d.slice(i));
    if (!match) {
      i += 1;
      continue;
    }
    tokens.push({ kind: 'n', n: Number(match[0]) });
    i += match[0].length;
  }
  return tokens;
}

function freshPen(): Pen {
  return {
    x: 0,
    y: 0,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
    qx: 0,
    qy: 0,
    hasCubic: false,
    hasQuad: false,
    curves: [],
    closed: false,
  };
}

function lineTo(pen: Pen, x: number, y: number): void {
  pen.curves.push({ kind: 'line', a: { x: pen.x, y: pen.y }, b: { x, y } });
  pen.x = x;
  pen.y = y;
  pen.hasCubic = false;
  pen.hasQuad = false;
}

function cubicTo(pen: Pen, c1: SvgPt, c2: SvgPt, b: SvgPt): void {
  pen.curves.push({ kind: 'cubic', a: { x: pen.x, y: pen.y }, c1, c2, b });
  pen.cx = c2.x;
  pen.cy = c2.y;
  pen.hasCubic = true;
  pen.hasQuad = false;
  pen.x = b.x;
  pen.y = b.y;
}

function quadTo(pen: Pen, c: SvgPt, b: SvgPt): void {
  pen.curves.push({ kind: 'quad', a: { x: pen.x, y: pen.y }, c, b });
  pen.qx = c.x;
  pen.qy = c.y;
  pen.hasQuad = true;
  pen.hasCubic = false;
  pen.x = b.x;
  pen.y = b.y;
}

function reflect(px: number, py: number, cx: number, cy: number, has: boolean): SvgPt {
  if (!has) return { x: px, y: py };
  return { x: 2 * px - cx, y: 2 * py - cy };
}

function absPair(pen: Pen, cmd: string, x: number, y: number): SvgPt {
  return cmd === cmd.toLowerCase() ? { x: pen.x + x, y: pen.y + y } : { x, y };
}

function emitCommand(pen: Pen, cmd: string, args: readonly number[]): void {
  const a0 = args[0] ?? 0;
  const a1 = args[1] ?? 0;
  if (cmd === 'M' || cmd === 'm') {
    const p = absPair(pen, cmd, a0, a1);
    pen.x = p.x;
    pen.y = p.y;
    pen.sx = p.x;
    pen.sy = p.y;
    pen.hasCubic = false;
    pen.hasQuad = false;
    return;
  }
  if (cmd === 'L' || cmd === 'l') {
    const p = absPair(pen, cmd, a0, a1);
    lineTo(pen, p.x, p.y);
    return;
  }
  if (cmd === 'H' || cmd === 'h') {
    lineTo(pen, cmd === 'h' ? pen.x + a0 : a0, pen.y);
    return;
  }
  if (cmd === 'V' || cmd === 'v') {
    lineTo(pen, pen.x, cmd === 'v' ? pen.y + a0 : a0);
    return;
  }
  if (cmd === 'Z' || cmd === 'z') {
    if (pen.x !== pen.sx || pen.y !== pen.sy) lineTo(pen, pen.sx, pen.sy);
    pen.closed = true;
    pen.x = pen.sx;
    pen.y = pen.sy;
    return;
  }
  emitCurve(pen, cmd, args);
}

function emitCurve(pen: Pen, cmd: string, args: readonly number[]): void {
  const rel = cmd === cmd.toLowerCase();
  const ox = rel ? pen.x : 0;
  const oy = rel ? pen.y : 0;
  if (cmd === 'C' || cmd === 'c') {
    cubicTo(
      pen,
      { x: ox + (args[0] ?? 0), y: oy + (args[1] ?? 0) },
      { x: ox + (args[2] ?? 0), y: oy + (args[3] ?? 0) },
      { x: ox + (args[4] ?? 0), y: oy + (args[5] ?? 0) },
    );
    return;
  }
  if (cmd === 'S' || cmd === 's') {
    const c1 = reflect(pen.x, pen.y, pen.cx, pen.cy, pen.hasCubic);
    cubicTo(
      pen,
      c1,
      { x: ox + (args[0] ?? 0), y: oy + (args[1] ?? 0) },
      { x: ox + (args[2] ?? 0), y: oy + (args[3] ?? 0) },
    );
    return;
  }
  if (cmd === 'Q' || cmd === 'q') {
    quadTo(
      pen,
      { x: ox + (args[0] ?? 0), y: oy + (args[1] ?? 0) },
      { x: ox + (args[2] ?? 0), y: oy + (args[3] ?? 0) },
    );
    return;
  }
  if (cmd === 'T' || cmd === 't') {
    const c = reflect(pen.x, pen.y, pen.qx, pen.qy, pen.hasQuad);
    quadTo(pen, c, { x: ox + (args[0] ?? 0), y: oy + (args[1] ?? 0) });
    return;
  }
  const end = absPair(pen, cmd, args[5] ?? 0, args[6] ?? 0);
  pen.curves.push({
    kind: 'earc',
    a: { x: pen.x, y: pen.y },
    rx: Math.abs(args[0] ?? 0),
    ry: Math.abs(args[1] ?? 0),
    rotDeg: args[2] ?? 0,
    large: (args[3] ?? 0) !== 0,
    sweep: (args[4] ?? 0) !== 0,
    b: end,
  });
  pen.x = end.x;
  pen.y = end.y;
  pen.hasCubic = false;
  pen.hasQuad = false;
}

function takeArgs(tokens: readonly PathToken[], index: number, count: number): number[] | null {
  const args: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const token = tokens[index + i];
    if (!token || token.kind !== 'n') return null;
    args.push(token.n);
  }
  return args;
}

function pushSubpath(out: UserSubpath[], pen: Pen): void {
  if (pen.curves.length === 0 && !pen.closed) return;
  out.push({ curves: pen.curves, closed: pen.closed });
}

/** Parses an SVG path `d` into subpaths of lines, cubics, quads, and elliptical arcs. */
export function parseSvgPath(d: string): UserSubpath[] {
  const tokens = lexPath(d);
  const out: UserSubpath[] = [];
  let pen = freshPen();
  let cmd = '';
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (!token) break;
    if (token.kind === 'cmd') {
      cmd = token.cmd;
      i += 1;
    }
    const arity = ARITY[cmd] ?? -1;
    if (arity < 0) break;
    const args = arity === 0 ? [] : takeArgs(tokens, i, arity);
    if (!args) break;
    const nextCmd = cmd === 'M' || cmd === 'm' ? (cmd === 'M' ? 'L' : 'l') : cmd;
    if ((cmd === 'M' || cmd === 'm') && pen.curves.length > 0) {
      pushSubpath(out, pen);
      const { x, y } = pen;
      pen = freshPen();
      pen.x = x;
      pen.y = y;
    }
    emitCommand(pen, cmd, args);
    i += arity;
    cmd = nextCmd;
  }
  pushSubpath(out, pen);
  return out;
}
