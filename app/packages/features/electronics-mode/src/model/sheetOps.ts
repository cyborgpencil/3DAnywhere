import type { ElectronicsProjectData, SchematicSheet, SchematicTitleBlock } from '@3da/core';
import { recomputeUnifiedModel } from './netlistSync';

function makeSheetId(): string {
  return `sheet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Default title block applied when creating a new sheet or enabling title-block editing. */
export function defaultTitleBlock(name: string): SchematicTitleBlock {
  return {
    title: name,
    revision: 'A',
    author: '',
    date: new Date().toISOString().slice(0, 10),
    frameVisible: true,
    paperSize: 'A4',
  };
}

/** Appends a new blank schematic sheet and makes it active. */
export function addSchematicSheet(
  data: ElectronicsProjectData,
  name?: string,
): { readonly data: ElectronicsProjectData; readonly sheetId: string } {
  const nextIndex = data.sheets.length;
  const sheetId = makeSheetId();
  const sheetName = name?.trim() || `Sheet ${String(nextIndex + 1)}`;
  const sheet: SchematicSheet = {
    id: sheetId,
    name: sheetName,
    index: nextIndex,
    widthMm: 210,
    heightMm: 148,
    parts: [],
    wires: [],
    junctions: [],
    netLabels: [],
    noConnects: [],
    titleBlock: defaultTitleBlock(sheetName),
    buses: [],
  };
  const next = recomputeUnifiedModel({
    ...data,
    activeSheetId: sheetId,
    sheets: [...data.sheets, sheet],
  });
  return { data: next, sheetId };
}

/** Switches the active schematic sheet by id (no-op if id does not exist). */
export function setActiveSheet(
  data: ElectronicsProjectData,
  sheetId: string,
): ElectronicsProjectData {
  if (!data.sheets.some((s) => s.id === sheetId)) return data;
  return { ...data, activeSheetId: sheetId };
}

/** Renames one schematic sheet without altering its id or connections. */
export function renameSchematicSheet(
  data: ElectronicsProjectData,
  sheetId: string,
  nextName: string,
): ElectronicsProjectData {
  const clean = nextName.trim();
  if (!clean) return data;
  return {
    ...data,
    sheets: data.sheets.map((s) => (s.id === sheetId ? { ...s, name: clean } : s)),
  };
}

/** Deletes a sheet when more than one sheet exists and recomputes cross-sheet nets. */
export function deleteSchematicSheet(
  data: ElectronicsProjectData,
  sheetId: string,
): ElectronicsProjectData {
  if (data.sheets.length <= 1) return data;
  const remaining = data.sheets
    .filter((s) => s.id !== sheetId)
    .map((s, idx) => ({ ...s, index: idx }));
  if (remaining.length === 0) return data;
  const activeSheetId =
    data.activeSheetId === sheetId ? (remaining[0]?.id ?? data.activeSheetId) : data.activeSheetId;
  return recomputeUnifiedModel({ ...data, activeSheetId, sheets: remaining });
}

/** Moves a sheet up (-1) or down (+1) in sheet order. */
export function reorderSchematicSheet(
  data: ElectronicsProjectData,
  sheetId: string,
  delta: -1 | 1,
): ElectronicsProjectData {
  const idx = data.sheets.findIndex((s) => s.id === sheetId);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= data.sheets.length) return data;
  const next = [...data.sheets];
  const moved = next[idx];
  const other = next[target];
  if (!moved || !other) return data;
  next[idx] = other;
  next[target] = moved;
  return {
    ...data,
    sheets: next.map((s, i) => ({ ...s, index: i })),
  };
}

/** Updates one sheet's border frame and title block metadata. */
export function updateSheetTitleBlock(
  data: ElectronicsProjectData,
  sheetId: string,
  patch: Partial<SchematicTitleBlock>,
): ElectronicsProjectData {
  return {
    ...data,
    sheets: data.sheets.map((s) => {
      if (s.id !== sheetId) return s;
      const base = s.titleBlock ?? defaultTitleBlock(s.name);
      return { ...s, titleBlock: { ...base, ...patch } };
    }),
  };
}
