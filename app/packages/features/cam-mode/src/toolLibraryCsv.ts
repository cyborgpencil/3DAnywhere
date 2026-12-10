import type { CamTool, CamToolKind, CamToolMaterialFeeds } from '@3da/core';

export const CAM_TOOL_CSV_COLUMNS = [
  'toolNumber',
  'name',
  'kind',
  'diameterMm',
  'flutes',
  'fluteLengthMm',
  'tipAngleDeg',
  'taperAngleDeg',
  'shankDiameterMm',
  'stickOutMm',
  'colletMm',
  'holderType',
  'holderDiameterMm',
  'holderLengthMm',
  'gaugeLengthMm',
  'spindleRpm',
  'feedMmMin',
  'plungeMmMin',
  'group',
  'enabled',
  'perMaterialJson',
] as const;

const REQUIRED_CSV_COLUMNS = ['toolNumber', 'name', 'kind', 'diameterMm'] as const;
const VALID_KINDS = new Set<CamToolKind>([
  'flat',
  'ball',
  'bull',
  'vbit',
  'engrave',
  'drill',
  'chamfer',
  'tapered',
  'thread',
]);

export type CsvImportResult = {
  readonly tools: readonly CamTool[];
  readonly added: number;
  readonly updated: number;
  readonly errors: readonly string[];
};

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function fmtOptNum(v: number | undefined): string {
  return v !== undefined && Number.isFinite(v) ? String(v) : '';
}

function toolToRow(tool: CamTool): string[] {
  return [
    String(tool.toolNumber),
    tool.name,
    tool.kind,
    String(tool.diameterMm),
    String(tool.flutes),
    String(tool.fluteLengthMm),
    fmtOptNum(tool.tipAngleDeg),
    fmtOptNum(tool.taperAngleDeg),
    fmtOptNum(tool.shankDiameterMm),
    fmtOptNum(tool.stickOutMm),
    fmtOptNum(tool.holder?.colletMm),
    tool.holder?.type ?? '',
    fmtOptNum(tool.holder?.diameterMm),
    fmtOptNum(tool.holder?.lengthMm),
    fmtOptNum(tool.holder?.gaugeLengthMm),
    String(tool.spindleRpm),
    String(tool.feedMmMin),
    String(tool.plungeMmMin),
    tool.group ?? '',
    tool.enabled === false ? 'false' : 'true',
    tool.perMaterial ? JSON.stringify(tool.perMaterial) : '',
  ];
}

/** Exports the tool library as RFC-4180 CSV aligned with JSON tool fields. */
export function exportToolsToCsv(tools: readonly CamTool[]): string {
  const lines = [CAM_TOOL_CSV_COLUMNS.join(',')];
  for (const tool of tools) {
    lines.push(toolToRow(tool).map(escapeCsvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean.charAt(i);
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function optPosNum(raw: string | undefined, label: string, rowNum: number): number | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Row ${String(rowNum)}: invalid positive ${label} "${trimmed}".`);
  }
  return n;
}

function optNonNegNum(raw: string | undefined, label: string, rowNum: number): number | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`Row ${String(rowNum)}: invalid ${label} "${trimmed}".`);
  }
  return n;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  const t = (raw ?? '').trim().toLowerCase();
  if (!t) return fallback;
  if (t === 'false' || t === '0' || t === 'no') return false;
  if (t === 'true' || t === '1' || t === 'yes') return true;
  return fallback;
}

function parsePerMaterial(
  raw: string | undefined,
  rowNum: number,
): Readonly<Record<string, CamToolMaterialFeeds>> | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`Row ${String(rowNum)}: invalid perMaterialJson.`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Row ${String(rowNum)}: perMaterialJson must be an object.`);
  }
  return parsed as Readonly<Record<string, CamToolMaterialFeeds>>;
}

function parseToolFromRow(
  cells: readonly string[],
  headerIndex: ReadonlyMap<string, number>,
  existingTools: readonly CamTool[],
  rowNum: number,
): { readonly tool: CamTool; readonly matchedExisting: boolean } {
  const get = (col: string): string => {
    const idx = headerIndex.get(col);
    return idx === undefined ? '' : (cells[idx] ?? '');
  };
  const toolNumberRaw = optPosNum(get('toolNumber'), 'toolNumber', rowNum);
  if (toolNumberRaw === undefined || !Number.isInteger(toolNumberRaw)) {
    throw new Error(`Row ${String(rowNum)}: toolNumber must be a positive integer.`);
  }
  const name = get('name').trim();
  if (!name) throw new Error(`Row ${String(rowNum)}: name is required.`);
  const kind = get('kind').trim() as CamToolKind;
  if (!VALID_KINDS.has(kind)) throw new Error(`Row ${String(rowNum)}: unsupported kind "${kind}".`);
  const diameterMm = optPosNum(get('diameterMm'), 'diameterMm', rowNum);
  if (diameterMm === undefined) throw new Error(`Row ${String(rowNum)}: diameterMm is required.`);

  const existing = existingTools.find((t) => t.toolNumber === toolNumberRaw);
  const colletMm = optPosNum(get('colletMm'), 'colletMm', rowNum);
  const holderType = get('holderType').trim() || existing?.holder?.type;
  const holderDia = optPosNum(get('holderDiameterMm'), 'holderDiameterMm', rowNum);
  const holderLen = optPosNum(get('holderLengthMm'), 'holderLengthMm', rowNum);
  const gaugeLen = optNonNegNum(get('gaugeLengthMm'), 'gaugeLengthMm', rowNum);
  const hasHolder = Boolean(
    holderType || colletMm || holderDia || holderLen || gaugeLen !== undefined,
  );

  const tool: CamTool = {
    id: existing?.id ?? `tool-csv-${String(toolNumberRaw)}`,
    name,
    kind,
    toolNumber: toolNumberRaw,
    diameterMm,
    flutes: Math.round(optPosNum(get('flutes'), 'flutes', rowNum) ?? existing?.flutes ?? 2),
    fluteLengthMm:
      optPosNum(get('fluteLengthMm'), 'fluteLengthMm', rowNum) ?? existing?.fluteLengthMm ?? 12,
    tipAngleDeg: optNonNegNum(get('tipAngleDeg'), 'tipAngleDeg', rowNum) ?? existing?.tipAngleDeg,
    taperAngleDeg:
      optNonNegNum(get('taperAngleDeg'), 'taperAngleDeg', rowNum) ?? existing?.taperAngleDeg,
    shankDiameterMm:
      optPosNum(get('shankDiameterMm'), 'shankDiameterMm', rowNum) ?? existing?.shankDiameterMm,
    stickOutMm: optPosNum(get('stickOutMm'), 'stickOutMm', rowNum) ?? existing?.stickOutMm ?? 25,
    holder: hasHolder
      ? {
          type: holderType ?? 'collet',
          colletMm: colletMm ?? existing?.holder?.colletMm,
          diameterMm: holderDia ?? existing?.holder?.diameterMm,
          lengthMm: holderLen ?? existing?.holder?.lengthMm,
          gaugeLengthMm: gaugeLen ?? existing?.holder?.gaugeLengthMm,
        }
      : existing?.holder,
    spindleRpm:
      optPosNum(get('spindleRpm'), 'spindleRpm', rowNum) ?? existing?.spindleRpm ?? 12_000,
    feedMmMin: optPosNum(get('feedMmMin'), 'feedMmMin', rowNum) ?? existing?.feedMmMin ?? 600,
    plungeMmMin:
      optPosNum(get('plungeMmMin'), 'plungeMmMin', rowNum) ?? existing?.plungeMmMin ?? 200,
    group: get('group').trim() || existing?.group,
    enabled: parseBool(get('enabled'), existing?.enabled !== false),
    perMaterial: parsePerMaterial(get('perMaterialJson'), rowNum) ?? existing?.perMaterial,
  };
  return { tool, matchedExisting: Boolean(existing) };
}

/** Imports a tool library CSV, merging by `toolNumber` and keeping existing tools on errors. */
export function importToolsFromCsv(
  csvText: string,
  existingTools: readonly CamTool[],
): CsvImportResult {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) {
    return { tools: existingTools, added: 0, updated: 0, errors: ['CSV file is empty.'] };
  }
  const headerRow = rows[0] ?? [];
  const header = headerRow.map((h) => h.trim());
  const headerIndex = new Map<string, number>();
  header.forEach((col, i) => {
    if (col && !headerIndex.has(col)) headerIndex.set(col, i);
  });
  const missing = REQUIRED_CSV_COLUMNS.filter((c) => !headerIndex.has(c));
  if (missing.length > 0) {
    return {
      tools: existingTools,
      added: 0,
      updated: 0,
      errors: [`Missing required CSV column(s): ${missing.join(', ')}.`],
    };
  }
  const merged = [...existingTools];
  const errors: string[] = [];
  let added = 0;
  let updated = 0;
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    try {
      const { tool, matchedExisting } = parseToolFromRow(row, headerIndex, merged, i + 1);
      const idx = merged.findIndex((t) => t.toolNumber === tool.toolNumber);
      if (idx >= 0) {
        merged[idx] = tool;
        if (matchedExisting) updated += 1;
      } else {
        merged.push(tool);
        added += 1;
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Row ${String(i + 1)}: invalid data.`);
    }
  }
  return { tools: merged, added, updated, errors };
}
