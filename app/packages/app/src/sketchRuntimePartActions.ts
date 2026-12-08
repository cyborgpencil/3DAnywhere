import { type AppActionId } from '@3da/core';

export type PartToolActionDeps = {
  readonly hasActiveSketch: boolean;
  readonly extrudeOpen: boolean;
  readonly revolveOpen?: boolean | undefined;
  readonly booleanOpen?: boolean | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly splitOpen?: boolean | undefined;
  readonly patternOpen?: boolean | undefined;
  readonly filletOpen?: boolean | undefined;
  readonly moveOpen?: boolean | undefined;
  readonly canExtrude: boolean;
  readonly canHole?: boolean | undefined;
  readonly canFillet?: boolean | undefined;
  readonly onSketchOnFace?: (() => boolean) | undefined;
  readonly onExtrudeTap?: (() => void) | undefined;
  readonly onRevolveTap?: (() => void) | undefined;
  readonly onBooleanTap?: (() => void) | undefined;
  readonly onSplitTap?: (() => void) | undefined;
  readonly onPatternTap?: (() => void) | undefined;
  readonly onHoleTap?: (() => void) | undefined;
  readonly onFilletTap?: (() => void) | undefined;
  readonly onChamferTap?: (() => void) | undefined;
  readonly onMoveTap?: (() => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly dismissBlockedMoveFix?: (() => void) | undefined;
};

export function handlePartToolAction(deps: PartToolActionDeps, action: AppActionId): boolean {
  if (action === 'sketch.newOnFace') {
    return !deps.hasActiveSketch &&
      !deps.extrudeOpen &&
      !deps.revolveOpen &&
      !deps.booleanOpen &&
      !deps.holeOpen &&
      !deps.splitOpen &&
      !deps.patternOpen &&
      !deps.filletOpen &&
      !deps.moveOpen
      ? (deps.onSketchOnFace?.() ?? false)
      : false;
  }
  if (action === 'tool.extrude') {
    if (!deps.canExtrude || !deps.onExtrudeTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onExtrudeTap();
    return true;
  }
  if (action === 'tool.revolve') {
    if (!deps.onRevolveTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onRevolveTap();
    return true;
  }
  if (action === 'tool.boolean') {
    if (deps.hasActiveSketch || !deps.onBooleanTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onBooleanTap();
    return true;
  }
  if (action === 'tool.split') {
    if (deps.hasActiveSketch || !deps.onSplitTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onSplitTap();
    return true;
  }
  if (action === 'tool.pattern') {
    if (deps.hasActiveSketch || !deps.onPatternTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onPatternTap();
    return true;
  }
  if (action === 'tool.hole') {
    if (!deps.canHole || !deps.onHoleTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onHoleTap();
    return true;
  }
  if (action === 'tool.fillet' || action === 'tool.chamfer') {
    if (deps.hasActiveSketch || !deps.canFillet) return false;
    const handler = action === 'tool.chamfer' ? deps.onChamferTap : deps.onFilletTap;
    if (!handler) return false;
    deps.dismissBlockedMoveFix?.();
    handler();
    return true;
  }
  if (action === 'tool.move') {
    if (!deps.onMoveTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onMoveTap();
    return true;
  }
  if (action === 'tool.addPlane' && deps.onOpenAddPlane) {
    deps.onOpenAddPlane();
    return true;
  }
  if (action === 'tool.addAxis' && deps.onOpenAddAxis) {
    deps.onOpenAddAxis();
    return true;
  }
  if (action === 'tool.addPoint' && deps.onOpenAddPoint) {
    deps.onOpenAddPoint();
    return true;
  }
  return false;
}
