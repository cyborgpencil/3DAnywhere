import { buildBasePanels } from './enclosureBasePanels';
import { attachAllCutoutsAndGlazing } from './enclosureCutouts';
import { FIT_ALLOWANCE_MM, SHEET_PRESETS } from './enclosureData';
import { buildDoorPanels } from './enclosureDoors';
import { r3, resolveCarcassDims } from './enclosureParams';
import type {
  CarcassDims,
  DoorCalcMeta,
  DrawerCalcMeta,
  EnclosureParams,
  PanelSpec,
} from './enclosureTypes';

function computeCarcassLayoutSizes(p: EnclosureParams, dims: CarcassDims) {
  const tSide = p.t;
  const tTb = p.topBottomTOverride > 0 ? p.topBottomTOverride : p.t;
  const dDado = r3(tSide * p.dadoDepthRatio);
  const rRabbet = r3(tSide * p.rabbetDepthRatio);
  const fitAllow = FIT_ALLOWANCE_MM[p.fit];

  let sideL = dims.H;
  let tbW = dims.Wi;
  let joinInsetX: number;
  let joinInsetZ = 0;

  if (p.layout === 'sidesThrough') {
    if (p.joinery === 'dado')
      tbW = r3(dims.Wi + 2 * dDado); // [V] (W - 2t + 2d)
    else if (p.joinery === 'rabbet')
      tbW = r3(dims.Wi + 2 * rRabbet); // [K] (W - 2t + 2r)
    else if (p.joinery === 'tabSlot' || p.joinery === 'box') tbW = dims.W; // [G] through tabs
    joinInsetX = r3((dims.W - tbW) / 2);
  } else {
    tbW = dims.W;
    joinInsetX = 0;
    if (p.joinery === 'dado') sideL = r3(dims.Hi + 2 * dDado);
    else if (p.joinery === 'rabbet') sideL = r3(dims.Hi + 2 * rRabbet);
    else if (p.joinery === 'tabSlot' || p.joinery === 'box') sideL = dims.H;
    else sideL = dims.Hi;
    joinInsetZ = r3((dims.H - sideL) / 2);
  }

  const sideJoinNote =
    p.joinery === 'dado'
      ? `Dado ${String(r3(dDado))}×${String(r3(tTb + fitAllow))} mm`
      : p.joinery === 'rabbet'
        ? `Rabbet ${String(r3(rRabbet))} mm`
        : p.joinery === 'tabSlot'
          ? `Tab-slot (${p.relief}, bit ${String(p.bitDia)} mm)`
          : p.joinery;
  const backNote =
    p.backType === 'none'
      ? ''
      : p.backType === 'rabbet'
        ? `; Back rabbet ${String(r3(tSide * 0.5))}×${String(p.backT)} mm`
        : `; Back ${p.backType}`;

  return { tSide, tTb, sideL, tbW, joinInsetX, joinInsetZ, sideNote: `${sideJoinNote}${backNote}` };
}

function makeTopBottomPanels(
  p: EnclosureParams,
  dims: CarcassDims,
  s: ReturnType<typeof computeCarcassLayoutSizes>,
  matName: string,
): PanelSpec[] {
  const tbBase = {
    role: 'topBottom' as const,
    qty: 1,
    lengthMm: r3(dims.D),
    widthMm: r3(s.tbW),
    thicknessMm: r3(s.tTb),
    grain: p.grain,
    material: matName,
    materialKind: 'wood' as const,
    edgeBanding: 'Front edge',
    joineryNotes: `${p.joinery} (${p.layout})`,
    cutouts: [],
  };
  return [
    {
      ...tbBase,
      id: 'bottom',
      name: 'Bottom Panel',
      placements: [
        {
          base: 'XY',
          planeOffsetMm: r3(dims.zBase),
          direction: 'positive',
          u0: s.joinInsetX,
          v0: 0,
          uSize: r3(s.tbW),
          vSize: r3(dims.D),
          thicknessMm: r3(s.tTb),
          uIsWidth: true,
        },
      ],
    },
    {
      ...tbBase,
      id: 'top',
      name: 'Top Panel',
      placements: [
        {
          base: 'XY',
          planeOffsetMm: r3(dims.zBase + dims.H - s.tTb),
          direction: 'positive',
          u0: s.joinInsetX,
          v0: 0,
          uSize: r3(s.tbW),
          vSize: r3(dims.D),
          thicknessMm: r3(s.tTb),
          uIsWidth: true,
        },
      ],
    },
  ];
}

function buildCarcassPanels(p: EnclosureParams, dims: CarcassDims): PanelSpec[] {
  const s = computeCarcassLayoutSizes(p, dims);
  const matName = SHEET_PRESETS[p.sheetPreset].label;
  const sideBase = {
    role: 'side' as const,
    qty: 1,
    lengthMm: r3(s.sideL),
    widthMm: r3(dims.D),
    thicknessMm: r3(s.tSide),
    grain: p.grain,
    material: matName,
    materialKind: 'wood' as const,
    edgeBanding: 'Front edge',
    joineryNotes: s.sideNote,
    cutouts: [],
  };
  return [
    {
      ...sideBase,
      id: 'side-left',
      name: 'Left Side',
      placements: [
        {
          base: 'YZ',
          planeOffsetMm: 0,
          direction: 'positive',
          u0: 0,
          v0: r3(dims.zBase + s.joinInsetZ),
          uSize: r3(dims.D),
          vSize: r3(s.sideL),
          thicknessMm: r3(s.tSide),
          uIsWidth: true,
        },
      ],
    },
    {
      ...sideBase,
      id: 'side-right',
      name: 'Right Side',
      placements: [
        {
          base: 'YZ',
          planeOffsetMm: r3(dims.W - s.tSide),
          direction: 'positive',
          u0: 0,
          v0: r3(dims.zBase + s.joinInsetZ),
          uSize: r3(dims.D),
          vSize: r3(s.sideL),
          thicknessMm: r3(s.tSide),
          uIsWidth: true,
        },
      ],
    },
    ...makeTopBottomPanels(p, dims, s, matName),
  ];
}

function buildBackPanel(p: EnclosureParams, dims: CarcassDims): PanelSpec[] {
  if (p.backType === 'none') return [];
  const matName = SHEET_PRESETS[p.sheetPreset].label;
  let backW: number;
  let backH: number;
  let planeOffsetY = r3(dims.D);
  let note = `Overlay, setback ${String(p.backSetback)} mm`;

  if (p.backType === 'overlay') {
    backW = r3(dims.W - 2 * p.backSetback); // [G]
    backH = r3(dims.H - 2 * p.backSetback);
  } else if (p.backType === 'rabbet') {
    const rw = r3(p.t * 0.5); // [K]
    backW = r3(dims.Wi + 2 * rw - 1.0); // [G] 0.5 mm clear per side
    backH = r3(dims.Hi + 2 * rw - 1.0);
    planeOffsetY = r3(dims.D - p.backT);
    note = `Rabbet ${String(rw)} mm, 0.5 mm clear`;
  } else {
    const grooveDepth = 8; // [V] 6-10 mm
    backW = r3(dims.Wi + 2 * grooveDepth - 1.0);
    backH = r3(dims.Hi + 2 * grooveDepth - 1.0);
    planeOffsetY = r3(dims.D - p.t * 0.5 - p.backT);
    note = `Groove ${String(grooveDepth)} mm deep`;
  }

  const x0 = r3((dims.W - backW) / 2);
  const z0 = r3(dims.zBase + (dims.H - backH) / 2);
  return [
    {
      id: 'back',
      name: 'Back Panel',
      role: 'back',
      qty: 1,
      lengthMm: backH,
      widthMm: backW,
      thicknessMm: r3(p.backT),
      grain: p.grain,
      material: matName,
      materialKind: 'wood',
      edgeBanding: 'None',
      joineryNotes: note,
      cutouts: [],
      placements: [
        {
          base: 'XZ',
          planeOffsetMm: planeOffsetY,
          direction: 'positive',
          u0: x0,
          v0: r3(-(z0 + backH)),
          uSize: backW,
          vSize: backH,
          thicknessMm: r3(p.backT),
          uIsWidth: true,
        },
      ],
    },
  ];
}

/** Pure pipeline: EnclosureParams -> CarcassDims, Panel[], DoorCalcMeta, DrawerCalcMeta. */
export function generateEnclosurePanels(p: EnclosureParams): {
  readonly carcassDims: CarcassDims;
  readonly panels: readonly PanelSpec[];
  readonly doorMeta: DoorCalcMeta;
  readonly drawerMeta: DrawerCalcMeta;
} {
  const carcassDims = resolveCarcassDims(p);
  const carcass = buildCarcassPanels(p, carcassDims);
  const back = buildBackPanel(p, carcassDims);
  const doorRes = buildDoorPanels(p, carcassDims);
  const baseRes = buildBasePanels(p, carcassDims);
  const combined = [...carcass, ...back, ...doorRes.panels, ...baseRes.panels];
  const panels = attachAllCutoutsAndGlazing(p, combined, doorRes.meta, carcassDims.W);
  return {
    carcassDims,
    panels,
    doorMeta: doorRes.meta,
    drawerMeta: baseRes.drawerMeta,
  };
}
