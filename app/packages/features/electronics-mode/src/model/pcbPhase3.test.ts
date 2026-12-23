import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import {
  alignFootprints,
  applyWidthToNetClass,
  backAnnotateFootprint,
  flipFootprintSide,
  moveFootprint,
  rotateFootprint,
  setPcbLayerCount,
  toggleFootprintLock,
} from './pcbOps';
import {
  commitPcbRouteSegments,
  computeRouteSegments,
  dropViaAndSwitchLayer,
  ripUpNet,
} from './pcbRouting';
import { computeRatsnest, computeWorldPads } from './ratsnest';
import { addNetLabel, placePartOnSheet } from './schematicOps';

function setupTwoResistorConnectedNet() {
  let data = createDefaultElectronicsProjectData();
  const r1 = placePartOnSheet(data, 'r-0805', 20, 20, 0);
  if (!r1) throw new Error('missing r1');
  data = r1.data;
  const r2 = placePartOnSheet(data, 'r-0805', 50, 20, 0);
  if (!r2) throw new Error('missing r2');
  data = r2.data;
  // R1 pin 1 is at (20 - 5.08, 20), R2 pin 1 is at (50 - 5.08, 20)
  data = addNetLabel(data, '+12V', 20 - 5.08, 20);
  data = addNetLabel(data, '+12V', 50 - 5.08, 20);
  return { data, r1Id: r1.partId, r2Id: r2.partId };
}

describe('Phase 3 2D PCB core (annotation, locks, routing, ratsnest, net classes)', () => {
  it('supports back-annotation from PCB footprint to Schematic and respects footprint locks', () => {
    const { data: initial } = setupTwoResistorConnectedNet();
    const fp = initial.pcb2d.footprints[0];
    if (!fp) throw new Error('expected footprint');

    const renamed = backAnnotateFootprint(initial, fp.id, { refDes: 'R42', value: '2.2k' });
    expect(renamed.pcb2d.footprints.find((f) => f.id === fp.id)?.refDes).toBe('R42');
    expect(renamed.sheets[0]?.parts.find((p) => p.id === fp.partId)?.value).toBe('2.2k');

    const locked = toggleFootprintLock(renamed, fp.id);
    expect(moveFootprint(locked, fp.id, 35, 25).blockedReason).toMatch(/locked/i);
    expect(rotateFootprint(locked, fp.id).blockedReason).toMatch(/locked/i);
    expect(flipFootprintSide(locked, fp.id).blockedReason).toMatch(/locked/i);

    const unlocked = toggleFootprintLock(locked, fp.id);
    const flipped = flipFootprintSide(unlocked, fp.id);
    expect(flipped.data.pcb2d.footprints.find((f) => f.id === fp.id)?.side).toBe('bottom');
    const aligned = alignFootprints(
      flipped.data,
      flipped.data.pcb2d.footprints.map((f) => f.id),
      'top',
    );
    const ys = aligned.pcb2d.footprints.map((f) => f.yMm);
    expect(new Set(ys).size).toBe(1);
  });

  it('computes 45-degree and 90-degree route segments cleanly', () => {
    const segs90 = computeRouteSegments({ xMm: 0, yMm: 0 }, { xMm: 10, yMm: 4 }, '90', 'a');
    expect(segs90).toEqual([
      { x1Mm: 0, y1Mm: 0, x2Mm: 10, y2Mm: 0 },
      { x1Mm: 10, y1Mm: 0, x2Mm: 10, y2Mm: 4 },
    ]);
    const segs45 = computeRouteSegments({ xMm: 0, yMm: 0 }, { xMm: 10, yMm: 4 }, '45', 'a');
    expect(segs45).toEqual([
      { x1Mm: 0, y1Mm: 0, x2Mm: 4, y2Mm: 4 },
      { x1Mm: 4, y1Mm: 4, x2Mm: 10, y2Mm: 4 },
    ]);
  });

  it('updates live ratsnest as traces and vias are routed and ripped up, and guards vias on 1-layer PCBs', () => {
    const { data: initial } = setupTwoResistorConnectedNet();
    const net = initial.nets.find((n) => n.name === '+12V');
    expect(net).toBeDefined();
    if (!net) return;

    const pads = computeWorldPads(initial).filter((p) => p.netId === net.id);
    expect(pads).toHaveLength(2);
    const [p1, p2] = pads;
    if (!p1 || !p2) return;

    expect(computeRatsnest(initial).unroutedCount).toBe(1);

    // 1-layer blocks vias
    const oneLayer = setPcbLayerCount(initial, 1);
    const blockedVia = dropViaAndSwitchLayer(oneLayer, {
      netId: net.id,
      xMm: (p1.xMm + p2.xMm) / 2,
      yMm: p1.yMm,
      currentLayer: 'top',
    });
    expect(blockedVia.blockedReason).toMatch(/2-Layer/i);

    // Route Top -> Via -> Bottom on 2-layer PCB
    const mid = { xMm: (p1.xMm + p2.xMm) / 2, yMm: p1.yMm };
    let routed = commitPcbRouteSegments(initial, {
      netId: net.id,
      layer: 'top',
      widthMm: 1.55,
      segments: [{ x1Mm: p1.xMm, y1Mm: p1.yMm, x2Mm: mid.xMm, y2Mm: mid.yMm }],
    });
    const viaStep = dropViaAndSwitchLayer(routed, {
      netId: net.id,
      xMm: mid.xMm,
      yMm: mid.yMm,
      currentLayer: 'top',
    });
    expect(viaStep.nextLayer).toBe('bottom');
    routed = commitPcbRouteSegments(viaStep.data, {
      netId: net.id,
      layer: 'bottom',
      widthMm: 1.55,
      segments: [{ x1Mm: mid.xMm, y1Mm: mid.yMm, x2Mm: p2.xMm, y2Mm: p2.yMm }],
    });
    // Still unrouted until bottom trace connects back up to top-side SMD pad p2 via a via
    expect(computeRatsnest(routed).unroutedCount).toBe(1);
    const viaBack = dropViaAndSwitchLayer(routed, {
      netId: net.id,
      xMm: p2.xMm,
      yMm: p2.yMm,
      currentLayer: 'bottom',
    });
    routed = viaBack.data;

    expect(computeRatsnest(routed).unroutedCount).toBe(0);
    expect(computeRatsnest(routed).routedNetCount).toBe(1);

    const ripped = ripUpNet(routed, net.id);
    expect(computeRatsnest(ripped).unroutedCount).toBe(1);

    const widened = applyWidthToNetClass(ripped, 'nc-power', 1.55);
    expect(widened.netClasses.find((c) => c.id === 'nc-power')?.traceWidthMm).toBe(1.55);
  });
});
