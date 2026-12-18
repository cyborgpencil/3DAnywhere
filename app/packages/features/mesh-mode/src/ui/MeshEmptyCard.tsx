import './meshPanels.css';
import type { ReactElement } from 'react';

export type MeshConvertCandidate = {
  readonly id: string;
  readonly label: string;
};

export type MeshEmptyCardProps = {
  readonly convertCandidate: MeshConvertCandidate | null;
  readonly onAddPrimitive: () => void;
  readonly onOpenRelief?: () => void;
  readonly onConvertCandidate: () => void;
};

/** Non-modal empty hint card shown in Mesh Mode when no mesh body exists yet (`mesh-mode-01`). */
export function MeshEmptyCard(props: MeshEmptyCardProps): ReactElement {
  return (
    <section
      className="mesh-panel mesh-panel--empty"
      data-testid="mesh-empty-card"
      aria-label="Mesh Mode Empty State"
    >
      <div className="mesh-panel__hd">
        <h3 className="mesh-panel__title">No mesh body yet</h3>
        <span className="mesh-panel__badge">Mesh</span>
      </div>
      <p className="mesh-panel__desc">
        Solid bodies are dimmed and locked in Mesh Mode. Add a primitive, create a 3D relief from an
        image depth map, or convert a solid.
      </p>
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-empty-add"
          onClick={props.onAddPrimitive}
        >
          + Add primitive
        </button>
        {props.onOpenRelief ? (
          <button
            type="button"
            className="mesh-panel__btn"
            data-testid="mesh-empty-relief"
            onClick={props.onOpenRelief}
          >
            3D Relief
          </button>
        ) : null}
        {props.convertCandidate ? (
          <button
            type="button"
            className="mesh-panel__btn"
            data-testid="mesh-empty-convert"
            onClick={props.onConvertCandidate}
          >
            Convert {props.convertCandidate.label}
          </button>
        ) : null}
      </div>
    </section>
  );
}
