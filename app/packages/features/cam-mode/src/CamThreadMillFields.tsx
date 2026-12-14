import type { ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { ISO_THREAD_DEPTH_FACTOR, type CamThreadKind } from './camThreadMill';

export type ThreadMillDraftValues = {
  readonly startZMm: number;
  readonly climb: boolean;
  readonly threadKind?: CamThreadKind | undefined;
  readonly threadMajorDiaMm?: number | undefined;
  readonly threadPitchMm?: number | undefined;
  readonly threadDepthMm?: number | undefined;
  readonly threadEndZMm?: number | undefined;
  readonly threadPasses?: number | undefined;
  readonly threadCenterXMm?: number | undefined;
  readonly threadCenterYMm?: number | undefined;
};

type ThreadFieldsProps = {
  readonly draft: ThreadMillDraftValues;
  readonly selectedTool: CamTool | undefined;
  readonly onChange: (patch: Partial<ThreadMillDraftValues>) => void;
};

/** Returns a blocking validation error when thread pitch or internal cutter size cannot fit the bore. */
export function resolveThreadMillBlockingError(
  draft: ThreadMillDraftValues,
  selectedTool: CamTool | undefined,
): string | null {
  const threadKind: CamThreadKind = draft.threadKind ?? 'internal';
  const majorDiaMm = draft.threadMajorDiaMm ?? 10;
  const pitchMm = draft.threadPitchMm ?? 1.5;
  const minorDiaMm = majorDiaMm - 2 * ISO_THREAD_DEPTH_FACTOR * pitchMm;
  if (minorDiaMm <= 0.4) {
    return 'Pitch is too large for the specified thread major diameter.';
  }
  if (threadKind === 'internal' && selectedTool && selectedTool.diameterMm >= minorDiaMm - 0.1) {
    return `Cutter Ø${String(selectedTool.diameterMm)} mm does not fit inside Ø${minorDiaMm.toFixed(2)} mm minor bore.`;
  }
  return null;
}

function resolveWarning(
  draft: ThreadMillDraftValues,
  selectedTool: CamTool | undefined,
): string | null {
  const blocking = resolveThreadMillBlockingError(draft, selectedTool);
  if (blocking) {
    return blocking;
  }
  if (selectedTool && selectedTool.kind !== 'thread') {
    return `Selected tool T${String(selectedTool.toolNumber)} is ${selectedTool.kind}; switch to a Thread Mill cutter.`;
  }
  return null;
}

function ThreadDiameterAndDepthGrid(props: {
  readonly majorDiaMm: number;
  readonly pitchMm: number;
  readonly depthMm: number;
  readonly startZMm: number;
  readonly onChange: (patch: Partial<ThreadMillDraftValues>) => void;
}): ReactElement {
  const { majorDiaMm, pitchMm, depthMm, startZMm, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Major Ø (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-major-dia"
          min={1}
          step={0.5}
          value={majorDiaMm}
          onChange={(e) => {
            onChange({ threadMajorDiaMm: Math.max(1, Number(e.target.value) || 1) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Pitch (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-pitch"
          min={0.2}
          step={0.25}
          value={pitchMm}
          onChange={(e) => {
            onChange({ threadPitchMm: Math.max(0.2, Number(e.target.value) || 0.2) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Depth (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-depth"
          min={0.2}
          step={0.5}
          value={depthMm}
          onChange={(e) => {
            const nextDepth = Math.max(0.2, Number(e.target.value) || 0.2);
            onChange({
              threadDepthMm: nextDepth,
              threadEndZMm: Number((startZMm - nextDepth).toFixed(4)),
            });
          }}
        />
      </label>
    </div>
  );
}

function ThreadAxialAndPassesGrid(props: {
  readonly startZMm: number;
  readonly endZMm: number;
  readonly depthMm: number;
  readonly passes: number;
  readonly onChange: (patch: Partial<ThreadMillDraftValues>) => void;
}): ReactElement {
  const { startZMm, endZMm, depthMm, passes, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Start Z (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-start-z"
          step={0.5}
          value={startZMm}
          onChange={(e) => {
            const raw = Number(e.target.value);
            const nextStart = Number.isFinite(raw) ? raw : 0;
            onChange({
              startZMm: nextStart,
              threadEndZMm: Number((nextStart - depthMm).toFixed(4)),
            });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>End Z (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-end-z"
          step={0.5}
          value={endZMm}
          onChange={(e) => {
            const raw = Number(e.target.value);
            const nextEnd = Number.isFinite(raw) ? raw : startZMm - depthMm;
            onChange({
              threadEndZMm: nextEnd,
              threadDepthMm: Number(Math.max(0.2, Math.abs(startZMm - nextEnd)).toFixed(4)),
            });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Passes</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-passes"
          min={1}
          max={10}
          step={1}
          value={passes}
          onChange={(e) => {
            onChange({
              threadPasses: Math.max(1, Math.min(10, Math.round(Number(e.target.value) || 1))),
            });
          }}
        />
      </label>
    </div>
  );
}

function ThreadKindSelector(props: {
  readonly threadKind: CamThreadKind;
  readonly onChange: ThreadFieldsProps['onChange'];
}): ReactElement {
  return (
    <div className="cam-pill-grid" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 8 }}>
      <button
        type="button"
        className={`cam-wcs-pt ${props.threadKind === 'internal' ? 'cam-wcs-pt--on' : ''}`}
        data-testid="cam-thread-kind-internal"
        onClick={() => {
          props.onChange({ threadKind: 'internal' });
        }}
      >
        Internal
      </button>
      <button
        type="button"
        className={`cam-wcs-pt ${props.threadKind === 'external' ? 'cam-wcs-pt--on' : ''}`}
        data-testid="cam-thread-kind-external"
        onClick={() => {
          props.onChange({ threadKind: 'external' });
        }}
      >
        External
      </button>
    </div>
  );
}

function ThreadCenterAndCutRow(props: {
  readonly cx: number;
  readonly cy: number;
  readonly climb: boolean;
  readonly onChange: ThreadFieldsProps['onChange'];
}): ReactElement {
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Center X (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-cx"
          step={0.5}
          value={props.cx}
          onChange={(e) => {
            const raw = Number(e.target.value);
            props.onChange({ threadCenterXMm: Number.isFinite(raw) ? raw : 0 });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Center Y (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-thread-cy"
          step={0.5}
          value={props.cy}
          onChange={(e) => {
            const raw = Number(e.target.value);
            props.onChange({ threadCenterYMm: Number.isFinite(raw) ? raw : 0 });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Cut</span>
        <button
          type="button"
          className={`cam-wcs-pt ${props.climb ? 'cam-wcs-pt--on' : ''}`}
          data-testid="cam-thread-climb"
          onClick={() => {
            props.onChange({ climb: !props.climb });
          }}
        >
          {props.climb ? 'Climb' : 'Conv.'}
        </button>
      </label>
    </div>
  );
}

/** Helical single-point thread-milling parameter grid inside `Cam25dPanel`. */
export function CamThreadMillFields(props: ThreadFieldsProps): ReactElement {
  const { draft, selectedTool, onChange } = props;
  const threadKind: CamThreadKind = draft.threadKind ?? 'internal';
  const majorDiaMm = draft.threadMajorDiaMm ?? 10;
  const pitchMm = draft.threadPitchMm ?? 1.5;
  const depthMm = draft.threadDepthMm ?? 9;
  const endZMm = draft.threadEndZMm ?? Number((draft.startZMm - depthMm).toFixed(4));
  const passes = draft.threadPasses ?? 2;
  const warning = resolveWarning(draft, selectedTool);

  return (
    <div data-testid="cam-thread-mill-fields">
      <ThreadKindSelector threadKind={threadKind} onChange={onChange} />
      <ThreadDiameterAndDepthGrid
        majorDiaMm={majorDiaMm}
        pitchMm={pitchMm}
        depthMm={depthMm}
        startZMm={draft.startZMm}
        onChange={onChange}
      />
      <ThreadAxialAndPassesGrid
        startZMm={draft.startZMm}
        endZMm={endZMm}
        depthMm={depthMm}
        passes={passes}
        onChange={onChange}
      />
      <ThreadCenterAndCutRow
        cx={draft.threadCenterXMm ?? 0}
        cy={draft.threadCenterYMm ?? 0}
        climb={draft.climb}
        onChange={onChange}
      />
      {warning ? (
        <div className="cam-laser-safety" data-testid="cam-thread-warning">
          {warning}
        </div>
      ) : null}
    </div>
  );
}
