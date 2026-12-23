import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import {
  insertDesignBlock,
  saveSelectionAsDesignBlock,
  STARTER_DESIGN_BLOCKS,
  toggleFlipDowelHoles,
} from './designBlocksAndDowels';
import {
  generateGerberAndExcellonFiles,
  packManufacturingZip,
  parseExcellonFile,
  parseGerberFile,
} from './gerberExcellonExport';
import {
  exportAssemblySvgDrawing,
  exportBoardSvgDrawing,
  exportBomCsv,
  exportCplCsv,
  exportManufacturingPdf,
  exportSchematicSvgDrawing,
} from './mfgBomCplDrawings';
import { buildPcbCamHandoffSpec, PCB_CAM_PROFILES } from './pcbCamHandoff';
import { recomputeUnifiedModel } from './netlistSync';

function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Missing ${label}`);
  return value;
}

function makeSampleMfgBoard() {
  let data = createDefaultElectronicsProjectData();
  const blk = must(STARTER_DESIGN_BLOCKS[0], 'starter block');
  data = insertDesignBlock(data, blk.id, 20, 20).data;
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
          x1Mm: 12,
          y1Mm: 20,
          x2Mm: 28,
          y2Mm: 20,
        },
      ],
      mountingHoles: [
        { id: 'mh-1', name: 'M3', xMm: 5, yMm: 5, drillMm: 3.2, plated: true, locked: true },
      ],
      vias: [{ id: 'v-1', netId: 'net-1', xMm: 20, yMm: 20, drillMm: 0.4, diameterMm: 0.8 }],
    },
  };
  return recomputeUnifiedModel(data);
}

describe('Electronics Mode Phase 6 (Manufacturing, Gerber/Excellon, BOM/CPL, Drawings, CAM handoff)', () => {
  it('exports valid RS-274X Gerbers, split PTH/NPTH Excellon with flip dowels, and unpacks via fflate', () => {
    const board = makeSampleMfgBoard();
    const files = generateGerberAndExcellonFiles(board, 'sensor-rev1');
    const names = files.map((f) => f.fileName);
    expect(names).toEqual(
      expect.arrayContaining([
        'sensor-rev1.gtl',
        'sensor-rev1.gbl',
        'sensor-rev1.gts',
        'sensor-rev1.gbs',
        'sensor-rev1.gto',
        'sensor-rev1.gbo',
        'sensor-rev1.gm1',
        'sensor-rev1-PTH.drl',
        'sensor-rev1-NPTH.drl',
      ]),
    );
    expect(names).not.toContain('sensor-rev1.g2l');

    const zipBytes = packManufacturingZip(files);
    const unpacked = unzipSync(zipBytes);
    expect(Object.keys(unpacked)).toEqual(names);

    const gtl = parseGerberFile(strFromU8(must(unpacked['sensor-rev1.gtl'], 'gtl')));
    expect(gtl.unit).toBe('mm');
    expect(gtl.formatSpec).toBe('LAX46Y46');
    expect(gtl.apertureCount).toBeGreaterThanOrEqual(2);
    expect(gtl.flashCount).toBeGreaterThanOrEqual(2);
    expect(gtl.drawCount).toBeGreaterThanOrEqual(1);
    expect(gtl.hasEof).toBe(true);

    const pth = parseExcellonFile(strFromU8(must(unpacked['sensor-rev1-PTH.drl'], 'pth')));
    expect(pth.hasHeader).toBe(true);
    expect(pth.unit).toBe('mm');
    expect(pth.hasEof).toBe(true);
    expect(pth.hits.some((h) => Math.abs(h.diameterMm - 3.2) < 0.01)).toBe(true);
    expect(pth.hits.some((h) => Math.abs(h.diameterMm - 0.4) < 0.01)).toBe(true);

    const npth = parseExcellonFile(strFromU8(must(unpacked['sensor-rev1-NPTH.drl'], 'npth')));
    expect(npth.hasHeader).toBe(true);
    expect(npth.hits.length).toBe(2);
    expect(npth.hits.every((h) => Math.abs(h.diameterMm - 3.0) < 0.01)).toBe(true);

    const fourLayer = { ...board, pcb2d: { ...board.pcb2d, layerCount: 4 as const } };
    const fourNames = generateGerberAndExcellonFiles(fourLayer, 'fl').map((f) => f.fileName);
    expect(fourNames).toContain('fl.g2l');
    expect(fourNames).toContain('fl.g3l');
  });

  it('exports variant-aware BOM CSV, Top/Bottom CPL CSV, SVG drawings, and %PDF-1.4 drawings', () => {
    let board = makeSampleMfgBoard();
    const sheet0 = must(board.sheets[0], 'sheet 0');
    const r1 = must(sheet0.parts[0], 'part 0');
    board = {
      ...board,
      variants: [
        { id: 'v-def', name: 'Default', overrides: {} },
        { id: 'v-nodbg', name: 'No-Debug', overrides: { [r1.id]: { dnp: true } } },
      ],
    };
    const bomDef = exportBomCsv(board, 'v-def');
    expect(bomDef).toContain('RefDes,Value,Footprint,Qty,MPN/LCSC,DNP');
    expect(bomDef).toContain('R1');
    const bomNoDbg = exportBomCsv(board, 'v-nodbg');
    expect(bomNoDbg).toContain('DNP');

    const cplTop = exportCplCsv(board, 'top', 'v-nodbg');
    expect(cplTop).toContain('Designator,Val,Package,Mid X,Mid Y,Rotation,Layer');
    expect(cplTop).not.toContain('\nR1,');

    expect(exportSchematicSvgDrawing(board)).toContain('<svg');
    expect(exportBoardSvgDrawing(board)).toContain('FD1');
    expect(exportAssemblySvgDrawing(board, 'v-nodbg')).toContain('R1*');

    const pdfText = new TextDecoder().decode(exportManufacturingPdf(board, 'v-def'));
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('xref');
    expect(pdfText.trim().endsWith('%%EOF')).toBe(true);
  });

  it('supports Design Block insert/save, flip dowel toggle, and CAM handoff specs', () => {
    let board = makeSampleMfgBoard();
    const sheet0 = must(board.sheets[0], 'sheet 0');
    const part0 = must(sheet0.parts[0], 'part 0');
    const saved = saveSelectionAsDesignBlock(board, 'Custom LED', 'User saved block', [part0.id]);
    expect(saved.designBlocks?.length).toBe(1);
    const savedBlk = must(saved.designBlocks?.[0], 'saved block');
    const ins = insertDesignBlock(saved, savedBlk.id, 40, 40);
    expect(ins.insertedCount).toBe(1);
    const insSheet0 = must(ins.data.sheets[0], 'inserted sheet 0');
    expect(insSheet0.parts.length).toBe(sheet0.parts.length + 1);

    const handoffCarvera = buildPcbCamHandoffSpec(board, {
      profileId: 'carvera-air',
      side: 'top',
    });
    expect(handoffCarvera.setup.machine).toBe(PCB_CAM_PROFILES['carvera-air'].machine);
    expect(handoffCarvera.isolationLoops.openChains.length).toBe(1);
    expect(handoffCarvera.isolationLoops.regions.length).toBeGreaterThanOrEqual(2);
    expect(handoffCarvera.summary.dowelCount).toBe(2);

    const handoff3040 = buildPcbCamHandoffSpec(board, {
      profileId: 'cncest-3040',
      side: 'bottom',
    });
    expect(handoff3040.setup.machine).toBe('grbl');
    board = toggleFlipDowelHoles(board, false);
    expect(board.pcb2d.flipDowels).toEqual([]);
  });
});
