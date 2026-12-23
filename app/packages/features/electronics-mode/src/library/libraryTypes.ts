import type { CustomFootprintModel3D, ElectronicsPinDirection } from '@3da/core';

/** Category tab inside the offline starter library panel. */
export type ElectronicsLibraryCategory =
  'all' | 'passives' | 'connectors' | 'discretes' | 'ics' | 'power' | 'mechanical';

/** One pin definition on a clean-room schematic symbol (local mm coords around symbol origin). */
export type SymbolPin = {
  readonly number: string;
  readonly name: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly direction: ElectronicsPinDirection;
  readonly showName?: boolean | undefined;
  readonly showNumber?: boolean | undefined;
};

/** Simple vector primitive drawn for a schematic symbol in local mm coords. */
export type SymbolGraphic =
  | {
      readonly kind: 'rect';
      readonly xMm: number;
      readonly yMm: number;
      readonly wMm: number;
      readonly hMm: number;
      readonly fill?: boolean | undefined;
    }
  | {
      readonly kind: 'line';
      readonly x1Mm: number;
      readonly y1Mm: number;
      readonly x2Mm: number;
      readonly y2Mm: number;
    }
  | {
      readonly kind: 'circle';
      readonly cxMm: number;
      readonly cyMm: number;
      readonly rMm: number;
      readonly fill?: boolean | undefined;
    }
  | {
      readonly kind: 'poly';
      readonly points: readonly { readonly xMm: number; readonly yMm: number }[];
      readonly closed?: boolean | undefined;
      readonly fill?: boolean | undefined;
    };

/** One pad on the clean-room 2D PCB footprint (in mm relative to footprint center). */
export type FootprintPad = {
  readonly number: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly wMm: number;
  readonly hMm: number;
  readonly kind: 'smd' | 'tht' | 'npth';
  readonly drillMm?: number | undefined;
  readonly shape?: 'rect' | 'round' | 'oval' | undefined;
};

/** Simple parametric 3D body primitive bundled with each starter part (used in Phase 5). */
export type Part3DPrimitive = {
  readonly shape: 'box' | 'cylinder' | 'disc' | 'connector' | 'module';
  readonly wMm: number;
  readonly dMm: number;
  readonly hMm: number;
  readonly colorHex: string;
};

/** One gate symbol belonging to a multi-gate IC (e.g. dual op-amp A/B + PWR). */
export type LibraryGateDef = {
  readonly id: string;
  readonly suffix: string;
  readonly pins: readonly SymbolPin[];
  readonly graphics: readonly SymbolGraphic[];
  readonly bodyWidthMm: number;
  readonly bodyHeightMm: number;
  readonly swappableGroup?: string | undefined;
  readonly swappablePinGroups?: readonly (readonly string[])[] | undefined;
};

/** Alternate physical footprint/3D package option for the same logical part. */
export type LibraryPackageVariant = {
  readonly id: string;
  readonly footprintId: string;
  readonly footprintPads: readonly FootprintPad[];
  readonly primitive3d: Part3DPrimitive;
};

/** Complete clean-room MIT starter library part bundling symbol, footprint, and 3D primitive. */
export type ElectronicsLibraryPart = {
  readonly id: string;
  readonly name: string;
  readonly category: Exclude<ElectronicsLibraryCategory, 'all'>;
  readonly refPrefix: string;
  readonly defaultValue: string;
  readonly footprintId: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly powerSymbol?: boolean | undefined;
  readonly netOverride?: string | undefined;
  readonly pins: readonly SymbolPin[];
  readonly graphics: readonly SymbolGraphic[];
  readonly bodyWidthMm: number;
  readonly bodyHeightMm: number;
  readonly footprintPads: readonly FootprintPad[];
  readonly primitive3d: Part3DPrimitive;
  readonly gates?: readonly LibraryGateDef[] | undefined;
  readonly packageVariants?: readonly LibraryPackageVariant[] | undefined;
  readonly swappablePinGroups?: readonly (readonly string[])[] | undefined;
  readonly pinToPadMap?: Readonly<Record<string, string>> | undefined;
  readonly model3d?: CustomFootprintModel3D | undefined;
  readonly isCustom?: boolean | undefined;
  readonly version?: number | undefined;
};

export const LIBRARY_CATEGORIES: readonly {
  readonly id: ElectronicsLibraryCategory;
  readonly label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'passives', label: 'Passives' },
  { id: 'connectors', label: 'Conn' },
  { id: 'discretes', label: 'Discrete' },
  { id: 'ics', label: 'IC/MCU' },
  { id: 'power', label: 'Power' },
  { id: 'mechanical', label: 'Mech' },
];
