import type { CustomElectronicsPart, ElectronicsProjectData } from '@3da/core';
import { getLibraryPart, syncCustomLibraryParts } from './index';
import { recomputeUnifiedModel } from '../model/netlistSync';

const LOCAL_LIBRARY_KEY = '3da.electronics.customLibrary.v1';

/** Portable JSON library envelope exported/imported as `.3dalib.json`. */
export type PortableLibraryBundle = {
  readonly format: '3da-electronics-library';
  readonly version: 1;
  readonly parts: readonly CustomElectronicsPart[];
};

function readLocalStorageSafe(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(LOCAL_LIBRARY_KEY);
  } catch {
    return null;
  }
}

function writeLocalStorageSafe(json: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_LIBRARY_KEY, json);
  } catch {
    // Storage quota or private browsing mode: ignore safely.
  }
}

/** Loads locally cached custom library parts from browser storage if present. */
export function loadLocalCustomLibrary(): readonly CustomElectronicsPart[] {
  const raw = readLocalStorageSafe();
  if (!raw) return [];
  try {
    return parseImportedLibraryJson(raw);
  } catch {
    return [];
  }
}

/** Persists custom library parts into browser storage for reuse across projects. */
export function saveLocalCustomLibrary(parts: readonly CustomElectronicsPart[]): void {
  const bundle: PortableLibraryBundle = {
    format: '3da-electronics-library',
    version: 1,
    parts,
  };
  writeLocalStorageSafe(JSON.stringify(bundle));
}

/** Creates a clean-room blank custom device ready for editing in the Library Editor. */
export function createBlankCustomPart(existingCount: number): CustomElectronicsPart {
  const idx = existingCount + 1;
  const id = `custom-part-${String(Date.now())}-${String(idx)}`;
  return {
    id,
    name: `Custom IC ${String(idx)}`,
    category: 'ics',
    refPrefix: 'U',
    defaultValue: `IC${String(idx)}`,
    footprintId: `CUST-${String(idx)}`,
    description: 'User-defined custom device',
    keywords: ['custom'],
    pins: [
      { number: '1', name: 'IN', xMm: -7.62, yMm: -1.27, direction: 'input' },
      { number: '2', name: 'GND', xMm: -7.62, yMm: 1.27, direction: 'power_in' },
      { number: '3', name: 'OUT', xMm: 7.62, yMm: -1.27, direction: 'output' },
      { number: '4', name: 'VCC', xMm: 7.62, yMm: 1.27, direction: 'power_in' },
    ],
    graphics: [{ kind: 'rect', xMm: -5.08, yMm: -3.81, wMm: 10.16, hMm: 7.62 }],
    bodyWidthMm: 10.16,
    bodyHeightMm: 7.62,
    footprintPads: [
      { number: '1', xMm: -2.5, yMm: -1.27, wMm: 1.5, hMm: 0.7, kind: 'smd', shape: 'rect' },
      { number: '2', xMm: -2.5, yMm: 1.27, wMm: 1.5, hMm: 0.7, kind: 'smd', shape: 'rect' },
      { number: '3', xMm: 2.5, yMm: 1.27, wMm: 1.5, hMm: 0.7, kind: 'smd', shape: 'rect' },
      { number: '4', xMm: 2.5, yMm: -1.27, wMm: 1.5, hMm: 0.7, kind: 'smd', shape: 'rect' },
    ],
    primitive3d: { shape: 'box', wMm: 4, dMm: 4, hMm: 1.6, colorHex: '#2c3138' },
    pinToPadMap: { '1': '1', '2': '2', '3': '3', '4': '4' },
    source: 'user',
    version: 1,
  };
}

/** Inserts or updates a custom part inside `data.customLibrary` and syncs the runtime lookup map. */
export function upsertCustomLibraryPart(
  data: ElectronicsProjectData,
  part: CustomElectronicsPart,
): ElectronicsProjectData {
  const existing = data.customLibrary ?? [];
  const prev = existing.find((p) => p.id === part.id);
  const nextPart: CustomElectronicsPart = prev
    ? { ...part, version: Math.max(prev.version + 1, part.version) }
    : part;
  const nextList = prev
    ? existing.map((p) => (p.id === part.id ? nextPart : p))
    : [...existing, nextPart];
  syncCustomLibraryParts(nextList);
  saveLocalCustomLibrary(nextList);
  return { ...data, customLibrary: nextList };
}

/** Deletes a custom part from `data.customLibrary`. */
export function deleteCustomLibraryPart(
  data: ElectronicsProjectData,
  partId: string,
): ElectronicsProjectData {
  const nextList = (data.customLibrary ?? []).filter((p) => p.id !== partId);
  syncCustomLibraryParts(nextList);
  saveLocalCustomLibrary(nextList);
  return { ...data, customLibrary: nextList };
}

/** Converts any starter or custom part referenced by the project into a portable snapshot. */
export function exportUsedPartsLibrary(data: ElectronicsProjectData): PortableLibraryBundle {
  const usedIds = new Set<string>();
  for (const sheet of data.sheets) {
    for (const inst of sheet.parts) usedIds.add(inst.libraryPartId);
  }
  const customById = new Map((data.customLibrary ?? []).map((p) => [p.id, p]));
  const parts: CustomElectronicsPart[] = [];
  for (const id of usedIds) {
    const custom = customById.get(id);
    if (custom) {
      parts.push(custom);
      continue;
    }
    const lib = getLibraryPart(id);
    if (!lib) continue;
    parts.push({
      id: lib.id,
      name: lib.name,
      category: lib.category,
      refPrefix: lib.refPrefix,
      defaultValue: lib.defaultValue,
      footprintId: lib.footprintId,
      description: lib.description,
      keywords: lib.keywords,
      pins: lib.pins,
      graphics: lib.graphics,
      bodyWidthMm: lib.bodyWidthMm,
      bodyHeightMm: lib.bodyHeightMm,
      footprintPads: lib.footprintPads,
      primitive3d: lib.primitive3d,
      pinToPadMap: Object.fromEntries(lib.pins.map((pin) => [pin.number, pin.number])),
      packageVariants: lib.packageVariants?.map((v) => ({
        id: v.id,
        footprintId: v.footprintId,
        footprintPads: v.footprintPads,
        primitive3d: v.primitive3d,
      })),
      source: 'json',
      version: 1,
    });
  }
  return { format: '3da-electronics-library', version: 1, parts };
}

/** Parses an imported `.3dalib.json` bundle (or raw part array) into validated custom parts. */
export function parseImportedLibraryJson(text: string): readonly CustomElectronicsPart[] {
  const parsed: unknown = JSON.parse(text);
  const items = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { parts?: unknown }).parts)
      ? (parsed as { parts: unknown[] }).parts
      : null;
  if (!items) {
    throw new Error('Library JSON must be a 3da-electronics-library bundle or array of parts.');
  }
  const out: CustomElectronicsPart[] = [];
  for (const raw of items) {
    if (typeof raw !== 'object' || raw === null) continue;
    const rec = raw as Record<string, unknown>;
    if (typeof rec.id !== 'string' || typeof rec.name !== 'string') continue;
    if (!Array.isArray(rec.pins) || !Array.isArray(rec.footprintPads)) continue;
    out.push({
      ...(rec as CustomElectronicsPart),
      source: 'json',
      version: Number(rec.version) || 1,
    });
  }
  if (out.length === 0) throw new Error('No valid parts found in library JSON.');
  return out;
}

/** Pushes updated library definitions (footprint IDs, default values, 3D metadata) into placed instances. */
export function updateProjectFromLibrary(
  data: ElectronicsProjectData,
  libraryParts: readonly CustomElectronicsPart[],
): { readonly data: ElectronicsProjectData; readonly updatedCount: number } {
  syncCustomLibraryParts(libraryParts);
  const byId = new Map(libraryParts.map((p) => [p.id, p]));
  let updatedCount = 0;
  const partLibByDevice = new Map<string, CustomElectronicsPart>();
  const sheets = data.sheets.map((sheet) => ({
    ...sheet,
    parts: sheet.parts.map((inst) => {
      const lib = byId.get(inst.libraryPartId);
      if (!lib) return inst;
      partLibByDevice.set(inst.deviceGroupId ?? inst.id, lib);
      if (!inst.packageVariant) updatedCount += 1;
      return inst;
    }),
  }));
  const footprints = data.pcb2d.footprints.map((fp) => {
    const lib = partLibByDevice.get(fp.partId);
    if (!lib) return fp;
    return {
      ...fp,
      footprintId: fp.footprintId || lib.footprintId,
      customModel3d: fp.customModel3d ?? lib.model3d,
    };
  });
  const next = recomputeUnifiedModel({
    ...data,
    customLibrary: libraryParts,
    sheets,
    pcb2d: { ...data.pcb2d, footprints },
  });
  return { data: next, updatedCount };
}
