import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import {
  applyMeanderLengthTune,
  computeDiffPairMetrics,
  computeNetTraceLengthMm,
  quickTuneDiffPair,
  routeDifferentialPair,
  upsertDiffPairRule,
} from './advancedRouting';
import { runPcbAutorouter } from './autorouterEngine';
import { insertDesignBlock, STARTER_DESIGN_BLOCKS } from './designBlocksAndDowels';
import { recomputeUnifiedModel } from './netlistSync';
import {
  computePanelizationLayout,
  generateViaShielding,
  generateViaStitching,
  placeTypedVia,
  setPanelizationConfig,
} from './viaAndPanelOps';

function must<T>(val: T | undefined, label: string): T {
  if (val === undefined) throw new Error(`Missing ${label}`);
  return val;
}

describe('Electronics Mode Phase 7 (diff pairs, meander, typed vias, stitch/shield, panel, autorouter)', () => {
  it('routes coupled differential pairs, applies meander tuning, and closes skew with QuickTune', () => {
    let data = createDefaultElectronicsProjectData();
    data = upsertDiffPairRule(data, {
      id: 'dp-usb',
      name: 'USB',
      positiveNetId: 'net-dp',
      negativeNetId: 'net-dm',
      traceWidthMm: 0.25,
      gapMm: 0.2,
      maxSkewMm: 0.25,
    });
    data = routeDifferentialPair(data, 'dp-usb', 'top', [
      { xMm: 10, yMm: 20 },
      { xMm: 40, yMm: 20 },
    ]);
    expect(data.pcb2d.traces.length).toBe(2);
    // Artificially lengthen positive leg to introduce skew, then QuickTune shorter negative leg.
    data = {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        traces: data.pcb2d.traces.map((t) => (t.netId === 'net-dp' ? { ...t, x2Mm: 44 } : t)),
      },
    };
    const rule = must(data.pcb2d.diffPairs?.[0], 'diff pair');
    const before = computeDiffPairMetrics(data, rule);
    expect(before.skewMm).toBeGreaterThan(3.5);
    expect(before.withinRule).toBe(false);

    const tuned = quickTuneDiffPair(data, 'dp-usb');
    expect(tuned.metrics).not.toBeNull();
    expect(tuned.metrics?.skewMm).toBeLessThanOrEqual(rule.maxSkewMm + 0.05);

    const manual = applyMeanderLengthTune(
      tuned.data,
      'net-dp',
      computeNetTraceLengthMm(tuned.data, 'net-dp') + 6,
    );
    expect(manual.addedMm).toBeGreaterThan(4);
  });

  it('supports typed vias (with 4-layer guard), stitching, shielding, and panelization layout', () => {
    let data = createDefaultElectronicsProjectData();
    const buriedFail = placeTypedVia(data, {
      netId: 'net-1',
      xMm: 10,
      yMm: 10,
      viaKind: 'buried',
    });
    expect(buriedFail.error).toMatch(/4-layer/i);

    data = { ...data, pcb2d: { ...data.pcb2d, layerCount: 4 } };
    const buriedOk = placeTypedVia(data, {
      netId: 'net-1',
      xMm: 10,
      yMm: 10,
      viaKind: 'buried',
    });
    expect(buriedOk.error).toBeUndefined();
    data = placeTypedVia(buriedOk.data, {
      netId: 'net-1',
      xMm: 18,
      yMm: 10,
      viaKind: 'micro',
    }).data;
    expect(data.pcb2d.vias.some((v) => v.viaKind === 'buried')).toBe(true);
    expect(data.pcb2d.vias.some((v) => v.viaKind === 'micro')).toBe(true);

    const stitch = generateViaStitching(data, { netId: 'gnd', spacingMm: 12, edgeMarginMm: 4 });
    expect(stitch.addedCount).toBeGreaterThanOrEqual(4);
    data = {
      ...stitch.data,
      pcb2d: {
        ...stitch.data.pcb2d,
        traces: [
          {
            id: 'rf-1',
            netId: 'net-rf',
            layer: 'top',
            widthMm: 0.3,
            x1Mm: 10,
            y1Mm: 20,
            x2Mm: 40,
            y2Mm: 20,
          },
        ],
      },
    };
    const shield = generateViaShielding(data, {
      targetNetId: 'net-rf',
      shieldNetId: 'gnd',
      spacingMm: 6,
      offsetMm: 1.8,
    });
    expect(shield.addedCount).toBeGreaterThanOrEqual(4);

    const panelized = setPanelizationConfig(shield.data, {
      enabled: true,
      cols: 2,
      rows: 2,
      gapMm: 2,
      breakawayKind: 'mouse-bites',
      railWidthMm: 5,
      fiducials: true,
    });
    const layout = computePanelizationLayout(panelized);
    expect(layout).not.toBeNull();
    expect(layout?.instances.length).toBe(4);
    expect(layout?.fiducials.length).toBe(3);
    expect(layout?.mouseBites.length).toBe(4);
    expect(layout?.panelWidthMm).toBeGreaterThan(120);
  });

  it('autoroutes whole board and selected nets across effort levels cleanly', () => {
    let data = createDefaultElectronicsProjectData();
    const blk = must(STARTER_DESIGN_BLOCKS[0], 'starter block');
    data = insertDesignBlock(data, blk.id, 15, 20).data;
    data = recomputeUnifiedModel(data);
    const fps = data.pcb2d.footprints.map((fp, i) => ({
      ...fp,
      xMm: i === 0 ? 18 : 38,
      yMm: 20,
    }));
    const r1 = must(fps[0], 'fp 0');
    const d1 = must(fps[1], 'fp 1');
    data = {
      ...data,
      nets: [
        {
          id: 'net-sig1',
          name: 'SIG1',
          classId: 'nc-default',
          isPower: false,
          pins: [
            { partId: r1.partId, refDes: r1.refDes, pinNumber: '1', pinName: '1' },
            { partId: d1.partId, refDes: d1.refDes, pinNumber: '1', pinName: 'A' },
          ],
        },
        {
          id: 'net-sig2',
          name: 'SIG2',
          classId: 'nc-default',
          isPower: false,
          pins: [
            { partId: r1.partId, refDes: r1.refDes, pinNumber: '2', pinName: '2' },
            { partId: d1.partId, refDes: d1.refDes, pinNumber: '2', pinName: 'K' },
          ],
        },
      ],
      pcb2d: { ...data.pcb2d, footprints: fps },
    };

    const fast = runPcbAutorouter(data, { scope: 'all', effort: 'fast' });
    expect(fast.unroutedCount).toBe(0);
    expect(fast.routedNetCount).toBe(2);
    expect(fast.traces.length).toBeGreaterThan(0);

    const selected = runPcbAutorouter(data, {
      scope: 'selected',
      selectedNetIds: ['net-sig1'],
      effort: 'balanced',
    });
    expect(selected.unroutedCount).toBe(0);
    expect(selected.routedNetCount).toBe(1);

    const thorough = runPcbAutorouter(data, { scope: 'all', effort: 'thorough', gridStepMm: 1 });
    expect(thorough.effort).toBe('thorough');
    expect(thorough.unroutedCount).toBe(0);
  });
});
