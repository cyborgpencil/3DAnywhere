import {
  DEFAULT_IMAGE_DPI,
  DEFAULT_MM_PER_PIXEL,
  formatLength,
  resolveImageSizeMm,
  type CameraState,
  type DisplayUnit,
  type ImageNode,
  type ImagePlacement,
  type NodeId,
  type PlaneNode,
  type PlaneSource,
  type ProjectDocument,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';

export type BasePlaneKey = 'XY' | 'XZ' | 'YZ';

export type ImagePlaneFrame = {
  readonly origin: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type FacePlaneInfo = {
  readonly originMm: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type FaceStatusResult =
  | { readonly ok: true; readonly plane: FacePlaneInfo }
  | { readonly ok: false; readonly reason: string; readonly message: string };

export type SelectedFacePickResult =
  | {
      readonly ok: true;
      readonly label: string;
      readonly featureId: NodeId;
      readonly role: string;
      readonly plane: FacePlaneInfo;
    }
  | { readonly ok: false; readonly reason: string };

/** Adapters injected by `@3da/app` from `sketch-on-face` and `view-cube` so feature slices stay decoupled. */
export type ImageHostAdapters = {
  readonly resolveFacePlaneStatus: (
    doc: ProjectDocument,
    built: unknown,
    source: Extract<PlaneSource, { readonly kind: 'face' }>,
  ) => FaceStatusResult;
  readonly isFaceStillPlanar: (
    solids: readonly unknown[],
    featureId: NodeId,
    plane: FacePlaneInfo,
  ) => boolean;
  readonly evaluateSelectedFace: (input: {
    readonly doc: ProjectDocument;
    readonly built: unknown;
    readonly solids: readonly unknown[];
    readonly selectedSolids: readonly unknown[];
  }) => SelectedFacePickResult;
  readonly formatFaceRoleLabel: (
    role: string,
    featureName: string,
    plane?: FacePlaneInfo,
  ) => string;
  readonly lookAtPlaneFrame: (camera: CameraState, frame: ImagePlaneFrame) => CameraState;
  readonly fitCameraToSketchPoints: (
    camera: CameraState,
    frame: ImagePlaneFrame,
    points: readonly Vec2Mm[],
    viewport: { readonly width: number; readonly height: number },
  ) => CameraState;
};

const BASE_AXES: Readonly<Record<BasePlaneKey, { readonly normal: Vec3; readonly xAxis: Vec3 }>> = {
  XY: { normal: { x: 0, y: 0, z: 1 }, xAxis: { x: 1, y: 0, z: 0 } },
  XZ: { normal: { x: 0, y: -1, z: 0 }, xAxis: { x: 1, y: 0, z: 0 } },
  YZ: { normal: { x: 1, y: 0, z: 0 }, xAxis: { x: 0, y: 1, z: 0 } },
};

function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-9 ? { x: 1, y: 0, z: 0 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function vecClose(a: Vec3, b: Vec3, tol = 1e-4): boolean {
  return Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.z - b.z) <= tol;
}

/** Builds an orthonormal 3D frame centered on the placed image (including offset & rotation). */
export function imageWorldPlaneFrame(placement: ImagePlacement): ImagePlaneFrame {
  const normal = normalizeVec3(placement.normal);
  const baseX = normalizeVec3(placement.xAxis);
  const baseY = normalizeVec3(crossVec3(normal, baseX));
  const origin: Vec3 = {
    x: placement.originMm.x + normal.x * placement.offsetMm,
    y: placement.originMm.y + normal.y * placement.offsetMm,
    z: placement.originMm.z + normal.z * placement.offsetMm,
  };
  const rad = (placement.rotationDeg * Math.PI) / 180;
  if (Math.abs(rad) < 1e-7) {
    return { origin, normal, xAxis: baseX, yAxis: baseY };
  }
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const xAxis = normalizeVec3({
    x: baseX.x * cos + baseY.x * sin,
    y: baseX.y * cos + baseY.y * sin,
    z: baseX.z * cos + baseY.z * sin,
  });
  return { origin, normal, xAxis, yAxis: normalizeVec3(crossVec3(normal, xAxis)) };
}

export type OffsetPlaneOption = {
  readonly id: NodeId;
  readonly name: string;
  readonly plane: PlaneNode;
};

/** Returns user-created (non-base) document planes available for image placement. */
export function collectOffsetPlanes(doc: ProjectDocument): readonly OffsetPlaneOption[] {
  const out: OffsetPlaneOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'plane' && node.source.kind !== 'base') {
      out.push({ id: node.id, name: node.name, plane: node });
    }
  }
  return out;
}

function resolveFacePlacement(
  doc: ProjectDocument,
  built: unknown,
  source: Extract<PlaneSource, { readonly kind: 'face' }>,
  offsetMm: number,
  rotationDeg: number,
  fallback: ImagePlacement,
  solids: readonly unknown[],
  adapters: Pick<ImageHostAdapters, 'resolveFacePlaneStatus' | 'isFaceStillPlanar'>,
): ImagePlacement {
  const status = adapters.resolveFacePlaneStatus(doc, built, source);
  if (!status.ok) {
    if (status.reason === 'not-built' && built === null) {
      return { ...fallback, planeSource: source, offsetMm, rotationDeg };
    }
    return { ...fallback, planeSource: source, offsetMm, rotationDeg, fixedPlacement: true };
  }
  if (solids.length > 0 && !adapters.isFaceStillPlanar(solids, source.featureId, status.plane)) {
    return { ...fallback, planeSource: source, offsetMm, rotationDeg, fixedPlacement: true };
  }
  return {
    planeSource: source,
    originMm: status.plane.originMm,
    normal: status.plane.normal,
    xAxis: status.plane.xAxis,
    offsetMm,
    rotationDeg,
  };
}

/** Resolves an ImagePlacement from a PlaneSource, falling back to `Fixed placement` if missing/non-planar. */
export function resolvePlacementFromSource(input: {
  readonly doc: ProjectDocument;
  readonly built: unknown;
  readonly solids: readonly unknown[];
  readonly source: PlaneSource;
  readonly offsetMm: number;
  readonly rotationDeg?: number | undefined;
  readonly current?: ImagePlacement | undefined;
  readonly adapters: Pick<ImageHostAdapters, 'resolveFacePlaneStatus' | 'isFaceStillPlanar'>;
}): ImagePlacement {
  const fallback: ImagePlacement = input.current ?? {
    planeSource: input.source,
    originMm: { x: 0, y: 0, z: 0 },
    normal: BASE_AXES.XY.normal,
    xAxis: BASE_AXES.XY.xAxis,
    offsetMm: input.offsetMm,
    rotationDeg: input.rotationDeg ?? 0,
  };
  const rotationDeg = input.rotationDeg ?? fallback.rotationDeg;

  if (input.source.kind === 'base') {
    const axes = BASE_AXES[input.source.plane];
    return {
      planeSource: input.source,
      originMm: { x: 0, y: 0, z: 0 },
      normal: axes.normal,
      xAxis: axes.xAxis,
      offsetMm: input.offsetMm,
      rotationDeg,
    };
  }

  if (input.source.kind === 'offset') {
    const refPlane = input.source.referencePlaneId
      ? input.doc.nodes[input.source.referencePlaneId]
      : undefined;
    if (refPlane?.kind !== 'plane') {
      return {
        ...fallback,
        planeSource: input.source,
        offsetMm: input.offsetMm,
        rotationDeg,
        fixedPlacement: true,
      };
    }
    const baseOffset = input.source.offsetMm;
    return {
      planeSource: input.source,
      originMm: {
        x: refPlane.originMm.x + refPlane.normal.x * baseOffset,
        y: refPlane.originMm.y + refPlane.normal.y * baseOffset,
        z: refPlane.originMm.z + refPlane.normal.z * baseOffset,
      },
      normal: refPlane.normal,
      xAxis: refPlane.xAxis,
      offsetMm: input.offsetMm,
      rotationDeg,
    };
  }

  if (input.source.kind !== 'face') {
    return fallback;
  }

  return resolveFacePlacement(
    input.doc,
    input.built,
    input.source,
    input.offsetMm,
    rotationDeg,
    fallback,
    input.solids,
    input.adapters,
  );
}

/** Picks a single selected/clicked planar solid face as a face placement source (`PI4`). */
export function pickFaceSourceForImage(input: {
  readonly doc: ProjectDocument;
  readonly built: unknown;
  readonly solids: readonly unknown[];
  readonly selectedSolids: readonly unknown[];
  readonly offsetMm: number;
  readonly rotationDeg?: number | undefined;
  readonly adapters: Pick<ImageHostAdapters, 'evaluateSelectedFace'>;
}):
  | { readonly ok: true; readonly placement: ImagePlacement; readonly label: string }
  | { readonly ok: false; readonly reason: string } {
  const evalRes = input.adapters.evaluateSelectedFace({
    doc: input.doc,
    built: input.built,
    solids: input.solids,
    selectedSolids: input.selectedSolids,
  });
  if (!evalRes.ok) {
    return { ok: false, reason: evalRes.reason };
  }
  const source: PlaneSource = {
    kind: 'face',
    featureId: evalRes.featureId,
    role: evalRes.role,
  };
  return {
    ok: true,
    label: evalRes.label,
    placement: {
      planeSource: source,
      originMm: evalRes.plane.originMm,
      normal: evalRes.plane.normal,
      xAxis: evalRes.plane.xAxis,
      offsetMm: input.offsetMm,
      rotationDeg: input.rotationDeg ?? 0,
    },
  };
}

function placementsEqual(a: ImagePlacement, b: ImagePlacement): boolean {
  return (
    Boolean(a.fixedPlacement) === Boolean(b.fixedPlacement) &&
    vecClose(a.originMm, b.originMm) &&
    vecClose(a.normal, b.normal, 1e-6) &&
    vecClose(a.xAxis, b.xAxis, 1e-6)
  );
}

/** Computes updated placements for face-hosted (or deleted-offset) images after a model rebuild. */
export function syncDocumentFaceImages(
  doc: ProjectDocument,
  built: unknown,
  solids: readonly unknown[],
  adapters: Pick<ImageHostAdapters, 'resolveFacePlaneStatus' | 'isFaceStillPlanar'>,
): readonly { readonly imageId: NodeId; readonly placement: ImagePlacement }[] {
  const updates: { readonly imageId: NodeId; readonly placement: ImagePlacement }[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'image') continue;
    if (node.placement.planeSource.kind === 'base') continue;
    const next = resolvePlacementFromSource({
      doc,
      built,
      solids,
      source: node.placement.planeSource,
      offsetMm: node.placement.offsetMm,
      rotationDeg: node.placement.rotationDeg,
      current: node.placement,
      adapters,
    });
    if (!placementsEqual(node.placement, next)) {
      updates.push({ imageId: node.id, placement: next });
    }
  }
  return updates;
}

/** Frames the active viewport camera cleanly onto a placed reference image (`Go to image`). */
export function computeLookAtImageCamera(
  camera: CameraState,
  img: Pick<ImageNode, 'pixelWidth' | 'pixelHeight' | 'mmPerPixel' | 'placement'>,
  viewport: { readonly width: number; readonly height: number },
  adapters: Pick<ImageHostAdapters, 'lookAtPlaneFrame' | 'fitCameraToSketchPoints'>,
): CameraState {
  const frame = imageWorldPlaneFrame(img.placement);
  const size = resolveImageSizeMm(img);
  const hw = size.widthMm / 2;
  const hh = size.heightMm / 2;
  const oriented = adapters.lookAtPlaneFrame(camera, frame);
  return adapters.fitCameraToSketchPoints(
    oriented,
    frame,
    [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ],
    viewport,
  );
}

function featureNameInDoc(doc: ProjectDocument, featureId: NodeId): string {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return 'Feature';
}

/** Human-readable plane label for the Place card (`XY Plane`, `Offset Plane 1`, `Extrude 1 · top face`). */
export function formatPlaneSourceLabel(
  doc: ProjectDocument,
  placement: ImagePlacement,
  formatFaceLabel?: (role: string, featureName: string, plane?: FacePlaneInfo) => string,
): string {
  if (placement.fixedPlacement) return 'Fixed placement';
  const { planeSource } = placement;
  if (planeSource.kind === 'base') return `${planeSource.plane} Plane`;
  if (planeSource.kind === 'offset') {
    const plane = planeSource.referencePlaneId
      ? doc.nodes[planeSource.referencePlaneId]
      : undefined;
    return plane?.kind === 'plane' ? plane.name : 'Offset Plane';
  }
  if (planeSource.kind === 'angle') {
    const plane = planeSource.referencePlaneId
      ? doc.nodes[planeSource.referencePlaneId]
      : undefined;
    return plane?.kind === 'plane'
      ? `${plane.name} (${String(planeSource.angleDeg)}°)`
      : 'Angled Plane';
  }
  if (planeSource.kind === 'camera') return 'View plane';
  if (planeSource.kind === 'free') return 'Free plane';
  const fname = featureNameInDoc(doc, planeSource.featureId);
  const planeInfo: FacePlaneInfo = {
    originMm: placement.originMm,
    normal: placement.normal,
    xAxis: placement.xAxis,
  };
  return formatFaceLabel ? formatFaceLabel(planeSource.role, fname, planeInfo) : `${fname} · face`;
}

/** Footer summary matching `pi-02-place-image` (`Default size 635.0 × 423.3 mm (96 dpi) · XY Plane`). */
export function formatImagePlacementSummary(
  doc: ProjectDocument,
  img: Pick<ImageNode, 'pixelWidth' | 'pixelHeight' | 'mmPerPixel' | 'placement'>,
  unit: DisplayUnit = 'mm',
  formatFaceLabel?: (role: string, featureName: string, plane?: FacePlaneInfo) => string,
): string {
  const mmPerPx = img.mmPerPixel ?? DEFAULT_MM_PER_PIXEL;
  const widthMm = img.pixelWidth * mmPerPx;
  const heightMm = img.pixelHeight * mmPerPx;
  const wLabel = formatLength(widthMm, unit, { precision: unit === 'in' ? 0.01 : 0.1 });
  const hRaw = formatLength(heightMm, unit, { precision: unit === 'in' ? 0.01 : 0.1 }).replace(
    / (mm|in)$/,
    '',
  );
  const wNum = wLabel.replace(/ (mm|in)$/, '');
  const prefix = img.mmPerPixel === null ? 'Default size' : 'Scaled size';
  const dpiTag = img.mmPerPixel === null ? ` (${String(DEFAULT_IMAGE_DPI)} dpi)` : '';
  const planeLabel = formatPlaneSourceLabel(doc, img.placement, formatFaceLabel);
  return `${prefix} ${wNum} × ${hRaw} ${unit}${dpiTag} · ${planeLabel}`;
}
