import type { ReactElement } from 'react';
import type { PhotoCalibration } from '../../../photo-calibration/src/index';
import type { MeasureHostPorts, NamedParameter, SavedMeasureSet } from '../hostPorts';
import { withLoadedMeasureSet, type MeasureStore } from '../measureStore';
import type { MeasurePhoto, MeasureSnap, MeasureUnit } from '../measureTypes';

export type MeasureSavedSetsSectionProps = {
  readonly store: MeasureStore;
  readonly photo: MeasurePhoto | null;
  readonly calibration: PhotoCalibration | null;
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
  readonly activeSetId: string | null;
  readonly activeSetName: string;
  readonly savedSets: readonly SavedMeasureSet[];
  readonly params: readonly NamedParameter[];
  readonly ports: MeasureHostPorts;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function saveCurrentSet(props: MeasureSavedSetsSectionProps): void {
  const { store, photo, calibration, unit, snap, activeSetId, activeSetName, ports, onToast } =
    props;
  if (!photo) return;
  const state = store.getState();
  const label = activeSetName.trim() || photo.label.replace(/\.[^.]+$/, '') || 'Measurement set';
  void ports.sets
    .save({ id: activeSetId, name: label, photo, calibration, entries: state.entries, unit, snap })
    .then(
      (id) => {
        store.update((s) => ({
          ...s,
          activeSetId: id,
          activeSetName: label,
          status: `Saved set "${label}".`,
        }));
        onToast(`Saved set "${label}"`, 'success');
      },
      () => {
        onToast('Could not save measurement set.', 'warn');
      },
    );
}

function loadSavedSet(
  id: string,
  store: MeasureStore,
  ports: MeasureHostPorts,
  onToast: MeasureSavedSetsSectionProps['onToast'],
): void {
  void ports.sets.load(id).then(
    (loaded) => {
      if (!loaded) {
        onToast('Saved photo attachment is missing.', 'warn');
        return;
      }
      store.update((s) => withLoadedMeasureSet(s, loaded.photo, loaded.set));
      onToast(`Loaded "${loaded.set.name}"`, 'success');
    },
    () => {
      onToast('Could not load measurement set.', 'warn');
    },
  );
}

function ProjectParamsCard(props: {
  readonly params: readonly NamedParameter[];
  readonly ports: MeasureHostPorts;
}): ReactElement | null {
  if (props.params.length === 0) return null;
  return (
    <div className="meas-subcard" data-testid="measure-params-list">
      <h3 className="meas-step">Project Params</h3>
      <ul className="meas-results">
        {props.params.map((p) => (
          <li key={p.name} className="meas-param-row">
            <span className="meas-hint">
              {p.name} = {p.valueMm.toFixed(2)} mm
            </span>
            <button
              type="button"
              className="meas-icon"
              aria-label={`Delete parameter ${p.name}`}
              onClick={() => {
                props.ports.params.remove(p.name);
              }}
            >
              {'\u00d7'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Saved measurement sets and project parameter list inside the Results panel. */
export function MeasureSavedSetsSection(props: MeasureSavedSetsSectionProps): ReactElement {
  const { store, photo, activeSetName, savedSets, params, ports, onToast } = props;
  return (
    <>
      <div className="meas-subcard" data-testid="measure-sets-section">
        <h3 className="meas-step">Saved sets</h3>
        {photo ? (
          <div className="meas-param-row">
            <input
              type="text"
              aria-label="Measurement set name"
              className="meas-input"
              placeholder="Set name"
              data-testid="measure-set-name"
              value={activeSetName}
              onChange={(e) => {
                store.update((s) => ({ ...s, activeSetName: e.target.value }));
              }}
            />
            <button
              type="button"
              className="meas-btn"
              data-testid="measure-save-set"
              onClick={() => {
                saveCurrentSet(props);
              }}
            >
              Save set
            </button>
          </div>
        ) : null}
        {savedSets.length === 0 ? (
          <p className="meas-hint">No saved sets yet.</p>
        ) : (
          <ul className="meas-results">
            {savedSets.map((set) => (
              <li key={set.id} className="meas-param-row" data-testid="measure-saved-set-row">
                <button
                  type="button"
                  className="meas-btn"
                  data-testid="measure-load-set"
                  onClick={() => {
                    loadSavedSet(set.id, store, ports, onToast);
                  }}
                >
                  {set.name} ({set.entries.length})
                </button>
                <button
                  type="button"
                  className="meas-icon"
                  aria-label="Delete saved set"
                  data-testid="measure-delete-set"
                  onClick={() => {
                    ports.sets.remove(set.id);
                  }}
                >
                  {'\u00d7'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ProjectParamsCard params={params} ports={ports} />
    </>
  );
}
