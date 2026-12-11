import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { handleMountLayout, r3, type RuggedBoxDims, type ScrewDims } from './ruggedBoxDims';

export type HardwareLine = {
  readonly label: string;
  readonly spec: string;
  readonly hasNut: boolean;
  readonly hasInsert: boolean;
};

type ScrewPlace = {
  readonly label: string;
  readonly xEntry: number;
  readonly xExit: number;
  readonly y: number;
  readonly z: number;
  readonly len: number;
  readonly dir: 'positive' | 'negative';
};

type FastenerCtx = {
  readonly b: RuggedPlanBuilder;
  readonly c: RuggedBoxDims;
  readonly sd: ScrewDims;
};

const POS = 'positive' as const;
const NEG = 'negative' as const;

function emitScrewBody(f: FastenerCtx, p: ScrewPlace): void {
  const { b, c, sd } = f;
  const sign = p.dir === POS ? 1 : -1;
  const plane = b.plane('YZ', r3(p.xEntry - sign * sd.headH), 'Rugged screw head');
  const body = `screw-${p.label}`;
  const at = { x: p.y, y: p.z };
  b.step({
    body,
    name: `${p.label} Head`,
    op: 'new',
    base: 'YZ',
    planeId: plane,
    circles: [{ ...at, d: sd.headD }],
    distance: sd.headH,
    direction: p.dir,
  });
  b.step({
    body,
    name: `${p.label} Shaft`,
    op: 'add',
    base: 'YZ',
    planeId: plane,
    circles: [{ ...at, d: c.d }],
    distance: r3(p.len + sd.headH),
    direction: p.dir,
  });
  const socket = { ...at, r: r3(sd.socketAF / Math.sqrt(3)), sides: 6 };
  b.step({
    body,
    name: `${p.label} Socket`,
    op: 'cut',
    base: 'YZ',
    planeId: plane,
    polygons: [socket],
    distance: sd.socketDepth,
    direction: p.dir,
  });
}

function emitThreadedInsert(f: FastenerCtx, p: ScrewPlace): void {
  const { b, c, sd } = f;
  const sign = p.dir === POS ? 1 : -1;
  const plane = b.plane('YZ', r3(p.xExit - sign * sd.insertLen), 'Rugged threaded insert');
  const body = `insert-${p.label}`;
  const at = { x: p.y, y: p.z };
  b.step({
    body,
    name: `${p.label} Insert`,
    op: 'new',
    base: 'YZ',
    planeId: plane,
    circles: [{ ...at, d: sd.insertOD }],
    distance: sd.insertLen,
    direction: p.dir,
  });
  b.step({
    body,
    name: `${p.label} Insert Bore`,
    op: 'cut',
    base: 'YZ',
    planeId: plane,
    circles: [{ ...at, d: c.d }],
    distance: sd.insertLen,
    direction: p.dir,
  });
}

function emitHexNut(f: FastenerCtx, p: ScrewPlace): void {
  const { b, c, sd } = f;
  const plane = b.plane('YZ', r3(p.xExit), 'Rugged hex nut');
  const body = `nut-${p.label}`;
  const at = { x: p.y, y: p.z };
  b.step({
    body,
    name: `${p.label} Nut`,
    op: 'new',
    base: 'YZ',
    planeId: plane,
    polygons: [{ ...at, r: r3(sd.nutAF / Math.sqrt(3)), sides: 6 }],
    distance: sd.nutH,
    direction: p.dir,
  });
  b.step({
    body,
    name: `${p.label} Nut Bore`,
    op: 'cut',
    base: 'YZ',
    planeId: plane,
    circles: [{ ...at, d: c.d }],
    distance: sd.nutH,
    direction: p.dir,
  });
}

function collectLatchPlacements(
  c: RuggedBoxDims,
  sd: ScrewDims,
  latchY: number,
  pT: number,
  pB: number,
): ScrewPlace[] {
  const layout = handleMountLayout(c, sd.headH);
  const out: ScrewPlace[] = [];
  c.latchCenters.forEach((xc, i) => {
    const xa = r3(xc - c.latchLen / 2);
    const xb = r3(xa + c.latchLen);
    const n = String(i + 1);
    out.push({
      label: `Latch ${n} Top Screw`,
      xEntry: xa,
      xExit: xb,
      y: latchY,
      z: pT,
      len: c.screwLen,
      dir: POS,
    });
    if (c.handle && c.latches === 2) {
      out.push(
        i === 0
          ? {
              label: 'Handle Left Screw',
              xEntry: xa,
              xExit: layout.xL1,
              y: latchY,
              z: pB,
              len: c.handleScrewLen,
              dir: POS,
            }
          : {
              label: 'Handle Right Screw',
              xEntry: xb,
              xExit: layout.xR0,
              y: latchY,
              z: pB,
              len: c.handleScrewLen,
              dir: NEG,
            },
      );
    } else {
      out.push({
        label: `Latch ${n} Bottom Screw`,
        xEntry: xa,
        xExit: xb,
        y: latchY,
        z: pB,
        len: c.screwLen,
        dir: POS,
      });
    }
  });
  if (c.handle && c.latches < 2) {
    out.push(
      {
        label: 'Handle Left Screw',
        xEntry: layout.leftStart,
        xExit: layout.xL1,
        y: latchY,
        z: pB,
        len: c.handleScrewLen,
        dir: POS,
      },
      {
        label: 'Handle Right Screw',
        xEntry: layout.rightEnd,
        xExit: layout.xR0,
        y: latchY,
        z: pB,
        len: c.handleScrewLen,
        dir: NEG,
      },
    );
  }
  return out;
}

/** Emits each DIN 912 screw, optional heat-set threaded insert, and optional DIN 934 hex nut as separate bodies. */
export function buildHardwareBodies(
  b: RuggedPlanBuilder,
  c: RuggedBoxDims,
  sd: ScrewDims,
  axY: number,
  pT: number,
  pB: number,
): HardwareLine[] {
  const f: FastenerCtx = { b, c, sd };
  const placements: ScrewPlace[] = c.hingeCenters.map((xc, i) => {
    const xs = r3(xc - c.hingeLen / 2);
    return {
      label: `Hinge ${String(i + 1)} Screw`,
      xEntry: xs,
      xExit: r3(xs + c.hingeLen),
      y: axY,
      z: c.hb,
      len: c.screwLen,
      dir: POS,
    };
  });
  const latchY = r3(-(c.lipOff + 4 * c.k));
  placements.push(...collectLatchPlacements(c, sd, latchY, pT, pB));
  return placements.map((p) => {
    emitScrewBody(f, p);
    if (c.threadedInserts) emitThreadedInsert(f, p);
    if (c.nuts) emitHexNut(f, p);
    return {
      label: p.label,
      spec: `M${String(c.d)}x${String(p.len)}`,
      hasNut: c.nuts,
      hasInsert: c.threadedInserts,
    };
  });
}
