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

  it('validates optional Phase 8 customLibrary, ports, modules, and customModel3d', () => {
    const base = createDefaultElectronicsProjectData();
    const firstSheet = base.sheets[0];
    if (!firstSheet) throw new Error('Expected default sheet');
    const valid = {
      ...base,
      sheets: [
        {
          ...firstSheet,
          ports: [
            {
              id: 'port-1',
              name: 'SDA',
              direction: 'bidirectional' as const,
              xMm: 10,
              yMm: 20,
              netId: 'net-sda',
            },
          ],
          modules: [
            {
              id: 'mod-1',
              name: 'Power Stage',
              targetSheetId: 'sheet-2',
              xMm: 40,
              yMm: 30,
              wMm: 30,
              hMm: 20,
              ports: [
                {
                  id: 'mp-1',
                  name: 'VIN',
                  direction: 'power' as const,
                  relXMm: 0,
                  relYMm: 10,
                  netId: 'net-vin',
                },
              ],
            },
          ],
        },
      ],
      customLibrary: [
        {
          id: 'cust-soic8',
          name: 'SOIC-8 Custom',
          category: 'ics' as const,
          refPrefix: 'U',
          defaultValue: 'SOIC-8',
          footprintId: 'SOIC127P600X175-8N',
          description: 'IPC-7351 SOIC-8',
          keywords: ['soic', 'ipc'],
          pins: [{ number: '1', name: 'IN', xMm: -5.08, yMm: 0, direction: 'input' as const }],
          graphics: [{ kind: 'rect' as const, xMm: -2.54, yMm: -2.54, wMm: 5.08, hMm: 5.08 }],
          bodyWidthMm: 5.08,
          bodyHeightMm: 5.08,
          footprintPads: [
            { number: '1', xMm: -2.7, yMm: -1.9, wMm: 1.5, hMm: 0.6, kind: 'smd' as const },
          ],
          primitive3d: { shape: 'box' as const, wMm: 4, dMm: 5, hMm: 1.7, colorHex: '#25292e' },
          pinToPadMap: { '1': '1' },
          source: 'ipc' as const,
          version: 1,
        },
      ],
    };
    expect(() => {
      assertValidElectronicsData(valid);
    }).not.toThrow();

    const firstCustom = valid.customLibrary[0];
    if (!firstCustom) throw new Error('Expected custom library part');
    expect(() => {
      assertValidElectronicsData({
        ...base,
        customLibrary: [
          {
            ...firstCustom,
            version: 0,
          },
        ],
      });
    }).toThrow(/version/i);
  });

  it('validates optional Phase 9 simulation configuration', () => {
    const base = createDefaultElectronicsProjectData();
    expect(() => {
      assertValidElectronicsData({
        ...base,
        simulation: {
          analysis: 'ac',
          presetId: 'rc-lowpass',
          sourceName: 'V1',
          dcStartV: 0,
          dcStopV: 5,
          dcStepV: 0.5,
          acStartHz: 10,
          acStopHz: 100000,
          acPointsPerDec: 20,
          tranStepUs: 20,
          tranStopUs: 1000,
          ambientTempC: 25,
          probes: [
            { id: 'p-out', nodeName: 'out', kind: 'voltage', colorHex: '#2ec4c6', enabled: true },
          ],
          modelOverrides: [
            { partId: 'r1', modelKind: 'R', valueExpr: '1k', powerWatts: 0.1, thetaJaCW: 80 },
          ],
        },
      });
    }).not.toThrow();

    expect(() => {
      assertValidElectronicsData({
        ...base,
        simulation: {
          analysis: 'ac',
          sourceName: 'V1',
          dcStartV: 0,
          dcStopV: 5,
          dcStepV: 0.5,
          acStartHz: 1000,
          acStopHz: 100,
          acPointsPerDec: 20,
          tranStepUs: 20,
          tranStopUs: 1000,
          ambientTempC: 25,
          probes: [],
        },
      });
    }).toThrow(/acStopHz/i);
  });
});
