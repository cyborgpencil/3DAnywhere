import type { ReactElement } from 'react';
import type { NodeId, ProjectDocument } from '@3da/core';
import type { SplitBodyOption, SplitVolumesSummary } from '../../../features/split/src/index';
import type { SplitDraft, SplitToolKind } from '../../../features/split/src/manifest';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { LazySplitPanel } from './LazySplitPanel';
import { SPLIT_MISS_MESSAGE, hasSplitTilt, splitToolIncomplete } from './splitSessionHelpers';

export type SplitSessionPanelArgs = {
  readonly draft: SplitDraft;
  readonly panelBodies: readonly SplitBodyOption[];
  readonly sketches: readonly SplitBodyOption[];
  readonly editingFeatureId: NodeId | null;
  readonly editingName?: string | undefined;
  readonly previewError: string | null;
  readonly previewVolumes: SplitVolumesSummary;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly doc: ProjectDocument;
  readonly canApply: boolean;
  readonly canCenter: boolean;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypadButton: boolean | undefined;
  readonly updateDraft: (patch: Partial<SplitDraft>) => void;
  readonly onSelectToolKind: (toolKind: SplitToolKind) => void;
  readonly onCenter: () => void;
  readonly onFlip: () => void;
  readonly onReset: () => void;
  readonly applySplit: () => void;
  readonly cancelSplit: () => boolean;
};

function resolveSplitPanelError(
  draft: SplitDraft,
  canApply: boolean,
  kernelStatus: 'idle' | 'loading' | 'ready' | 'error',
  previewError: string | null,
): string | null {
  if (splitToolIncomplete(draft)) return null;
  const missFallback =
    (draft.toolKind === 'plane' || (draft.toolKind === 'face' && hasSplitTilt(draft))) &&
    !canApply &&
    kernelStatus === 'ready'
      ? SPLIT_MISS_MESSAGE
      : null;
  const rawError = previewError ?? missFallback;
  if (
    draft.toolKind === 'face' &&
    draft.face !== null &&
    rawError?.includes('plane does not cross the body')
  ) {
    return 'Cutting face lies outside the body — drag gizmo or adjust Offset';
  }
  return rawError;
}

/** Renders the lazy SplitPanel bound to the active Split session draft and number pad. */
export function buildSplitPanelElement(args: SplitSessionPanelArgs): ReactElement {
  const { draft, pad, canApply, kernelStatus } = args;
  const errorMessage = resolveSplitPanelError(draft, canApply, kernelStatus, args.previewError);
  const hasNonZeroTransform =
    Math.abs(draft.offsetMm) >= 0.05 ||
    Math.abs(draft.tiltUDeg) >= 0.05 ||
    Math.abs(draft.tiltVDeg) >= 0.05;
  return (
    <LazySplitPanel
      bodies={args.panelBodies}
      sketches={args.sketches}
      editing={args.editingFeatureId !== null}
      editingName={args.editingName}
      bodyId={draft.bodyId}
      toolKind={draft.toolKind}
      plane={draft.plane}
      faceLabel={draft.faceLabel}
      sketchId={draft.sketchId}
      toolBodyId={draft.toolBodyId}
      offsetMm={draft.offsetMm}
      tiltUDeg={draft.tiltUDeg}
      tiltVDeg={draft.tiltVDeg}
      canCenter={args.canCenter}
      hasNonZeroTransform={hasNonZeroTransform}
      keep={draft.keep}
      volumes={args.previewVolumes}
      errorMessage={errorMessage}
      displayUnit={args.doc.units.displayUnit}
      displayPrecision={args.doc.units.precision}
      editingFieldKey={pad.padState?.fieldKey ?? null}
      editingBuffer={pad.padState?.buffer ?? ''}
      canApply={canApply}
      showKeypadButton={args.showKeypadButton}
      padVisible={pad.padVisible}
      onTogglePad={pad.togglePadVisible}
      onSelectBody={(bodyId) => {
        args.updateDraft({ bodyId, ...(draft.toolBodyId === bodyId ? { toolBodyId: null } : {}) });
      }}
      onToolKind={(toolKind) => {
        if (toolKind === 'body' || toolKind === 'sketch') pad.clearPad();
        args.onSelectToolKind(toolKind);
      }}
      onPlane={(plane) => {
        args.updateDraft({ plane });
      }}
      onClearFace={() => {
        args.updateDraft({ face: null, faceLabel: null });
      }}
      onSelectSketch={(sketchId) => {
        args.updateDraft({ sketchId });
      }}
      onSelectToolBody={(toolBodyId) => {
        args.updateDraft({ toolBodyId });
      }}
      onKeep={(keep) => {
        args.updateDraft({ keep });
      }}
      onCenter={args.onCenter}
      onFlip={args.onFlip}
      onReset={args.onReset}
      onOpenField={(key) => {
        pad.openField(key);
      }}
      onPadKey={pad.handlePadKey}
      onPadNext={pad.handlePadNext}
      onPadDone={pad.handlePadDone}
      onApply={() => {
        pad.flushPad();
        args.applySplit();
      }}
      onCancel={() => {
        pad.clearPad();
        args.cancelSplit();
      }}
    />
  );
}
