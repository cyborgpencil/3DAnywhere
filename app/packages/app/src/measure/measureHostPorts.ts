import {
  DEFAULT_IMAGE_OPACITY,
  addImageCommand,
  addSketchEntitiesCommand,
  autoSendSketchTo2DCommand,
  createSketchCommand,
  findBasePlaneId,
  getImageNodes,
  getScanNodes,
  removeMeasureSetCommand,
  removeProjectParameterCommand,
  renameMeasureSetCommand,
  setProjectParameterCommand,
  updateScanNodeCommand,
  upsertMeasureSetCommand,
  type DocumentMeasureSet,
  type ImageNode,
  type NodeId,
  type ScanBoundsMm,
  type SketchEntity,
} from '@3da/core';
import { imageAttachmentPath } from '@3da/io';
import type {
  DrawSendPayload,
  MeasureHostPorts,
  SavedCalibration,
  SavedMeasureSet,
  SaveMeasureSetInput,
} from '../../../features/measure-mode/src/hostPorts';
import type { MeasurePhoto } from '../../../features/measure-mode/src/measureTypes';
import type { PhotoCalibration } from '../../../features/photo-calibration/src/index';
import { decodeImageOffThread } from '../images/imageDecoder';
import { getImageEntry, registerReadyImage } from '../images/imageRegistry';
import type { AppRuntime } from '../runtime';
import { loadScanModeFeature } from '../scanMode/scanModeLoader';
import {
  getScanRecordForNode,
  scanAttachmentPath,
  upsertScanRecord,
} from '../scanMode/scanRegistry';
import { decodeBytesToMeasurePhoto, photoToPngBytes } from './measurePhotoPng';

export { photoToPngBytes };

function toSavedCalibration(cal: PhotoCalibration | null): SavedCalibration | null {
  if (!cal) return null;
  return {
    kind: cal.imageToPlane ? 'fiducial' : 'two-point',
    mmPerPx: cal.mmPerPx,
    imageToPlane: cal.imageToPlane,
    confidenceMm: cal.confidenceMm,
    label: cal.label,
  };
}

function fromDocSet(set: DocumentMeasureSet): SavedMeasureSet {
  return {
    id: set.id,
    name: set.name,
    photoLabel: set.photoLabel,
    imageId: set.imageId,
    photoWidth: set.photoWidth,
    photoHeight: set.photoHeight,
    calibration: set.calibration
      ? {
          kind: set.calibration.kind === 'homography' ? 'fiducial' : 'two-point',
          mmPerPx: set.calibration.mmPerPx,
          imageToPlane:
            set.calibration.imageToPlane && set.calibration.imageToPlane.length === 9
              ? (set.calibration.imageToPlane as unknown as SavedCalibration['imageToPlane'])
              : null,
          confidenceMm: set.calibration.confidenceMm,
          label: set.calibration.label,
        }
      : null,
    entries: set.entries.map((e) => ({
      id: e.id,
      tool: e.tool,
      points: e.points,
      ...(e.text !== undefined ? { text: e.text } : {}),
    })),
    unit: set.unit,
    snap: set.snap,
  };
}

async function attachPhotoAsImageNode(
  runtime: AppRuntime,
  photo: MeasurePhoto,
  mmPerPixel: number | null,
  opacity = DEFAULT_IMAGE_OPACITY,
): Promise<NodeId> {
  const bytes = await photoToPngBytes(photo);
  const decoded = await decodeImageOffThread(bytes, 'image/png');
  const imageId = runtime.nextId();
  const folderId = runtime.nextId();
  const fileName = photo.label.endsWith('.png') ? photo.label : `${photo.label}.png`;
  const node: ImageNode = {
    id: imageId,
    kind: 'image',
    name: photo.label,
    parentId: folderId,
    visible: true,
    locked: false,
    fileName,
    mime: 'image/png',
    byteLength: bytes.byteLength,
    pixelWidth: photo.width,
    pixelHeight: photo.height,
    mmPerPixel,
    placement: {
      planeSource: { kind: 'base', plane: 'XY' },
      originMm: { x: 0, y: 0, z: 0 },
      rotationDeg: 0,
      offsetMm: 0,
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    },
    opacity,
  };
  registerReadyImage(imageId, 'image/png', bytes, decoded);
  runtime.store.dispatch(addImageCommand(node, folderId));
  await runtime.storage.writeAttachment(
    runtime.store.getDocument().id,
    imageAttachmentPath(imageId, 'image/png'),
    bytes,
  );
  return imageId;
}

function computeScaledBounds(positions: Float32Array): ScanBoundsMm {
  const count = Math.floor(positions.length / 3);
  if (count === 0) return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const x = positions[i * 3] ?? 0;
    const y = positions[i * 3 + 1] ?? 0;
    const z = positions[i * 3 + 2] ?? 0;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function buildTraceEntities(runtime: AppRuntime, payload: DrawSendPayload): SketchEntity[] {
  const entities: SketchEntity[] = [];
  const halfW = payload.photo.width * 0.5;
  const halfH = payload.photo.height * 0.5;
  for (const path of payload.paths) {
    if (path.pts.length < 2) continue;
    const ptIds: NodeId[] = [];
    for (const pt of path.pts) {
      const ptId = runtime.nextId();
      entities.push({
        id: ptId,
        kind: 'point',
        xMm: (pt.x - halfW) / payload.pxPerMm,
        yMm: (halfH - pt.y) / payload.pxPerMm,
        construction: false,
      });
      ptIds.push(ptId);
    }
    for (let i = 1; i < ptIds.length; i += 1) {
      const startPointId = ptIds[i - 1];
      const endPointId = ptIds[i];
      if (!startPointId || !endPointId) continue;
      entities.push({
        id: runtime.nextId(),
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
      });
    }
    if (path.closed && ptIds.length >= 3) {
      const firstId = ptIds[0];
      const lastId = ptIds[ptIds.length - 1];
      if (firstId && lastId) {
        entities.push({
          id: runtime.nextId(),
          kind: 'line',
          startPointId: lastId,
          endPointId: firstId,
          construction: false,
        });
      }
    }
  }
  return entities;
}

function createMeasureSetPorts(runtime: AppRuntime): MeasureHostPorts['sets'] {
  return {
    list: () => (runtime.store.getDocument().measureSets ?? []).map(fromDocSet),
    subscribe: (listener) => runtime.store.subscribe(listener),
    save: async (input: SaveMeasureSetInput): Promise<string> => {
      const doc = runtime.store.getDocument();
      const existing = input.id ? doc.measureSets?.find((s) => s.id === input.id) : undefined;
      let imageId = existing?.imageId ?? null;
      if (!imageId || !getImageNodes(doc).some((img) => img.id === imageId)) {
        imageId = await attachPhotoAsImageNode(
          runtime,
          input.photo,
          input.calibration?.mmPerPx ?? null,
        );
      }
      const id = existing?.id ?? runtime.nextId();
      const savedCal = toSavedCalibration(input.calibration);
      const nextSet: DocumentMeasureSet = {
        id,
        name: input.name.trim() || 'Measurement set',
        photoLabel: input.photo.label,
        imageId,
        photoWidth: input.photo.width,
        photoHeight: input.photo.height,
        calibration: savedCal
          ? {
              kind: input.calibration?.imageToPlane ? 'homography' : 'scale',
              mmPerPx: savedCal.mmPerPx,
              imageToPlane: savedCal.imageToPlane ? [...savedCal.imageToPlane] : null,
              confidenceMm: savedCal.confidenceMm,
              label: savedCal.label,
            }
          : null,
        entries: input.entries.map((e) => ({
          id: e.id,
          tool: e.tool,
          points: e.points.map((p) => ({ x: p.x, y: p.y })),
          ...(e.text !== undefined ? { text: e.text } : {}),
        })),
        unit: input.unit,
        snap: input.snap,
      };
      runtime.store.dispatch(upsertMeasureSetCommand(nextSet));
      return id;
    },
    load: async (id: string) => {
      const doc = runtime.store.getDocument();
      const found = doc.measureSets?.find((s) => s.id === id);
      if (!found) return null;
      let bytes: Uint8Array | null = found.imageId
        ? (getImageEntry(found.imageId)?.sourceBytes ?? null)
        : null;
      if (!bytes && found.imageId) {
        const node = doc.nodes[found.imageId];
        if (node?.kind === 'image') {
          bytes = await runtime.storage.readAttachment(
            doc.id,
            imageAttachmentPath(node.id, node.mime),
          );
        }
      }
      if (!bytes) return null;
      const photo = await decodeBytesToMeasurePhoto(
        bytes,
        found.photoLabel,
        found.photoWidth,
        found.photoHeight,
      );
      return { photo, set: fromDocSet(found) };
    },
    rename: (id, name) => {
      runtime.store.dispatch(renameMeasureSetCommand(id, name));
    },
    remove: (id) => {
      runtime.store.dispatch(removeMeasureSetCommand(id));
    },
  };
}

function createDrawBridgePort(
  runtime: AppRuntime,
  onEnterDrawMode?: () => void,
): MeasureHostPorts['draw'] {
  return {
    send: async (payload: DrawSendPayload) => {
      if (!(payload.pxPerMm > 0)) {
        return { ok: false, message: 'Scale must be positive before sending to Draw.' };
      }
      await attachPhotoAsImageNode(runtime, payload.photo, 1 / payload.pxPerMm, 0.65);
      const doc = runtime.store.getDocument();
      const xyPlaneId = findBasePlaneId(doc, 'XY');
      if (!xyPlaneId) return { ok: false, message: 'XY base plane is missing.' };
      const sketchId = runtime.nextId();
      const folderId = runtime.nextId();
      const entities = buildTraceEntities(runtime, payload);
      const cmds = [
        createSketchCommand({
          id: sketchId,
          name: 'Measured Trace',
          planeId: xyPlaneId,
          activate: true,
        }),
        ...(entities.length > 0 ? [addSketchEntitiesCommand(sketchId, entities)] : []),
        autoSendSketchTo2DCommand(sketchId, { folderId }),
      ];
      runtime.store.dispatchBatch('Send measured underlay to Draw', cmds);
      onEnterDrawMode?.();
      return { ok: true, message: 'Sent 1:1 photo underlay and measured geometry to Draw.' };
    },
  };
}

function createScanScalePorts(runtime: AppRuntime): MeasureHostPorts['scans'] {
  return {
    list: () =>
      getScanNodes(runtime.store.getDocument()).map((s) => ({
        id: s.id,
        name: s.name,
        pointCount: s.pointCount,
      })),
    points: async (id) => {
      const doc = runtime.store.getDocument();
      const node = doc.nodes[id];
      if (node?.kind !== 'scan') return null;
      let rec = getScanRecordForNode(node);
      if (!rec) {
        const bytes = await runtime.storage.readAttachment(doc.id, scanAttachmentPath(node.id));
        if (!bytes) return null;
        const mod = await loadScanModeFeature();
        const decoded = mod.decodeScanBinary(bytes);
        const cloud = mod.buildPointCloudData(
          decoded.positions,
          decoded.normals,
          decoded.colors,
          decoded.mesh,
        );
        rec = upsertScanRecord(node.id, cloud, bytes);
      }
      const { minX, minY, minZ, maxX, maxY, maxZ } = node.boundsMm;
      return {
        positions: rec.cloud.positions,
        bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      };
    },
    scale: (id, factor) => {
      if (!Number.isFinite(factor) || factor <= 0) return;
      const doc = runtime.store.getDocument();
      const node = doc.nodes[id];
      if (node?.kind !== 'scan' || node.locked) return;
      const rec = getScanRecordForNode(node);
      if (!rec) return;
      void loadScanModeFeature().then((mod) => {
        const src = rec.cloud.positions;
        const scaledPos = new Float32Array(src.length);
        for (let i = 0; i < src.length; i += 1) scaledPos[i] = (src[i] ?? 0) * factor;
        let scaledMesh = rec.cloud.mesh;
        if (scaledMesh) {
          const mPos = new Float32Array(scaledMesh.positions.length);
          for (let i = 0; i < mPos.length; i += 1)
            mPos[i] = (scaledMesh.positions[i] ?? 0) * factor;
          scaledMesh = { ...scaledMesh, positions: mPos };
        }
        const nextCloud = mod.buildPointCloudData(
          scaledPos,
          rec.cloud.normals,
          rec.cloud.colors,
          scaledMesh,
        );
        const bin = mod.encodeScanBinary(nextCloud);
        upsertScanRecord(node.id, nextCloud, bin);
        void runtime.storage.writeAttachment(doc.id, scanAttachmentPath(node.id), bin);
        const boundsMm = computeScaledBounds(scaledPos);
        runtime.store.dispatch(
          updateScanNodeCommand(
            node.id,
            {
              boundsMm,
              cropBoxMm: boundsMm,
              byteLength: bin.byteLength,
              scaleFactor: (node.scaleFactor ?? 1) * factor,
            },
            'Scale scan to 1:1 mm',
          ),
        );
      });
    },
  };
}

export type MeasureHostPortsDeps = {
  readonly runtime: AppRuntime;
  readonly onEnterDrawMode?: (() => void) | undefined;
};

/** App-side bridge implementing saved measurement sets, named params, Draw underlays, and Scan scaling. */
export function createMeasureHostPorts(deps: MeasureHostPortsDeps): MeasureHostPorts {
  const { runtime, onEnterDrawMode } = deps;
  return {
    sets: createMeasureSetPorts(runtime),
    params: {
      list: () => runtime.store.getDocument().parameters ?? [],
      subscribe: (listener) => runtime.store.subscribe(listener),
      set: (name, valueMm) => {
        runtime.store.dispatch(setProjectParameterCommand(name, valueMm));
      },
      remove: (name) => {
        runtime.store.dispatch(removeProjectParameterCommand(name));
      },
    },
    draw: createDrawBridgePort(runtime, onEnterDrawMode),
    scans: createScanScalePorts(runtime),
  };
}
