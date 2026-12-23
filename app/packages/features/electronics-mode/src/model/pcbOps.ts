import type {
  ElectronicsNetClass,
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperWeightOz,
  PcbFootprintInstance,
  PcbMountingHole,
} from '@3da/core';
import { rotate90Deg, roundMm } from './geometry';
import { recomputeUnifiedModel } from './netlistSync';

export type PcbFootprintAlignMode =
  'left' | 'center-x' | 'top' | 'center-y' | 'distribute-h' | 'distribute-v';

export type PcbOpResult = {
  readonly data: ElectronicsProjectData;
  readonly blockedReason?: string | undefined;
};

function updateFootprint(
  data: ElectronicsProjectData,
  footprintId: string,
  updater: (fp: PcbFootprintInstance) => PcbFootprintInstance,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      footprints: data.pcb2d.footprints.map((fp) => (fp.id === footprintId ? updater(fp) : fp)),
    },
  };
}

/** Moves an unlocked PCB footprint to `(xMm, yMm)`. */
export function moveFootprint(
  data: ElectronicsProjectData,
  footprintId: string,
  xMm: number,
  yMm: number,
): PcbOpResult {
  const fp = data.pcb2d.footprints.find((f) => f.id === footprintId);
  if (!fp) return { data };
  if (fp.locked) return { data, blockedReason: `${fp.refDes} is locked` };
  return {
    data: updateFootprint(data, footprintId, (item) => ({
      ...item,
      xMm: roundMm(xMm),
      yMm: roundMm(yMm),
    })),
  };
}

/** Rotates an unlocked PCB footprint +90 deg clockwise. */
export function rotateFootprint(data: ElectronicsProjectData, footprintId: string): PcbOpResult {
  const fp = data.pcb2d.footprints.find((f) => f.id === footprintId);
  if (!fp) return { data };
  if (fp.locked) return { data, blockedReason: `${fp.refDes} is locked` };
  return {
    data: updateFootprint(data, footprintId, (item) => ({
      ...item,
      rotationDeg: rotate90Deg(item.rotationDeg),
    })),
  };
}

/** Mirrors/flips an unlocked PCB footprint between Top and Bottom copper sides. */
export function flipFootprintSide(data: ElectronicsProjectData, footprintId: string): PcbOpResult {
  const fp = data.pcb2d.footprints.find((f) => f.id === footprintId);
  if (!fp) return { data };
  if (fp.locked) return { data, blockedReason: `${fp.refDes} is locked` };
  return {
    data: updateFootprint(data, footprintId, (item) => ({
      ...item,
      side: item.side === 'top' ? 'bottom' : 'top',
    })),
  };
}

/** Locks or unlocks a PCB footprint against accidental drag/rotate/flip. */
export function toggleFootprintLock(
  data: ElectronicsProjectData,
  footprintId: string,
): ElectronicsProjectData {
  return updateFootprint(data, footprintId, (item) => ({ ...item, locked: !item.locked }));
}

/** Aligns or distributes unlocked selected footprints. */
export function alignFootprints(
  data: ElectronicsProjectData,
  footprintIds: readonly string[],
  mode: PcbFootprintAlignMode,
): ElectronicsProjectData {
  const targets = data.pcb2d.footprints.filter((f) => footprintIds.includes(f.id) && !f.locked);
  if (targets.length < 2) return data;
  const minX = Math.min(...targets.map((f) => f.xMm));
  const maxX = Math.max(...targets.map((f) => f.xMm));
  const minY = Math.min(...targets.map((f) => f.yMm));
  const maxY = Math.max(...targets.map((f) => f.yMm));
  const cx = roundMm((minX + maxX) / 2);
  const cy = roundMm((minY + maxY) / 2);
  const sortedX = [...targets].sort((a, b) => a.xMm - b.xMm);
  const sortedY = [...targets].sort((a, b) => a.yMm - b.yMm);
  const stepX = (maxX - minX) / Math.max(targets.length - 1, 1);
  const stepY = (maxY - minY) / Math.max(targets.length - 1, 1);
  const posMap = new Map<string, { xMm: number; yMm: number }>();
  if (mode === 'distribute-h') {
    sortedX.forEach((fp, i) => posMap.set(fp.id, { xMm: roundMm(minX + stepX * i), yMm: fp.yMm }));
  } else if (mode === 'distribute-v') {
    sortedY.forEach((fp, i) => posMap.set(fp.id, { xMm: fp.xMm, yMm: roundMm(minY + stepY * i) }));
  } else {
    for (const fp of targets) {
      posMap.set(fp.id, {
        xMm: mode === 'left' ? roundMm(minX) : mode === 'center-x' ? cx : fp.xMm,
        yMm: mode === 'top' ? roundMm(minY) : mode === 'center-y' ? cy : fp.yMm,
      });
    }
  }
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      footprints: data.pcb2d.footprints.map((fp) => {
        const next = posMap.get(fp.id);
        return next ? { ...fp, xMm: next.xMm, yMm: next.yMm } : fp;
      }),
    },
  };
}

/**
 * Back-annotates `refDes` and/or `value` edits from a 2D PCB footprint back onto its
 * matching schematic part(s) across all sheets and resyncs the unified netlist in one step.
 */
export function backAnnotateFootprint(
  data: ElectronicsProjectData,
  footprintId: string,
  patch: { readonly refDes?: string | undefined; readonly value?: string | undefined },
): ElectronicsProjectData {
  const fp = data.pcb2d.footprints.find((f) => f.id === footprintId);
  if (!fp) return data;
  const nextRef = patch.refDes !== undefined ? patch.refDes.trim() || fp.refDes : fp.refDes;
  const nextVal = patch.value !== undefined ? patch.value.trim() : fp.value;
  const sheets = data.sheets.map((sheet) => ({
    ...sheet,
    parts: sheet.parts.map((part) => {
      if ((part.deviceGroupId ?? part.id) !== fp.partId) return part;
      return { ...part, refDes: nextRef, value: nextVal };
    }),
  }));
  return recomputeUnifiedModel({
    ...data,
    sheets,
    pcb2d: {
      ...data.pcb2d,
      footprints: data.pcb2d.footprints.map((item) =>
        item.id === footprintId ? { ...item, refDes: nextRef, value: nextVal } : item,
      ),
    },
  });
}

/** Replaces the board outline with a manual rectangle and unlinks any sketch source. */
export function setBoardRectOutline(
  data: ElectronicsProjectData,
  widthMm: number,
  heightMm: number,
): ElectronicsProjectData {
  const w = Math.max(5, roundMm(widthMm));
  const h = Math.max(5, roundMm(heightMm));
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      linkedSketchId: null,
      boardOutlineMm: [
        { xMm: 0, yMm: 0 },
        { xMm: w, yMm: 0 },
        { xMm: w, yMm: h },
        { xMm: 0, yMm: h },
      ],
    },
  };
}

/** Replaces the board outline with a custom polygon (minimum 3 points). */
export function setBoardPolygonOutline(
  data: ElectronicsProjectData,
  pointsMm: readonly ElectronicsPointMm[],
): ElectronicsProjectData {
  if (pointsMm.length < 3) return data;
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      linkedSketchId: null,
      boardOutlineMm: pointsMm.map((p) => ({ xMm: roundMm(p.xMm), yMm: roundMm(p.yMm) })),
    },
  };
}

/** Adds a rectangular internal cutout inside the board outline. */
export function addBoardCutout(
  data: ElectronicsProjectData,
  name: string,
  xMm: number,
  yMm: number,
  wMm: number,
  hMm: number,
): ElectronicsProjectData {
  const existing = data.pcb2d.cutouts ?? [];
  const w = Math.max(1, roundMm(wMm));
  const h = Math.max(1, roundMm(hMm));
  const x = roundMm(xMm);
  const y = roundMm(yMm);
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      cutouts: [
        ...existing,
        {
          id: `cut-${String(Date.now())}-${String(existing.length)}`,
          name: name.trim() || `Cutout ${String(existing.length + 1)}`,
          pointsMm: [
            { xMm: x, yMm: y },
            { xMm: roundMm(x + w), yMm: y },
            { xMm: roundMm(x + w), yMm: roundMm(y + h) },
            { xMm: x, yMm: roundMm(y + h) },
          ],
        },
      ],
    },
  };
}

/** Deletes a board cutout by ID. */
export function deleteBoardCutout(
  data: ElectronicsProjectData,
  cutoutId: string,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      cutouts: (data.pcb2d.cutouts ?? []).filter((c) => c.id !== cutoutId),
    },
  };
}

/** Adds a manual mounting hole (defaults to M3, 3.2 mm drill). */
export function addMountingHole(
  data: ElectronicsProjectData,
  hole: Omit<PcbMountingHole, 'id'>,
): ElectronicsProjectData {
  const existing = data.pcb2d.mountingHoles ?? [];
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      mountingHoles: [
        ...existing,
        {
          ...hole,
          id: `mh-${String(existing.length + 1)}-${String(Math.round(hole.xMm * 10))}`,
          xMm: roundMm(hole.xMm),
          yMm: roundMm(hole.yMm),
          drillMm: Math.max(0.5, roundMm(hole.drillMm)),
        },
      ],
    },
  };
}

export function toggleMountingHoleLock(
  data: ElectronicsProjectData,
  holeId: string,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      mountingHoles: (data.pcb2d.mountingHoles ?? []).map((h) =>
        h.id === holeId ? { ...h, locked: !h.locked } : h,
      ),
    },
  };
}

export function deleteMountingHole(
  data: ElectronicsProjectData,
  holeId: string,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      mountingHoles: (data.pcb2d.mountingHoles ?? []).filter((h) => h.id !== holeId),
    },
  };
}

export function setPcbLayerCount(
  data: ElectronicsProjectData,
  layerCount: 1 | 2 | 4,
): ElectronicsProjectData {
  return { ...data, pcb2d: { ...data.pcb2d, layerCount } };
}

export function setSilkscreenVisible(
  data: ElectronicsProjectData,
  visible: boolean,
): ElectronicsProjectData {
  return { ...data, pcb2d: { ...data.pcb2d, silkscreenVisible: visible } };
}

export function setCopperWeightOz(
  data: ElectronicsProjectData,
  copperWeightOz: PcbCopperWeightOz,
): ElectronicsProjectData {
  return { ...data, pcb2d: { ...data.pcb2d, copperWeightOz } };
}

/** Inserts or updates a PCB net class. */
export function upsertNetClass(
  data: ElectronicsProjectData,
  netClass: ElectronicsNetClass,
): ElectronicsProjectData {
  const exists = data.netClasses.some((c) => c.id === netClass.id);
  const netClasses = exists
    ? data.netClasses.map((c) => (c.id === netClass.id ? netClass : c))
    : [...data.netClasses, netClass];
  return { ...data, netClasses };
}

/** Applies a computed IPC trace width to one net class. */
export function applyWidthToNetClass(
  data: ElectronicsProjectData,
  classId: string,
  traceWidthMm: number,
): ElectronicsProjectData {
  const width = Math.max(0.1, roundMm(traceWidthMm));
  return {
    ...data,
    netClasses: data.netClasses.map((c) => (c.id === classId ? { ...c, traceWidthMm: width } : c)),
  };
}

/** Assigns a net to a net class. */
export function assignNetToClass(
  data: ElectronicsProjectData,
  netId: string,
  classId: string,
): ElectronicsProjectData {
  if (!data.netClasses.some((c) => c.id === classId)) return data;
  return {
    ...data,
    nets: data.nets.map((n) => (n.id === netId ? { ...n, classId } : n)),
  };
}
