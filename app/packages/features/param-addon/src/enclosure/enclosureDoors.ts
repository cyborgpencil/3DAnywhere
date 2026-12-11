import {
  GLAZING_DATA,
  SHEET_PRESETS,
  computeGlazingThermalClearance,
  minEuroHingeReveal,
  recommendedEuroHingeCount,
} from './enclosureData';
import { r2, r3 } from './enclosureParams';
import type {
  CarcassDims,
  DoorCalcMeta,
  EnclosureParams,
  PanelCutout,
  PanelSpec,
} from './enclosureTypes';

const SLIDING_LIFT_CLEARANCE_MM = 2; // [G] Section 5.7 lift-in clearance

function emptyDoorMeta(p: EnclosureParams): DoorCalcMeta {
  return {
    enabled: false,
    doorStyle: p.doorStyle,
    hingeSide: p.hingeSide,
    isSliding: false,
    leafCount: 0,
    leafW: 0,
    leafH: 0,
    doorT: 0,
    overlayMm: 0,
    hingeCountPerLeaf: 0,
    recommendedHingesPerLeaf: 0,
    leafWeightKg: 0,
    minRevealMm: 0,
    gasketClosedGapMm: 0,
    doorPerimMm: 0,
    slidingPanelW: 0,
    slidingPanelH: 0,
    slidingGrooveW: 0,
    slidingTopEngagementMm: 0,
    slidingLiftClearanceMm: SLIDING_LIFT_CLEARANCE_MM,
    slidingTotalTrackDepthMm: 0,
    slidingThermalClearMm: 0,
  };
}

function computeSlidingDoorMeta(p: EnclosureParams, dims: CarcassDims): DoorCalcMeta {
  const panelT = r3(p.slidingPanelT);
  const panelW = r3((dims.Wi + p.slidingOverlapMm) / 2); // [G] Section 5.7
  // Lift-in height formula: opening height + top groove depth - 2 mm lift clearance [G]
  const panelH = r3(dims.Hi + p.slidingTopGrooveMm - SLIDING_LIFT_CLEARANCE_MM);
  const grooveW = r3(panelT + p.slidingGrooveClearMm); // [G] t + 1..2 mm
  const topEngagement = r3(
    p.slidingTopGrooveMm - p.slidingBottomGrooveMm - SLIDING_LIFT_CLEARANCE_MM,
  );
  const totalTrackDepth = r3(2 * grooveW + p.slidingGrooveWebMm);
  const matDensity =
    p.slidingPanelMaterial === 'plywood'
      ? SHEET_PRESETS[p.sheetPreset].densityKgM3
      : GLAZING_DATA[p.slidingPanelMaterial].densityKgM3;
  const panelWeightKg = r3(Math.max(0, (panelW * panelH * panelT) / 1e9) * matDensity);
  const thermalClear =
    p.slidingPanelMaterial === 'plywood'
      ? 0
      : computeGlazingThermalClearance(Math.max(panelW, panelH), p.slidingPanelMaterial, false);

  return {
    enabled: true,
    doorStyle: p.doorStyle,
    hingeSide: p.hingeSide,
    isSliding: true,
    leafCount: 2,
    leafW: panelW,
    leafH: panelH,
    doorT: panelT,
    overlayMm: 0,
    hingeCountPerLeaf: 0,
    recommendedHingesPerLeaf: 0,
    leafWeightKg: panelWeightKg,
    minRevealMm: 0,
    gasketClosedGapMm: 0,
    doorPerimMm: r3(4 * (panelW + panelH)),
    slidingPanelW: panelW,
    slidingPanelH: panelH,
    slidingGrooveW: grooveW,
    slidingTopEngagementMm: topEngagement,
    slidingLiftClearanceMm: SLIDING_LIFT_CLEARANCE_MM,
    slidingTotalTrackDepthMm: totalTrackDepth,
    slidingThermalClearMm: thermalClear,
  };
}

function computeHingedDoorMeta(p: EnclosureParams, dims: CarcassDims): DoorCalcMeta {
  const doorT = r3(p.doorTOverride > 0 ? p.doorTOverride : p.t);
  const matInfo = SHEET_PRESETS[p.sheetPreset];
  const leafCount = p.doorStyle === 'french' ? 2 : 1;
  const effectiveStyle = p.doorStyle === 'single' ? p.doorOverlayMode : p.doorStyle;
  const isInset = effectiveStyle === 'inset' || effectiveStyle === 'liftOff';
  const overlayA = isInset
    ? 0
    : effectiveStyle === 'halfOverlay'
      ? r3(p.hingeFdHalf + p.hingeCupC - p.hingePlateH) // [V]
      : r3(p.hingeFdFull + p.hingeCupC - p.hingePlateH); // [V]
  const leafW = isInset
    ? r3((dims.Wi - 2 * p.reveal - p.centerGap * (leafCount - 1)) / leafCount)
    : r3((dims.Wi + 2 * overlayA - p.centerGap * (leafCount - 1)) / leafCount);
  const leafH = isInset ? r3(dims.Hi - 2 * p.reveal) : r3(dims.Hi + 2 * overlayA);

  const woodVolM3 = Math.max(0, (leafW * leafH * doorT) / 1e9);
  const hasDoorWindow = p.windowEnabled && p.windowFace === 'door';
  const glazeExtraKg = hasDoorWindow
    ? Math.max(
        0,
        (((p.windowW + 2 * p.windowBite) * (p.windowH + 2 * p.windowBite) * p.windowT) / 1e9) *
          GLAZING_DATA[p.windowMaterial].densityKgM3 -
          ((p.windowW * p.windowH * doorT) / 1e9) * matInfo.densityKgM3,
      )
    : 0;
  const leafWeightKg = r3(woodVolM3 * matInfo.densityKgM3 + glazeExtraKg);
  const recHinges =
    p.doorStyle === 'liftOff'
      ? 0
      : recommendedEuroHingeCount(leafH, leafW, leafWeightKg, hasDoorWindow);
  const hingeCount = p.hingeCountOverride > 0 ? p.hingeCountOverride : recHinges;

  return {
    enabled: true,
    doorStyle: p.doorStyle,
    hingeSide: p.hingeSide,
    isSliding: false,
    leafCount,
    leafW,
    leafH,
    doorT,
    overlayMm: overlayA,
    hingeCountPerLeaf: hingeCount,
    recommendedHingesPerLeaf: recHinges,
    leafWeightKg,
    minRevealMm: minEuroHingeReveal(doorT),
    gasketClosedGapMm: p.doorGasket ? r3(p.gasketFreeT * (1 - p.gasketCompression)) : 0,
    doorPerimMm: r3(leafCount * 2 * (leafW + leafH)),
    slidingPanelW: 0,
    slidingPanelH: 0,
    slidingGrooveW: 0,
    slidingTopEngagementMm: 0,
    slidingLiftClearanceMm: SLIDING_LIFT_CLEARANCE_MM,
    slidingTotalTrackDepthMm: 0,
    slidingThermalClearMm: 0,
  };
}

/** Computes metadata for hinged, lift-off, or sliding bypass doors. */
export function computeDoorMeta(p: EnclosureParams, dims: CarcassDims): DoorCalcMeta {
  if (p.doorStyle === 'none') return emptyDoorMeta(p);
  if (p.doorStyle === 'sliding') return computeSlidingDoorMeta(p, dims);
  return computeHingedDoorMeta(p, dims);
}

function makeSlidingFingerPullCutout(
  p: EnclosureParams,
  panelW: number,
  panelH: number,
  isLeftPanel: boolean,
): PanelCutout[] {
  if (p.slidingFingerPull === 'none') return [];
  const edgeOffset = Math.min(40, Math.max(24, panelW * 0.14));
  const cx = isLeftPanel ? r3(edgeOffset) : r3(panelW - edgeOffset);
  const cy = r3(panelH / 2);
  if (p.slidingFingerPull === 'throughHole') {
    return [
      {
        id: isLeftPanel ? 'pull-hole-left' : 'pull-hole-right',
        kind: 'fingerPull',
        label: '25mm finger pull hole',
        cx,
        cy,
        w: 25,
        h: 25,
        dia: 25,
      },
    ];
  }
  return [
    {
      id: isLeftPanel ? 'pull-cup-left' : 'pull-cup-right',
      kind: 'fingerPullCup',
      label: 'Routed finger pull cup',
      cx,
      cy,
      w: 22,
      h: Math.min(68, Math.max(30, r3(panelH * 0.25))),
      blindDepthMm: r3(Math.min(3.2, Math.max(1.5, p.slidingPanelT * 0.45))),
    },
  ];
}

function buildSlidingTrackPanels(
  p: EnclosureParams,
  dims: CarcassDims,
  meta: DoorCalcMeta,
  tbT: number,
): [PanelSpec, PanelSpec] {
  const trackLabel =
    p.slidingTrackType === 'woodDado'
      ? 'Wood dado groove (apply wax)'
      : p.slidingTrackType === 'plasticStrip'
        ? 'Plastic bypass track strip'
        : 'Aluminum bypass track kit';
  const grooveSpec = `2× groove ${String(r2(meta.slidingGrooveW))} mm W, web ${String(r2(p.slidingGrooveWebMm))} mm`;
  const isDado = p.slidingTrackType === 'woodDado';
  const topTrack: PanelSpec = {
    id: 'sliding-track-top',
    name: 'Top Track Rail / Channel',
    role: 'trackRail',
    qty: 1,
    lengthMm: dims.Wi,
    widthMm: meta.slidingTotalTrackDepthMm,
    thicknessMm: r3(p.slidingTopGrooveMm),
    grain: 'length',
    material: trackLabel,
    materialKind: 'hardware',
    edgeBanding: 'None',
    joineryNotes: `${trackLabel}: ${grooveSpec}, depth ${String(r2(p.slidingTopGrooveMm))} mm`,
    cutouts: [],
    placements: isDado
      ? []
      : [
          {
            base: 'XY',
            planeOffsetMm: r3(dims.zBase + dims.H - tbT - 4),
            direction: 'positive',
            u0: r3(p.t),
            v0: 8,
            uSize: dims.Wi,
            vSize: meta.slidingTotalTrackDepthMm,
            thicknessMm: 4,
            uIsWidth: true,
          },
        ],
  };
  const bottomTrack: PanelSpec = {
    id: 'sliding-track-bottom',
    name: 'Bottom Track Rail / Channel',
    role: 'trackRail',
    qty: 1,
    lengthMm: dims.Wi,
    widthMm: meta.slidingTotalTrackDepthMm,
    thicknessMm: r3(p.slidingBottomGrooveMm),
    grain: 'length',
    material: trackLabel,
    materialKind: 'hardware',
    edgeBanding: 'None',
    joineryNotes: `${trackLabel}: ${grooveSpec}, depth ${String(r2(p.slidingBottomGrooveMm))} mm`,
    cutouts: [],
    placements: isDado
      ? []
      : [
          {
            base: 'XY',
            planeOffsetMm: r3(dims.zBase + tbT),
            direction: 'positive',
            u0: r3(p.t),
            v0: 8,
            uSize: dims.Wi,
            vSize: meta.slidingTotalTrackDepthMm,
            thicknessMm: 3,
            uIsWidth: true,
          },
        ],
  };
  return [topTrack, bottomTrack];
}

function buildSlidingPanels(
  p: EnclosureParams,
  dims: CarcassDims,
  meta: DoorCalcMeta,
): PanelSpec[] {
  const tbT = p.topBottomTOverride > 0 ? p.topBottomTOverride : p.t;
  const isGlazed = p.slidingPanelMaterial !== 'plywood';
  const matLabel = isGlazed
    ? GLAZING_DATA[p.slidingPanelMaterial].label
    : SHEET_PRESETS[p.sheetPreset].label;
  const matKind = isGlazed ? p.slidingPanelMaterial : 'wood';
  const role = isGlazed ? ('glazing' as const) : ('door' as const);
  const frontY = r3(8 + (meta.slidingGrooveW - meta.doorT) / 2);
  const rearY = r3(
    8 + meta.slidingGrooveW + p.slidingGrooveWebMm + (meta.slidingGrooveW - meta.doorT) / 2,
  );
  const z0 = r3(dims.zBase + tbT - p.slidingBottomGrooveMm);
  const glazeNote = isGlazed ? `, thermal clear ${String(meta.slidingThermalClearMm)} mm` : '';
  const pullNote = p.slidingFingerPull === 'none' ? '' : `, ${p.slidingFingerPull} pull`;

  const makeLeaf = (idx: 0 | 1): PanelSpec => {
    const isLeft = idx === 0;
    const x0 = isLeft ? r3(p.t) : r3(dims.W - p.t - meta.slidingPanelW);
    const yOff = isLeft ? frontY : rearY;
    return {
      id: isLeft ? 'sliding-left' : 'sliding-right',
      name: isLeft ? 'Sliding Panel (Left / Front)' : 'Sliding Panel (Right / Rear)',
      role,
      qty: 1,
      lengthMm: meta.slidingPanelH,
      widthMm: meta.slidingPanelW,
      thicknessMm: meta.doorT,
      grain: isGlazed ? 'free' : p.grain,
      material: matLabel,
      materialKind: matKind,
      edgeBanding: isGlazed ? 'Polished edges' : 'All 4 edges',
      joineryNotes: `2-panel bypass, ${String(p.slidingOverlapMm)} mm overlap, ${String(meta.slidingTopEngagementMm)} mm top eng.${glazeNote}${pullNote}`,
      cutouts: makeSlidingFingerPullCutout(p, meta.slidingPanelW, meta.slidingPanelH, isLeft),
      placements: [
        {
          base: 'XZ',
          planeOffsetMm: yOff,
          direction: 'positive',
          u0: x0,
          v0: r3(-(z0 + meta.slidingPanelH)),
          uSize: meta.slidingPanelW,
          vSize: meta.slidingPanelH,
          thicknessMm: meta.doorT,
          uIsWidth: true,
        },
      ],
    };
  };

  const [topTrack, bottomTrack] = buildSlidingTrackPanels(p, dims, meta, tbT);
  return [makeLeaf(0), makeLeaf(1), topTrack, bottomTrack];
}

/** Builds door panels (French, Single, Overlay/Inset/Lift-off, or 2-panel Sliding Bypass). */
export function buildDoorPanels(
  p: EnclosureParams,
  dims: CarcassDims,
): { readonly panels: PanelSpec[]; readonly meta: DoorCalcMeta } {
  const meta = computeDoorMeta(p, dims);
  if (!meta.enabled) return { panels: [], meta };
  if (meta.isSliding) {
    return { panels: buildSlidingPanels(p, dims, meta), meta };
  }

  const matName = SHEET_PRESETS[p.sheetPreset].label;
  const effectiveStyle = p.doorStyle === 'single' ? p.doorOverlayMode : p.doorStyle;
  const isInset = effectiveStyle === 'inset' || effectiveStyle === 'liftOff';
  const planeOffsetY = isInset ? 0 : r3(-meta.doorT - meta.gasketClosedGapMm);
  const z0 = isInset ? r3(dims.zBase + p.t + p.reveal) : r3(dims.zBase + p.t - meta.overlayMm);
  const startX = isInset ? r3(p.t + p.reveal) : r3(p.t - meta.overlayMm);
  const sideNote =
    meta.leafCount === 1 && p.doorStyle !== 'liftOff' ? `, ${p.hingeSide} hinge` : '';
  const pullNote = p.doorHandle ? ', handle/pull' : '';

  const panels: PanelSpec[] = [];
  for (let i = 0; i < meta.leafCount; i += 1) {
    const x0 = r3(startX + i * (meta.leafW + p.centerGap));
    const id = meta.leafCount === 2 ? (i === 0 ? 'door-left' : 'door-right') : 'door-single';
    const name =
      meta.leafCount === 2 ? (i === 0 ? 'Door Leaf (Left)' : 'Door Leaf (Right)') : 'Door Leaf';
    panels.push({
      id,
      name,
      role: 'door',
      qty: 1,
      lengthMm: meta.leafH,
      widthMm: meta.leafW,
      thicknessMm: meta.doorT,
      grain: p.grain,
      material: matName,
      materialKind: 'wood',
      edgeBanding: 'All 4 edges',
      joineryNotes: `${effectiveStyle}${sideNote}, ${p.hingeType} hinge (${String(meta.hingeCountPerLeaf)}/leaf, A=${String(meta.overlayMm)} mm)${pullNote}`,
      cutouts: [],
      placements: [
        {
          base: 'XZ',
          planeOffsetMm: planeOffsetY,
          direction: 'positive',
          u0: x0,
          v0: r3(-(z0 + meta.leafH)),
          uSize: meta.leafW,
          vSize: meta.leafH,
          thicknessMm: meta.doorT,
          uIsWidth: true,
        },
      ],
    });
  }
  return { panels, meta };
}
