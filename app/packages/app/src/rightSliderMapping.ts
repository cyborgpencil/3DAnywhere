import { displayToMm, mmToDisplay, type DisplayUnit, type Tool } from '@3da/core';
import type { RightSliderBinding, SelectToolKind } from '@3da/ui';

function mmLengthSlider(
  unit: DisplayUnit,
  cfg: {
    readonly paramKey: string;
    readonly label: string;
    readonly ariaLabel: string;
    readonly valueMm: number;
    readonly minMm: number;
    readonly maxMm: number;
    readonly stepMm: number;
    readonly onChangeMm: (mm: number) => void;
  },
): RightSliderBinding {
  const step =
    unit === 'in' ? Math.max(0.005, Math.round((cfg.stepMm / 25.4) * 1000) / 1000) : cfg.stepMm;
  const round = (v: number): number =>
    unit === 'in' ? Math.round(v * 1000) / 1000 : Math.round(v * 100) / 100;
  return {
    paramKey: cfg.paramKey,
    label: cfg.label,
    ariaLabel: cfg.ariaLabel,
    value: round(mmToDisplay(cfg.valueMm, unit)),
    min: round(mmToDisplay(cfg.minMm, unit)),
    max: round(mmToDisplay(cfg.maxMm, unit)),
    step,
    unit,
    onChange: (v) => {
      cfg.onChangeMm(displayToMm(v, unit));
    },
  };
}

export type RightSliderContext = {
  readonly displayUnit?: DisplayUnit | undefined;
  readonly snapStrengthPx: number;
  readonly onChangeSnapStrengthPx: (px: number) => void;
  readonly selectToolKind: SelectToolKind;
  readonly paintRadiusPx: number;
  readonly onChangePaintRadiusPx: (px: number) => void;
  readonly activeTool: Tool | null;
  readonly extrudeDepthMm?: number | null | undefined;
  readonly onChangeExtrudeDepthMm?: ((mm: number) => void) | undefined;
  readonly revolveAngleDeg?: number | null | undefined;
  readonly onChangeRevolveAngleDeg?: ((deg: number) => void) | undefined;
  readonly filletMode?: 'fillet' | 'chamfer' | null | undefined;
  readonly filletSizeMm?: number | null | undefined;
  readonly onChangeFilletSizeMm?: ((mm: number) => void) | undefined;
  readonly holeDepthMm?: number | null | undefined;
  readonly onChangeHoleDepthMm?: ((mm: number) => void) | undefined;
  readonly holeDiameterMm?: number | null | undefined;
  readonly onChangeHoleDiameterMm?: ((mm: number) => void) | undefined;
  readonly holeHasReference?: boolean | undefined;
  readonly holeRefOffsetMm?: number | null | undefined;
  readonly onChangeHoleRefOffsetMm?: ((mm: number) => void) | undefined;
  readonly bridgeWidthMm?: number | null | undefined;
  readonly onChangeBridgeWidthMm?: ((mm: number) => void) | undefined;
  readonly bridgeDiameterMm?: number | null | undefined;
  readonly onChangeBridgeDiameterMm?: ((mm: number) => void) | undefined;
  readonly patternCount?: number | null | undefined;
  readonly onChangePatternCount?: ((count: number) => void) | undefined;
  readonly splitOffsetMm?: number | null | undefined;
  readonly onChangeSplitOffsetMm?: ((mm: number) => void) | undefined;
  readonly camPanel?:
    'none' | 'setup' | 'tools' | 'roughing' | 'finishing' | 'drilling' | 'simulate' | undefined;
  readonly camStepMm?: number | null | undefined;
  readonly onChangeCamStepMm?: ((mm: number) => void) | undefined;
  readonly camPeckMm?: number | null | undefined;
  readonly onChangeCamPeckMm?: ((mm: number) => void) | undefined;
  readonly camProgress01?: number | null | undefined;
  readonly onChangeCamProgress01?: ((p01: number) => void) | undefined;
};

function resolveCamRightSlider(ctx: RightSliderContext): RightSliderBinding | null {
  const unit = ctx.displayUnit ?? 'mm';
  if (ctx.camPanel === 'simulate' && ctx.onChangeCamProgress01) {
    const onScrub = ctx.onChangeCamProgress01;
    return {
      paramKey: 'cam-progress',
      label: 'PROG',
      ariaLabel: 'Simulation progress',
      value: Math.round((ctx.camProgress01 ?? 0) * 100),
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      onChange: (v) => {
        onScrub(Math.max(0, Math.min(1, v / 100)));
      },
    };
  }
  if (
    (ctx.camPanel === 'roughing' || ctx.camPanel === 'finishing') &&
    ctx.camStepMm != null &&
    ctx.onChangeCamStepMm
  ) {
    return mmLengthSlider(unit, {
      paramKey: 'cam-step',
      label: 'STEP',
      ariaLabel: 'Stepover / stepdown',
      valueMm: ctx.camStepMm,
      minMm: 0.2,
      maxMm: 20,
      stepMm: 0.2,
      onChangeMm: ctx.onChangeCamStepMm,
    });
  }
  if (ctx.camPanel === 'drilling' && ctx.camPeckMm != null && ctx.onChangeCamPeckMm) {
    return mmLengthSlider(unit, {
      paramKey: 'cam-peck',
      label: 'PECK',
      ariaLabel: 'Peck depth',
      valueMm: ctx.camPeckMm,
      minMm: 0.5,
      maxMm: 30,
      stepMm: 0.5,
      onChangeMm: ctx.onChangeCamPeckMm,
    });
  }
  return null;
}

function resolveBridgeRightSlider(ctx: RightSliderContext): RightSliderBinding | null {
  const unit = ctx.displayUnit ?? 'mm';
  if (ctx.bridgeWidthMm != null && ctx.onChangeBridgeWidthMm) {
    return mmLengthSlider(unit, {
      paramKey: 'bridge-width',
      label: 'WIDTH',
      ariaLabel: 'Bridge width',
      valueMm: ctx.bridgeWidthMm,
      minMm: 0.5,
      maxMm: 100,
      stepMm: 0.5,
      onChangeMm: ctx.onChangeBridgeWidthMm,
    });
  }
  if (ctx.bridgeDiameterMm != null && ctx.onChangeBridgeDiameterMm) {
    return mmLengthSlider(unit, {
      paramKey: 'bridge-diameter',
      label: 'DIA',
      ariaLabel: 'Bridge diameter',
      valueMm: ctx.bridgeDiameterMm,
      minMm: 0.5,
      maxMm: 100,
      stepMm: 0.5,
      onChangeMm: ctx.onChangeBridgeDiameterMm,
    });
  }
  return null;
}

function resolveHoleAndPatternRightSlider(ctx: RightSliderContext): RightSliderBinding | null {
  const unit = ctx.displayUnit ?? 'mm';
  if (ctx.holeHasReference && ctx.holeRefOffsetMm != null && ctx.onChangeHoleRefOffsetMm) {
    return mmLengthSlider(unit, {
      paramKey: 'hole-ref-offset',
      label: 'OFFS',
      ariaLabel: 'Hole reference offset',
      valueMm: ctx.holeRefOffsetMm,
      minMm: -50,
      maxMm: 100,
      stepMm: 0.5,
      onChangeMm: ctx.onChangeHoleRefOffsetMm,
    });
  }
  if (ctx.holeDiameterMm != null && ctx.onChangeHoleDiameterMm) {
    return mmLengthSlider(unit, {
      paramKey: 'hole-diameter',
      label: 'DIA',
      ariaLabel: 'Hole diameter',
      valueMm: ctx.holeDiameterMm,
      minMm: 1,
      maxMm: 50,
      stepMm: 0.5,
      onChangeMm: ctx.onChangeHoleDiameterMm,
    });
  }
  if (ctx.holeDepthMm != null && ctx.onChangeHoleDepthMm) {
    return mmLengthSlider(unit, {
      paramKey: 'hole-depth',
      label: 'DEPTH',
      ariaLabel: 'Hole depth',
      valueMm: ctx.holeDepthMm,
      minMm: 1,
      maxMm: 200,
      stepMm: 1,
      onChangeMm: ctx.onChangeHoleDepthMm,
    });
  }
  const bridge = resolveBridgeRightSlider(ctx);
  if (bridge) return bridge;
  if (ctx.patternCount != null && ctx.onChangePatternCount) {
    const onCount = ctx.onChangePatternCount;
    return {
      paramKey: 'pattern-count',
      label: 'COUNT',
      ariaLabel: 'Pattern count',
      value: ctx.patternCount,
      min: 2,
      max: 24,
      step: 1,
      onChange: (v) => {
        onCount(Math.round(v));
      },
    };
  }
  if (ctx.splitOffsetMm != null && ctx.onChangeSplitOffsetMm) {
    return mmLengthSlider(unit, {
      paramKey: 'split-offset',
      label: 'OFFS',
      ariaLabel: 'Split offset',
      valueMm: ctx.splitOffsetMm,
      minMm: -50,
      maxMm: 50,
      stepMm: 0.5,
      onChangeMm: ctx.onChangeSplitOffsetMm,
    });
  }
  return null;
}

function resolveModelRightSlider(ctx: RightSliderContext): RightSliderBinding | null {
  const unit = ctx.displayUnit ?? 'mm';
  if (ctx.extrudeDepthMm != null && ctx.onChangeExtrudeDepthMm) {
    return mmLengthSlider(unit, {
      paramKey: 'extrude-depth',
      label: 'DEPTH',
      ariaLabel: 'Extrude depth',
      valueMm: ctx.extrudeDepthMm,
      minMm: 1,
      maxMm: 200,
      stepMm: 1,
      onChangeMm: ctx.onChangeExtrudeDepthMm,
    });
  }
  if (ctx.revolveAngleDeg != null && ctx.onChangeRevolveAngleDeg) {
    return {
      paramKey: 'revolve-angle',
      label: 'ANGLE',
      ariaLabel: 'Revolve angle',
      value: ctx.revolveAngleDeg,
      min: 1,
      max: 360,
      step: 1,
      unit: '°',
      onChange: ctx.onChangeRevolveAngleDeg,
    };
  }
  if (ctx.filletMode && ctx.filletSizeMm != null && ctx.onChangeFilletSizeMm) {
    return mmLengthSlider(unit, {
      paramKey: ctx.filletMode === 'chamfer' ? 'chamfer-dist' : 'fillet-radius',
      label: ctx.filletMode === 'chamfer' ? 'DIST' : 'RAD',
      ariaLabel: ctx.filletMode === 'chamfer' ? 'Chamfer distance' : 'Fillet radius',
      valueMm: ctx.filletSizeMm,
      minMm: 0.5,
      maxMm: 50,
      stepMm: 0.5,
      onChangeMm: ctx.onChangeFilletSizeMm,
    });
  }
  return resolveHoleAndPatternRightSlider(ctx);
}

/** Maps the current mode / active tool / active dialog to a single right-rail slider binding. */
export function resolveRightSliderBinding(ctx: RightSliderContext): RightSliderBinding {
  const cam = resolveCamRightSlider(ctx);
  if (cam) return cam;
  const model = resolveModelRightSlider(ctx);
  if (model) return model;
  if (ctx.activeTool === null && ctx.selectToolKind === 'paint') {
    return {
      paramKey: 'paint-radius',
      label: 'RAD',
      ariaLabel: 'Paint select brush radius',
      value: ctx.paintRadiusPx,
      min: 8,
      max: 96,
      step: 2,
      unit: 'px',
      onChange: ctx.onChangePaintRadiusPx,
    };
  }
  return {
    paramKey: 'snap',
    label: 'SNAP',
    ariaLabel: 'Snap strength',
    value: ctx.snapStrengthPx,
    min: 4,
    max: 32,
    step: 1,
    unit: 'px',
    onChange: ctx.onChangeSnapStrengthPx,
  };
}

export type ControllerRightSliderDeps = {
  readonly displayUnit?: DisplayUnit | undefined;
  readonly snapStrengthPx: number;
  readonly setSnapStrengthPx: (px: number) => void;
  readonly selectToolKind: SelectToolKind;
  readonly paintRadiusPx: number;
  readonly setPaintRadiusPx: (px: number) => void;
  readonly activeTool: Tool | null;
  readonly extrudeOpen: boolean;
  readonly extrudeDepthMm?: number | null | undefined;
  readonly updateExtrudeDepthMm?: ((mm: number) => void) | undefined;
  readonly revolveOpen: boolean;
  readonly revolveAngleDeg?: number | null | undefined;
  readonly updateRevolveAngleDeg?: ((deg: number) => void) | undefined;
  readonly filletDraft: {
    readonly mode: 'fillet' | 'chamfer';
    readonly radiusMm: number;
    readonly distanceMm: number;
  } | null;
  readonly updateFilletSize?: ((mode: 'fillet' | 'chamfer', mm: number) => void) | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly holeDiameterMm?: number | null | undefined;
  readonly updateHoleDiameterMm?: ((mm: number) => void) | undefined;
  readonly holeHasReference?: boolean | undefined;
  readonly holeRefOffsetMm?: number | null | undefined;
  readonly updateHoleRefOffsetMm?: ((mm: number) => void) | undefined;
  readonly bridgeWidthMm?: number | null | undefined;
  readonly updateBridgeWidthMm?: ((mm: number) => void) | undefined;
  readonly bridgeDiameterMm?: number | null | undefined;
  readonly updateBridgeDiameterMm?: ((mm: number) => void) | undefined;
  readonly splitOpen?: boolean | undefined;
  readonly splitOffsetMm?: number | null | undefined;
  readonly updateSplitOffsetMm?: ((mm: number) => void) | undefined;
};

/** Adapts live controller state into a contextual RightSliderBinding. */
export function buildControllerRightSlider(deps: ControllerRightSliderDeps): RightSliderBinding {
  const fillet = deps.filletDraft;
  const updateFillet = deps.updateFilletSize;
  return resolveRightSliderBinding({
    displayUnit: deps.displayUnit,
    snapStrengthPx: deps.snapStrengthPx,
    onChangeSnapStrengthPx: deps.setSnapStrengthPx,
    selectToolKind: deps.selectToolKind,
    paintRadiusPx: deps.paintRadiusPx,
    onChangePaintRadiusPx: deps.setPaintRadiusPx,
    activeTool: deps.activeTool,
    extrudeDepthMm: deps.extrudeOpen ? (deps.extrudeDepthMm ?? null) : null,
    onChangeExtrudeDepthMm: deps.updateExtrudeDepthMm,
    revolveAngleDeg: deps.revolveOpen ? (deps.revolveAngleDeg ?? null) : null,
    onChangeRevolveAngleDeg: deps.updateRevolveAngleDeg,
    filletMode: fillet ? fillet.mode : null,
    filletSizeMm: fillet ? (fillet.mode === 'chamfer' ? fillet.distanceMm : fillet.radiusMm) : null,
    onChangeFilletSizeMm:
      fillet && updateFillet
        ? (mm) => {
            updateFillet(fillet.mode, mm);
          }
        : undefined,
    holeDiameterMm: deps.holeOpen ? (deps.holeDiameterMm ?? null) : null,
    onChangeHoleDiameterMm: deps.updateHoleDiameterMm,
    holeHasReference: Boolean(deps.holeOpen && deps.holeHasReference),
    holeRefOffsetMm: deps.holeOpen ? (deps.holeRefOffsetMm ?? null) : null,
    onChangeHoleRefOffsetMm: deps.updateHoleRefOffsetMm,
    bridgeWidthMm: deps.bridgeWidthMm ?? null,
    onChangeBridgeWidthMm: deps.updateBridgeWidthMm,
    bridgeDiameterMm: deps.bridgeDiameterMm ?? null,
    onChangeBridgeDiameterMm: deps.updateBridgeDiameterMm,
    splitOffsetMm: deps.splitOpen ? (deps.splitOffsetMm ?? null) : null,
    onChangeSplitOffsetMm: deps.updateSplitOffsetMm,
  });
}

type ControllerModelUiSliderArg = {
  readonly extrudeOpen: boolean;
  readonly draft: { readonly distanceMm: number } | null;
  readonly updateExtrudeDraft: (patch: { readonly distanceMm: number }) => void;
  readonly revolveOpen: boolean;
  readonly revolveDraft: { readonly angleDeg: number } | null;
  readonly updateRevolveDraft: (patch: { readonly angleDeg: number }) => void;
  readonly fillet: {
    readonly draft: {
      readonly mode: 'fillet' | 'chamfer';
      readonly radiusMm: number;
      readonly distanceMm: number;
    } | null;
    readonly updateDraft: (patch: {
      readonly radiusMm?: number;
      readonly distanceMm?: number;
    }) => void;
  };
  readonly holeOpen?: boolean | undefined;
  readonly hole?: {
    readonly draft: {
      readonly diameterMm: number;
      readonly reference?: unknown;
      readonly referenceOffsetMm?: number | undefined;
    } | null;
    readonly updateDraft: (patch: { readonly diameterMm?: number }) => void;
    readonly updateReferenceOffset: (offsetMm: number) => void;
  };
  readonly bridge?: {
    readonly open: boolean;
    readonly draft: {
      readonly profileKind: string;
      readonly widthMm: number;
      readonly diameterMm: number;
    } | null;
    readonly updateDraft: (patch: {
      readonly widthMm?: number;
      readonly diameterMm?: number;
    }) => void;
  };
};

function mapHoleAndBridgeSliderProps(modelUi: ControllerModelUiSliderArg) {
  return {
    holeOpen: modelUi.holeOpen,
    holeDiameterMm: modelUi.hole?.draft?.diameterMm,
    updateHoleDiameterMm: (diameterMm: number) => {
      modelUi.hole?.updateDraft({ diameterMm });
    },
    holeHasReference: Boolean(modelUi.hole?.draft?.reference),
    holeRefOffsetMm: modelUi.hole?.draft?.referenceOffsetMm ?? 10,
    updateHoleRefOffsetMm: (offsetMm: number) => {
      modelUi.hole?.updateReferenceOffset(offsetMm);
    },
    bridgeWidthMm:
      modelUi.bridge?.open && modelUi.bridge.draft?.profileKind === 'rect'
        ? modelUi.bridge.draft.widthMm
        : null,
    updateBridgeWidthMm: (widthMm: number) => {
      modelUi.bridge?.updateDraft({ widthMm });
    },
    bridgeDiameterMm:
      modelUi.bridge?.open && modelUi.bridge.draft?.profileKind === 'round'
        ? modelUi.bridge.draft.diameterMm
        : null,
    updateBridgeDiameterMm: (diameterMm: number) => {
      modelUi.bridge?.updateDraft({ diameterMm });
    },
  };
}

/** Builds `rightSlider` directly from controller workspaces to keep controller compact. */
export function resolveRightSliderForController(args: {
  readonly displayUnit?: DisplayUnit | undefined;
  readonly deviceUi: {
    readonly snapStrengthPx: number;
    readonly setSnapStrengthPx: (px: number) => void;
  };
  readonly ui: {
    readonly selectToolKind: SelectToolKind;
    readonly paintRadiusPx: number;
    readonly setPaintRadiusPx: (px: number) => void;
  };
  readonly activeTool: Tool | null;
  readonly modelUi: ControllerModelUiSliderArg;
  readonly split?:
    | {
        readonly open: boolean;
        readonly hasOffsetControl: boolean;
        readonly offsetMm: number | null;
        readonly updateOffsetMm: (mm: number) => void;
      }
    | undefined;
}): RightSliderBinding {
  const { displayUnit, deviceUi, ui, activeTool, modelUi, split } = args;
  return buildControllerRightSlider({
    displayUnit,
    snapStrengthPx: deviceUi.snapStrengthPx,
    setSnapStrengthPx: deviceUi.setSnapStrengthPx,
    selectToolKind: ui.selectToolKind,
    paintRadiusPx: ui.paintRadiusPx,
    setPaintRadiusPx: ui.setPaintRadiusPx,
    activeTool,
    extrudeOpen: modelUi.extrudeOpen,
    extrudeDepthMm: modelUi.draft?.distanceMm,
    updateExtrudeDepthMm: (distanceMm) => {
      modelUi.updateExtrudeDraft({ distanceMm });
    },
    revolveOpen: modelUi.revolveOpen,
    revolveAngleDeg: modelUi.revolveDraft?.angleDeg,
    updateRevolveAngleDeg: (angleDeg) => {
      modelUi.updateRevolveDraft({ angleDeg });
    },
    filletDraft: modelUi.fillet.draft,
    updateFilletSize: (mode, mm) => {
      modelUi.fillet.updateDraft(mode === 'chamfer' ? { distanceMm: mm } : { radiusMm: mm });
    },
    ...mapHoleAndBridgeSliderProps(modelUi),
    splitOpen: Boolean(split?.open && split.hasOffsetControl),
    splitOffsetMm: split?.offsetMm ?? null,
    updateSplitOffsetMm: split?.updateOffsetMm,
  });
}
