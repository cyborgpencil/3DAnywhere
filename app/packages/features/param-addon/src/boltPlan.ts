import type { ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { resolveBoltSpec, type ResolvedBoltSpec } from './boltTables';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

const POS = 'positive' as const;

function validateBoltSpec(spec: ResolvedBoltSpec): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(spec.lengthMm) || spec.lengthMm < 3 || spec.lengthMm > 300) {
    errors.push('Bolt length must be between 3 mm and 300 mm.');
  }
  if (spec.headStyle === 'flat') {
    const minFlatLen = r3(spec.head.headH + Math.max(1.5, spec.dMm * 0.5));
    if (spec.lengthMm < minFlatLen) {
      errors.push(
        `Flat countersunk bolt length (${String(spec.lengthMm)} mm) must be at least ${String(minFlatLen)} mm to clear the ${String(spec.head.headH)} mm countersunk head.`,
      );
    }
  }
  return errors;
}

function emitBoltHead(b: RuggedPlanBuilder, spec: ResolvedBoltSpec): void {
  const { head, headStyle, dMm } = spec;
  if (headStyle === 'hex') {
    b.step({
      body: 'bolt',
      name: 'Bolt Hex Head',
      op: 'new',
      base: 'XY',
      polygons: [{ x: 0, y: 0, r: r3(head.hexAF / Math.sqrt(3)), sides: 6 }],
      distance: head.headH,
      direction: POS,
    });
    return;
  }
  if (headStyle === 'shcs') {
    b.step({
      body: 'bolt',
      name: 'Bolt Socket Head',
      op: 'new',
      base: 'XY',
      circles: [{ x: 0, y: 0, d: head.headD }],
      distance: head.headH,
      direction: POS,
    });
    return;
  }
  if (headStyle === 'button') {
    const zMid = r3(head.headH * 0.45);
    const pMid = b.plane('XY', zMid, 'Bolt button dome mid');
    const pTop = b.plane('XY', head.headH, 'Bolt button shoulder');
    b.loftStep({
      body: 'bolt',
      name: 'Bolt Button Head',
      op: 'new',
      ruled: false,
      profileA: {
        name: 'Button Crown',
        base: 'XY',
        circles: [{ x: 0, y: 0, d: r3(head.headD * 0.56) }],
      },
      midProfiles: [
        {
          name: 'Button Dome Mid',
          base: 'XY',
          planeId: pMid,
          circles: [{ x: 0, y: 0, d: r3(head.headD * 0.88) }],
        },
      ],
      profileB: {
        name: 'Button Shoulder',
        base: 'XY',
        planeId: pTop,
        circles: [{ x: 0, y: 0, d: head.headD }],
      },
    });
    return;
  }
  const pEnd = b.plane('XY', head.headH, 'Bolt countersunk end');
  b.loftStep({
    body: 'bolt',
    name: 'Bolt Flat Countersunk Head',
    op: 'new',
    ruled: true,
    profileA: {
      name: 'Countersunk Face',
      base: 'XY',
      circles: [{ x: 0, y: 0, d: head.headD }],
    },
    profileB: {
      name: 'Countersunk Neck',
      base: 'XY',
      planeId: pEnd,
      circles: [{ x: 0, y: 0, d: dMm }],
    },
  });
}

function emitBoltShank(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  tipStartZ: number,
  minorD: number,
): void {
  const { head, dMm, pitchMm, partialThread, threadLengthMm } = spec;
  const overlap = r3(Math.min(0.18, head.headH * 0.15));
  const shankBaseZ = r3(Math.max(0.05, head.headH - overlap));
  const gripLen = r3(
    spec.lengthMm + (spec.headStyle === 'flat' ? 0 : head.headH) - head.headH - threadLengthMm,
  );
  const grooveH = r3(Math.min(0.6, Math.max(0.25, pitchMm * 0.5)));
  const hasPartialCue =
    partialThread &&
    gripLen >= Math.max(2, pitchMm * 2) &&
    tipStartZ > head.headH + gripLen + grooveH + 0.5;

  if (!hasPartialCue) {
    const pBase = b.plane('XY', shankBaseZ, 'Bolt shank start');
    b.step({
      body: 'bolt',
      name: 'Bolt Shank',
      op: 'add',
      base: 'XY',
      planeId: pBase,
      circles: [{ x: 0, y: 0, d: dMm }],
      distance: r3(tipStartZ - shankBaseZ),
      direction: POS,
    });
    return;
  }

  const grooveZ = r3(head.headH + gripLen);
  const grooveOverlap = r3(Math.min(0.06, grooveH * 0.25));
  b.step({
    body: 'bolt',
    name: 'Bolt Grip Shank',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', shankBaseZ, 'Bolt grip start'),
    circles: [{ x: 0, y: 0, d: dMm }],
    distance: r3(grooveZ - shankBaseZ),
    direction: POS,
  });
  b.step({
    body: 'bolt',
    name: 'Bolt Thread Runout',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(grooveZ - grooveOverlap), 'Bolt thread runout'),
    circles: [{ x: 0, y: 0, d: minorD }],
    distance: r3(grooveH + grooveOverlap * 2),
    direction: POS,
  });
  b.step({
    body: 'bolt',
    name: 'Bolt Threaded Shank',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(grooveZ + grooveH), 'Bolt thread start'),
    circles: [{ x: 0, y: 0, d: dMm }],
    distance: r3(tipStartZ - (grooveZ + grooveH)),
    direction: POS,
  });
}

function emitBoltTipAndSocket(b: RuggedPlanBuilder, spec: ResolvedBoltSpec): number {
  const { head, headStyle, dMm, pitchMm, lengthMm } = spec;
  const totalZ = headStyle === 'flat' ? lengthMm : r3(head.headH + lengthMm);
  const tipChamferH = r3(Math.min(0.8 * pitchMm, dMm * 0.22));
  const tipStartZ = r3(totalZ - tipChamferH);
  const minorD = r3(Math.max(dMm * 0.72, dMm - 1.0825 * pitchMm));

  emitBoltShank(b, spec, tipStartZ, minorD);

  b.loftStep({
    body: 'bolt',
    name: 'Bolt Tip Chamfer',
    op: 'add',
    ruled: true,
    profileA: {
      name: 'Tip Shoulder',
      base: 'XY',
      planeId: b.plane('XY', tipStartZ, 'Bolt chamfer start'),
      circles: [{ x: 0, y: 0, d: dMm }],
    },
    profileB: {
      name: 'Tip End',
      base: 'XY',
      planeId: b.plane('XY', totalZ, 'Bolt tip'),
      circles: [{ x: 0, y: 0, d: minorD }],
    },
  });

  if (headStyle !== 'hex' && head.socketAF > 0) {
    const socketDepth = r3(Math.min(head.headH * 0.62, head.headH - 0.35));
    if (socketDepth >= 0.3) {
      b.step({
        body: 'bolt',
        name: 'Bolt Hex Drive Socket',
        op: 'cut',
        base: 'XY',
        polygons: [{ x: 0, y: 0, r: r3(head.socketAF / Math.sqrt(3)), sides: 6 }],
        distance: socketDepth,
        direction: POS,
      });
    }
  }
  return totalZ;
}

function emitMatchingHexNut(b: RuggedPlanBuilder, spec: ResolvedBoltSpec): void {
  if (!spec.includeNut) return;
  const nutR = r3(spec.nutAFMm / Math.sqrt(3));
  const headR = spec.head.headD / 2;
  const cx = r3(headR + nutR + 5);
  b.step({
    body: 'nut',
    name: 'Hex Nut',
    op: 'new',
    base: 'XY',
    polygons: [{ x: cx, y: 0, r: nutR, sides: 6 }],
    distance: spec.nutHMm,
    direction: POS,
  });
  b.step({
    body: 'nut',
    name: 'Hex Nut Bore',
    op: 'cut',
    base: 'XY',
    circles: [{ x: cx, y: 0, d: spec.dMm }],
    distance: spec.nutHMm,
    direction: POS,
  });
}

/** Validates bolt specs and builds native 3DA features for Metric ISO & SAE ASME bolts. */
export function buildBoltPlan(values: ParametricValues, meta: PlanMeta): ParametricPlanResult {
  const spec = resolveBoltSpec(values);
  const errors = validateBoltSpec(spec);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  emitBoltHead(b, spec);
  const totalZ = emitBoltTipAndSocket(b, spec);
  emitMatchingHexNut(b, spec);

  const headDetail =
    spec.headStyle === 'hex'
      ? `Hex AF ${String(spec.head.hexAF)} mm · Head H ${String(spec.head.headH)} mm`
      : `Head Ø ${String(spec.head.headD)} mm · H ${String(spec.head.headH)} mm · Hex key ${String(spec.head.socketAF)} mm`;
  const bodyCount = spec.includeNut ? '2 bodies (Bolt + Hex Nut)' : '1 body';
  const summaryLines = [
    `${spec.designation}${spec.includeNut ? ' + Hex Nut' : ''}`,
    `${spec.headStandard}${spec.includeNut ? ` / ${spec.nutStandard}` : ''} · Major Ø ${String(spec.dMm)} mm · Pitch ${spec.threadLabel}`,
    `${headDetail} · Overall Z ${String(totalZ)} mm · ${bodyCount}`,
  ];
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines,
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: `${meta.name} (${spec.designation})`,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
