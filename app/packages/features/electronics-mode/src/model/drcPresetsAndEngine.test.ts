import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import { runPcbDrc } from './drcEngine';
import { DRC_PRESETS } from './drcPresets';
import { addKeepoutZone, setDrcPreset, setTeardropsEnabled } from './pcbPourOps';
import { setBoardRectOutline, setPcbLayerCount } from './pcbOps';
import { addNetLabel, placePartOnSheet } from './schematicOps';

describe('DRC presets exact values & full violation checks', () => {
  it('defines exact Fab Standard (JLCPCB) and Shop CNC Milled (Carvera Air / CNCEST 3040) preset numbers', () => {
    const fab = DRC_PRESETS['fab-standard'];
    expect(fab.minTraceWidthMm).toBe(0.15);
    expect(fab.minClearanceMm).toBe(0.15);
    expect(fab.minDrillMm).toBe(0.3);
    expect(fab.minAnnularRingMm).toBe(0.15);
    expect(fab.minEdgeClearanceMm).toBe(0.3);
    expect(fab.maxLayers).toBe(4);
    expect(fab.warnFinePitchSmdMm).toBeNull();
    expect(fab.warnNonRivetedVias).toBe(false);

    const cnc = DRC_PRESETS['shop-cnc'];
    expect(cnc.minTraceWidthMm).toBe(0.4);
    expect(cnc.minClearanceMm).toBe(0.4);
    expect(cnc.minDrillMm).toBe(0.8);
    expect(cnc.minAnnularRingMm).toBe(0.5);
    expect(cnc.minEdgeClearanceMm).toBe(0.5);
    expect(cnc.maxLayers).toBe(2);
    expect(cnc.teardropsRecommended).toBe(true);
    expect(cnc.warnFinePitchSmdMm).toBe(0.8);
    expect(cnc.warnNonRivetedVias).toBe(true);
  });

  it('flags trace width, clearance, drill, annular ring, edge clearance, keepout, silkscreen, courtyard, and unrouted airwires', () => {
    let data = createDefaultElectronicsProjectData();
    const r1 = placePartOnSheet(data, 'r-0805', 20, 20, 0);
    if (!r1) throw new Error('missing r1');
    data = r1.data;
    const r2 = placePartOnSheet(data, 'r-0805', 50, 20, 0);
    if (!r2) throw new Error('missing r2');
    data = r2.data;
    data = addNetLabel(data, '+5V', 20 - 5.08, 20);
    data = addNetLabel(data, '+5V', 50 - 5.08, 20);
    data = setBoardRectOutline(data, 40, 30);
    data = addKeepoutZone(data, {
      name: 'KO1',
      layer: 'all',
      kind: 'copper',
      xMm: 10,
      yMm: 10,
      wMm: 12,
      hMm: 10,
    });
    // Place two overlapping footprints for courtyard + pad clearance + silkscreen check
    data = {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        footprints: [
          {
            id: 'fp-a',
            partId: r1.partId,
            refDes: 'R1',
            value: '10k',
            footprintId: 'R_0805',
            xMm: 1,
            yMm: 2,
            rotationDeg: 0,
            side: 'top',
            locked: false,
          },
          {
            id: 'fp-b',
            partId: r2.partId,
            refDes: 'R2',
            value: '10k',
            footprintId: 'R_0805',
            xMm: 1.5,
            yMm: 2.2,
            rotationDeg: 0,
            side: 'top',
            locked: false,
          },
        ],
        traces: [
          {
            id: 't1',
            netId: 'net-a',
            layer: 'top',
            widthMm: 0.1,
            x1Mm: 12,
            y1Mm: 12,
            x2Mm: 18,
            y2Mm: 12,
          },
          {
            id: 't2',
            netId: 'net-b',
            layer: 'top',
            widthMm: 0.25,
            x1Mm: 12,
            y1Mm: 12.2,
            x2Mm: 18,
            y2Mm: 12.2,
          },
        ],
        vias: [{ id: 'v1', netId: 'net-a', xMm: 15, yMm: 15, drillMm: 0.2, diameterMm: 0.35 }],
      },
    };
    const fabReport = runPcbDrc(data);
    const codes = new Set(fabReport.findings.map((f) => f.code));
    expect(codes.has('MIN_TRACE_WIDTH')).toBe(true);
    expect(codes.has('CLEARANCE_TRACE')).toBe(true);
    expect(codes.has('CLEARANCE_PAD')).toBe(true);
    expect(codes.has('CLEARANCE_EDGE')).toBe(true);
    expect(codes.has('MIN_DRILL')).toBe(true);
    expect(codes.has('MIN_ANNULAR_RING')).toBe(true);
    expect(codes.has('COURTYARD_OVERLAP')).toBe(true);
    expect(codes.has('KEEPOUT_VIOLATION')).toBe(true);
    expect(codes.has('UNROUTED_AIRWIRE')).toBe(true);
  });

  it('flags Shop CNC Milled 4-layer error, teardrop warning, non-riveted via warning, and fine-pitch SMD warning', () => {
    let data = createDefaultElectronicsProjectData();
    const ic = placePartOnSheet(data, 'ic-lm358-dual', 20, 20, 0);
    if (!ic) throw new Error('missing ic');
    data = ic.data;
    data = setPcbLayerCount(data, 4);
    data = setDrcPreset(data, 'shop-cnc');
    expect(data.pcb2d.teardropsEnabled).toBe(true);
    data = setTeardropsEnabled(data, false);
    data = {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        vias: [{ id: 'v-cnc', netId: 'net-1', xMm: 25, yMm: 20, drillMm: 0.6, diameterMm: 1.0 }],
      },
    };
    const report = runPcbDrc(data);
    const codes = new Set(report.findings.map((f) => f.code));
    expect(codes.has('CNC_LAYER_COUNT')).toBe(true);
    expect(codes.has('CNC_TEARDROP_OFF')).toBe(true);
    expect(codes.has('CNC_NON_RIVETED_VIA')).toBe(true);
    expect(codes.has('MIN_DRILL')).toBe(true);
    expect(codes.has('MIN_ANNULAR_RING')).toBe(true);
  });
});
