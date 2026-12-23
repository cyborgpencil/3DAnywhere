import type {
  ElectronicsPointMm,
  ElectronicsRotationDeg,
  PcbCopperLayer,
} from './electronicsTypes';
import type { Vec3 } from './types';

/** Copper trace segment rendered on the retained 3D PCB overlay. */
export type Pcb3dOverlayTrace = {
  readonly id: string;
  readonly layer: PcbCopperLayer;
  readonly widthMm: number;
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
};

/** Copper pad rendered on the retained 3D PCB overlay. */
export type Pcb3dOverlayPad = {
  readonly id: string;
  readonly side: 'top' | 'bottom';
  readonly xMm: number;
  readonly yMm: number;
  readonly wMm: number;
  readonly hMm: number;
  readonly kind: 'smd' | 'tht' | 'npth';
  readonly drillMm?: number | undefined;
};

/** Through-hole via rendered on the retained 3D PCB overlay. */
export type Pcb3dOverlayVia = {
  readonly id: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly drillMm: number;
  readonly diameterMm: number;
};

/** Copper pour polygon rendered on the retained 3D PCB overlay. */
export type Pcb3dOverlayPour = {
  readonly id: string;
  readonly layer: PcbCopperLayer;
  readonly polygonsMm: readonly (readonly ElectronicsPointMm[])[];
};

/** Mounting hole or internal cutout polygon extruded through the 3D FR-4 substrate. */
export type Pcb3dOverlayHole = {
  readonly id: string;
  readonly pointsMm: readonly ElectronicsPointMm[];
};

/** Populated 3D component body rendered on top or bottom of the FR-4 board. */
export type Pcb3dOverlayComponent = {
  readonly id: string;
  readonly partId: string;
  readonly refDes: string;
  readonly shape: 'box' | 'cylinder' | 'disc' | 'connector' | 'module';
  readonly side: 'top' | 'bottom';
  readonly xMm: number;
  readonly yMm: number;
  readonly zBaseMm: number;
  readonly wMm: number;
  readonly dMm: number;
  readonly hMm: number;
  readonly rotationDeg: ElectronicsRotationDeg;
  readonly colorHex: string;
  readonly clashState?: 'clash' | 'warning' | undefined;
  readonly focused?: boolean | undefined;
  readonly customMesh?:
    | {
        readonly positionsMm: readonly number[];
        readonly indices: readonly number[];
      }
    | undefined;
};

/** Silkscreen box outline drawn in 3D space. */
export type Pcb3dOverlaySilkRect = {
  readonly id: string;
  readonly side: 'top' | 'bottom';
  readonly xMm: number;
  readonly yMm: number;
  readonly wMm: number;
  readonly dMm: number;
};

/** Enclosure clash or clearance-warning wireframe volume in world mm. */
export type Pcb3dOverlayClash = {
  readonly id: string;
  readonly refDes: string;
  readonly severity: 'clash' | 'warning';
  readonly boxMinMm: Vec3;
  readonly boxMaxMm: Vec3;
  readonly worldPointMm: Vec3;
  readonly message: string;
};

/**
 * Shared render specification passed from `@3da/app` / `features/electronics-mode`
 * to `@3da/render`'s retained `pcb3dLayer` with zero cross-layer boundary violations.
 */
export type Pcb3dOverlaySpec = {
  readonly boardOutlineMm: readonly ElectronicsPointMm[];
  readonly holes: readonly Pcb3dOverlayHole[];
  readonly boardOffsetZMm: number;
  readonly thicknessMm: number;
  readonly solderMaskColor: string;
  readonly silkscreenColor: string;
  readonly showCopper: boolean;
  readonly showSilkscreen: boolean;
  readonly showComponents: boolean;
  readonly traces: readonly Pcb3dOverlayTrace[];
  readonly pads: readonly Pcb3dOverlayPad[];
  readonly vias: readonly Pcb3dOverlayVia[];
  readonly pours: readonly Pcb3dOverlayPour[];
  readonly components: readonly Pcb3dOverlayComponent[];
  readonly silkRects: readonly Pcb3dOverlaySilkRect[];
  readonly clashes: readonly Pcb3dOverlayClash[];
};
