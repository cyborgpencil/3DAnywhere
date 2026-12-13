import type { DisplayUnit } from '@3da/core';
import type { MoveFieldKey, NumberPadKey } from '@3da/ui';
import type { ReactElement } from 'react';
import { LazyMovePanel } from '../panels/LazyPanels';
import type { MoveGizmoSession } from './useMoveGizmoSession';

export function MovePanelChrome(props: {
  readonly move: MoveGizmoSession;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: MoveFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { move, ...rest } = props;
  return move.open ? (
    <LazyMovePanel
      {...rest}
      mode={move.mode}
      onChangeMode={move.setMode}
      deltaMm={move.deltaMm}
      rotationDeg={move.rotationDeg}
      rotationEnabled={true}
      scale={move.scale}
      uniformScale={move.uniformScale}
      onToggleUniformScale={move.toggleUniformScale}
      nonUniformCommitBlocked={move.nonUniformCommitBlocked}
      customOrigin={move.customOrigin}
      pickOriginActive={move.pickOriginActive}
      onTogglePickOrigin={move.togglePickOrigin}
      onResetOrigin={move.resetOrigin}
      noSelection={move.noSelection}
      editingName={move.editingFeatureName ?? undefined}
      targetName={move.editingTargetName ?? (move.targetName || undefined)}
      snapMode={move.snapMode}
      activeAxis={move.activeAxis}
      onSnapMode={move.setSnapMode}
      onClose={move.cancelMove}
    />
  ) : (
    <></>
  );
}
