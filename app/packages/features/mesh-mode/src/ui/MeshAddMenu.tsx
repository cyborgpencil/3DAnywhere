import './meshPanels.css';
import type { ReactElement } from 'react';

export type MeshPrimitiveKind = 'cube' | 'sphere' | 'cylinder' | 'plane';

export type MeshAddParams = {
  readonly kind: MeshPrimitiveKind;
  readonly sizeMm: number;
  readonly heightMm: number;
  readonly subdivisions: number;
  readonly segments: number;
  readonly rings: number;
};

export type MeshAddMenuProps = {
  readonly params: MeshAddParams;
  readonly onChangeParams: (next: MeshAddParams) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const PRIMITIVES: readonly { readonly kind: MeshPrimitiveKind; readonly label: string }[] = [
  { kind: 'cube', label: 'Cube' },
  { kind: 'sphere', label: 'Sphere' },
  { kind: 'cylinder', label: 'Cylinder' },
  { kind: 'plane', label: 'Plane' },
];

function clampNum(raw: string, min: number, max: number, fallback: number, int = false): number {
  const n = int ? Number.parseInt(raw, 10) : Number.parseFloat(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, int ? Math.round(n) : n));
}

function AddSecondaryParamRow(props: {
  readonly params: MeshAddParams;
  readonly onChangeParams: (next: MeshAddParams) => void;
}): ReactElement {
  const { params, onChangeParams } = props;
  if (params.kind === 'cube' || params.kind === 'plane') {
    return (
      <div className="mesh-panel__row">
        <span>Subdivisions</span>
        <input
          type="number"
          min={1}
          max={16}
          step={1}
          className="mesh-panel__input"
          data-testid="mesh-add-subdivisions"
          value={params.subdivisions}
          onChange={(e) => {
            onChangeParams({
              ...params,
              subdivisions: clampNum(e.target.value, 1, 16, params.subdivisions, true),
            });
          }}
        />
      </div>
    );
  }
  return (
    <div className="mesh-panel__row">
      <span>Segments</span>
      <input
        type="number"
        min={6}
        max={64}
        step={2}
        className="mesh-panel__input"
        data-testid="mesh-add-segments"
        value={params.segments}
        onChange={(e) => {
          onChangeParams({
            ...params,
            segments: clampNum(e.target.value, 6, 64, params.segments, true),
          });
        }}
      />
    </div>
  );
}

function AddPrimitiveParamRows(props: {
  readonly params: MeshAddParams;
  readonly onChangeParams: (next: MeshAddParams) => void;
}): ReactElement {
  const { params, onChangeParams } = props;
  return (
    <>
      <div className="mesh-panel__row">
        <span>
          {params.kind === 'sphere' || params.kind === 'cylinder' ? 'Diameter (mm)' : 'Size (mm)'}
        </span>
        <input
          type="number"
          min={1}
          max={2000}
          step={1}
          className="mesh-panel__input"
          data-testid="mesh-add-size"
          value={params.sizeMm}
          onChange={(e) => {
            onChangeParams({ ...params, sizeMm: clampNum(e.target.value, 1, 2000, params.sizeMm) });
          }}
        />
      </div>
      {params.kind === 'cylinder' ? (
        <div className="mesh-panel__row">
          <span>Height (mm)</span>
          <input
            type="number"
            min={1}
            max={2000}
            step={1}
            className="mesh-panel__input"
            data-testid="mesh-add-height"
            value={params.heightMm}
            onChange={(e) => {
              onChangeParams({
                ...params,
                heightMm: clampNum(e.target.value, 1, 2000, params.heightMm),
              });
            }}
          />
        </div>
      ) : null}
      <AddSecondaryParamRow params={params} onChangeParams={onChangeParams} />
    </>
  );
}

/** Add Primitive menu & parameter card (`mesh-mode-05`, Shift+A). */
export function MeshAddMenu(props: MeshAddMenuProps): ReactElement {
  return (
    <section
      className="mesh-panel"
      data-testid="mesh-add-panel"
      aria-label="Add Mesh Primitive"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onCancel();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          props.onApply();
        }
      }}
    >
      <div className="mesh-panel__hd">
        <h3 className="mesh-panel__title">Add Primitive</h3>
        <span className="mesh-panel__badge">Shift+A</span>
      </div>
      <div className="mesh-panel__menu">
        {PRIMITIVES.map((item) => (
          <button
            key={item.kind}
            type="button"
            className={`mesh-panel__choice${props.params.kind === item.kind ? ' mesh-panel__choice--active' : ''}`}
            data-testid={`mesh-add-${item.kind}`}
            onClick={() => {
              props.onChangeParams({ ...props.params, kind: item.kind });
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <AddPrimitiveParamRows params={props.params} onChangeParams={props.onChangeParams} />
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-add-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-add-ok"
          onClick={props.onApply}
        >
          OK
        </button>
      </div>
    </section>
  );
}
