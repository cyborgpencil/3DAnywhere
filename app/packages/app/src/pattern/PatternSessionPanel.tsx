import type { ReactElement } from 'react';
import type { NodeId, ProjectDocument } from '@3da/core';
import {
  patternTotalSpan2Mm,
  patternTotalSpanMm,
  validatePatternDraft,
  type PatternAxisNodeOption,
  type PatternBodyOption,
  type PatternDraft,
  type PatternFeatureOption,
} from '../../../features/pattern/src/index';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { LazyPatternPanel } from './LazyPatternPanel';

export type PatternSessionPanelArgs = {
  readonly draft: PatternDraft;
  readonly panelBodies: readonly PatternBodyOption[];
  readonly panelFeatures: readonly PatternFeatureOption[];
  readonly axisOptions: readonly PatternAxisNodeOption[];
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

function buildPatternTargetCallbacks(args: PatternSessionPanelArgs) {
  const { draft, pad, panelFeatures, updateDraft } = args;
  return {
    onTargetKind: (kind: PatternDraft['targetKind']) => {
      if (kind === 'features') {
        const first = panelFeatures[0];
        const nextIds = draft.featureIds.length > 0 ? draft.featureIds : first ? [first.id] : [];
        const host = panelFeatures.find((f) => nextIds.includes(f.id))?.hostBodyId ?? draft.bodyId;
        updateDraft({ targetKind: 'features', featureIds: nextIds, bodyId: host, result: 'join' });
      } else {
        updateDraft({ targetKind: 'bodies' });
      }
    },
    onArrangement: (arrangement: PatternDraft['arrangement']) => {
      updateDraft({ arrangement });
    },
    onToggleFeature: (featureId: NodeId) => {
      const opt = panelFeatures.find((f) => f.id === featureId);
      if (!opt) return;
      const already = draft.featureIds.includes(featureId);
      const nextIds =
        draft.bodyId !== opt.hostBodyId
          ? [featureId]
          : already
            ? draft.featureIds.filter((id) => id !== featureId)
            : [...draft.featureIds, featureId];
      updateDraft({ featureIds: nextIds, bodyId: opt.hostBodyId });
    },
    onSelectBody: (bodyId: NodeId) => {
      updateDraft({ bodyId });
    },
    onOpenField: (
      key:
        | 'pattern-count'
        | 'pattern-distance'
        | 'pattern-count2'
        | 'pattern-distance2'
        | 'pattern-angle',
    ) => {
      pad.openField(key);
    },
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
    onApply: () => {
      pad.flushPad();
      args.applyPattern();
    },
    onCancel: () => {
      pad.clearPad();
      args.cancelPattern();
    },
  };
}

function buildPatternDirectionCallbacks(args: PatternSessionPanelArgs) {
  const { draft, updateDraft } = args;
  return {
    onAxis: (axis: PatternDraft['axis']) => {
      updateDraft({ axis, customDir: null });
    },
    onClearCustomDir: () => {
      updateDraft({ customDir: null });
    },
    onFlip: () => {
      updateDraft({ flip: !draft.flip });
    },
    onDistanceMode: (distanceMode: PatternDraft['distanceMode']) => {
      updateDraft({ distanceMode });
    },
    onActiveDirSlot: (activeDirSlot: 1 | 2) => {
      updateDraft({ activeDirSlot });
    },
    onAxis2: (axis2: PatternDraft['axis2']) => {
      updateDraft({ axis2, customDir2: null });
    },
    onClearCustomDir2: () => {
      updateDraft({ customDir2: null });
    },
    onFlip2: () => {
      updateDraft({ flip2: !draft.flip2 });
    },
    onDistanceMode2: (distanceMode2: PatternDraft['distanceMode2']) => {
      updateDraft({ distanceMode2 });
    },
    onCircularBaseAxis: (circularBaseAxis: PatternDraft['circularBaseAxis']) => {
      updateDraft({
        circularAxisKind: 'base',
        circularBaseAxis,
        circularAxisId: '',
        circularPointNormal: null,
      });
    },
    onCircularAxisNode: (circularAxisId: NodeId) => {
      updateDraft({ circularAxisKind: 'axis-node', circularAxisId, circularPointNormal: null });
    },
    onClearCircularPointNormal: () => {
      updateDraft({ circularAxisKind: 'base', circularPointNormal: null });
    },
    onCircularCenterMode: (circularCenterMode: PatternDraft['circularCenterMode']) => {
      updateDraft({ circularCenterMode });
    },
    onCircularFlip: () => {
      updateDraft({ circularFlip: !draft.circularFlip });
    },
    onAngleMode: (angleMode: PatternDraft['angleMode']) => {
      updateDraft({ angleMode });
    },
    onResult: (result: PatternDraft['result']) => {
      updateDraft({ result });
    },
  };
}

/** Renders the lazy PatternPanel bound to the active Pattern session and NumberPad. */
export function buildPatternPanelElement(args: PatternSessionPanelArgs): ReactElement {
  const { draft, pad } = args;
  const errorMessage = validatePatternDraft(draft) ?? args.previewError;
  return (
    <LazyPatternPanel
      targetKind={draft.targetKind}
      arrangement={draft.arrangement}
      bodies={args.panelBodies}
      bodyId={draft.bodyId}
      features={args.panelFeatures}
      featureIds={draft.featureIds}
      axisOptions={args.axisOptions}
      editing={args.editingFeatureId !== null}
      axis={draft.axis}
      flip={draft.flip}
      customDir={draft.customDir}
      count={draft.count}
      distanceMode={draft.distanceMode}
      distanceMm={draft.distanceMm}
      axis2={draft.axis2}
      flip2={draft.flip2}
      customDir2={draft.customDir2}
      count2={draft.count2}
      distanceMode2={draft.distanceMode2}
      distance2Mm={draft.distance2Mm}
      activeDirSlot={draft.activeDirSlot}
      circularAxisKind={draft.circularAxisKind}
      circularBaseAxis={draft.circularBaseAxis}
      circularAxisId={draft.circularAxisId}
      circularPointNormal={draft.circularPointNormal}
      circularCenterMode={draft.circularCenterMode}
      circularFlip={draft.circularFlip}
      angleMode={draft.angleMode}
      totalAngleDeg={draft.totalAngleDeg}
      result={draft.result}
      totalSpanMm={patternTotalSpanMm(draft)}
      totalSpan2Mm={patternTotalSpan2Mm(draft)}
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
      {...buildPatternTargetCallbacks(args)}
      {...buildPatternDirectionCallbacks(args)}
    />
  );
}
