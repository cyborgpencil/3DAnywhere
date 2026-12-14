import { type AppActionId } from '@3da/core';

export type PartToolActionDeps = {
  readonly hasActiveSketch: boolean;
  readonly extrudeOpen: boolean;
  readonly revolveOpen?: boolean | undefined;
  readonly booleanOpen?: boolean | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly bridgeOpen?: boolean | undefined;
  readonly splitOpen?: boolean | undefined;
  readonly patternOpen?: boolean | undefined;
  readonly filletOpen?: boolean | undefined;
  readonly moveOpen?: boolean | undefined;
  readonly solidToolsOpen?: boolean | undefined;
  readonly canExtrude: boolean;
  readonly canHole?: boolean | undefined;
  readonly canBridge?: boolean | undefined;
  readonly canFillet?: boolean | undefined;
  readonly canShell?: boolean | undefined;
  readonly onSketchOnFace?: (() => boolean) | undefined;
  readonly onExtrudeTap?: (() => void) | undefined;
  readonly onRevolveTap?: (() => void) | undefined;
  readonly onBooleanTap?: (() => void) | undefined;
  readonly onSplitTap?: (() => void) | undefined;
  readonly onPatternTap?: (() => void) | undefined;
  readonly onHoleTap?: (() => void) | undefined;
  readonly onBridgeTap?: (() => void) | undefined;
  readonly onFilletTap?: (() => void) | undefined;
  readonly onChamferTap?: (() => void) | undefined;
  readonly onMoveTap?: (() => void) | undefined;
  readonly onShellTap?: (() => void) | undefined;
  readonly onDraftTap?: (() => void) | undefined;
  readonly onSweepTap?: (() => void) | undefined;
  readonly onLoftTap?: (() => void) | undefined;
  readonly onCircularPatternTap?: (() => void) | undefined;
  readonly onMirrorBodyTap?: (() => void) | undefined;
  readonly onDirectEditTap?: (() => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onParamAddonTap?: (() => void) | undefined;
  readonly onBoltTap?: (() => void) | undefined;
  readonly onNutTap?: (() => void) | undefined;
  readonly onBoltToolTap?: (() => void) | undefined;
  readonly dismissBlockedMoveFix?: (() => void) | undefined;
};

function runTap(
  canRun: boolean | undefined,
  tap: (() => void) | undefined,
  dismiss?: () => void,
): boolean {
  if (!canRun || !tap) return false;
  dismiss?.();
  tap();
  return true;
}

export function anyPartModalOpen(deps: {
  readonly extrudeOpen: boolean;
  readonly revolveOpen?: boolean | undefined;
  readonly booleanOpen?: boolean | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly bridgeOpen?: boolean | undefined;
  readonly splitOpen?: boolean | undefined;
  readonly patternOpen?: boolean | undefined;
  readonly filletOpen?: boolean | undefined;
  readonly moveOpen?: boolean | undefined;
}): boolean {
  return Boolean(
    deps.extrudeOpen ||
    deps.revolveOpen ||
    deps.booleanOpen ||
    deps.holeOpen ||
    deps.bridgeOpen ||
    deps.splitOpen ||
    deps.patternOpen ||
    deps.filletOpen ||
    deps.moveOpen,
  );
}

export function handlePartToolAction(deps: PartToolActionDeps, action: AppActionId): boolean {
  const dismiss = deps.dismissBlockedMoveFix;
  if (action === 'sketch.newOnFace') {
    const busy =
      deps.hasActiveSketch ||
      deps.extrudeOpen ||
      deps.revolveOpen ||
      deps.booleanOpen ||
      deps.holeOpen ||
      deps.bridgeOpen ||
      deps.splitOpen ||
      deps.patternOpen ||
      deps.filletOpen ||
      deps.solidToolsOpen ||
      deps.moveOpen;
    return busy ? false : (deps.onSketchOnFace?.() ?? false);
  }
  if (action === 'tool.extrude') return runTap(deps.canExtrude, deps.onExtrudeTap, dismiss);
  if (action === 'tool.revolve') return runTap(true, deps.onRevolveTap, dismiss);
  if (action === 'tool.boolean') return runTap(!deps.hasActiveSketch, deps.onBooleanTap, dismiss);
  if (action === 'tool.split') return runTap(!deps.hasActiveSketch, deps.onSplitTap, dismiss);
  if (action === 'tool.pattern') return runTap(!deps.hasActiveSketch, deps.onPatternTap, dismiss);
  if (action === 'tool.hole') return runTap(deps.canHole, deps.onHoleTap, dismiss);
  if (action === 'tool.bridge') return runTap(deps.canBridge, deps.onBridgeTap, dismiss);
  if (action === 'tool.fillet' || action === 'tool.chamfer') {
    return runTap(
      !deps.hasActiveSketch && deps.canFillet,
      action === 'tool.chamfer' ? deps.onChamferTap : deps.onFilletTap,
      dismiss,
    );
  }
  if (action === 'tool.move') return runTap(true, deps.onMoveTap, dismiss);
  if (action === 'tool.addPlane') return runTap(true, deps.onOpenAddPlane);
  if (action === 'tool.addAxis') return runTap(true, deps.onOpenAddAxis);
  if (action === 'tool.addPoint') return runTap(true, deps.onOpenAddPoint);
  if (action === 'tool.paramAddon') return runTap(true, deps.onParamAddonTap);
  if (action === 'tool.bolt' || action === 'tool.boltTool') {
    return runTap(true, deps.onBoltTap ?? deps.onBoltToolTap);
  }
  if (action === 'tool.nut') return runTap(true, deps.onNutTap);
  return handleExtraSolidPartAction(deps, action);
}

const EXTRA_SOLID_ACTION_KEYS: Readonly<
  Record<string, (d: PartToolActionDeps) => (() => void) | undefined>
> = {
  'tool.shell': (d) => d.onShellTap,
  'tool.draft': (d) => d.onDraftTap,
  'tool.sweep': (d) => d.onSweepTap,
  'tool.loft': (d) => d.onLoftTap,
  'tool.circularPattern': (d) => d.onCircularPatternTap,
  'tool.mirrorBody': (d) => d.onMirrorBodyTap,
  'tool.directEdit': (d) => d.onDirectEditTap,
};

function handleExtraSolidPartAction(deps: PartToolActionDeps, action: AppActionId): boolean {
  const getter = EXTRA_SOLID_ACTION_KEYS[action];
  if (!getter) return false;
  const handler = getter(deps);
  if (deps.hasActiveSketch || !handler) return false;
  deps.dismissBlockedMoveFix?.();
  handler();
  return true;
}
