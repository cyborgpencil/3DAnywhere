import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import { addBusSegments, deleteBusSegment, parseBusMembers } from './busOps';
import { runSchematicErc } from './ercEngine';
import {
  addAssemblyVariant,
  addAttributeSet,
  applyAttributeSet,
  autoRenumberRefDes,
  changePackageVariant,
  invokeNextGate,
  replacePart,
  resolveEffectivePartFields,
  setVariantPartOverride,
  swapGates,
  swapPins,
  updatePartAttributes,
} from './gateAndPartOps';
import {
  exportPartListCsv,
  exportUnifiedNetlistJson,
  exportUnifiedNetlistText,
} from './schematicExport';
import {
  addNetLabel,
  addNoConnect,
  addWireSegments,
  placePartOnSheet,
  updatePartFields,
} from './schematicOps';
import {
  addSchematicSheet,
  deleteSchematicSheet,
  renameSchematicSheet,
  reorderSchematicSheet,
  setActiveSheet,
  updateSheetTitleBlock,
} from './sheetOps';

describe('Electronics Mode Phase 2 schematic depth & ERC', () => {
  it('manages multi-sheet lifecycle, title block, and cross-sheet net merging', () => {
    let data = createDefaultElectronicsProjectData();
    const s1 = data.activeSheetId;
    const p1 = placePartOnSheet(data, 'r-0805', 50.8, 50.8);
    if (!p1) throw new Error('expected R1');
    data = addNetLabel(p1.data, 'SIG_X', 55.88, 50.8);

    const added = addSchematicSheet(data, 'Power');
    data = added.data;
    expect(data.sheets).toHaveLength(2);
    data = updateSheetTitleBlock(data, added.sheetId, { revision: 'B', paperSize: 'A3' });
    expect(data.sheets[1]?.titleBlock?.revision).toBe('B');
    expect(data.sheets[1]?.titleBlock?.paperSize).toBe('A3');

    const p2 = placePartOnSheet(data, 'r-0805', 50.8, 50.8);
    if (!p2) throw new Error('expected R2');
    data = addNetLabel(p2.data, 'SIG_X', 45.72, 50.8);
    const sigNet = data.nets.find((n) => n.name === 'SIG_X');
    expect(sigNet?.pins).toHaveLength(2);

    data = renameSchematicSheet(data, added.sheetId, 'Analog');
    expect(data.sheets[1]?.name).toBe('Analog');
    data = reorderSchematicSheet(data, added.sheetId, -1);
    expect(data.sheets[0]?.name).toBe('Analog');
    data = setActiveSheet(data, s1);
    data = deleteSchematicSheet(data, added.sheetId);
    expect(data.sheets).toHaveLength(1);
  });

  it('parses ranged and mixed bus specs and adds/deletes bus segments', () => {
    expect(parseBusMembers('DATA[0..3]')).toEqual(['DATA0', 'DATA1', 'DATA2', 'DATA3']);
    expect(parseBusMembers('ADDR[2..0]')).toEqual(['ADDR2', 'ADDR1', 'ADDR0']);
    expect(parseBusMembers('SPI:MOSI,MISO,SCK,CS')).toEqual(['MOSI', 'MISO', 'SCK', 'CS']);

    let data = createDefaultElectronicsProjectData();
    data = addBusSegments(data, 'DATA[0..3]', [{ x1Mm: 10, y1Mm: 20, x2Mm: 60, y2Mm: 20 }]);
    const bus = data.sheets[0]?.buses?.[0];
    expect(bus?.name).toBe('DATA[0..3]');
    if (!bus) throw new Error('expected bus');
    data = deleteBusSegment(data, bus.id);
    expect(data.sheets[0]?.buses).toHaveLength(0);
  });

  it('handles multi-gate invoke, gate/pin swap, auto-renumber, package variant, attributes, and variants', () => {
    let data = createDefaultElectronicsProjectData();
    const u1a = placePartOnSheet(data, 'ic-lm358-dual', 80, 50.8);
    if (!u1a) throw new Error('expected U1A');
    const u1b = invokeNextGate(u1a.data, u1a.partId);
    if (!u1b) throw new Error('expected U1B');
    data = u1b.data;
    // Two gates share ONE PCB footprint and ONE RefDes
    expect(data.pcb2d.footprints).toHaveLength(1);
    expect(data.sheets[0]?.parts.map((p) => p.gateId)).toEqual(['A', 'B']);

    data = swapGates(data, u1a.partId, u1b.partId);
    expect(data.sheets[0]?.parts.map((p) => p.gateId)).toEqual(['B', 'A']);

    data = swapPins(data, u1a.partId);
    expect(data.sheets[0]?.parts[0]?.pinSwaps).toEqual({ '6': '5', '5': '6' });

    data = changePackageVariant(data, u1a.partId, 'DIP-8');
    expect(data.pcb2d.footprints[0]?.footprintId).toBe('DIP-8');

    const r1 = placePartOnSheet(data, 'r-0805', 20, 20);
    if (!r1) throw new Error('expected R1');
    data = r1.data;
    data = updatePartFields(data, r1.partId, { refDes: 'R99' });
    data = autoRenumberRefDes(data);
    expect(data.sheets[0]?.parts.find((p) => p.id === r1.partId)?.refDes).toBe('R1');
    expect(data.sheets[0]?.parts.find((p) => p.id === u1a.partId)?.refDes).toBe('U1');
    expect(data.sheets[0]?.parts.find((p) => p.id === u1b.partId)?.refDes).toBe('U1');

    data = replacePart(data, r1.partId, 'r-1206');
    expect(data.sheets[0]?.parts.find((p) => p.id === r1.partId)?.libraryPartId).toBe('r-1206');

    data = updatePartAttributes(data, r1.partId, 'Tolerance', '1%');
    data = addAttributeSet(data, 'Std', { Rating: '0.25W' });
    const setId = data.attributeSets?.[0]?.id ?? '';
    data = applyAttributeSet(data, r1.partId, setId);

    const varRes = addAssemblyVariant(data, 'No-Debug');
    data = setVariantPartOverride(varRes.data, r1.partId, { dnp: true, value: 'DNI' });
    const rPart = data.sheets[0]?.parts.find((p) => p.id === r1.partId);
    if (!rPart) throw new Error('missing R1');
    const eff = resolveEffectivePartFields(data, rPart);
    expect(eff.dnp).toBe(true);
    expect(eff.value).toBe('DNI');
    expect(eff.attributes).toEqual({ Tolerance: '1%', Rating: '0.25W' });

    const csv = exportPartListCsv(data);
    expect(csv).toContain('R1,DNI,R_1206,,DNP');
    expect(exportUnifiedNetlistText(data)).toContain('# 3DAnywhere Electronics Netlist');
    expect((JSON.parse(exportUnifiedNetlistJson(data)) as { readonly format: string }).format).toBe(
      '3da-netlist',
    );
  });

  it('catches all 6 ERC rule types cleanly', () => {
    let data = createDefaultElectronicsProjectData();
    // 1. Two LM358 gates with outputs shorted together -> OUTPUT_SHORT + UNCONNECTED_PIN
    const g1 = placePartOnSheet(data, 'ic-lm358-dual', 40, 40);
    if (!g1) throw new Error('g1');
    const g2 = invokeNextGate(g1.data, g1.partId);
    if (!g2) throw new Error('g2');
    const gPwr = invokeNextGate(g2.data, g1.partId);
    if (!gPwr) throw new Error('gPwr');
    const pA = gPwr.data.sheets[0]?.parts.find((p) => p.id === g1.partId);
    const pB = gPwr.data.sheets[0]?.parts.find((p) => p.id === g2.partId);
    if (!pA || !pB) throw new Error('expected gates A and B');
    data = addWireSegments(gPwr.data, [
      { x1Mm: pA.xMm + 7.62, y1Mm: pA.yMm, x2Mm: pB.xMm + 7.62, y2Mm: pB.yMm },
    ]);
    // Wire pin 8 (power_in) to a non-power-symbol label -> MISSING_POWER_FLAG
    const pwrPart = data.sheets[0]?.parts.find((p) => p.gateId === 'PWR');
    if (!pwrPart) throw new Error('pwrPart');
    data = addNetLabel(data, 'VIN_RAW', pwrPart.xMm, pwrPart.yMm - 7.62);
    // Add duplicate RefDes & blank value on a resistor + single-pin net
    const rA = placePartOnSheet(data, 'r-0805', 20, 80);
    const rB = rA ? placePartOnSheet(rA.data, 'r-0805', 60, 80) : null;
    if (!rA || !rB) throw new Error('resistors');
    data = updatePartFields(rB.data, rB.partId, { refDes: 'R1', value: ' ' });
    data = addNetLabel(
      data,
      'LONELY',
      rA.data.sheets[0]?.parts.find((p) => p.id === rA.partId)?.xMm ?? 20 + 5.08,
      80,
    );
    data = addNoConnect(data, 20 - 5.08, 80);

    const report = runSchematicErc(data);
    const codes = new Set(report.findings.map((f) => f.code));
    expect(codes.has('UNCONNECTED_PIN')).toBe(true);
    expect(codes.has('OUTPUT_SHORT')).toBe(true);
    expect(codes.has('MISSING_POWER_FLAG')).toBe(true);
    expect(codes.has('DUPLICATE_REFDES')).toBe(true);
    expect(codes.has('MISSING_VALUE')).toBe(true);
    expect(codes.has('SINGLE_PIN_NET')).toBe(true);
    expect(report.errorCount).toBeGreaterThanOrEqual(4);
    expect(report.warningCount).toBeGreaterThanOrEqual(2);
  });
});
