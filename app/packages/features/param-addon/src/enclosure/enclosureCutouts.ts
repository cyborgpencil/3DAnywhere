import {
  BLUM_DEFAULTS,
  DUCT_CUTOUT_MM,
  FAN_SPECS,
  GLAND_SPECS,
  GLAZING_DATA,
  computeGlazingThermalClearance,
} from './enclosureData';
import { r2, r3 } from './enclosureParams';
import type {
  DoorCalcMeta,
  EnclosureFace,
  EnclosureParams,
  PanelCutout,
  PanelSpec,
} from './enclosureTypes';

function buildWindowGlazingPanels(
  p: EnclosureParams,
  leafCount: number,
  carcassW: number,
): PanelSpec[] {
  const mat = GLAZING_DATA[p.windowMaterial];
  const paneCount = p.windowFace === 'door' && leafCount === 2 ? 2 : 1;
  const glazW = r3(p.windowW + 2 * p.windowBite); // [V]/[G] viewW + 2*bite
  const glazH = r3(p.windowH + 2 * p.windowBite); // [V]/[G] viewH + 2*bite
  const thermalClear = computeGlazingThermalClearance(
    Math.max(glazW, glazH),
    p.windowMaterial,
    p.windowDarkTint,
  );
  const edgeNote = `${p.windowMount}, bite ${String(p.windowBite)} mm, thermal clear ${String(thermalClear)} mm`;
  const placements = Array.from({ length: paneCount }, (_, idx) => ({
    base: 'XY' as const,
    planeOffsetMm: 0,
    direction: 'positive' as const,
    u0: r3(carcassW + 40 + idx * (glazW + 20)),
    v0: 0,
    uSize: glazW,
    vSize: glazH,
    thicknessMm: r3(p.windowT),
    uIsWidth: true,
  }));
  return [
    {
      id: 'glazing',
      name: `Glazing (${mat.label})`,
      role: 'glazing',
      qty: paneCount,
      lengthMm: glazH,
      widthMm: glazW,
      thicknessMm: r3(p.windowT),
      grain: 'free',
      material: mat.label,
      materialKind: p.windowMaterial,
      edgeBanding: 'None',
      joineryNotes: edgeNote,
      cutouts: [],
      placements,
    },
  ];
}

function makeDoorHingeCutouts(
  p: EnclosureParams,
  doorMeta: DoorCalcMeta,
  leafIndex: number,
): PanelCutout[] {
  if (
    !doorMeta.enabled ||
    doorMeta.isSliding ||
    p.doorStyle === 'liftOff' ||
    p.hingeType !== 'euro'
  ) {
    return [];
  }
  const count = doorMeta.hingeCountPerLeaf;
  const cupFromEdge = r3(p.hingeCupC + BLUM_DEFAULTS.cupDiaMm / 2); // [V] C + 17.5 mm
  const onRightEdge = doorMeta.leafCount === 2 ? leafIndex === 1 : p.hingeSide === 'right';
  const cx = onRightEdge ? r3(doorMeta.leafW - cupFromEdge) : cupFromEdge;
  const edgePad = Math.min(BLUM_DEFAULTS.hingeEdgeOffsetMm, doorMeta.leafH * 0.22);
  const yPositions: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    yPositions.push(r3(edgePad + t * (doorMeta.leafH - 2 * edgePad)));
  }
  return yPositions.map((cy, idx) => ({
    id: `hinge-cup-${String(leafIndex)}-${String(idx)}`,
    kind: 'hingeCup' as const,
    label: 'Euro 35mm hinge cup',
    cx,
    cy,
    w: BLUM_DEFAULTS.cupDiaMm,
    h: BLUM_DEFAULTS.cupDiaMm,
    dia: BLUM_DEFAULTS.cupDiaMm,
    blindDepthMm: Math.min(BLUM_DEFAULTS.cupDepthMm, Math.max(4, doorMeta.doorT - 3)),
  }));
}

function makeFanCutout(p: EnclosureParams, cx: number, cy: number): PanelCutout | null {
  if (p.fanSize === 'none') return null;
  const spec = FAN_SPECS[p.fanSize];
  const half = r3(p.fanHoleSpacing / 2);
  const holeD = r3(p.fanHoleDia);
  return {
    id: 'fan-cutout',
    kind: 'fan',
    label: `${p.fanSize}mm fan`,
    cx,
    cy,
    w: spec.frameMm,
    h: spec.frameMm,
    dia: r3(p.fanCutoutDia),
    circles: [
      { dx: -half, dy: -half, d: holeD },
      { dx: half, dy: -half, d: holeD },
      { dx: -half, dy: half, d: holeD },
      { dx: half, dy: half, d: holeD },
    ],
  };
}

function makeVentCutout(p: EnclosureParams, cx: number, cy: number): PanelCutout | null {
  if (p.ventKind === 'none') return null;
  const n = p.ventCount;
  const span = r3((n - 1) * p.ventPitch);
  if (p.ventKind === 'slots') {
    const rects = Array.from({ length: n }, (_, i) => ({
      dx: r3(-span / 2 + i * p.ventPitch),
      dy: 0,
      w: r3(p.ventSlotW),
      h: r3(p.ventSlotH),
    }));
    return {
      id: 'vent-slots',
      kind: 'vent',
      label: `Vent slots (${String(n)}x)`,
      cx,
      cy,
      w: r3(span + p.ventSlotW),
      h: r3(p.ventSlotH),
      rects,
    };
  }
  const d = Math.max(4, r3(p.ventSlotW));
  const circles = Array.from({ length: n }, (_, i) => ({
    dx: r3(-span / 2 + i * p.ventPitch),
    dy: 0,
    d,
  }));
  return {
    id: 'vent-holes',
    kind: 'vent',
    label: `Vent holes (${String(n)}x)`,
    cx,
    cy,
    w: r3(span + d),
    h: d,
    circles,
  };
}

function resolveFacePanelIds(face: EnclosureFace): readonly string[] {
  if (face === 'door') return ['door-left', 'door-right', 'door-single'];
  if (face === 'back') return ['back'];
  if (face === 'left') return ['side-left'];
  if (face === 'right') return ['side-right'];
  if (face === 'top') return ['top'];
  return ['door-single', 'door-left'];
}

function addWindowCutoutsToPanel(
  p: EnclosureParams,
  panel: PanelSpec,
  cutouts: PanelCutout[],
): void {
  const cx = r3(panel.widthMm / 2);
  const cy = r3(panel.lengthMm / 2);
  cutouts.push({
    id: `win-open-${panel.id}`,
    kind: 'window',
    label: `${String(p.windowW)}x${String(p.windowH)} window`,
    cx,
    cy,
    w: r3(p.windowW),
    h: r3(p.windowH),
    cornerR: r3(p.windowCornerR),
  });
  if (p.windowMount === 'rabbet') {
    const rabW = r3(p.windowW + 2 * p.windowBite + 2 * p.windowClearance);
    const rabH = r3(p.windowH + 2 * p.windowBite + 2 * p.windowClearance);
    const rabDepth = r3(Math.min(p.windowT + 2.4, Math.max(2, panel.thicknessMm - 6)));
    cutouts.push({
      id: `win-rabbet-${panel.id}`,
      kind: 'windowRabbet',
      label: 'Window rabbet',
      cx,
      cy,
      w: rabW,
      h: rabH,
      cornerR: r3(p.windowCornerR),
      blindDepthMm: rabDepth,
    });
  }
}

function collectPanelFaceHits(
  p: EnclosureParams,
  panelId: string,
): Array<{ kind: 'fan' | 'vent' | 'duct' | 'gland' | 'grommet' }> {
  const faceHits: Array<{ kind: 'fan' | 'vent' | 'duct' | 'gland' | 'grommet' }> = [];
  if (p.fanSize !== 'none' && resolveFacePanelIds(p.fanFace).includes(panelId)) {
    faceHits.push({ kind: 'fan' });
  }
  if (p.ventKind !== 'none' && resolveFacePanelIds(p.ventFace).includes(panelId)) {
    faceHits.push({ kind: 'vent' });
  }
  if (p.ductNominal !== 'none' && resolveFacePanelIds(p.ductFace).includes(panelId)) {
    faceHits.push({ kind: 'duct' });
  }
  if (p.glandThread !== 'none' && resolveFacePanelIds(p.glandFace).includes(panelId)) {
    faceHits.push({ kind: 'gland' });
  }
  if (p.grommetSize !== 'none' && panelId === 'back') {
    faceHits.push({ kind: 'grommet' });
  }
  return faceHits;
}

function makeTrackGrooveCutouts(
  p: EnclosureParams,
  panel: PanelSpec,
  doorMeta: DoorCalcMeta,
): PanelCutout[] {
  if (!doorMeta.isSliding || p.slidingTrackType !== 'woodDado') return [];
  if (panel.id !== 'top' && panel.id !== 'bottom') return [];
  const gw = doorMeta.slidingGrooveW;
  const depth = panel.id === 'top' ? p.slidingTopGrooveMm : p.slidingBottomGrooveMm;
  const spanW = r3(Math.max(40, panel.widthMm - 2));
  const cx = r3(panel.widthMm / 2);
  const cyFront = r3(8 + gw / 2);
  const cyRear = r3(8 + gw + p.slidingGrooveWebMm + gw / 2);
  return [
    {
      id: `${panel.id}-track-front`,
      kind: 'trackGroove',
      label: 'Front sliding groove',
      cx,
      cy: cyFront,
      w: spanW,
      h: gw,
      blindDepthMm: r3(depth),
    },
    {
      id: `${panel.id}-track-rear`,
      kind: 'trackGroove',
      label: 'Rear sliding groove',
      cx,
      cy: cyRear,
      w: spanW,
      h: gw,
      blindDepthMm: r3(depth),
    },
  ];
}

function attachPanelCutouts(
  p: EnclosureParams,
  panel: PanelSpec,
  doorMeta: DoorCalcMeta,
): PanelSpec {
  const cutouts: PanelCutout[] = [...panel.cutouts];
  if (panel.id === 'door-single' || panel.id === 'door-left') {
    cutouts.push(...makeDoorHingeCutouts(p, doorMeta, 0));
  } else if (panel.id === 'door-right') {
    cutouts.push(...makeDoorHingeCutouts(p, doorMeta, 1));
  }
  cutouts.push(...makeTrackGrooveCutouts(p, panel, doorMeta));

  const allowDoorWindow = !(doorMeta.isSliding && p.windowFace === 'door');
  if (p.windowEnabled && allowDoorWindow && resolveFacePanelIds(p.windowFace).includes(panel.id)) {
    addWindowCutoutsToPanel(p, panel, cutouts);
  }

  const faceHits = collectPanelFaceHits(p, panel.id);

  const cxMid = r3(panel.widthMm / 2);
  faceHits.forEach((hit, idx) => {
    const cySlot = r3((panel.lengthMm * (faceHits.length - idx)) / (faceHits.length + 1));
    if (hit.kind === 'fan') {
      const fan = makeFanCutout(p, cxMid, cySlot);
      if (fan) cutouts.push(fan);
    } else if (hit.kind === 'vent') {
      const vent = makeVentCutout(p, cxMid, cySlot);
      if (vent) cutouts.push(vent);
    } else if (hit.kind === 'duct' && p.ductNominal !== 'none') {
      const d = DUCT_CUTOUT_MM[p.ductNominal];
      cutouts.push({
        id: 'duct-port',
        kind: 'duct',
        label: `${p.ductNominal}mm duct`,
        cx: cxMid,
        cy: cySlot,
        w: d,
        h: d,
        dia: d,
      });
    } else if (hit.kind === 'gland' && p.glandThread !== 'none') {
      const g = GLAND_SPECS[p.glandThread];
      cutouts.push({
        id: 'cable-gland',
        kind: 'gland',
        label: `${p.glandThread} gland`,
        cx: cxMid,
        cy: cySlot,
        w: g.holeDiaMm,
        h: g.holeDiaMm,
        dia: g.holeDiaMm,
      });
    } else if (hit.kind === 'grommet' && p.grommetSize !== 'none') {
      const gd = Number(p.grommetSize);
      cutouts.push({
        id: 'cord-grommet',
        kind: 'grommet',
        label: `${p.grommetSize}mm grommet`,
        cx: cxMid,
        cy: cySlot,
        w: gd,
        h: gd,
        dia: gd,
      });
    }
  });

  if (cutouts.length === 0) return panel;
  const noteExtra = cutouts.map((c) => c.label).join(', ');
  return {
    ...panel,
    cutouts,
    joineryNotes: panel.joineryNotes
      ? `${panel.joineryNotes}; Cutouts: ${noteExtra}`
      : `Cutouts: ${noteExtra}`,
  };
}

/** Attaches door hinge cups, windows, fans, vents, ducts, glands, grommets & glazing bodies. */
export function attachAllCutoutsAndGlazing(
  p: EnclosureParams,
  panels: readonly PanelSpec[],
  doorMeta: DoorCalcMeta,
  carcassW: number,
): readonly PanelSpec[] {
  const out = panels.map((panel) => attachPanelCutouts(p, panel, doorMeta));
  const emitDoorWindowGlazing = !(doorMeta.isSliding && p.windowFace === 'door');
  if (p.windowEnabled && emitDoorWindowGlazing) {
    const glazing = buildWindowGlazingPanels(p, doorMeta.leafCount, carcassW);
    out.push(...glazing);
  }
  if (doorMeta.enabled && r2(doorMeta.leafW) <= 0) return out;
  return out;
}
