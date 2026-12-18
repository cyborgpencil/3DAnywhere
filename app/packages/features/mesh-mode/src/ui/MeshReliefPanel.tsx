import './meshPanels.css';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { type DepthMapBuffer, type DepthMapSettings, type ReliefMeshOptions } from '@3da/mesh';
import type { LoadedReliefImage } from '../meshReliefImageIO';
import type { ReliefWoodMaterialId } from '../meshReliefWood';
import { MeshReliefDepthSection } from './MeshReliefDepthSection';
import { MeshReliefMeshSection } from './MeshReliefMeshSection';

export type MeshReliefPanelProps = {
  readonly image: LoadedReliefImage | null;
  readonly settings: DepthMapSettings;
  readonly depth: DepthMapBuffer | null;
  readonly meshOptions: ReliefMeshOptions;
  readonly lockAspect: boolean;
  readonly livePreview: boolean;
  readonly woodMaterial: ReliefWoodMaterialId;
  readonly busy: boolean;
  readonly error: string | null;
  readonly statusMessage: string | null;
  readonly generatedTriCount: number | null;
  readonly onPickImageFile: (file: File) => void;
  readonly onChangeSettings: (patch: Partial<DepthMapSettings>) => void;
  readonly onChangeMeshOptions: (patch: Partial<ReliefMeshOptions>) => void;
  readonly onToggleLockAspect: () => void;
  readonly onToggleLivePreview: () => void;
  readonly onChangeWoodMaterial: (id: ReliefWoodMaterialId) => void;
  readonly onStatusMessage: (msg: string) => void;
  readonly onGenerateMesh: () => void;
  readonly onSendToCam: () => void;
  readonly onClose: () => void;
};

function ReliefStepTabs(props: {
  readonly step: 'depth' | 'mesh';
  readonly onChangeStep: (next: 'depth' | 'mesh') => void;
}): ReactElement {
  return (
    <div className="mesh-panel__seg mesh-relief__tabs" role="tablist" aria-label="Relief steps">
      <button
        type="button"
        role="tab"
        aria-selected={props.step === 'depth'}
        className={`mesh-panel__segbtn mesh-relief__tab${props.step === 'depth' ? ' mesh-panel__segbtn--active' : ''}`}
        data-testid="mesh-relief-tab-depth"
        onClick={() => {
          props.onChangeStep('depth');
        }}
      >
        1. Depth Map
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={props.step === 'mesh'}
        className={`mesh-panel__segbtn mesh-relief__tab${props.step === 'mesh' ? ' mesh-panel__segbtn--active' : ''}`}
        data-testid="mesh-relief-tab-mesh"
        onClick={() => {
          props.onChangeStep('mesh');
        }}
      >
        2. 3D Mesh & CAM
      </button>
    </div>
  );
}

/** Image-to-depth-map and watertight wood 3D relief builder panel for Mesh Mode. */
export function MeshReliefPanel(props: MeshReliefPanelProps): ReactElement {
  const [step, setStep] = useState<'depth' | 'mesh'>('depth');
  const rootRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    rootRef.current?.focus();
  }, []);

  return (
    <section
      ref={rootRef}
      tabIndex={-1}
      className="mesh-panel mesh-panel--relief"
      data-testid="mesh-relief-panel"
      aria-label="Mesh 3D Relief Tool"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="mesh-panel__hd">
        <h3 className="mesh-panel__title">3D Relief</h3>
        <span className="mesh-panel__badge">Depth → Mesh</span>
      </div>
      <ReliefStepTabs step={step} onChangeStep={setStep} />
      {props.error ? (
        <div className="mesh-panel__warn" role="alert" data-testid="mesh-relief-error">
          {props.error}
        </div>
      ) : null}
      {step === 'depth' ? (
        <MeshReliefDepthSection
          image={props.image}
          settings={props.settings}
          depth={props.depth}
          busy={props.busy}
          statusMessage={props.statusMessage}
          onPickImageFile={props.onPickImageFile}
          onChangeSettings={props.onChangeSettings}
          onStatusMessage={props.onStatusMessage}
          onNextStep={() => {
            setStep('mesh');
          }}
        />
      ) : (
        <MeshReliefMeshSection
          depth={props.depth}
          options={props.meshOptions}
          lockAspect={props.lockAspect}
          livePreview={props.livePreview}
          woodMaterial={props.woodMaterial}
          generatedTriCount={props.generatedTriCount}
          onChangeOptions={props.onChangeMeshOptions}
          onToggleLockAspect={props.onToggleLockAspect}
          onToggleLivePreview={props.onToggleLivePreview}
          onChangeWoodMaterial={props.onChangeWoodMaterial}
          onGenerateMesh={props.onGenerateMesh}
          onSendToCam={props.onSendToCam}
        />
      )}
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-relief-close"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </section>
  );
}
