import type { CustomElectronicsPart, SchematicPartInstance } from '@3da/core';
import { CONNECTORS_LIBRARY } from './connectorsLibrary';
import { DISCRETES_IC_LIBRARY } from './discretesIcLibrary';
import {
  LIBRARY_CATEGORIES,
  type ElectronicsLibraryCategory,
  type ElectronicsLibraryPart,
  type FootprintPad,
  type LibraryGateDef,
  type LibraryPackageVariant,
  type Part3DPrimitive,
  type SymbolGraphic,
  type SymbolPin,
} from './libraryTypes';
import { MULTI_GATE_LIBRARY } from './multiGateLibrary';
import { PASSIVES_LIBRARY } from './passivesLibrary';
import { POWER_MECHANICAL_LIBRARY } from './powerMechanicalLibrary';

export {
  LIBRARY_CATEGORIES,
  type ElectronicsLibraryCategory,
  type ElectronicsLibraryPart,
  type FootprintPad,
  type LibraryGateDef,
  type LibraryPackageVariant,
  type Part3DPrimitive,
  type SymbolGraphic,
  type SymbolPin,
};

function enrichPassiveVariants(part: ElectronicsLibraryPart): ElectronicsLibraryPart {
  if (part.category !== 'passives') return part;
  const isNonPolar =
    part.id.startsWith('r-') || part.id.startsWith('l-') || /^c-(0603|0805|1206)/.test(part.id);
  const swappablePinGroups = isNonPolar ? [['1', '2']] : undefined;
  const match = /^(r|c|l|led|d)-(0603|0805|1206)$/.exec(part.id);
  if (!match) {
    return swappablePinGroups ? { ...part, swappablePinGroups } : part;
  }
  const kind = match[1] ?? 'r';
  const siblings = ['0603', '0805', '1206']
    .map((pkg) => PASSIVES_LIBRARY.find((p) => p.id === `${kind}-${pkg}`))
    .filter((p): p is ElectronicsLibraryPart => p !== undefined)
    .map((sib): LibraryPackageVariant => ({
      id: sib.footprintId,
      footprintId: sib.footprintId,
      footprintPads: sib.footprintPads,
      primitive3d: sib.primitive3d,
    }));
  return {
    ...part,
    ...(swappablePinGroups ? { swappablePinGroups } : {}),
    packageVariants: siblings,
  };
}

function enrichIcVariants(part: ElectronicsLibraryPart): ElectronicsLibraryPart {
  if (part.packageVariants || part.gates) return part;
  if (part.footprintId === 'DIP-8' || part.footprintId === 'SOIC-8') {
    const dip = DISCRETES_IC_LIBRARY.find((p) => p.footprintId === 'DIP-8');
    const soic = DISCRETES_IC_LIBRARY.find((p) => p.footprintId === 'SOIC-8');
    if (dip && soic) {
      return {
        ...part,
        packageVariants: [
          {
            id: dip.footprintId,
            footprintId: dip.footprintId,
            footprintPads: dip.footprintPads,
            primitive3d: dip.primitive3d,
          },
          {
            id: soic.footprintId,
            footprintId: soic.footprintId,
            footprintPads: soic.footprintPads,
            primitive3d: soic.primitive3d,
          },
        ],
      };
    }
  }
  return part;
}

/** 78 clean-room MIT offline starter parts (symbol + 2D footprint + simple 3D primitive). */
export const STARTER_LIBRARY_PARTS: readonly ElectronicsLibraryPart[] = [
  ...PASSIVES_LIBRARY.map(enrichPassiveVariants),
  ...CONNECTORS_LIBRARY,
  ...DISCRETES_IC_LIBRARY.map(enrichIcVariants),
  ...MULTI_GATE_LIBRARY,
  ...POWER_MECHANICAL_LIBRARY,
];

const PART_BY_ID = new Map<string, ElectronicsLibraryPart>(
  STARTER_LIBRARY_PARTS.map((part) => [part.id, part]),
);

let CUSTOM_PARTS_LIST: readonly ElectronicsLibraryPart[] = [];
const CUSTOM_PART_BY_ID = new Map<string, ElectronicsLibraryPart>();

/** Adapts a Schema 18 `CustomElectronicsPart` into an `ElectronicsLibraryPart`. */
export function adaptCustomPartToLibrary(part: CustomElectronicsPart): ElectronicsLibraryPart {
  return {
    id: part.id,
    name: part.name,
    category: part.category,
    refPrefix: part.refPrefix,
    defaultValue: part.defaultValue,
    footprintId: part.footprintId,
    description: part.description,
    keywords: part.keywords,
    pins: part.pins,
    graphics: part.graphics,
    bodyWidthMm: part.bodyWidthMm,
    bodyHeightMm: part.bodyHeightMm,
    footprintPads: part.footprintPads,
    primitive3d: part.primitive3d,
    packageVariants: part.packageVariants?.map((v) => ({
      id: v.id,
      footprintId: v.footprintId,
      footprintPads: v.footprintPads,
      primitive3d: v.primitive3d,
    })),
    pinToPadMap: part.pinToPadMap,
    model3d: part.model3d,
    isCustom: true,
    version: part.version,
  };
}

/** Syncs the active project's custom/imported library parts into the fast lookup map. */
export function syncCustomLibraryParts(parts: readonly CustomElectronicsPart[] | undefined): void {
  CUSTOM_PART_BY_ID.clear();
  if (!parts || parts.length === 0) {
    CUSTOM_PARTS_LIST = [];
    return;
  }
  const adapted = parts.map(adaptCustomPartToLibrary);
  CUSTOM_PARTS_LIST = adapted;
  for (const part of adapted) CUSTOM_PART_BY_ID.set(part.id, part);
}

/** Returns all library parts (custom parts first, overriding starter IDs when duplicated). */
export function getAllLibraryParts(
  customParts?: readonly CustomElectronicsPart[],
): readonly ElectronicsLibraryPart[] {
  const activeCustom = customParts ? customParts.map(adaptCustomPartToLibrary) : CUSTOM_PARTS_LIST;
  const customIds = new Set(activeCustom.map((p) => p.id));
  return [...activeCustom, ...STARTER_LIBRARY_PARTS.filter((p) => !customIds.has(p.id))];
}

/** Looks up one part by id (custom/imported parts take precedence over starter parts). */
export function getLibraryPart(
  id: string,
  customParts?: readonly CustomElectronicsPart[],
): ElectronicsLibraryPart | undefined {
  if (customParts) {
    const match = customParts.find((p) => p.id === id);
    if (match) return adaptCustomPartToLibrary(match);
  }
  return CUSTOM_PART_BY_ID.get(id) ?? PART_BY_ID.get(id);
}

/** Resolves a schematic pin number to its mapped PCB footprint pad number. */
export function resolvePinToPadNumber(lib: ElectronicsLibraryPart, pinNumber: string): string {
  return lib.pinToPadMap?.[pinNumber] ?? pinNumber;
}

/** Resolves the active gate symbol (pins, graphics, bounds) with any pin swaps applied. */
export function resolvePartActiveSymbol(
  part: Pick<SchematicPartInstance, 'gateId' | 'pinSwaps'>,
  lib: ElectronicsLibraryPart,
): {
  readonly pins: readonly SymbolPin[];
  readonly graphics: readonly SymbolGraphic[];
  readonly bodyWidthMm: number;
  readonly bodyHeightMm: number;
  readonly gateDef: LibraryGateDef | null;
} {
  const gateDef =
    lib.gates && lib.gates.length > 0
      ? (lib.gates.find((g) => g.id === part.gateId) ?? lib.gates[0] ?? null)
      : null;
  const rawPins = gateDef ? gateDef.pins : lib.pins;
  const swaps = part.pinSwaps;
  const pins = swaps
    ? rawPins.map((pin) => {
        const mapped = swaps[pin.number];
        return mapped ? { ...pin, number: mapped } : pin;
      })
    : rawPins;
  return {
    pins,
    graphics: gateDef ? gateDef.graphics : lib.graphics,
    bodyWidthMm: gateDef ? gateDef.bodyWidthMm : lib.bodyWidthMm,
    bodyHeightMm: gateDef ? gateDef.bodyHeightMm : lib.bodyHeightMm,
    gateDef,
  };
}

/** Resolves the effective PCB footprint ID respecting any `packageVariant` override. */
export function resolvePartFootprintId(
  part: Pick<SchematicPartInstance, 'packageVariant'>,
  lib: ElectronicsLibraryPart,
): string {
  if (!part.packageVariant || !lib.packageVariants) return lib.footprintId;
  return (
    lib.packageVariants.find((v) => v.id === part.packageVariant)?.footprintId ?? lib.footprintId
  );
}

/** Filters starter and custom parts by text query and category. */
export function searchLibraryParts(
  query: string,
  category: ElectronicsLibraryCategory = 'all',
  customParts?: readonly CustomElectronicsPart[],
): readonly ElectronicsLibraryPart[] {
  const needle = query.trim().toLowerCase();
  return getAllLibraryParts(customParts).filter((part) => {
    if (category !== 'all' && part.category !== category) return false;
    if (needle === '') return true;
    return (
      part.name.toLowerCase().includes(needle) ||
      part.id.toLowerCase().includes(needle) ||
      part.defaultValue.toLowerCase().includes(needle) ||
      part.footprintId.toLowerCase().includes(needle) ||
      part.keywords.some((kw) => kw.includes(needle))
    );
  });
}
