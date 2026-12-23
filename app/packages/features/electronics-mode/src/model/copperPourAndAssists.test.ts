import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import { computeAllCopperPours } from './copperPourEngine';
import { setPcbLayerCount } from './pcbOps';
import { addCopperPour, addKeepoutZone, setTeardropsEnabled } from './pcbPourOps';
import { commitPcbRouteSegments, dropViaAndSwitchLayer } from './pcbRouting';
import { computeRatsnest, computeWorldPads } from './ratsnest';
import {
  computeAssistedRoute,
  computeTeardropPolygons,
  quickRouteAirwires,
} from './routingAssists';
import { addNetLabel, placePartOnSheet } from './schematicOps';

function makeTwoResistorBoard() {
  let data = createDefaultElectronicsProjectData();
  const r1 = placePartOnSheet(data, 'r-0805', 20, 20, 0);
  if (!r1) throw new Error('missing r1');
  data = r1.data;
  const r2 = placePartOnSheet(data, 'r-0805', 50, 20, 0);
  if (!r2) throw new Error('missing r2');
  data = r2.data;
  data = addNetLabel(data, 'GND', 20 - 5.08, 20);
  data = addNetLabel(data, 'GND', 50 - 5.08, 20);
  return data;
}

describe('Phase 4 copper pours (clipper2-ts), routing assists, teardrops & 4-layer stackup', () => {
  it('computes solid & hatched clipper2-ts pours with thermal relief spokes, keepouts, rank subtraction, and orphan removal', () => {
    let data = makeTwoResistorBoard();
    const gndNet = data.nets.find((n) => n.name === 'GND');
    if (!gndNet) throw new Error('expected GND net');
    data = addKeepoutZone(data, {
      name: 'RF Keepout',
      layer: 'top',
      kind: 'copper',
      xMm: 36,
      yMm: 8,
      wMm: 14,
      hMm: 14,
    });
    data = addCopperPour(data, {
      netId: gndNet.id,
      layer: 'top',
      fillStyle: 'hatched',
      isolateMm: 0.4,
      rank: 1,
    });
    // Constrain rank 1 pour to left half so rank 2 leaves an orphan island on the right half.
    data = {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        pours: (data.pcb2d.pours ?? []).map((p) =>
          p.rank === 1
            ? {
                ...p,
                outlineMm: [
                  { xMm: 0, yMm: 0 },
                  { xMm: 30, yMm: 0 },
                  { xMm: 30, yMm: 40 },
                  { xMm: 0, yMm: 40 },
                ],
              }
            : p,
        ),
      },
    };
    // Lower-priority pour overlapping the same layer should subtract rank 1 copper and drop orphans.
    data = addCopperPour(data, {
      netId: 'net-other',
      layer: 'top',
      fillStyle: 'solid',
      isolateMm: 0.3,
      rank: 2,
    });
    const pours = computeAllCopperPours(data, computeWorldPads(data));
    expect(pours).toHaveLength(2);
    const rank1 = pours[0];
    const rank2 = pours[1];
    expect(rank1?.polygonsMm.length).toBeGreaterThanOrEqual(1);
    expect(rank1?.hatchLinesMm.length).toBeGreaterThan(0);
    expect(rank1?.thermalSpokesMm.length).toBeGreaterThanOrEqual(4);
    expect(rank2?.orphanCountRemoved).toBeGreaterThanOrEqual(1);
  });

  it('supports Walk-Around detour, Push-and-Shove trace shifting, Quick Route finish, teardrops, and 4-layer routing', () => {
    let data = makeTwoResistorBoard();
    const gndNet = data.nets.find((n) => n.name === 'GND');
    if (!gndNet) throw new Error('expected GND net');
    data = setPcbLayerCount(data, 4);
    data = setTeardropsEnabled(data, true);

    // Put a blocking foreign trace right across the middle of the path
    data = commitPcbRouteSegments(data, {
      netId: 'net-blocker',
      layer: 'top',
      widthMm: 0.5,
      segments: [{ x1Mm: 16, y1Mm: 10, x2Mm: 16, y2Mm: 20 }],
    });

    const walk = computeAssistedRoute(data, {
      start: { xMm: 11.05, yMm: 12 },
      end: { xMm: 23.05, yMm: 12 },
      netId: gndNet.id,
      layer: 'top',
      widthMm: 0.3,
      angleMode: '45',
      bendFlip: 'a',
      assistMode: 'walk-around',
      clearanceMm: 0.4,
    });
    expect(walk.segments.length).toBeGreaterThan(1);

    const push = computeAssistedRoute(data, {
      start: { xMm: 11.05, yMm: 12 },
      end: { xMm: 23.05, yMm: 12 },
      netId: gndNet.id,
      layer: 'top',
      widthMm: 0.3,
      angleMode: '90',
      bendFlip: 'a',
      assistMode: 'push-shove',
      clearanceMm: 0.4,
    });
    expect(push.shovedCount).toBe(1);

    const quick = quickRouteAirwires(data, {
      layer: 'top',
      angleMode: '45',
      clearanceMm: 0.25,
    });
    expect(quick.routedCount).toBe(1);
    expect(quick.remainingCount).toBe(0);

    // Verify 4-layer inner routing & teardrops on vias
    const via = dropViaAndSwitchLayer(quick.data, {
      netId: gndNet.id,
      xMm: 15,
      yMm: 12,
      currentLayer: 'in1',
    });
    const innerRouted = commitPcbRouteSegments(via.data, {
      netId: gndNet.id,
      layer: 'in1',
      widthMm: 0.3,
      segments: [{ x1Mm: 15, y1Mm: 12, x2Mm: 20, y2Mm: 12 }],
    });
    expect(computeRatsnest(innerRouted).unroutedCount).toBe(0);
    const teardrops = computeTeardropPolygons(innerRouted, computeWorldPads(innerRouted));
    expect(teardrops.length).toBeGreaterThanOrEqual(1);
  });
});
