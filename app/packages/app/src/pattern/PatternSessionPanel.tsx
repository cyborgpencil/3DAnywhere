import type { ReactElement } from 'react';
import type { NodeId, ProjectDocument } from '@3da/core';
import {
  patternTotalSpanMm,
  validatePatternDraft,
  type PatternBodyOption,
  type PatternDraft,
} from '../../../features/pattern/src/index';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { LazyPatternPanel } from './LazyPatternPanel';

export type PatternSessionPanelArgs = {
  readonly draft: PatternDraft;
  readonly panelBodies: readonly PatternBodyOption[];
  readonly editingFeatureId: NodeId | null;
  readonly previewWarning: string | null;
  readonly previewError: string | null;
  readonly doc: ProjectDocument;
  readonly canApply: boolean;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypadButton: boolean | undefined;
  readonly updateDraft: (patch: Partial<PatternDraft>) => void;
  readonly applyPattern: () => void;
  readonly cancelPattern: () => boolean;
};

/** Renders the lazy PatternPanel bound to the active Linear pattern session and NumberPad. */
export function buildPatternPanelElement(args: PatternSessionPanelArgs): ReactElement {
  const { draft, pad } = args;
  const validationError = validatePatternDraft(draft);
  const errorMessage = validationError ?? args.previewError;
  return (
    <LazyPatternPanel
      bodies={args.panelBodies}
      editing={args.editingFeatureId !== null}
      bodyId={draft.bodyId}
      axis={draft.axis}
      flip={draft.flip}
      customDir={draft.customDir}
      count={draft.count}
      distanceMode={draft.distanceMode}
      distanceMm={draft.distanceMm}
      result={draft.result}
      totalSpanMm={patternTotalSpanMm(draft)}
      warningMessage={args.previewWarning}
      errorMessage={errorMessage}
      displayUnit={args.doc.units.displayUnit}
      displayPrecision={args.doc.units.precision}
      editingFieldKey={pad.padState?.fieldKey ?? null}
      editingBuffer={pad.padState?.buffer ?? ''}
      canApply={args.canApply}
      showKeypadButton={args.showKeypadButton}
      padVisible={pad.padVisible}
      onTogglePad={pad.togglePadVisible}
      onSelectBody={(bodyId) => {
        args.updateDraft({ bodyId });
      }}
      onAxis={(axis) => {
        args.updateDraft({ axis, customDir: null });
      }}
      onClearCustomDir={() => {
        args.updateDraft({ customDir: null });
      }}
      onFlip={() => {
        args.updateDraft({ flip: !draft.flip });
      }}
      onDistanceMode={(distanceMode) => {
        args.updateDraft({ distanceMode });
      }}
      onResult={(result) => {
        args.updateDraft({ result });
      }}
      onOpenField={(key) => {
        pad.openField(key);
      }}
      onPadKey={pad.handlePadKey}
      onPadNext={pad.handlePadNext}
      onPadDone={pad.handlePadDone}
      onApply={() => {
        pad.flushPad();
        args.applyPattern();
      }}
      onCancel={() => {
        pad.clearPad();
        args.cancelPattern();
      }}
    />
  );
}
