import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from './electronicsTypes';
import { assertValidElectronicsData } from './electronicsValidation';

describe('electronicsValidation Phase 3 PCB2D fields', () => {
  it('accepts legacy Schema 18 payloads and optional Phase 3 cutouts, holes, silkscreen, and copper weight', () => {
    const base = createDefaultElectronicsProjectData();
    expect(() => {
      assertValidElectronicsData(base);
    }).not.toThrow();

    const extended = {
      ...base,
      pcb2d: {
        ...base.pcb2d,
        cutouts: [
          {
            id: 'cut-1',
            name: 'USB Slot',
            pointsMm: [
              { xMm: 10, yMm: 10 },
              { xMm: 20, yMm: 10 },
              { xMm: 20, yMm: 15 },
              { xMm: 10, yMm: 15 },
            ],
          },
        ],
        mountingHoles: [
          {
            id: 'mh-1',
            name: 'M3 TL',
            xMm: 4,
            yMm: 4,
            drillMm: 3.2,
            padDiameterMm: 5.0,
            plated: false,
            locked: true,
          },
        ],
        silkscreenVisible: true,
        copperWeightOz: 2 as const,
      },
    };
    expect(() => {
      assertValidElectronicsData(extended);
    }).not.toThrow();
  });

  it('rejects invalid copper weight, hole drill, or cutout names', () => {
    const base = createDefaultElectronicsProjectData();
    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: { ...base.pcb2d, copperWeightOz: 3 as unknown as 1 },
      });
    }).toThrow(/copperWeightOz/i);

    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          mountingHoles: [
            {
              id: 'mh-bad',
              name: 'Bad',
              xMm: 2,
              yMm: 2,
              drillMm: 0,
              plated: false,
              locked: true,
            },
          ],
        },
      });
    }).toThrow(/drillMm/i);

    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          cutouts: [{ id: 'cut-bad', name: '   ', pointsMm: [] }],
        },
      });
    }).toThrow(/invalid name/i);
  });

  it('validates optional Phase 4 copper pours, keepouts, and teardropsEnabled', () => {
    const base = createDefaultElectronicsProjectData();
    const rect = [
      { xMm: 2, yMm: 2 },
      { xMm: 30, yMm: 2 },
      { xMm: 30, yMm: 20 },
      { xMm: 2, yMm: 20 },
    ];
    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          teardropsEnabled: true,
          pours: [
            {
              id: 'pour-gnd',
              name: 'GND Pour',
              netId: 'net-gnd',
              layer: 'top',
              outlineMm: rect,
              fillStyle: 'hatched',
              hatchSpacingMm: 1.2,
              isolateMm: 0.4,
              thermalRelief: true,
              thermalSpokeWidthMm: 0.35,
              removeOrphans: true,
              rank: 1,
            },
          ],
          keepouts: [
            {
              id: 'ko-1',
              name: 'Antenna Keepout',
              layer: 'all',
              kind: 'copper',
              pointsMm: rect,
            },
          ],
        },
      });
    }).not.toThrow();

    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          pours: [
            {
              id: 'pour-bad',
              name: 'Bad Rank',
              netId: 'net-gnd',
              layer: 'top',
              outlineMm: rect,
              fillStyle: 'solid',
              isolateMm: 0.3,
              thermalRelief: true,
              removeOrphans: true,
              rank: 9,
            },
          ],
        },
      });
    }).toThrow(/rank/i);
  });

  it('validates optional Phase 5 pcb3d fields cleanly', () => {
    const base = createDefaultElectronicsProjectData();
    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb3d: {
          ...base.pcb3d,
          boardOffsetZMm: 3.5,
          minClearanceMm: 1.2,
          showCopper: true,
          showSilkscreen: true,
          showComponents: true,
          showInPartMode: false,
        },
      });
    }).not.toThrow();

    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb3d: { ...base.pcb3d, minClearanceMm: -0.5 },
      });
    }).toThrow(/minClearanceMm/i);
  });

  it('validates optional Phase 6 flipDowels and designBlocks cleanly', () => {
    const base = createDefaultElectronicsProjectData();
    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          flipDowels: [
            { id: 'fd-1', name: 'FD1', xMm: 4, yMm: 20, drillMm: 3 },
            { id: 'fd-2', name: 'FD2', xMm: 56, yMm: 20, drillMm: 3 },
          ],
        },
        designBlocks: [
          {
            id: 'blk-custom-1',
            name: 'Sensor Pullup',
            description: 'Simple pullup resistor block',
            parts: [],
            wires: [],
            netLabels: [],
          },
        ],
      });
    }).not.toThrow();

    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          flipDowels: [{ id: 'fd-bad', name: 'FD1', xMm: 4, yMm: 20, drillMm: 0 }],
        },
      });
    }).toThrow(/drillMm/i);
  });

  it('validates optional Phase 7 typed vias, diffPairs, and panelization', () => {
    const base = createDefaultElectronicsProjectData();
    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          layerCount: 4,
          vias: [
            {
              id: 'v-micro',
              netId: 'net-1',
              xMm: 12,
              yMm: 12,
              drillMm: 0.15,
              diameterMm: 0.3,
              viaKind: 'micro',
              startLayer: 'top',
              endLayer: 'in1',
            },
          ],
          diffPairs: [
            {
              id: 'dp-usb',
              name: 'USB',
              positiveNetId: 'net-dp',
              negativeNetId: 'net-dm',
              traceWidthMm: 0.25,
              gapMm: 0.2,
              maxSkewMm: 0.5,
              targetImpedanceOhm: 90,
            },
          ],
          panelization: {
            enabled: true,
            cols: 2,
            rows: 2,
            gapMm: 2,
            breakawayKind: 'mouse-bites',
            railWidthMm: 5,
            fiducials: true,
          },
        },
      });
    }).not.toThrow();

    expect(() => {
      assertValidElectronicsData({
        ...base,
        pcb2d: {
          ...base.pcb2d,
          panelization: {
            enabled: true,
            cols: 0,
            rows: 2,
            gapMm: 2,
            breakawayKind: 'v-score',
            railWidthMm: 5,
            fiducials: true,
          },
        },
      });
    }).toThrow(/cols/i);
  });
});
