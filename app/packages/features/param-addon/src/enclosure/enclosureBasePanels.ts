import { SHEET_PRESETS } from './enclosureData';
import { r3 } from './enclosureParams';
import type { CarcassDims, DrawerCalcMeta, EnclosureParams, PanelSpec } from './enclosureTypes';

function buildDrawerFrontPanels(
  p: EnclosureParams,
  dims: CarcassDims,
  casterH: number,
  openingH: number,
  drawerOuterW: number,
  drawerDepth: number,
  matName: string,
): PanelSpec[] {
  if (p.drawerCount <= 0) return [];
  const t = p.t;
  const frontH = r3((openingH - (p.drawerCount - 1) * 3) / p.drawerCount);
  const frontW = r3(dims.Wi - 4);
  const out: PanelSpec[] = [];
  for (let i = 0; i < p.drawerCount; i += 1) {
    const z0 = r3(casterH + t * 2 + i * (frontH + 3));
    out.push({
      id: `drawer-front-${String(i + 1)}`,
      name: `Drawer Front ${String(i + 1)}`,
      role: 'drawerFront',
      qty: 1,
      lengthMm: frontH,
      widthMm: frontW,
      thicknessMm: t,
      grain: p.grain,
      material: matName,
      edgeBanding: 'All 4 edges',
      joineryNotes: `Drawer box ${String(drawerOuterW)}×${String(drawerDepth)} mm (${p.drawerSlide} slide)`,
      cutouts: [],
      placements: [
        {
          base: 'XZ',
          planeOffsetMm: r3(-t),
          direction: 'positive',
          u0: r3(t + 2),
          v0: r3(-(z0 + frontH)),
          uSize: frontW,
          vSize: frontH,
          thicknessMm: t,
          uIsWidth: true,
        },
      ],
    });
  }
  return out;
}

function makeBaseCarcassPanels(
  p: EnclosureParams,
  dims: CarcassDims,
  casterH: number,
  baseBodyH: number,
  matName: string,
): PanelSpec[] {
  const t = p.t;
  const mkSide = (id: string, name: string, planeOffsetMm: number): PanelSpec => ({
    id,
    name,
    role: 'baseSide',
    qty: 1,
    lengthMm: baseBodyH,
    widthMm: dims.D,
    thicknessMm: t,
    grain: p.grain,
    material: matName,
    edgeBanding: 'Front edge',
    joineryNotes: 'Base carcass side',
    cutouts: [],
    placements: [
      {
        base: 'YZ',
        planeOffsetMm,
        direction: 'positive',
        u0: 0,
        v0: casterH,
        uSize: dims.D,
        vSize: baseBodyH,
        thicknessMm: t,
        uIsWidth: true,
      },
    ],
  });
  return [
    mkSide('base-left', 'Base Side (Left)', 0),
    mkSide('base-right', 'Base Side (Right)', r3(dims.W - t)),
    {
      id: 'base-caster-plate',
      name: 'Base Caster Plate (2×t)',
      role: 'basePlate',
      qty: 1,
      lengthMm: dims.D,
      widthMm: dims.Wi,
      thicknessMm: r3(t * 2),
      grain: p.grain,
      material: matName,
      edgeBanding: 'Front edge',
      joineryNotes: 'Double-thickness caster mount [G]',
      cutouts: [],
      placements: [
        {
          base: 'XY',
          planeOffsetMm: casterH,
          direction: 'positive',
          u0: t,
          v0: 0,
          uSize: dims.Wi,
          vSize: dims.D,
          thicknessMm: r3(t * 2),
          uIsWidth: true,
        },
      ],
    },
  ];
}

/** Builds optional drawer/caster base panels and drawer clearance metadata. */
export function buildBasePanels(
  p: EnclosureParams,
  dims: CarcassDims,
): { readonly panels: PanelSpec[]; readonly drawerMeta: DrawerCalcMeta } {
  if (!p.baseEnabled) {
    return {
      panels: [],
      drawerMeta: {
        enabled: false,
        drawerCount: 0,
        openingW: 0,
        openingH: 0,
        drawerOuterW: 0,
        drawerMaxH: 0,
        drawerDepthMm: 0,
      },
    };
  }
  const t = p.t;
  const matName = SHEET_PRESETS[p.sheetPreset].label;
  const casterH = p.casterCount > 0 ? 75 : 0; // [K] 3 in caster mount height
  const baseBodyH = Math.max(60, r3(p.baseHeight - casterH));
  const openingW = dims.Wi;
  const openingH = r3(baseBodyH - 2 * t);
  const slideClearW = p.drawerSlide === 'side' ? 25.4 : 42.0; // [V] Section 8.2
  const drawerOuterW = r3(openingW - slideClearW);
  const drawerMaxH =
    p.drawerCount > 0
      ? r3(
          (openingH - (p.drawerCount - 1) * 3) / p.drawerCount -
            (p.drawerSlide === 'side' ? 12.7 : 21),
        )
      : 0;
  const drawerDepth = p.drawerSlide === 'side' ? p.drawerSlideLen : r3(p.drawerSlideLen - 10);

  return {
    panels: [
      ...makeBaseCarcassPanels(p, dims, casterH, baseBodyH, matName),
      ...buildDrawerFrontPanels(p, dims, casterH, openingH, drawerOuterW, drawerDepth, matName),
    ],
    drawerMeta: {
      enabled: true,
      drawerCount: p.drawerCount,
      openingW,
      openingH,
      drawerOuterW,
      drawerMaxH,
      drawerDepthMm: drawerDepth,
    },
  };
}
