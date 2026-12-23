import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import { generatePcbIsolation25d } from '../../../features/cam-mode/src/camPcbIsolation';
import {
  insertDesignBlock,
  STARTER_DESIGN_BLOCKS,
  toggleFlipDowelHoles,
} from '../../../features/electronics-mode/src/model/designBlocksAndDowels';
import { recomputeUnifiedModel } from '../../../features/electronics-mode/src/model/netlistSync';
import { buildPcbCamHandoffSpec } from '../../../features/electronics-mode/src/model/pcbCamHandoff';

describe('PCB -> CAM Mode isolation routing integration', () => {
  it('feeds PCB handoff geometry directly into generatePcbIsolation25d and emits segments', () => {
    let data = createDefaultElectronicsProjectData();
    const firstBlock = STARTER_DESIGN_BLOCKS[0];
    if (!firstBlock) throw new Error('Missing starter design block');
    data = insertDesignBlock(data, firstBlock.id, 20, 20).data;
    data = toggleFlipDowelHoles(data, true, 3.0);
    data = {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        traces: [
          {
            id: 'tr-1',
            netId: data.nets[0]?.id ?? 'net-1',
            layer: 'top',
            widthMm: 0.4,
            x1Mm: 14,
            y1Mm: 20,
            x2Mm: 30,
            y2Mm: 20,
          },
        ],
      },
    };
    data = recomputeUnifiedModel(data);

    const spec = buildPcbCamHandoffSpec(data, { profileId: 'carvera-air', side: 'top' });
    const iso = generatePcbIsolation25d({
      kind: 'pcb-isolation',
      loops: {
        regions: spec.isolationLoops.regions.map((r) => ({
          outer: [...r.outer],
          islands: r.islands.map((i) => [...i]),
        })),
        openChains: spec.isolationLoops.openChains.map((c) => [...c]),
      },
      stock: spec.stock,
      tool: spec.isolationTool,
      cutDepthMm: spec.cutDepthMm,
      stepdownMm: spec.cutDepthMm,
      stepoverMm: 0.15,
      pcbIsolationPasses: spec.isolationPasses,
      pcbTraceWidthMm: spec.traceWidthMm,
      climb: true,
    });
    expect(iso.segments.length).toBeGreaterThan(10);
    expect(spec.summary.dowelCount).toBe(2);
    expect(spec.cutoutLoops.length).toBeGreaterThanOrEqual(1);
  });
});
