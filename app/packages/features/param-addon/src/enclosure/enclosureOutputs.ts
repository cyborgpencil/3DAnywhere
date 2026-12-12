import {
  GLAZING_DATA,
  MM_PER_INCH,
  SHEET_PRESETS,
  computeGlazingThermalClearance,
} from './enclosureData';
import { r2, r3 } from './enclosureParams';
import { formatParamLength } from '../paramUnits';
import type {
  BomLineItem,
  BomSummary,
  CarcassDims,
  CutListRow,
  DoorCalcMeta,
  DrawerCalcMeta,
  EnclosureParams,
  EnclosureUnits,
  PanelSpec,
} from './enclosureTypes';

/** Builds the single-source cut list from generated panels. */
export function buildCutList(panels: readonly PanelSpec[]): readonly CutListRow[] {
  return panels.map((panel) => ({
    id: panel.id,
    name: panel.name,
    qty: panel.qty,
    lengthMm: r2(panel.lengthMm),
    widthMm: r2(panel.widthMm),
    thicknessMm: r2(panel.thicknessMm),
    grain: panel.grain,
    edgeBanding: panel.edgeBanding,
    material: panel.material,
    joineryNotes: panel.joineryNotes,
  }));
}

function appendFastenerBom(p: EnclosureParams, carcassDims: CarcassDims, hw: BomLineItem[]): void {
  const jointLen = 4 * carcassDims.D + 4 * carcassDims.H;
  if (p.fasteners === 'confirmat') {
    const count = 8 * (Math.ceil(carcassDims.D / 128) + 1); // [V] Section 9.5
    hw.push({
      item: 'Confirmat screws (7×50 mm)',
      qtyLabel: `${String(count)} ea`,
      note: '≤128 mm OC',
    });
  } else if (p.fasteners === 'pocket') {
    const count = Math.max(8, Math.ceil(jointLen / 175)); // [G] Section 9.5
    hw.push({ item: 'Pocket screws', qtyLabel: `${String(count)} ea`, note: 'Every 150-200 mm' });
  } else if (p.fasteners === 'cam') {
    const count = Math.ceil(jointLen / 200) + 4; // [V] Section 9.5
    hw.push({
      item: 'Cam locks + dowels',
      qtyLabel: `${String(count)} sets`,
      note: '37 mm System 32',
    });
  } else if (p.fasteners !== 'glueOnly') {
    const count = Math.ceil(jointLen / 125); // [G] Section 9.5
    hw.push({
      item: `Joinery (${p.fasteners})`,
      qtyLabel: `${String(count)} ea`,
      note: '100-150 mm spacing',
    });
  }
}

function appendDoorHardwareBom(
  p: EnclosureParams,
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  hw: BomLineItem[],
): void {
  if (!doorMeta.enabled) return;
  if (doorMeta.isSliding) {
    const trackLenMm = r2(2 * carcassDims.Wi);
    const trackItem =
      p.slidingTrackType === 'woodDado'
        ? 'Sliding dado tracks (wood, wax)'
        : p.slidingTrackType === 'plasticStrip'
          ? 'Plastic sliding track strip'
          : 'Aluminum sliding track kit';
    hw.push({
      item: trackItem,
      qtyLabel: formatParamLength(trackLenMm, p.units, 2, 2),
      note: `Top+bottom (${formatParamLength(carcassDims.Wi, p.units, 2, 2)} ea, ${formatParamLength(doorMeta.slidingGrooveW, p.units, 2, 3)} W)`,
    });
    if (p.slidingFingerPull !== 'none') {
      hw.push({
        item: 'Sliding finger pulls',
        qtyLabel: '2 ea',
        note:
          p.slidingFingerPull === 'routedCup' ? 'Routed outer-edge cups' : '25 mm through-holes',
      });
    }
    return;
  }
  if (p.doorStyle !== 'liftOff') {
    const totalHinges = doorMeta.leafCount * doorMeta.hingeCountPerLeaf;
    const sideNote = doorMeta.leafCount === 1 ? `, ${p.hingeSide} side` : '';
    hw.push({
      item: p.hingeType === 'euro' ? 'Euro 35mm hinges' : `${p.hingeType} hinges`,
      qtyLabel: `${String(totalHinges)} ea`,
      note: `${String(doorMeta.hingeCountPerLeaf)}/leaf (overlay ${formatParamLength(doorMeta.overlayMm, p.units, 2, 3)}${sideNote})`,
    });
    if (p.hingeType === 'euro') {
      hw.push({
        item: 'Hinge mounting plates',
        qtyLabel: `${String(totalHinges)} ea`,
        note: `Plate height ${formatParamLength(p.hingePlateH, p.units, 1, 3)}`,
      });
    }
  }
  if (p.latchType !== 'none') {
    hw.push({
      item: `${p.latchType} catch / latch`,
      qtyLabel: `${String(doorMeta.leafCount)} ea`,
      note: doorMeta.leafCount === 1 ? 'Opposite hinge edge' : 'One per door leaf',
    });
  }
  if (p.doorHandle) {
    hw.push({
      item: 'Door handle / pull',
      qtyLabel: `${String(doorMeta.leafCount)} ea`,
      note: doorMeta.leafCount === 1 ? 'Opposite hinge edge' : 'One per door leaf',
    });
  }
  if (p.doorGasket) {
    hw.push({
      item: 'Door seal gasket',
      qtyLabel: `${String(r2((doorMeta.doorPerimMm * 1.05) / 1000))} m`,
      note: `${String(Math.round(p.gasketCompression * 100))}% compression`,
    });
  }
}

function buildHardwareBomLines(
  p: EnclosureParams,
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  drawerMeta: DrawerCalcMeta,
): readonly BomLineItem[] {
  const hw: BomLineItem[] = [];
  appendDoorHardwareBom(p, carcassDims, doorMeta, hw);
  appendFastenerBom(p, carcassDims, hw);

  if (p.windowEnabled && !(doorMeta.isSliding && p.windowFace === 'door')) {
    const perim =
      2 * (p.windowW + p.windowH) * (p.windowFace === 'door' && doorMeta.leafCount === 2 ? 2 : 1);
    const screwQty = Math.max(4, Math.ceil(perim / 150)); // [G] Section 9.5
    hw.push({
      item: 'Retainer / glazing screws',
      qtyLabel: `${String(screwQty)} ea`,
      note: '1 per 150 mm',
    });
    hw.push({
      item: 'Glazing gasket',
      qtyLabel: `${String(r2((perim * 1.05) / 1000))} m`,
      note: 'Perimeter × 1.05',
    });
  }
  if (p.fanSize !== 'none') {
    const fanScrewLen = Math.round(p.t + 25 + 6);
    hw.push({
      item: `Fan screws (${p.fanSize}mm)`,
      qtyLabel: '4 ea',
      note: `M4 × ~${String(fanScrewLen)} mm`,
    });
  }
  if (p.glandThread !== 'none') {
    hw.push({
      item: `Cable gland (${p.glandThread}) + locknut`,
      qtyLabel: '1 set',
      note: 'Check wall thickness',
    });
  }
  if (p.grommetSize !== 'none') {
    hw.push({
      item: `Cord grommet (${p.grommetSize}mm)`,
      qtyLabel: '1 ea',
      note: 'Desk/pass-through',
    });
  }
  if (drawerMeta.enabled && drawerMeta.drawerCount > 0) {
    hw.push({
      item: `Drawer slides (${p.drawerSlide}-mount)`,
      qtyLabel: `${String(drawerMeta.drawerCount * 2)} ea`,
      note: `${formatParamLength(p.drawerSlideLen, p.units, 0, 2)} nominal`,
    });
  }
  if (p.baseEnabled && p.casterCount > 0) {
    hw.push({
      item: 'Swivel / locking casters',
      qtyLabel: `${String(p.casterCount)} ea`,
      note: `Rated ≥ ${String(p.casterRatingKg)} kg ea`,
    });
  }
  return hw;
}

/** Computes sheet goods count, waste %, weight, caster load & Section 9.5 hardware BOM. */
export function buildBomSummary(
  p: EnclosureParams,
  panels: readonly PanelSpec[],
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  drawerMeta: DrawerCalcMeta,
): BomSummary {
  const matInfo = SHEET_PRESETS[p.sheetPreset];
  let woodAreaMm2 = 0;
  let woodVolM3 = 0;
  let glazingAreaMm2 = 0;
  let glazingWeightKgExtra = 0;
  let glazingCount = 0;

  for (const panel of panels) {
    if (panel.role === 'trackRail') continue;
    const area = panel.lengthMm * panel.widthMm * panel.qty;
    const vol = (area * panel.thicknessMm) / 1e9;
    if (panel.role === 'glazing') {
      const glazeMat =
        panel.materialKind && panel.materialKind !== 'wood' && panel.materialKind !== 'hardware'
          ? panel.materialKind
          : p.windowMaterial;
      glazingAreaMm2 += area;
      glazingCount += panel.qty;
      const density = GLAZING_DATA[glazeMat].densityKgM3;
      glazingWeightKgExtra += vol * density;
    } else {
      woodAreaMm2 += area;
      woodVolM3 += vol;
    }
  }

  const sheetAreaMm2 = p.sheetW * p.sheetH;
  const rawSheets = woodAreaMm2 / sheetAreaMm2;
  const sheetCount = Math.max(1, Math.ceil(rawSheets * 1.12)); // [G] ~12% kerf/nesting allowance
  const totalSheetMm2 = sheetCount * sheetAreaMm2;
  const wastePct = Math.max(0, Math.round((1 - woodAreaMm2 / totalSheetMm2) * 100));
  const woodWeightKg = r2(woodVolM3 * matInfo.densityKgM3);
  const glazingWeightKg = r2(glazingWeightKgExtra);
  const totalWeightKg = r2(woodWeightKg + glazingWeightKg + p.payloadWeightKg);
  const activeCasters = Math.max(1, p.casterCount > 1 ? p.casterCount - 1 : 1);
  const requiredCasterLoadKg = r2((totalWeightKg / activeCasters) * 1.35); // [V]/[G] W/(C-1) * 1.35
  const glazingThermalClearMm = computeGlazingThermalClearance(
    Math.max(p.windowW + 2 * p.windowBite, p.windowH + 2 * p.windowBite),
    p.windowMaterial,
    p.windowDarkTint,
  );

  return {
    sheetAreaM2: r2(woodAreaMm2 / 1e6),
    sheetCount,
    wastePct,
    glazingAreaM2: r3(glazingAreaMm2 / 1e6),
    glazingCount,
    glazingThermalClearMm,
    woodWeightKg,
    glazingWeightKg,
    totalWeightKg,
    requiredCasterLoadKg,
    hardware: buildHardwareBomLines(p, carcassDims, doorMeta, drawerMeta),
  };
}

function csvEscape(cell: string | number): string {
  const s = String(cell);
  return /[,"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Formats Cut List + BOM summary into RFC-4180 CSV with dual mm/in columns. */
export function formatCutListCsv(
  cutList: readonly CutListRow[],
  bom: BomSummary,
  units: EnclosureUnits,
): string {
  const lines: string[] = [
    `# Parametric Enclosure Cut List (canonical mm + inches; primary display: ${units})`,
    'id,name,qty,L_mm,W_mm,t_mm,L_in,W_in,t_in,grain,edge_banding,material,joinery_notes',
  ];
  for (const row of cutList) {
    lines.push(
      [
        row.id,
        row.name,
        row.qty,
        row.lengthMm,
        row.widthMm,
        row.thicknessMm,
        r2(row.lengthMm / MM_PER_INCH),
        r2(row.widthMm / MM_PER_INCH),
        r3(row.thicknessMm / MM_PER_INCH),
        row.grain,
        row.edgeBanding,
        row.material,
        row.joineryNotes,
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  lines.push('');
  lines.push('bom_item,qty,notes');
  lines.push(
    [
      'Sheet Goods',
      `${String(bom.sheetCount)} sheets`,
      `${String(bom.sheetAreaM2)} m2, ~${String(bom.wastePct)}% waste`,
    ]
      .map(csvEscape)
      .join(','),
  );
  lines.push(
    [
      'Estimated Weight',
      `${String(bom.totalWeightKg)} kg`,
      `Wood ${String(bom.woodWeightKg)} kg + Glazing ${String(bom.glazingWeightKg)} kg`,
    ]
      .map(csvEscape)
      .join(','),
  );
  for (const item of bom.hardware) {
    lines.push([item.item, item.qtyLabel, item.note].map(csvEscape).join(','));
  }
  return `${lines.join('\n')}\n`;
}
