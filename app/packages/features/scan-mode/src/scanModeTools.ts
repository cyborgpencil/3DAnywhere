import type { LeftRailPartAction } from '@3da/ui';

export type ScanToolId =
  | 'import'
  | 'layers'
  | 'select'
  | 'align'
  | 'measure'
  | 'crop'
  | 'clean'
  | 'repair'
  | 'decimate'
  | 'remesh'
  | 'reconstruct'
  | 'slice'
  | 'sketch-3d'
  | 'surface';

export type ScanModeRailHandlers = {
  readonly activeTool: ScanToolId | null;
  readonly hasScan: boolean;
  readonly hasMesh: boolean;
  readonly onOpenImport: () => void;
  readonly onOpenLayers?: (() => void) | undefined;
  readonly onOpenSelect?: (() => void) | undefined;
  readonly onOpenAlign?: (() => void) | undefined;
  readonly onOpenMeasure?: (() => void) | undefined;
  readonly onOpenCrop: () => void;
  readonly onOpenClean: () => void;
  readonly onOpenRepair?: (() => void) | undefined;
  readonly onOpenDecimate: () => void;
  readonly onOpenRemesh: () => void;
  readonly onOpenReconstruct: () => void;
  readonly onOpenSlice: () => void;
  readonly onOpenSketch3d?: (() => void) | undefined;
  readonly onOpenSurface?: (() => void) | undefined;
  readonly onConvertToMesh: () => void;
};

function scanAction(
  id: string,
  testId: string,
  label: string,
  tooltipLabel: string,
  icon: LeftRailPartAction['icon'],
  enabled: boolean,
  active: boolean,
  disabledReason: string,
  onTap: () => void,
): LeftRailPartAction {
  return {
    id,
    testId,
    label,
    tooltipLabel,
    icon,
    enabled,
    active,
    disabledReason,
    onTap,
  };
}

function makeOptionalTopActions(
  h: ScanModeRailHandlers,
  noScan: string,
): readonly LeftRailPartAction[] {
  const out: LeftRailPartAction[] = [];
  if (h.onOpenLayers) {
    out.push(
      scanAction(
        'scan.layers',
        'rail-scan-layers',
        'Layers',
        'Manage scan visibility, lock, color, and opacity',
        'layers',
        true,
        h.activeTool === 'layers',
        noScan,
        h.onOpenLayers,
      ),
    );
  }
  if (h.onOpenSelect) {
    out.push(
      scanAction(
        'scan.select',
        'rail-scan-select',
        'Select',
        'Select scan regions (grow, brush, lasso, piece)',
        'lasso',
        h.hasScan,
        h.activeTool === 'select',
        noScan,
        h.onOpenSelect,
      ),
    );
  }
  return out;
}

function makeAlignMeasureActions(
  h: ScanModeRailHandlers,
  noScan: string,
): readonly LeftRailPartAction[] {
  const items: LeftRailPartAction[] = [];
  if (h.onOpenAlign) {
    items.push(
      scanAction(
        'scan.align',
        'rail-scan-align',
        'Align',
        'Manual transform and 3-2-1 datum alignment',
        'align',
        h.hasScan,
        h.activeTool === 'align',
        noScan,
        h.onOpenAlign,
      ),
    );
  }
  if (h.onOpenMeasure) {
    items.push(
      scanAction(
        'scan.measure',
        'rail-scan-measure',
        'Measure',
        'Distance, angle, radius, gap, and caliper calibration',
        'measure',
        h.hasScan,
        h.activeTool === 'measure',
        noScan,
        h.onOpenMeasure,
      ),
    );
  }
  return items;
}

function makePrimaryScanActions(
  h: ScanModeRailHandlers,
  noScan: string,
): readonly LeftRailPartAction[] {
  return [
    scanAction(
      'scan.import',
      'rail-scan-import',
      'Import',
      'Import scans (STL, OBJ, PLY, XYZ)',
      'extrude',
      true,
      h.activeTool === 'import',
      noScan,
      h.onOpenImport,
    ),
    ...makeOptionalTopActions(h, noScan),
    ...makeAlignMeasureActions(h, noScan),
    scanAction(
      'scan.crop',
      'rail-scan-crop',
      'Crop',
      'Crop point cloud bounding box',
      'rect',
      h.hasScan,
      h.activeTool === 'crop',
      noScan,
      h.onOpenCrop,
    ),
    scanAction(
      'scan.clean',
      'rail-scan-clean',
      'Clean',
      'Remove statistical outlier points',
      'trim',
      h.hasScan,
      h.activeTool === 'clean',
      noScan,
      h.onOpenClean,
    ),
    ...(h.onOpenRepair
      ? [
          scanAction(
            'scan.repair',
            'rail-scan-repair',
            'Repair',
            'Analyze and repair holes, normals, and smoothing',
            'modify',
            h.hasScan && h.hasMesh,
            h.activeTool === 'repair',
            h.hasScan ? 'Reconstruct surface mesh first' : noScan,
            h.onOpenRepair,
          ),
        ]
      : []),
    scanAction(
      'scan.decimate',
      'rail-scan-decimate',
      'Decimate',
      'Downsample points or decimate mesh',
      'chamfer',
      h.hasScan,
      h.activeTool === 'decimate',
      noScan,
      h.onOpenDecimate,
    ),
  ];
}

function makeSurfaceScanActions(
  h: ScanModeRailHandlers,
  noScan: string,
  noMesh: string,
): readonly LeftRailPartAction[] {
  const out: LeftRailPartAction[] = [];
  if (h.onOpenSketch3d) {
    out.push(
      scanAction(
        'scan.sketch3d',
        'rail-scan-sketch3d',
        '3D Sketch',
        'Draw 3D sketch snapped to mesh via BVH',
        'spline',
        h.hasScan,
        h.activeTool === 'sketch-3d',
        noScan,
        h.onOpenSketch3d,
      ),
    );
  }
  if (h.onOpenSurface) {
    out.push(
      scanAction(
        'scan.surface',
        'rail-scan-surface',
        'Surface',
        'Fit, trim, and thicken organic surface patches',
        'shell',
        h.hasScan && h.hasMesh,
        h.activeTool === 'surface',
        noMesh,
        h.onOpenSurface,
      ),
    );
  }
  return out;
}

function makeMeshScanActions(
  h: ScanModeRailHandlers,
  noScan: string,
): readonly LeftRailPartAction[] {
  const noMesh = h.hasScan ? 'Reconstruct surface mesh first' : noScan;
  return [
    scanAction(
      'scan.remesh',
      'rail-scan-remesh',
      'Remesh',
      'Isotropic remesh reconstructed surface',
      'fillet',
      h.hasScan && h.hasMesh,
      h.activeTool === 'remesh',
      noMesh,
      h.onOpenRemesh,
    ),
    scanAction(
      'scan.reconstruct',
      'rail-scan-reconstruct',
      'Reconstruct',
      'Reconstruct watertight surface mesh',
      'shell',
      h.hasScan,
      h.activeTool === 'reconstruct',
      noScan,
      h.onOpenReconstruct,
    ),
    scanAction(
      'scan.slice',
      'rail-scan-slice',
      'Slice',
      'Extract planar section loops to Sketch',
      'split',
      h.hasScan,
      h.activeTool === 'slice',
      noScan,
      h.onOpenSlice,
    ),
    ...makeSurfaceScanActions(h, noScan, noMesh),
    scanAction(
      'scan.toMesh',
      'rail-scan-to-mesh',
      'To Mesh',
      'Convert scan and export STL/3MF mesh',
      'boolean',
      h.hasScan,
      false,
      noScan,
      h.onConvertToMesh,
    ),
  ];
}

/** Builds the Scan Mode (Alt+5) left-rail actions matching design/scan-mode/mockups/. */
export function buildScanModeRailActions(h: ScanModeRailHandlers): readonly LeftRailPartAction[] {
  const noScan = 'Import a PLY, OBJ, or XYZ scan first';
  return [...makePrimaryScanActions(h, noScan), ...makeMeshScanActions(h, noScan)];
}
