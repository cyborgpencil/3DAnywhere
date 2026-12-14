import type { ReactElement } from 'react';
import { DialogSegmentedRow } from '@3da/ui';
import {
  pickDefaultFlowlineGuides,
  type FlowlineFaceOption,
  type FlowlineGuideOption,
} from './camFlowlineGeometry';
import type { FinishingDraft } from './CamFinishingPanel';

/** Resolves selected or default opposite boundary guide IDs for Flowline finishing. */
export function resolveFlowlineGuideIds(
  draft: Pick<FinishingDraft, 'flowlineGuideAId' | 'flowlineGuideBId'>,
  guides: readonly FlowlineGuideOption[],
): readonly [string, string] {
  const [defA, defB] = pickDefaultFlowlineGuides(guides);
  const guideAId = draft.flowlineGuideAId ?? defA?.id ?? '';
  const guideBId = draft.flowlineGuideBId ?? defB?.id ?? '';
  return [guideAId, guideBId];
}

/** True when two non-empty Flowline guide selections resolve to the exact same boundary edge. */
export function isFlowlineGuidePairInvalid(
  draft: Pick<FinishingDraft, 'flowlineGuideAId' | 'flowlineGuideBId'>,
  guides: readonly FlowlineGuideOption[],
): boolean {
  const [guideAId, guideBId] = resolveFlowlineGuideIds(draft, guides);
  return guideAId !== '' && guideAId === guideBId;
}

export type FlowlinePickTarget = 'faces' | 'guideA' | 'guideB' | null;

const DIRECTION_OPTIONS = [
  { value: 'along', label: 'Along', testId: 'cam-flowline-dir-along' },
  { value: 'across', label: 'Across', testId: 'cam-flowline-dir-across' },
] as const;

const CUT_OPTIONS = [
  { value: 'climb', label: 'Climb', testId: 'cam-flowline-cut-climb' },
  { value: 'conv', label: 'Conv', testId: 'cam-flowline-cut-conv' },
] as const;

function PickTargetRow(props: {
  readonly pickTarget: FlowlinePickTarget;
  readonly onPickTarget?: ((target: FlowlinePickTarget) => void) | undefined;
}): ReactElement {
  const toggle = (target: Exclude<FlowlinePickTarget, null>) => {
    props.onPickTarget?.(props.pickTarget === target ? null : target);
  };
  const cls = (active: boolean) => (active ? 'cam-wcs-pt cam-wcs-pt--on' : 'cam-wcs-pt');
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">Pick</span>
      <div style={{ display: 'flex', gap: 4, flex: 1 }}>
        <button
          type="button"
          className={cls(props.pickTarget === 'faces')}
          data-testid="cam-flowline-pick-faces"
          aria-pressed={props.pickTarget === 'faces'}
          onClick={() => {
            toggle('faces');
          }}
        >
          Faces
        </button>
        <button
          type="button"
          className={cls(props.pickTarget === 'guideA')}
          data-testid="cam-flowline-pick-guide-a"
          aria-pressed={props.pickTarget === 'guideA'}
          onClick={() => {
            toggle('guideA');
          }}
        >
          Guide 1
        </button>
        <button
          type="button"
          className={cls(props.pickTarget === 'guideB')}
          data-testid="cam-flowline-pick-guide-b"
          aria-pressed={props.pickTarget === 'guideB'}
          onClick={() => {
            toggle('guideB');
          }}
        >
          Guide 2
        </button>
      </div>
    </div>
  );
}

function FaceSetRow(props: {
  readonly selectedFaceIds: readonly number[];
  readonly faces: readonly FlowlineFaceOption[];
  readonly onChange: (patch: Partial<FinishingDraft>) => void;
}): ReactElement {
  const count = props.selectedFaceIds.length;
  const toggleFaceId = (raw: string) => {
    const num = Number(raw);
    if (!raw || !Number.isInteger(num)) return;
    const exists = props.selectedFaceIds.includes(num);
    const next = exists
      ? props.selectedFaceIds.filter((id) => id !== num)
      : [...props.selectedFaceIds, num];
    props.onChange({ flowlineFaceIds: next });
  };
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Face set</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
          <span className="cam-tag" data-testid="cam-flowline-face-summary">
            {count === 0 ? 'All faces' : `${String(count)} face${count === 1 ? '' : 's'}`}
          </span>
          {count > 0 ? (
            <button
              type="button"
              className="cam-wcs-pt"
              data-testid="cam-flowline-clear-faces"
              onClick={() => {
                props.onChange({ flowlineFaceIds: [] });
              }}
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>
      {props.faces.length > 0 ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Add face</span>
          <select
            className="cam-sel"
            data-testid="cam-flowline-face-select"
            value=""
            onChange={(e) => {
              toggleFaceId(e.target.value);
            }}
          >
            <option value="">Select face to toggle…</option>
            {props.faces.map((f) => {
              const picked = props.selectedFaceIds.includes(f.faceId);
              return (
                <option key={f.id} value={String(f.faceId)}>
                  {picked ? '✓ ' : ''}
                  {f.label}
                </option>
              );
            })}
          </select>
        </div>
      ) : null}
    </>
  );
}

function FlowlineGuideSelectRow(props: {
  readonly label: string;
  readonly testId: string;
  readonly emptyLabel: string;
  readonly value: string;
  readonly guides: readonly FlowlineGuideOption[];
  readonly onSelect: (id: string) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">{props.label}</span>
      <select
        className="cam-sel"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          props.onSelect(e.target.value);
        }}
      >
        {props.guides.length === 0 ? <option value="">{props.emptyLabel}</option> : null}
        {props.guides.map((g) => (
          <option key={g.id} value={g.id}>
            {g.label} ({g.lengthMm.toFixed(1)} mm)
          </option>
        ))}
      </select>
    </div>
  );
}

/** Flowline (Morph) finishing controls rendered inside `CamFinishingPanel`. */
export function CamFlowlineFields(props: {
  readonly draft: FinishingDraft;
  readonly faces: readonly FlowlineFaceOption[];
  readonly guides: readonly FlowlineGuideOption[];
  readonly pickTarget: FlowlinePickTarget;
  readonly onPickTarget?: ((target: FlowlinePickTarget) => void) | undefined;
  readonly onChange: (patch: Partial<FinishingDraft>) => void;
}): ReactElement {
  const { draft, guides } = props;
  const [guideAId, guideBId] = resolveFlowlineGuideIds(draft, guides);
  const sameGuideInvalid = isFlowlineGuidePairInvalid(draft, guides);
  const dir = draft.flowlineDirection ?? 'along';
  const climb = draft.climb ?? true;

  return (
    <>
      <PickTargetRow pickTarget={props.pickTarget} onPickTarget={props.onPickTarget} />
      <FaceSetRow
        selectedFaceIds={draft.flowlineFaceIds ?? []}
        faces={props.faces}
        onChange={props.onChange}
      />
      <FlowlineGuideSelectRow
        label="Guide 1"
        testId="cam-flowline-guide-a-select"
        emptyLabel="Auto top edge A"
        value={guideAId}
        guides={guides}
        onSelect={(id) => {
          props.onChange({ flowlineGuideAId: id });
        }}
      />
      <FlowlineGuideSelectRow
        label="Guide 2"
        testId="cam-flowline-guide-b-select"
        emptyLabel="Auto top edge B"
        value={guideBId}
        guides={guides}
        onSelect={(id) => {
          props.onChange({ flowlineGuideBId: id });
        }}
      />
      <DialogSegmentedRow
        label="Direction"
        options={DIRECTION_OPTIONS}
        selectedValue={dir}
        onSelect={(v) => {
          props.onChange({ flowlineDirection: v === 'across' ? 'across' : 'along' });
        }}
      />
      <DialogSegmentedRow
        label="Cut mode"
        options={CUT_OPTIONS}
        selectedValue={climb ? 'climb' : 'conv'}
        onSelect={(v) => {
          props.onChange({ climb: v === 'climb' });
        }}
      />
      {sameGuideInvalid ? (
        <div className="cam-warn-bar" data-testid="cam-flowline-warning">
          Guide 1 and Guide 2 must be different edges.
        </div>
      ) : null}
    </>
  );
}
