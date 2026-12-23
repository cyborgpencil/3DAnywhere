import type { ElectronicsPinDirection } from './electronicsTypes';

/** Category key for custom and starter Electronics Mode library parts. */
export type CustomLibraryCategory =
  'passives' | 'connectors' | 'discretes' | 'ics' | 'power' | 'mechanical';

/** One pin on a schematic symbol (local mm around symbol origin). */
export type CustomSymbolPin = {
  readonly number: string;
  readonly name: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly direction: ElectronicsPinDirection;
  readonly showName?: boolean | undefined;
  readonly showNumber?: boolean | undefined;
};

/** One vector primitive on a schematic symbol (local mm). */
export type CustomSymbolGraphic =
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

/** One pad on a 2D PCB footprint (local mm relative to footprint center). */
export type CustomFootprintPad = {
  readonly number: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly wMm: number;
  readonly hMm: number;
  readonly kind: 'smd' | 'tht' | 'npth';
  readonly drillMm?: number | undefined;
  readonly shape?: 'rect' | 'round' | 'oval' | undefined;
};

/** Parametric 3D body primitive bundled with a library part. */
export type CustomPart3DPrimitive = {
  readonly shape: 'box' | 'cylinder' | 'disc' | 'connector' | 'module';
  readonly wMm: number;
  readonly dMm: number;
  readonly hMm: number;
  readonly colorHex: string;
};

/** Metadata for an imported per-footprint STEP or GLB 3D model. */
export type CustomFootprintModel3D = {
  readonly modelId: string;
  readonly fileName: string;
  readonly format: 'step' | 'glb';
  readonly offsetMm: { readonly xMm: number; readonly yMm: number; readonly zMm: number };
  readonly rotationDeg: { readonly x: number; readonly y: number; readonly z: number };
  readonly scale: number;
  readonly boundsMm: { readonly wMm: number; readonly dMm: number; readonly hMm: number };
  readonly triangleCount: number;
  readonly colorHex?: string | undefined;
};

/** Alternate physical footprint and 3D package option for a custom device. */
export type CustomPackageVariant = {
  readonly id: string;
  readonly footprintId: string;
  readonly footprintPads: readonly CustomFootprintPad[];
  readonly primitive3d: CustomPart3DPrimitive;
  readonly model3d?: CustomFootprintModel3D | undefined;
};

/** User-authored, IPC-generated, or imported library device stored in Schema 18. */
export type CustomElectronicsPart = {
  readonly id: string;
  readonly name: string;
  readonly category: CustomLibraryCategory;
  readonly refPrefix: string;
  readonly defaultValue: string;
  readonly footprintId: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly pins: readonly CustomSymbolPin[];
  readonly graphics: readonly CustomSymbolGraphic[];
  readonly bodyWidthMm: number;
  readonly bodyHeightMm: number;
  readonly footprintPads: readonly CustomFootprintPad[];
  readonly primitive3d: CustomPart3DPrimitive;
  readonly pinToPadMap?: Readonly<Record<string, string>> | undefined;
  readonly packageVariants?: readonly CustomPackageVariant[] | undefined;
  readonly model3d?: CustomFootprintModel3D | undefined;
  readonly source?: 'user' | 'ipc' | 'eagle' | 'kicad' | 'json' | undefined;
  readonly version: number;
};

/** Hierarchical sheet port direction for parent-child sub-sheet links. */
export type SchematicPortDirection = 'input' | 'output' | 'bidirectional' | 'power';

/** Named port placed on a child schematic sheet to expose a net upward. */
export type SchematicPort = {
  readonly id: string;
  readonly name: string;
  readonly direction: SchematicPortDirection;
  readonly xMm: number;
  readonly yMm: number;
  readonly netId: string;
};

/** Port pin exposed on a hierarchical module block instance on a parent sheet. */
export type SchematicModulePortPin = {
  readonly id: string;
  readonly name: string;
  readonly direction: SchematicPortDirection;
  readonly relXMm: number;
  readonly relYMm: number;
  readonly netId: string;
};

/** Hierarchical module block placed on a parent sheet pointing to a child sheet. */
export type SchematicModuleInstance = {
  readonly id: string;
  readonly name: string;
  readonly targetSheetId: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly wMm: number;
  readonly hMm: number;
  readonly ports: readonly SchematicModulePortPin[];
};
