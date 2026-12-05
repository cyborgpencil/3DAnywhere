export const CNC_SIM_RAPID_FEED_MM_PER_MIN = 4000;
export const CNC_SIM_TOOL_CHANGE_SEC = 15;
export const CNC_SIM_DEFAULT_CUT_FEED_MM_PER_MIN = 800;

export type GcodePoint3Mm = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

export type GcodeToolNumber = 1 | 2 | 3;

export type GcodeMove = {
  readonly line: number;
  readonly kind: 'rapid' | 'cut';
  readonly from: GcodePoint3Mm;
  readonly to: GcodePoint3Mm;
  readonly tool: GcodeToolNumber;
  readonly feed: number;
  readonly toolChangesBefore: number;
};

export type ParsedGcode = {
  readonly moves: readonly GcodeMove[];
  readonly totalLines: number;
  readonly skippedLines: number;
  readonly toolChangeCount: number;
  readonly trailingToolChanges: number;
  readonly lastRpm: number;
};

type ParsedLineTokens = {
  readonly gValues: readonly number[];
  readonly mValues: readonly number[];
  readonly tValue: number | null;
  readonly sValue: number | null;
  readonly fValue: number | null;
  readonly xValue: number | null;
  readonly yValue: number | null;
  readonly zValue: number | null;
};

const WORD_REGEX = /([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/g;

function stripGcodeComments(rawLine: string): string {
  const semiIdx = rawLine.indexOf(';');
  const beforeSemi = semiIdx >= 0 ? rawLine.slice(0, semiIdx) : rawLine;
  let out = '';
  let depth = 0;
  for (let i = 0; i < beforeSemi.length; i += 1) {
    const ch = beforeSemi.charAt(i);
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      if (depth > 0) depth -= 1;
    } else if (depth === 0) {
      out += ch;
    }
  }
  return out.trim().toUpperCase();
}

function parseLineTokens(clean: string): ParsedLineTokens {
  const gValues: number[] = [];
  const mValues: number[] = [];
  let tValue: number | null = null;
  let sValue: number | null = null;
  let fValue: number | null = null;
  let xValue: number | null = null;
  let yValue: number | null = null;
  let zValue: number | null = null;

  WORD_REGEX.lastIndex = 0;
  let match = WORD_REGEX.exec(clean);
  while (match !== null) {
    const letter = match[1];
    const num = Number(match[2]);
    if (Number.isFinite(num)) {
      if (letter === 'G') gValues.push(num);
      else if (letter === 'M') mValues.push(num);
      else if (letter === 'T') tValue = num;
      else if (letter === 'S') sValue = num;
      else if (letter === 'F') fValue = num;
      else if (letter === 'X') xValue = num;
      else if (letter === 'Y') yValue = num;
      else if (letter === 'Z') zValue = num;
    }
    match = WORD_REGEX.exec(clean);
  }
  return { gValues, mValues, tValue, sValue, fValue, xValue, yValue, zValue };
}

function toToolNumber(raw: number | null): GcodeToolNumber | null {
  if (raw === null) return null;
  const rounded = Math.round(raw);
  if (Math.abs(raw - rounded) > 1e-6) return null;
  if (rounded === 1 || rounded === 2 || rounded === 3) return rounded;
  return null;
}

function isExactInt(val: number, target: number): boolean {
  return Math.abs(val - target) < 1e-6;
}

function splitSourceLines(text: string): readonly string[] {
  if (text.length === 0) return [];
  const raw = text.split(/\r?\n/);
  if (raw.length > 0 && raw[raw.length - 1] === '') {
    raw.pop();
  }
  return raw;
}

/** Parses exported CNC `.nc` G-code line by line into modal absolute moves and tool changes. */
export function parseGcode(text: string): ParsedGcode {
  const lines = splitSourceLines(text);
  const moves: GcodeMove[] = [];
  let motionMode: 'rapid' | 'cut' = 'rapid';
  let curX = 0;
  let curY = 0;
  let curZ = 0;
  let modalFeed = CNC_SIM_DEFAULT_CUT_FEED_MM_PER_MIN;
  let selectedT: GcodeToolNumber = 1;
  let currentTool: GcodeToolNumber = 1;
  let lastRpm = 0;
  let skippedLines = 0;
  let toolChangeCount = 0;
  let pendingToolChanges = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const clean = stripGcodeComments(lines[i] ?? '');
    if (!clean) continue;
    const tok = parseLineTokens(clean);
    if (tok.gValues.some((g) => isExactInt(g, 2) || isExactInt(g, 3))) {
      skippedLines += 1;
      continue;
    }
    const lineTool = toToolNumber(tok.tValue);
    if (lineTool !== null) selectedT = lineTool;
    if (tok.mValues.some((m) => isExactInt(m, 6))) {
      currentTool = lineTool ?? selectedT;
      toolChangeCount += 1;
      pendingToolChanges += 1;
    }
    if (tok.sValue !== null && tok.sValue >= 0) {
      lastRpm = tok.sValue;
    }
    if (tok.fValue !== null && tok.fValue > 0) {
      modalFeed = tok.fValue;
    }
    for (const g of tok.gValues) {
      if (isExactInt(g, 0)) motionMode = 'rapid';
      else if (isExactInt(g, 1)) motionMode = 'cut';
    }
    if (tok.xValue !== null || tok.yValue !== null || tok.zValue !== null) {
      const nextX = tok.xValue ?? curX;
      const nextY = tok.yValue ?? curY;
      const nextZ = tok.zValue ?? curZ;
      moves.push({
        line: i + 1,
        kind: motionMode,
        from: { x: curX, y: curY, z: curZ },
        to: { x: nextX, y: nextY, z: nextZ },
        tool: currentTool,
        feed: motionMode === 'rapid' ? CNC_SIM_RAPID_FEED_MM_PER_MIN : modalFeed,
        toolChangesBefore: pendingToolChanges,
      });
      pendingToolChanges = 0;
      curX = nextX;
      curY = nextY;
      curZ = nextZ;
    }
  }

  return {
    moves,
    totalLines: lines.length,
    skippedLines,
    toolChangeCount,
    trailingToolChanges: pendingToolChanges,
    lastRpm,
  };
}
