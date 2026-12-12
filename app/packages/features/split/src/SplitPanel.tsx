import { useRef, type ReactElement } from 'react';
import { type BasePlaneName, type DisplayUnit, type NodeId, type SplitKeep } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
  type NumberPadKey,
} from '@3da/ui';
import './split-panel.css';
import type { SplitToolKind } from './manifest';
import {
  BodyPickerRow,
  SplitAngleRow,
  SplitFacePickerRow,
  SplitOffsetRow,
  SplitQuickActionsRow,
  SplitResultBox,
  SplitSketchPickerRow,
  SplitToolBodyRow,
  SplitToolSegRow,
  type SplitBodyOption,
  type SplitNumericFieldKey,
  type SplitVolumesSummary,
} from './SplitPanelRows';

export type { SplitBodyOption, SplitVolumesSummary };

export type SplitPanelProps = {
  readonly bodies: readonly SplitBodyOption[];
  readonly sketches?: readonly SplitBodyOption[] | undefined;
  readonly bodyId: NodeId;
  readonly toolKind: SplitToolKind;
  readonly plane: BasePlaneName;
  readonly faceLabel: string | null;
  readonly sketchId?: NodeId | null | undefined;
  readonly toolBodyId: NodeId | null;
  readonly offsetMm: number;
  readonly tiltUDeg?: number | undefined;
  readonly tiltVDeg?: number | undefined;
  readonly canCenter?: boolean | undefined;
  readonly hasNonZeroTransform?: boolean | undefined;
  readonly keep: SplitKeep;
  readonly volumes: SplitVolumesSummary;
  readonly errorMessage: string | null;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  /** Re-editing an existing Split: Body to split and Keep are both unlocked. */
  readonly editing?: boolean | undefined;
  readonly editingName?: string | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onSelectBody: (bodyId: NodeId) => void;
  readonly onToolKind: (toolKind: SplitToolKind) => void;
  readonly onPlane: (plane: BasePlaneName) => void;
  readonly onClearFace: () => void;
  readonly onSelectSketch?: ((sketchId: NodeId) => void) | undefined;
  readonly onSelectToolBody: (bodyId: NodeId) => void;
  readonly onKeep: (keep: SplitKeep) => void;
  readonly onCenter?: (() => void) | undefined;
  readonly onFlip?: (() => void) | undefined;
  readonly onReset?: (() => void) | undefined;
  readonly onOpenField: (key: SplitNumericFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function keepOptionsFor(toolKind: SplitToolKind): readonly DialogSegmentedOption[] {
  return toolKind === 'body' || toolKind === 'sketch' ? KEEP_OPTIONS_BODY : KEEP_OPTIONS_PLANE;
}

const PLANE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'XY', label: 'X (XY)', testId: 'split-plane-xy' },
  { value: 'XZ', label: 'Y (XZ)', testId: 'split-plane-xz' },
  { value: 'YZ', label: 'Z (YZ)', testId: 'split-plane-yz' },
];

const KEEP_OPTIONS_PLANE: readonly DialogSegmentedOption[] = [
  { value: 'both', label: 'Both', testId: 'split-keep-both' },
  { value: 'a', label: 'A', testId: 'split-keep-a' },
  { value: 'b', label: 'B', testId: 'split-keep-b' },
];

const KEEP_OPTIONS_BODY: readonly DialogSegmentedOption[] = [
  { value: 'both', label: 'Both', testId: 'split-keep-both' },
  { value: 'a', label: 'Outside', testId: 'split-keep-a' },
  { value: 'b', label: 'Inside', testId: 'split-keep-b' },
];

function SplitTiltFields({
  props,
  dialogRef,
  applyDisabled,
}: {
  readonly props: SplitPanelProps;
  readonly dialogRef: { readonly current: HTMLElement | null };
  readonly applyDisabled: boolean;
}): ReactElement {
  return (
    <>
      <SplitAngleRow
        fieldKey="split-tilt-u"
        label="Tilt U"
        testId="split-tilt-u"
        inputTestId="split-tilt-u-input"
        angleDeg={props.tiltUDeg ?? 0}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        onTogglePad={props.onTogglePad}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
        onApply={props.onApply}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
      />
      <SplitAngleRow
        fieldKey="split-tilt-v"
        label="Tilt V"
        testId="split-tilt-v"
        inputTestId="split-tilt-v-input"
        angleDeg={props.tiltVDeg ?? 0}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        onTogglePad={props.onTogglePad}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
        onApply={props.onApply}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
      />
    </>
  );
}

function SplitTransformFields({
  props,
  dialogRef,
  offsetBtnRef,
  precision,
  applyDisabled,
}: {
  readonly props: SplitPanelProps;
  readonly dialogRef: { readonly current: HTMLElement | null };
  readonly offsetBtnRef: { readonly current: HTMLButtonElement | null };
  readonly precision: number;
  readonly applyDisabled: boolean;
}): ReactElement {
  return (
    <>
      <SplitOffsetRow
        offsetMm={props.offsetMm}
        displayUnit={props.displayUnit}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        onTogglePad={props.onTogglePad}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
        onApply={props.onApply}
        dialogRef={dialogRef}
        offsetBtnRef={offsetBtnRef}
        precision={precision}
        applyDisabled={applyDisabled}
      />
      {props.onCenter && props.onFlip && props.onReset ? (
        <SplitQuickActionsRow
          canCenter={Boolean(props.canCenter)}
          hasNonZeroTransform={Boolean(props.hasNonZeroTransform)}
          onCenter={props.onCenter}
          onFlip={props.onFlip}
          onReset={props.onReset}
        />
      ) : null}
      <SplitTiltFields props={props} dialogRef={dialogRef} applyDisabled={applyDisabled} />
    </>
  );
}

function SplitToolSection({
  props,
  dialogRef,
  offsetBtnRef,
  precision,
  applyDisabled,
}: {
  readonly props: SplitPanelProps;
  readonly dialogRef: { readonly current: HTMLElement | null };
  readonly offsetBtnRef: { readonly current: HTMLButtonElement | null };
  readonly precision: number;
  readonly applyDisabled: boolean;
}): ReactElement {
  return (
    <>
      <div className="split-blk">Splitting tool</div>
      <SplitToolSegRow toolKind={props.toolKind} onToolKind={props.onToolKind} />
      {props.toolKind === 'plane' ? (
        <DialogSegmentedRow
          label="Plane"
          testId="split-plane"
          options={PLANE_OPTIONS}
          selectedValue={props.plane}
          onSelect={(val) => {
            if (val === 'XY' || val === 'XZ' || val === 'YZ') props.onPlane(val);
          }}
        />
      ) : null}
      {props.toolKind === 'face' ? (
        <SplitFacePickerRow faceLabel={props.faceLabel} onClearFace={props.onClearFace} />
      ) : null}
      {props.toolKind === 'sketch' ? (
        <SplitSketchPickerRow
          sketches={props.sketches ?? []}
          sketchId={props.sketchId}
          onSelectSketch={props.onSelectSketch}
        />
      ) : null}
      {props.toolKind === 'body' ? (
        <SplitToolBodyRow
          bodies={props.bodies}
          targetBodyId={props.bodyId}
          toolBodyId={props.toolBodyId}
          onSelectToolBody={props.onSelectToolBody}
        />
      ) : null}
      {props.toolKind === 'plane' || props.toolKind === 'face' ? (
        <SplitTransformFields
          props={props}
          dialogRef={dialogRef}
          offsetBtnRef={offsetBtnRef}
          precision={precision}
          applyDisabled={applyDisabled}
        />
      ) : null}
    </>
  );
}

function resolveSplitDisabledReason(props: SplitPanelProps): string {
  if (props.errorMessage) return `OK: ${props.errorMessage}`;
  if (props.toolKind === 'face' && !props.faceLabel) return 'OK: click a planar face';
  if (props.toolKind === 'sketch' && !props.sketchId) return 'OK: pick a closed sketch';
  if (props.toolKind === 'sketch') return 'OK: sketch profile does not cross the body';
  if (props.toolKind === 'body' && !props.toolBodyId) return 'OK: pick a cutting body';
  if (props.toolKind === 'body') return 'OK: tool body does not cross the body';
  return 'OK: plane does not cross the body';
}

/** Floating Split body card matching frame `solid-06-split-body.html` (no heading). */
export function SplitPanel(props: SplitPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const offsetBtnRef = useRef<HTMLButtonElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: offsetBtnRef,
    trapFocus: isDesktopInput && !props.padVisible,
  });
  const precision = props.displayPrecision ?? 0.01;
  const applyDisabled = !props.canApply;
  const disabledReason = resolveSplitDisabledReason(props);

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Split body options"
      className="dlg-card split-panel"
      data-testid="split-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      {props.editing ? (
        <div className="split-panel__hd" data-testid="split-panel-header">
          <span>{props.editingName ?? 'Split'} · editing</span>
          <span className="split-panel__hd-meta">Body &amp; Keep unlocked</span>
        </div>
      ) : null}
      <BodyPickerRow
        bodies={props.bodies}
        bodyId={props.bodyId}
        unlockedBadge={Boolean(props.editing)}
        onSelectBody={props.onSelectBody}
      />
      <SplitToolSection
        props={props}
        dialogRef={dialogRef}
        offsetBtnRef={offsetBtnRef}
        precision={precision}
        applyDisabled={applyDisabled}
      />
      <DialogSegmentedRow
        label="Keep"
        testId="split-keep"
        options={keepOptionsFor(props.toolKind)}
        selectedValue={props.keep}
        onSelect={(val) => {
          if (val === 'both' || val === 'a' || val === 'b') props.onKeep(val);
        }}
      />
      <SplitResultBox
        toolKind={props.toolKind}
        keep={props.keep}
        volumes={props.volumes}
        displayUnit={props.displayUnit}
        errorMessage={props.errorMessage}
        editing={Boolean(props.editing)}
      />
      <DialogActionButtons
        cancelTestId="split-cancel"
        applyTestId="split-apply"
        applyDisabled={applyDisabled}
        disabledReason={disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
