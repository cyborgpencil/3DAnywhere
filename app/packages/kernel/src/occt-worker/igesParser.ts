import { KernelError } from '../api/types';

export type IgesDirEntry = {
  readonly de: number;
  readonly entityType: number;
  readonly paramPtr: number;
  readonly transformDe: number;
  readonly form: number;
  readonly params: readonly string[];
};

export type IgesDocument = {
  readonly unitScaleMm: number;
  readonly modelTolMm: number;
  readonly entries: ReadonlyMap<number, IgesDirEntry>;
};

const UNIT_FLAG_TO_MM: Readonly<Record<number, number>> = {
  1: 25.4,
  2: 1,
  4: 304.8,
  5: 1609344,
  6: 1000,
  7: 1e6,
  8: 0.0254,
  9: 1e-3,
  10: 10,
  11: 2.54e-5,
};

function parseIgesNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/[dD]/g, 'e');
  if (!cleaned) return fallback;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

export function igesNum(params: readonly string[], idx: number, fallback = 0): number {
  return parseIgesNumber(params[idx], fallback);
}

export function igesInt(params: readonly string[], idx: number, fallback = 0): number {
  return Math.trunc(parseIgesNumber(params[idx], fallback));
}

function splitDelimitedTokens(text: string, paramSep: string, recordSep: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  let cur = '';
  while (i < text.length) {
    const ch = text[i] ?? '';
    if (cur.trim().length > 0 && /^\d+$/.test(cur.trim()) && ch === 'H') {
      const len = Number.parseInt(cur.trim(), 10);
      cur = text.slice(i + 1, i + 1 + len);
      i += 1 + len;
      tokens.push(cur);
      cur = '';
      if (text[i] === paramSep || text[i] === recordSep) i += 1;
      continue;
    }
    if (ch === paramSep) {
      tokens.push(cur.trim());
      cur = '';
      i += 1;
      continue;
    }
    if (ch === recordSep) {
      tokens.push(cur.trim());
      break;
    }
    cur += ch;
    i += 1;
  }
  if (cur.trim().length > 0 && tokens.length === 0) tokens.push(cur.trim());
  return tokens;
}

function parseGlobalDelims(globalText: string): {
  readonly paramSep: string;
  readonly recordSep: string;
  readonly restOffset: number;
} {
  let paramSep = ',';
  let recordSep = ';';
  let cursor = 0;
  const readHollerith = (): string | null => {
    const sub = globalText.slice(cursor);
    const m = /^\s*(\d+)H/.exec(sub);
    if (!m) return null;
    const len = Number.parseInt(m[1] ?? '0', 10);
    const start = cursor + m[0].length;
    const val = globalText.slice(start, start + len);
    cursor = start + len + 1;
    return val;
  };
  if (globalText.trimStart().startsWith('1H')) {
    paramSep = readHollerith() ?? ',';
  } else if (globalText.startsWith(',')) {
    cursor = 1;
  }
  if (globalText.slice(cursor).trimStart().startsWith('1H')) {
    recordSep = readHollerith() ?? ';';
  }
  return { paramSep, recordSep, restOffset: cursor };
}

function parseGlobalSection(globalLines: readonly string[]): {
  readonly paramSep: string;
  readonly recordSep: string;
  readonly modelTolMm: number;
  readonly unitScaleMm: number;
} {
  const joined = globalLines.map((l) => l.slice(0, 72)).join('');
  if (!joined.trim()) {
    return { paramSep: ',', recordSep: ';', modelTolMm: 1e-3, unitScaleMm: 1 };
  }
  const { paramSep, recordSep } = parseGlobalDelims(joined);
  const fields = splitDelimitedTokens(joined, paramSep, recordSep);
  const unitFlag = igesInt(fields, 13, 2);
  const unitScaleMm = UNIT_FLAG_TO_MM[unitFlag] ?? 1;
  const modelTol = igesNum(fields, 18, 1e-4);
  return {
    paramSep,
    recordSep,
    modelTolMm: modelTol > 0 ? modelTol * unitScaleMm : 1e-3,
    unitScaleMm,
  };
}

function collectParamChunks(paramLines: readonly string[]): ReadonlyMap<number, string> {
  const chunks = new Map<number, string>();
  for (const line of paramLines) {
    const dePtr = Number.parseInt(line.slice(64, 72).trim(), 10);
    if (!Number.isFinite(dePtr) || dePtr <= 0) continue;
    const body = line.slice(0, 64);
    chunks.set(dePtr, (chunks.get(dePtr) ?? '') + body);
  }
  return chunks;
}

function parseDirField(line: string, index: number): number {
  const raw = line.slice(index * 8, index * 8 + 8).trim();
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : 0;
}

/** Parses ASCII fixed-width IGES 5.3 into Global settings and Directory/Parameter entries. */
export function parseIgesBytes(bytes: Uint8Array): IgesDocument {
  if (bytes.byteLength === 0) {
    throw new KernelError('invalid-input', 'The IGES file is empty.');
  }
  const text = new TextDecoder('latin1').decode(bytes);
  const lines = text.split(/\r?\n/).filter((l) => l.length >= 73);
  const globalLines: string[] = [];
  const dirLines: string[] = [];
  const paramLines: string[] = [];
  for (const line of lines) {
    const sec = line[72];
    if (sec === 'G') globalLines.push(line);
    else if (sec === 'D') dirLines.push(line);
    else if (sec === 'P') paramLines.push(line);
  }
  if (dirLines.length < 2 || dirLines.length % 2 !== 0) {
    throw new KernelError('invalid-input', 'Could not read IGES directory entries.');
  }
  const globals = parseGlobalSection(globalLines);
  const rawParams = collectParamChunks(paramLines);
  const entries = new Map<number, IgesDirEntry>();
  for (let i = 0; i + 1 < dirLines.length; i += 2) {
    const l1 = dirLines[i] ?? '';
    const l2 = dirLines[i + 1] ?? '';
    const de = Number.parseInt(l1.slice(73, 80).trim(), 10) || i + 1;
    const entityType = parseDirField(l1, 0);
    const paramPtr = parseDirField(l1, 1);
    const transformDe = parseDirField(l1, 6);
    const form = parseDirField(l2, 4);
    const chunk = rawParams.get(de) ?? '';
    const params = splitDelimitedTokens(chunk, globals.paramSep, globals.recordSep);
    entries.set(de, { de, entityType, paramPtr, transformDe, form, params });
  }
  return {
    unitScaleMm: globals.unitScaleMm,
    modelTolMm: globals.modelTolMm,
    entries,
  };
}
