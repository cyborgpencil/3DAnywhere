import type {
  CustomElectronicsPart,
  CustomFootprintModel3D,
  ElectronicsSimulationConfig,
  SchematicModuleInstance,
  SchematicPort,
} from './electronicsLibraryTypes';
import type { NodeId } from './ids';

export * from './electronicsLibraryTypes';

/** Display and grid unit system used inside Electronics Mode. */
export type ElectronicsUnits = 'mm' | 'mil' | 'in';

/** Electrical pin direction used by netlist synthesis and Phase 2 ERC. */
export type ElectronicsPinDirection =
  | 'passive'
  | 'input'
  | 'output'
  | 'bidirectional'
  | 'power_in'
  | 'power_out'
  | 'open_collector'
  | 'nc';

/** Orthogonal rotation angles supported on schematic symbols and PCB footprints. */
export type ElectronicsRotationDeg = 0 | 90 | 180 | 270;

/** 2D point in millimetres for schematic and PCB geometry. */
export type ElectronicsPointMm = {
  readonly xMm: number;
  readonly yMm: number;
};

/** Sheet paper size for schematic frame and title block rendering. */
export type SchematicPaperSize = 'A4' | 'A3' | 'Letter';

/** Schematic sheet border frame and title block metadata. */
export type SchematicTitleBlock = {
  readonly title: string;
  readonly revision: string;
  readonly author: string;
  readonly date: string;
  readonly frameVisible: boolean;
  readonly paperSize: SchematicPaperSize;
};

/** Ranged bus segment drawn across a schematic sheet (e.g. `DATA[0..7]`). */
export type SchematicBus = {
  readonly id: string;
  readonly name: string;
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
};

/** Named reusable attribute set that can be applied to schematic parts. */
export type ElectronicsAttributeSet = {
  readonly id: string;
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
};

/** Per-device override stored inside an assembly variant. */
export type ElectronicsVariantPartOverride = {
  readonly dnp?: boolean | undefined;
  readonly value?: string | undefined;
  readonly mpn?: string | undefined;
  readonly attributes?: Readonly<Record<string, string>> | undefined;
};

/** Named assembly variant (e.g. `Default`, `No-Debug`) overriding DNP, Value, MPN, or attributes. */
export type ElectronicsAssemblyVariant = {
  readonly id: string;
  readonly name: string;
  readonly overrides: Readonly<Record<string, ElectronicsVariantPartOverride>>;
};

/** One placed symbol or power/ground helper on a schematic sheet. */
export type SchematicPartInstance = {
  readonly id: string;
  readonly libraryPartId: string;
  readonly refDes: string;
  readonly value: string;
  readonly mpn: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly rotationDeg: ElectronicsRotationDeg;
  readonly mirrored: boolean;
  readonly powerSymbol?: boolean | undefined;
  readonly netOverride?: string | undefined;
  readonly attributes?: Readonly<Record<string, string>> | undefined;
  readonly gateId?: string | undefined;
  readonly deviceGroupId?: string | undefined;
  readonly pinSwaps?: Readonly<Record<string, string>> | undefined;
  readonly packageVariant?: string | undefined;
  readonly dnp?: boolean | undefined;
};

/** One orthogonal or straight wire segment on a schematic sheet. */
export type SchematicWire = {
  readonly id: string;
  readonly netId: string;
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
};

/** Junction dot connecting crossing or T-intersecting wires on a schematic sheet. */
export type SchematicJunction = {
  readonly id: string;
  readonly netId: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly auto: boolean;
};

/** Net name label placed on a wire or pin endpoint. */
export type SchematicNetLabel = {
  readonly id: string;
  readonly netId: string;
  readonly name: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly rotationDeg: ElectronicsRotationDeg;
};

/** Explicit No-Connect (`X`) marker silencing unconnected-pin ERC checks. */
export type SchematicNoConnect = {
  readonly id: string;
  readonly xMm: number;
  readonly yMm: number;
};

/** One schematic sheet (Phase 1 uses Sheet 1; Phase 2 extends to multi-sheet & buses). */
export type SchematicSheet = {
  readonly id: string;
  readonly name: string;
  readonly index: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly parts: readonly SchematicPartInstance[];
  readonly wires: readonly SchematicWire[];
  readonly junctions: readonly SchematicJunction[];
  readonly netLabels: readonly SchematicNetLabel[];
  readonly noConnects: readonly SchematicNoConnect[];
  readonly titleBlock?: SchematicTitleBlock | undefined;
  readonly buses?: readonly SchematicBus[] | undefined;
  readonly ports?: readonly SchematicPort[] | undefined;
  readonly modules?: readonly SchematicModuleInstance[] | undefined;
};

/** Canonical connection from a net to one schematic part pin. */
export type ElectronicsNetPinRef = {
  readonly partId: string;
  readonly refDes: string;
  readonly pinNumber: string;
  readonly pinName: string;
};

/** Design rule class assigned to one or more nets. */
export type ElectronicsNetClass = {
  readonly id: string;
  readonly name: string;
  readonly traceWidthMm: number;
  readonly clearanceMm: number;
  readonly viaDrillMm: number;
  readonly viaDiameterMm: number;
  readonly color: string;
};

/** Unified net shared by schematic, netlist, 2D PCB, and 3D PCB. */
export type ElectronicsNet = {
  readonly id: string;
  readonly name: string;
  readonly classId: string;
  readonly isPower: boolean;
  readonly pins: readonly ElectronicsNetPinRef[];
};

/** PCB footprint instance synced by `partId` with its schematic symbol. */
export type PcbFootprintInstance = {
  readonly id: string;
  readonly partId: string;
  readonly refDes: string;
  readonly value: string;
  readonly footprintId: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly rotationDeg: ElectronicsRotationDeg;
  readonly side: 'top' | 'bottom';
  readonly locked: boolean;
  readonly customModel3d?: CustomFootprintModel3D | undefined;
};

/** One routed copper segment on the 2D PCB. */
export type PcbTraceSegment = {
  readonly id: string;
  readonly netId: string;
  readonly layer: 'top' | 'bottom' | 'in1' | 'in2';
  readonly widthMm: number;
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
};

/** Supported PCB via fabrication structures. */
export type PcbViaKind = 'through' | 'blind' | 'buried' | 'micro';

/** One plated through-hole, blind, buried, or micro via connecting PCB copper layers. */
export type PcbVia = {
  readonly id: string;
  readonly netId: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly drillMm: number;
  readonly diameterMm: number;
  readonly viaKind?: PcbViaKind | undefined;
  readonly startLayer?: PcbCopperLayer | undefined;
  readonly endLayer?: PcbCopperLayer | undefined;
};

/** Differential pair routing rule linking two coupled signal nets. */
export type PcbDiffPairRule = {
  readonly id: string;
  readonly name: string;
  readonly positiveNetId: string;
  readonly negativeNetId: string;
  readonly traceWidthMm: number;
  readonly gapMm: number;
  readonly maxSkewMm: number;
  readonly targetImpedanceOhm?: number | undefined;
};

/** Panelization array settings for multi-board fabrication panels. */
export type PcbPanelizationConfig = {
  readonly enabled: boolean;
  readonly cols: number;
  readonly rows: number;
  readonly gapMm: number;
  readonly breakawayKind: 'v-score' | 'mouse-bites';
  readonly railWidthMm: number;
  readonly fiducials: boolean;
};

/** Built-in DRC preset identifiers. */
export type ElectronicsDrcPresetId = 'fab-standard' | 'shop-cnc';

/** Copper weight options for PCB traces and IPC-2152/2221 ampacity calculations. */
export type PcbCopperWeightOz = 0.5 | 1 | 2;

/** Internal board cutout polygon (e.g. connector opening or slot) inside the board outline. */
export type PcbCutout = {
  readonly id: string;
  readonly name: string;
  readonly pointsMm: readonly ElectronicsPointMm[];
};

/** Non-plated or plated mounting hole placed manually or synced from a mechanical sketch. */
export type PcbMountingHole = {
  readonly id: string;
  readonly name: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly drillMm: number;
  readonly padDiameterMm?: number | undefined;
  readonly plated: boolean;
  readonly locked: boolean;
};

/** Copper layers available on 1-, 2-, and 4-layer PCBs. */
export type PcbCopperLayer = 'top' | 'in1' | 'in2' | 'bottom';

/** Filled copper pour zone computed via clipper2-ts booleans. */
export type PcbCopperPour = {
  readonly id: string;
  readonly name: string;
  readonly netId: string;
  readonly layer: PcbCopperLayer;
  readonly outlineMm: readonly ElectronicsPointMm[];
  readonly fillStyle: 'solid' | 'hatched';
  readonly hatchSpacingMm?: number | undefined;
  readonly isolateMm: number;
  readonly thermalRelief: boolean;
  readonly thermalSpokeWidthMm?: number | undefined;
  readonly removeOrphans: boolean;
  readonly rank: number;
};

/** Keepout / restrict zone blocking copper, vias, or footprint placement. */
export type PcbKeepoutZone = {
  readonly id: string;
  readonly name: string;
  readonly layer: PcbCopperLayer | 'all';
  readonly kind: 'copper' | 'via' | 'placement';
  readonly pointsMm: readonly ElectronicsPointMm[];
};

/** Optional 2-sided CNC flip alignment dowel hole placed on the board centerline (NPTH). */
export type PcbFlipDowelHole = {
  readonly id: string;
  readonly name: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly drillMm: number;
};

/** Reusable modular sub-circuit Design Block stored inside an Electronics project. */
export type ElectronicsDesignBlock = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly parts: readonly SchematicPartInstance[];
  readonly wires: readonly SchematicWire[];
  readonly netLabels: readonly SchematicNetLabel[];
};

/** 2D PCB layout data synced with the unified netlist (populated in Phases 3-7). */
export type ElectronicsPcb2D = {
  readonly boardOutlineMm: readonly ElectronicsPointMm[];
  readonly linkedSketchId: NodeId | null;
  readonly layerCount: 1 | 2 | 4;
  readonly drcPreset: ElectronicsDrcPresetId;
  readonly footprints: readonly PcbFootprintInstance[];
  readonly traces: readonly PcbTraceSegment[];
  readonly vias: readonly PcbVia[];
  readonly cutouts?: readonly PcbCutout[] | undefined;
  readonly mountingHoles?: readonly PcbMountingHole[] | undefined;
  readonly silkscreenVisible?: boolean | undefined;
  readonly copperWeightOz?: PcbCopperWeightOz | undefined;
  readonly pours?: readonly PcbCopperPour[] | undefined;
  readonly keepouts?: readonly PcbKeepoutZone[] | undefined;
  readonly teardropsEnabled?: boolean | undefined;
  readonly flipDowels?: readonly PcbFlipDowelHole[] | undefined;
  readonly diffPairs?: readonly PcbDiffPairRule[] | undefined;
  readonly panelization?: PcbPanelizationConfig | undefined;
};

/** 3D PCB enclosure-sync metadata (populated in Phase 5). */
export type ElectronicsPcb3D = {
  readonly thicknessMm: number;
  readonly solderMaskColor: string;
  readonly silkscreenColor: string;
  readonly linkedEnclosureBodyIds: readonly NodeId[];
  readonly syncedAt?: number | undefined;
  readonly boardOffsetZMm?: number | undefined;
  readonly minClearanceMm?: number | undefined;
  readonly showCopper?: boolean | undefined;
  readonly showSilkscreen?: boolean | undefined;
  readonly showComponents?: boolean | undefined;
  readonly showInPartMode?: boolean | undefined;
};

/** Unified Schema 18 Electronics project payload stored on `ProjectDocument.electronics`. */
export type ElectronicsProjectData = {
  readonly version: 1;
  readonly units: ElectronicsUnits;
  readonly gridMm: number;
  readonly activeSheetId: string;
  readonly sheets: readonly SchematicSheet[];
  readonly netClasses: readonly ElectronicsNetClass[];
  readonly nets: readonly ElectronicsNet[];
  readonly pcb2d: ElectronicsPcb2D;
  readonly pcb3d: ElectronicsPcb3D;
  readonly attributeSets?: readonly ElectronicsAttributeSet[] | undefined;
  readonly variants?: readonly ElectronicsAssemblyVariant[] | undefined;
  readonly activeVariantId?: string | undefined;
  readonly designBlocks?: readonly ElectronicsDesignBlock[] | undefined;
  readonly customLibrary?: readonly CustomElectronicsPart[] | undefined;
  readonly simulation?: ElectronicsSimulationConfig | undefined;
};

/** Default unified Electronics project state (1 blank A4-proportioned schematic sheet). */
export function createDefaultElectronicsProjectData(): ElectronicsProjectData {
  const sheetId = 'sheet-1';
  return {
    version: 1,
    units: 'mm',
    gridMm: 2.54,
    activeSheetId: sheetId,
    sheets: [
      {
        id: sheetId,
        name: 'Sheet 1',
        index: 0,
        widthMm: 210,
        heightMm: 148,
        parts: [],
        wires: [],
        junctions: [],
        netLabels: [],
        noConnects: [],
      },
    ],
    netClasses: [
      {
        id: 'nc-default',
        name: 'Default',
        traceWidthMm: 0.25,
        clearanceMm: 0.2,
        viaDrillMm: 0.3,
        viaDiameterMm: 0.6,
        color: '#2ec4c6',
      },
      {
        id: 'nc-power',
        name: 'Power',
        traceWidthMm: 0.6,
        clearanceMm: 0.25,
        viaDrillMm: 0.4,
        viaDiameterMm: 0.8,
        color: '#ff9f1c',
      },
    ],
    nets: [],
    pcb2d: {
      boardOutlineMm: [
        { xMm: 0, yMm: 0 },
        { xMm: 60, yMm: 0 },
        { xMm: 60, yMm: 40 },
        { xMm: 0, yMm: 40 },
      ],
      linkedSketchId: null,
      layerCount: 2,
      drcPreset: 'fab-standard',
      footprints: [],
      traces: [],
      vias: [],
    },
    pcb3d: {
      thicknessMm: 1.6,
      solderMaskColor: '#1f5f3b',
      silkscreenColor: '#f2f4f5',
      linkedEnclosureBodyIds: [],
    },
  };
}
