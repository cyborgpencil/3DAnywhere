import { CONNECTORS_LIBRARY } from './connectorsLibrary';
import { DISCRETES_IC_LIBRARY } from './discretesIcLibrary';
import {
  LIBRARY_CATEGORIES,
  type ElectronicsLibraryCategory,
  type ElectronicsLibraryPart,
  type FootprintPad,
  type Part3DPrimitive,
  type SymbolGraphic,
  type SymbolPin,
} from './libraryTypes';
import { PASSIVES_LIBRARY } from './passivesLibrary';
import { POWER_MECHANICAL_LIBRARY } from './powerMechanicalLibrary';

export {
  LIBRARY_CATEGORIES,
  type ElectronicsLibraryCategory,
  type ElectronicsLibraryPart,
  type FootprintPad,
  type Part3DPrimitive,
  type SymbolGraphic,
  type SymbolPin,
};

/** 76 clean-room MIT offline starter parts (symbol + 2D footprint + simple 3D primitive). */
export const STARTER_LIBRARY_PARTS: readonly ElectronicsLibraryPart[] = [
  ...PASSIVES_LIBRARY,
  ...CONNECTORS_LIBRARY,
  ...DISCRETES_IC_LIBRARY,
  ...POWER_MECHANICAL_LIBRARY,
];

const PART_BY_ID = new Map<string, ElectronicsLibraryPart>(
  STARTER_LIBRARY_PARTS.map((part) => [part.id, part]),
);

/** Looks up one curated starter part by id. */
export function getLibraryPart(id: string): ElectronicsLibraryPart | undefined {
  return PART_BY_ID.get(id);
}

/** Filters starter parts by text query and category. */
export function searchLibraryParts(
  query: string,
  category: ElectronicsLibraryCategory = 'all',
): readonly ElectronicsLibraryPart[] {
  const needle = query.trim().toLowerCase();
  return STARTER_LIBRARY_PARTS.filter((part) => {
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
