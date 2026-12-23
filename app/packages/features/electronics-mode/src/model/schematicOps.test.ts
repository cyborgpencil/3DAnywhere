import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import {
  addNetLabel,
  addNoConnect,
  addWireSegments,
  copySelectedItems,
  deleteSelectedItems,
  EMPTY_SELECTION,
  getActiveSheet,
  mirrorSelectedParts,
  moveSelectedItems,
  pasteClipboardItems,
  placePartOnSheet,
  rotateSelectedParts,
  setUnitsAndGrid,
  updatePartFields,
} from './schematicOps';
import { orthogonalWireSegments, transformPinWorldMm } from './geometry';
import { getLibraryPart } from '../library';
import { formatElectronicsCoord } from './units';

describe('Electronics Phase 1 schematic ops & unified netlist sync', () => {
  it('places, moves, rotates, mirrors, copies/pastes, edits fields, and deletes parts while syncing PCB footprints', () => {
    let data = createDefaultElectronicsProjectData();
    const placed1 = placePartOnSheet(data, 'r-0805', 50, 50, 0);
    if (!placed1) throw new Error('expected R1 placement');
    data = placed1.data;
    const r1Id = placed1.partId;
    expect(getActiveSheet(data).parts[0]?.refDes).toBe('R1');
    expect(data.pcb2d.footprints).toHaveLength(1);
    expect(data.pcb2d.footprints[0]?.partId).toBe(r1Id);

    data = moveSelectedItems(data, { ...EMPTY_SELECTION, partIds: [r1Id] }, 5.08, 2.54);
    data = rotateSelectedParts(data, [r1Id]);
    data = mirrorSelectedParts(data, [r1Id]);
    const r1 = getActiveSheet(data).parts[0];
    expect(r1?.rotationDeg).toBe(90);
    expect(r1?.mirrored).toBe(true);

    data = updatePartFields(data, r1Id, { refDes: 'R10', value: '4.7k', mpn: 'TEST-4K7' });
    expect(getActiveSheet(data).parts[0]?.mpn).toBe('TEST-4K7');
    expect(data.pcb2d.footprints[0]?.refDes).toBe('R10');
    expect(data.pcb2d.footprints[0]?.value).toBe('4.7k');

    const clip = copySelectedItems(data, { ...EMPTY_SELECTION, partIds: [r1Id] });
    const pasted = pasteClipboardItems(data, clip, 10.16);
    data = pasted.data;
    expect(getActiveSheet(data).parts).toHaveLength(2);
    expect(data.pcb2d.footprints).toHaveLength(2);

    data = deleteSelectedItems(data, pasted.selection);
    expect(getActiveSheet(data).parts).toHaveLength(1);
    expect(data.pcb2d.footprints).toHaveLength(1);
  });

  it('builds orthogonal wires, auto-junctions on T-joins, global power nets, net labels, and No-Connect flags', () => {
    let data = createDefaultElectronicsProjectData();
    const u1Res = placePartOnSheet(data, 'reg-ams1117-3v3', 50.8, 50.8, 0);
    if (!u1Res) throw new Error('expected U1 placement');
    data = u1Res.data;
    const u1 = getActiveSheet(data).parts.find((p) => p.id === u1Res.partId);
    const u1Lib = getLibraryPart('reg-ams1117-3v3');
    const voutPin = u1Lib?.pins.find((p) => p.name === 'VOUT');
    if (!u1 || !voutPin) throw new Error('expected U1 VOUT pin');
    const voutPt = transformPinWorldMm(u1, voutPin);

    const pwrRes = placePartOnSheet(data, 'pwr-3v3', voutPt.xMm + 5.08, voutPt.yMm - 7.62, 0);
    if (!pwrRes) throw new Error('expected +3V3 placement');
    data = pwrRes.data;
    const pwrPart = getActiveSheet(data).parts.find((p) => p.id === pwrRes.partId);
    const pwrPin = getLibraryPart('pwr-3v3')?.pins[0];
    if (!pwrPart || !pwrPin) throw new Error('expected +3V3 pin');
    const pwrPt = transformPinWorldMm(pwrPart, pwrPin);

    const wMain = orthogonalWireSegments(voutPt, { xMm: voutPt.xMm + 12.7, yMm: voutPt.yMm });
    data = addWireSegments(data, wMain);
    data = addWireSegments(data, [
      { x1Mm: voutPt.xMm + 5.08, y1Mm: voutPt.yMm, x2Mm: pwrPt.xMm, y2Mm: pwrPt.yMm },
    ]);
    data = addNetLabel(data, '+3V3', voutPt.xMm + 12.7, voutPt.yMm);
    data = addNoConnect(data, voutPt.xMm, voutPt.yMm + 2.54);

    const sheet = getActiveSheet(data);
    expect(sheet.junctions.length).toBeGreaterThanOrEqual(1);
    expect(sheet.junctions[0]?.auto).toBe(true);
    expect(sheet.noConnects).toHaveLength(1);
    const net3v3 = data.nets.find((n) => n.name === '+3V3');
    expect(net3v3).toBeDefined();
    expect(net3v3?.isPower).toBe(true);
    expect(net3v3?.pins.some((p) => p.pinName === 'VOUT' && p.partId === u1.id)).toBe(true);
  });

  it('converts and formats mm, mil, and inch coordinates accurately', () => {
    const data = setUnitsAndGrid(createDefaultElectronicsProjectData(), {
      units: 'mil',
      gridMm: 1.27,
    });
    expect(data.units).toBe('mil');
    expect(formatElectronicsCoord(2.54, 'mm')).toBe('2.54 mm');
    expect(formatElectronicsCoord(2.54, 'mil')).toBe('100.0 mil');
    expect(formatElectronicsCoord(25.4, 'in')).toBe('1.000 in');
  });
});
