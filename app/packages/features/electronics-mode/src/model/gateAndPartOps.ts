import type {
  ElectronicsAssemblyVariant,
  ElectronicsAttributeSet,
  ElectronicsProjectData,
  ElectronicsVariantPartOverride,
  SchematicPartInstance,
} from '@3da/core';
import { getLibraryPart } from '../library';
import { recomputeUnifiedModel } from './netlistSync';
import { getActiveSheet } from './schematicOps';
import { snapToGrid } from './units';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function mapAllParts(
  data: ElectronicsProjectData,
  mapper: (part: SchematicPartInstance) => SchematicPartInstance,
): ElectronicsProjectData {
  return recomputeUnifiedModel({
    ...data,
    sheets: data.sheets.map((s) => ({ ...s, parts: s.parts.map(mapper) })),
  });
}

/** Places the next uninvoked gate of a multi-gate device onto the active sheet. */
export function invokeNextGate(
  data: ElectronicsProjectData,
  sourcePartId: string,
): { readonly data: ElectronicsProjectData; readonly partId: string } | null {
  const sheet = getActiveSheet(data);
  const src = sheet.parts.find((p) => p.id === sourcePartId);
  if (!src) return null;
  const lib = getLibraryPart(src.libraryPartId);
  if (!lib?.gates || lib.gates.length < 2) return null;
  const groupId = src.deviceGroupId ?? `dev-${src.id}`;
  const usedGates = new Set<string>();
  for (const s of data.sheets) {
    for (const p of s.parts) {
      if ((p.deviceGroupId ?? `dev-${p.id}`) === groupId && p.gateId) {
        usedGates.add(p.gateId);
      }
    }
  }
  const nextGate = lib.gates.find((g) => !usedGates.has(g.id));
  if (!nextGate) return null;
  const newId = makeId('part');
  const nextInst: SchematicPartInstance = {
    ...src,
    id: newId,
    gateId: nextGate.id,
    deviceGroupId: groupId,
    pinSwaps: undefined,
    xMm: snapToGrid(src.xMm + 25.4, data.gridMm),
    yMm: src.yMm,
  };
  const normalized = mapAllParts(data, (p) =>
    p.id === src.id ? { ...p, deviceGroupId: groupId, gateId: p.gateId ?? lib.gates?.[0]?.id } : p,
  );
  const nextData = recomputeUnifiedModel({
    ...normalized,
    sheets: normalized.sheets.map((s) =>
      s.id === normalized.activeSheetId ? { ...s, parts: [...s.parts, nextInst] } : s,
    ),
  });
  return { data: nextData, partId: newId };
}

/** Swaps gate assignments between two instances sharing the same swappable gate group. */
export function swapGates(
  data: ElectronicsProjectData,
  partIdA: string,
  partIdB: string,
): ElectronicsProjectData {
  let a: SchematicPartInstance | undefined;
  let b: SchematicPartInstance | undefined;
  for (const s of data.sheets) {
    for (const p of s.parts) {
      if (p.id === partIdA) a = p;
      if (p.id === partIdB) b = p;
    }
  }
  if (!a || !b || a.libraryPartId !== b.libraryPartId || !a.gateId || !b.gateId) return data;
  const lib = getLibraryPart(a.libraryPartId);
  const gA = lib?.gates?.find((g) => g.id === a.gateId);
  const gB = lib?.gates?.find((g) => g.id === b.gateId);
  if (!gA?.swappableGroup || gA.swappableGroup !== gB?.swappableGroup) return data;
  return mapAllParts(data, (p) => {
    if (p.id === a.id) return { ...p, gateId: b.gateId, pinSwaps: undefined };
    if (p.id === b.id) return { ...p, gateId: a.gateId, pinSwaps: undefined };
    return p;
  });
}

/** Swaps the first swappable pin pair on a part (or active gate of a multi-gate IC). */
export function swapPins(
  data: ElectronicsProjectData,
  partId: string,
  pairIndex = 0,
): ElectronicsProjectData {
  return mapAllParts(data, (p) => {
    if (p.id !== partId) return p;
    const lib = getLibraryPart(p.libraryPartId);
    if (!lib) return p;
    const gate = lib.gates?.find((g) => g.id === p.gateId) ?? lib.gates?.[0];
    const groups = gate?.swappablePinGroups ?? lib.swappablePinGroups;
    const pair = groups?.[pairIndex];
    if (!pair || pair.length < 2) return p;
    const p1 = pair[0];
    const p2 = pair[1];
    if (!p1 || !p2) return p;
    const current = p.pinSwaps ?? {};
    const next =
      current[p1] === p2 && current[p2] === p1
        ? Object.fromEntries(Object.entries(current).filter(([k]) => k !== p1 && k !== p2))
        : { ...current, [p1]: p2, [p2]: p1 };
    return { ...p, pinSwaps: Object.keys(next).length > 0 ? next : undefined };
  });
}

/** Deterministically renumbers all non-power parts left-to-right, top-to-bottom across sheets. */
export function autoRenumberRefDes(data: ElectronicsProjectData): ElectronicsProjectData {
  const ordered = [...data.sheets]
    .sort((a, b) => a.index - b.index)
    .flatMap((s) =>
      [...s.parts]
        .sort((a, b) => (a.yMm !== b.yMm ? a.yMm - b.yMm : a.xMm - b.xMm))
        .map((p) => ({ part: p })),
    );
  const counters = new Map<string, number>();
  const refByGroup = new Map<string, string>();
  const refByPartId = new Map<string, string>();
  for (const { part } of ordered) {
    const lib = getLibraryPart(part.libraryPartId);
    if (part.powerSymbol || lib?.powerSymbol) continue;
    const groupKey = part.deviceGroupId ?? part.id;
    const existing = refByGroup.get(groupKey);
    if (existing) {
      refByPartId.set(part.id, existing);
      continue;
    }
    const prefix = lib?.refPrefix ?? (/^[A-Za-z]+/.exec(part.refDes)?.[0] || 'U');
    const nextIdx = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, nextIdx);
    const refDes = `${prefix}${String(nextIdx)}`;
    refByGroup.set(groupKey, refDes);
    refByPartId.set(part.id, refDes);
  }
  return mapAllParts(data, (p) => {
    const nextRef = refByPartId.get(p.id);
    return nextRef && nextRef !== p.refDes ? { ...p, refDes: nextRef } : p;
  });
}

/** Replaces a part instance with another compatible library part ID. */
export function replacePart(
  data: ElectronicsProjectData,
  partId: string,
  newLibraryPartId: string,
): ElectronicsProjectData {
  const nextLib = getLibraryPart(newLibraryPartId);
  if (!nextLib) return data;
  return mapAllParts(data, (p) => {
    if (p.id !== partId) return p;
    const firstGate = nextLib.gates?.[0];
    return {
      ...p,
      libraryPartId: nextLib.id,
      packageVariant: undefined,
      pinSwaps: undefined,
      gateId: firstGate?.id,
      value: p.value || nextLib.defaultValue,
    };
  });
}

/** Changes a device's physical PCB package variant (applies across all gates of the device). */
export function changePackageVariant(
  data: ElectronicsProjectData,
  partId: string,
  packageVariantId: string,
): ElectronicsProjectData {
  let targetGroup: string | null = null;
  for (const s of data.sheets) {
    const found = s.parts.find((p) => p.id === partId);
    if (found) targetGroup = found.deviceGroupId ?? found.id;
  }
  if (!targetGroup) return data;
  return mapAllParts(data, (p) =>
    (p.deviceGroupId ?? p.id) === targetGroup ? { ...p, packageVariant: packageVariantId } : p,
  );
}

/** Sets or deletes one custom key/value attribute on a part. */
export function updatePartAttributes(
  data: ElectronicsProjectData,
  partId: string,
  key: string,
  value: string | null,
): ElectronicsProjectData {
  const cleanKey = key.trim();
  if (!cleanKey) return data;
  return mapAllParts(data, (p) => {
    if (p.id !== partId) return p;
    const base = p.attributes ?? {};
    const next =
      value === null || value.trim() === ''
        ? Object.fromEntries(Object.entries(base).filter(([k]) => k !== cleanKey))
        : { ...base, [cleanKey]: value.trim() };
    return { ...p, attributes: Object.keys(next).length > 0 ? next : undefined };
  });
}

/** Adds a named reusable attribute set to the project. */
export function addAttributeSet(
  data: ElectronicsProjectData,
  name: string,
  attributes: Readonly<Record<string, string>>,
): ElectronicsProjectData {
  const clean = name.trim();
  if (!clean) return data;
  const set: ElectronicsAttributeSet = { id: makeId('aset'), name: clean, attributes };
  return { ...data, attributeSets: [...(data.attributeSets ?? []), set] };
}

/** Merges a saved attribute set onto one schematic part instance. */
export function applyAttributeSet(
  data: ElectronicsProjectData,
  partId: string,
  setId: string,
): ElectronicsProjectData {
  const found = (data.attributeSets ?? []).find((s) => s.id === setId);
  if (!found) return data;
  return mapAllParts(data, (p) =>
    p.id === partId ? { ...p, attributes: { ...(p.attributes ?? {}), ...found.attributes } } : p,
  );
}

/** Adds a new assembly variant and activates it. */
export function addAssemblyVariant(
  data: ElectronicsProjectData,
  name: string,
): { readonly data: ElectronicsProjectData; readonly variantId: string } {
  const clean = name.trim() || `Variant ${String((data.variants?.length ?? 0) + 1)}`;
  const variantId = makeId('var');
  const existing = data.variants ?? [{ id: 'var-default', name: 'Default', overrides: {} }];
  const added: ElectronicsAssemblyVariant = { id: variantId, name: clean, overrides: {} };
  return {
    data: { ...data, variants: [...existing, added], activeVariantId: variantId },
    variantId,
  };
}

/** Switches the active assembly variant. */
export function setActiveVariant(
  data: ElectronicsProjectData,
  variantId: string,
): ElectronicsProjectData {
  return { ...data, activeVariantId: variantId };
}

/** Updates one device's override inside the active assembly variant (or base `dnp`). */
export function setVariantPartOverride(
  data: ElectronicsProjectData,
  partId: string,
  override: ElectronicsVariantPartOverride,
): ElectronicsProjectData {
  let targetKey = partId;
  for (const s of data.sheets) {
    const found = s.parts.find((p) => p.id === partId);
    if (found) targetKey = found.deviceGroupId ?? found.id;
  }
  const activeId = data.activeVariantId;
  if (!activeId || activeId === 'var-default' || !data.variants?.some((v) => v.id === activeId)) {
    return mapAllParts(data, (p) =>
      (p.deviceGroupId ?? p.id) === targetKey
        ? {
            ...p,
            ...(override.dnp !== undefined ? { dnp: override.dnp } : {}),
            ...(override.value !== undefined ? { value: override.value } : {}),
            ...(override.mpn !== undefined ? { mpn: override.mpn } : {}),
          }
        : p,
    );
  }
  return {
    ...data,
    variants: data.variants.map((v) =>
      v.id === activeId
        ? {
            ...v,
            overrides: {
              ...v.overrides,
              [targetKey]: { ...v.overrides[targetKey], ...override },
            },
          }
        : v,
    ),
  };
}

/** Resolves effective `value`, `mpn`, `dnp`, and merged `attributes` for the active variant. */
export function resolveEffectivePartFields(
  data: ElectronicsProjectData,
  part: SchematicPartInstance,
  variantId?: string,
): {
  readonly value: string;
  readonly mpn: string;
  readonly dnp: boolean;
  readonly attributes: Readonly<Record<string, string>>;
} {
  const activeId = variantId ?? data.activeVariantId;
  const variant = activeId ? data.variants?.find((v) => v.id === activeId) : undefined;
  const ov = variant?.overrides[part.deviceGroupId ?? part.id];
  return {
    value: ov?.value ?? part.value,
    mpn: ov?.mpn ?? part.mpn,
    dnp: ov?.dnp ?? Boolean(part.dnp),
    attributes: { ...(part.attributes ?? {}), ...(ov?.attributes ?? {}) },
  };
}
