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
});
