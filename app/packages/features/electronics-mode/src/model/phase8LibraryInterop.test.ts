import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import {
  exportUsedPartsLibrary,
  parseImportedLibraryJson,
  updateProjectFromLibrary,
  upsertCustomLibraryPart,
} from '../library/customLibraryManager';
import {
  clearFootprintMeshRegistry,
  registerFootprintMesh,
} from '../library/footprintMeshRegistry';
import { importEagleBrd, importEagleSch } from './eagleImporter';
import { addSheetPort, instantiateModuleOnSheet } from './hierarchyOps';
import { DEFAULT_IPC_SPECS, generateIpcPackagePart } from './ipcPackageGenerator';
import { importKiCadMod, importKiCadPcb, importKiCadSym } from './kicadImporter';
import { recomputeUnifiedModel } from './netlistSync';
import { packOdbPlusPlusZip, parseOdbPlusPlusZip } from './odbPlusPlusExport';
import { buildPcb3dOverlaySpec } from './pcb3dModel';
import { addSchematicSheet } from './sheetOps';

describe('Electronics Mode Phase 8 — Library Editor, IPC-7351, Interop, Hierarchy & ODB++', () => {
  it('generates IPC-7351 packages across CHIP, SOIC, QFP, QFN, DIP, BGA and density levels L vs M', () => {
    const chip = generateIpcPackagePart(DEFAULT_IPC_SPECS.CHIP);
    expect(chip.footprintPads.length).toBe(2);
    const soicN = generateIpcPackagePart({ ...DEFAULT_IPC_SPECS.SOIC, density: 'N' });
    const soicL = generateIpcPackagePart({ ...DEFAULT_IPC_SPECS.SOIC, density: 'L' });
    const soicM = generateIpcPackagePart({ ...DEFAULT_IPC_SPECS.SOIC, density: 'M' });
    expect(soicN.footprintId).toMatch(/^SOIC127P\d+X\d+-8N$/);
    expect(soicM.footprintPads[0]?.wMm ?? 0).toBeGreaterThan(soicL.footprintPads[0]?.wMm ?? 0);

    const qfp = generateIpcPackagePart(DEFAULT_IPC_SPECS.QFP);
    expect(qfp.footprintPads.length).toBe(32);

    const qfn = generateIpcPackagePart(DEFAULT_IPC_SPECS.QFN);
    expect(qfn.footprintPads.length).toBe(17);
    expect(qfn.footprintPads.some((p) => p.number === 'EP')).toBe(true);

    const dip = generateIpcPackagePart(DEFAULT_IPC_SPECS.DIP);
    expect(dip.footprintPads.every((p) => p.kind === 'tht' && (p.drillMm ?? 0) > 0)).toBe(true);

    const bga = generateIpcPackagePart(DEFAULT_IPC_SPECS.BGA);
    expect(bga.footprintPads.length).toBe(16);
    expect(bga.footprintPads[0]?.number).toBe('A1');
  });

  it('supports custom library upsert, version bump, project update, and portable JSON round-trip', () => {
    let data = createDefaultElectronicsProjectData();
    const part = generateIpcPackagePart(DEFAULT_IPC_SPECS.SOIC);
    data = upsertCustomLibraryPart(data, part);
    expect(data.customLibrary?.length).toBe(1);
    expect(data.customLibrary?.[0]?.version).toBe(1);

    data = upsertCustomLibraryPart(data, { ...part, name: 'SOIC-8 Rev2' });
    expect(data.customLibrary?.[0]?.version).toBe(2);

    const firstSheet = data.sheets[0];
    if (!firstSheet) throw new Error('Expected default sheet');
    const updatedSheet = {
      ...firstSheet,
      parts: [
        {
          id: 'u1-inst',
          libraryPartId: part.id,
          refDes: 'U1',
          value: 'OPAMP',
          mpn: '',
          xMm: 40,
          yMm: 40,
          rotationDeg: 0 as const,
          mirrored: false,
        },
      ],
    };
    data = { ...data, sheets: [updatedSheet] };
    const syncRes = updateProjectFromLibrary(data, data.customLibrary ?? []);
    expect(syncRes.updatedCount).toBe(1);
    expect(syncRes.data.pcb2d.footprints.length).toBe(1);

    const bundle = exportUsedPartsLibrary(syncRes.data);
    expect(bundle.parts.length).toBe(1);
    const parsed = parseImportedLibraryJson(JSON.stringify(bundle));
    expect(parsed[0]?.id).toBe(part.id);
  });

  it('imports EAGLE/Fusion .sch and .brd XML files', () => {
    const base = createDefaultElectronicsProjectData();
    const schXml = `<eagle><drawing><schematic>
      <libraries><library name="demo"><packages><package name="R0805"><smd name="1" x="-1" y="0" dx="1" dy="1.2"/><smd name="2" x="1" y="0" dx="1" dy="1.2"/></package></packages>
      <symbols><symbol name="RES"><pin name="P1" x="-5" y="0"/><pin name="P2" x="5" y="0"/><wire x1="-2" y1="0" x2="2" y2="0"/></symbol></symbols>
      <devicesets><deviceset name="RES" prefix="R"><gates><gate name="G$1" symbol="RES"/></gates><devices><device name="" package="R0805"><connects><connect gate="G$1" pin="P1" pad="1"/><connect gate="G$1" pin="P2" pad="2"/></connects></device></devices></deviceset></devicesets></library></libraries>
      <parts><part name="R1" library="demo" deviceset="RES" value="10k"/></parts>
      <sheets><sheet><instances><instance part="R1" x="25" y="25"/></instances><nets><net name="SIG"><segment><wire x1="20" y1="25" x2="10" y2="25"/><label x="10" y="25"/></segment></net></nets></sheet></sheets>
    </schematic></drawing></eagle>`;
    const schRes = importEagleSch(schXml, base);
    expect(schRes.importedParts.length).toBe(1);
    expect(schRes.importedNets).toBe(1);
    expect(schRes.data.sheets[0]?.parts.length).toBe(1);

    const brdXml = `<eagle><drawing><board><plain>
      <wire x1="0" y1="0" x2="40" y2="0" layer="20"/>
      <wire x1="40" y1="0" x2="40" y2="30" layer="20"/>
      <wire x1="40" y1="30" x2="0" y2="30" layer="20"/>
    </plain><elements><element name="R1" package="R0805" value="10k" x="12" y="15"/></elements>
    <signals><signal name="SIG"><wire x1="12" y1="15" x2="24" y2="15" width="0.3" layer="1"/><via x="24" y="15" drill="0.3"/></signal></signals>
    </board></drawing></eagle>`;
    const brdRes = importEagleBrd(brdXml, base);
    expect(brdRes.importedFootprints).toBe(1);
    expect(brdRes.data.pcb2d.traces.length).toBe(1);
    expect(brdRes.data.pcb2d.vias.length).toBe(1);
  });

  it('imports KiCad .kicad_sym, .kicad_mod, and .kicad_pcb S-expression files', () => {
    const base = createDefaultElectronicsProjectData();
    const symTxt = `(kicad_symbol_lib (symbol "BUF" (rectangle (start -5 5) (end 5 -5)) (pin input line (at -7.5 0 0) (name "IN") (number "1")) (pin output line (at 7.5 0 180) (name "OUT") (number "2"))))`;
    const symRes = importKiCadSym(symTxt, base);
    expect(symRes.importedParts.length).toBe(1);
    expect(symRes.importedParts[0]?.pins.length).toBe(2);

    const modTxt = `(footprint "SOT-23-3" (layer "F.Cu") (pad "1" smd rect (at -0.95 0.95) (size 0.6 0.7)) (pad "2" smd rect (at 0.95 0.95) (size 0.6 0.7)) (pad "3" smd rect (at 0 -0.95) (size 0.6 0.7)))`;
    const modRes = importKiCadMod(modTxt, base);
    expect(modRes.importedParts[0]?.footprintPads.length).toBe(3);

    const pcbTxt = `(kicad_pcb
      (gr_line (start 0 0) (end 50 0) (layer "Edge.Cuts"))
      (gr_line (start 50 0) (end 50 30) (layer "Edge.Cuts"))
      (gr_line (start 50 30) (end 0 30) (layer "Edge.Cuts"))
      (footprint "R_0805" (layer "F.Cu") (at 15 12 90) (fp_text reference "R1") (fp_text value "4k7") (pad "1" smd rect (at -1 0) (size 1 1.2)))
      (segment (start 15 12) (end 28 12) (width 0.35) (layer "F.Cu") (net 1))
      (via (at 28 12) (size 0.6) (drill 0.3) (net 1))
    )`;
    const pcbRes = importKiCadPcb(pcbTxt, base);
    expect(pcbRes.importedFootprints).toBe(1);
    expect(pcbRes.importedTraces).toBe(1);
    expect(pcbRes.data.pcb2d.vias.length).toBe(1);
  });

  it('unifies hierarchical module port pins with child sheet ports during netlist sync', () => {
    let data = createDefaultElectronicsProjectData();
    const added = addSchematicSheet(data, 'Power Stage');
    data = added.data;
    const childId = added.sheetId;
    data = addSheetPort(data, childId, 'VOUT', 'output', 20, 20);
    const placed = instantiateModuleOnSheet(data, 'sheet-1', childId, 40, 30);
    data = placed.data;
    const mod = data.sheets[0]?.modules?.[0];
    expect(mod).toBeDefined();
    expect(mod?.ports[0]?.name).toBe('VOUT');
    const synced = recomputeUnifiedModel(data);
    expect(synced.nets.some((n) => n.name === 'VOUT')).toBe(true);
  });

  it('exports valid ODB++ v8 ZIP and attaches customMesh from footprintMeshRegistry', () => {
    clearFootprintMeshRegistry();
    let data = createDefaultElectronicsProjectData();
    data = {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        footprints: [
          {
            id: 'fp-u1',
            partId: 'u1',
            refDes: 'U1',
            value: 'IC',
            footprintId: 'SOIC-8',
            xMm: 20,
            yMm: 20,
            rotationDeg: 0,
            side: 'top',
            locked: false,
            customModel3d: {
              modelId: 'mdl-test-1',
              fileName: 'soic8.glb',
              format: 'glb',
              offsetMm: { xMm: 0, yMm: 0, zMm: 0 },
              rotationDeg: { x: 0, y: 0, z: 0 },
              scale: 1,
              boundsMm: { wMm: 4, dMm: 5, hMm: 1.6 },
              triangleCount: 4,
            },
          },
        ],
        traces: [
          {
            id: 't1',
            netId: 'net-1',
            layer: 'top',
            widthMm: 0.3,
            x1Mm: 10,
            y1Mm: 10,
            x2Mm: 25,
            y2Mm: 10,
          },
        ],
        vias: [{ id: 'v1', netId: 'net-1', xMm: 25, yMm: 10, drillMm: 0.3, diameterMm: 0.6 }],
      },
    };
    registerFootprintMesh('mdl-test-1', {
      positionsMm: [-2, -2, 0, 2, -2, 0, 0, 2, 0, 0, 0, 1.6],
      indices: [0, 1, 2, 0, 1, 3, 1, 2, 3, 2, 0, 3],
    });
    const overlay = buildPcb3dOverlaySpec(data, null);
    expect(overlay.components[0]?.customMesh?.positionsMm.length).toBe(12);

    const zipBytes = packOdbPlusPlusZip(data, 'demo');
    const parsed = parseOdbPlusPlusZip(zipBytes);
    expect(parsed.getText('/misc/info')).toContain('ODB_VERSION_MAJOR=8');
    expect(parsed.getText('/matrix/matrix')).toContain('NAME=TOP');
    expect(parsed.getText('/steps/pcb/profile')).toContain('UNITS=MM');
    expect(parsed.getText('/steps/pcb/layers/top/features')).toContain('L 10.0000 10.0000');
    expect(parsed.getText('/steps/pcb/layers/drill/features')).toContain('P 25.0000 10.0000');
    expect(parsed.getText('/steps/pcb/layers/comp_+_top/components')).toContain('U1 IC');
    clearFootprintMeshRegistry();
  });
});
