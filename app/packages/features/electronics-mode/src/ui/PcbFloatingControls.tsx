import type { ReactElement } from 'react';
import type { PcbBendFlip, PcbRouteAngleMode, PcbRouteLayer } from '../model/pcbRouting';
import type { PcbRoutingAssistMode } from '../model/routingAssists';

function InnerLayerButtons(props: {
  readonly layer: PcbRouteLayer;
  readonly onLayerChange: (layer: PcbRouteLayer) => void;
}): ReactElement {
  return (
    <>
      <button
        type="button"
        data-testid="pcb-layer-in1"
        aria-pressed={props.layer === 'in1'}
        className={`pcb-pill-btn${props.layer === 'in1' ? ' pcb-pill-btn--in1' : ''}`}
        onClick={() => {
          props.onLayerChange('in1');
        }}
      >
        In1
      </button>
      <button
        type="button"
        data-testid="pcb-layer-in2"
        aria-pressed={props.layer === 'in2'}
        className={`pcb-pill-btn${props.layer === 'in2' ? ' pcb-pill-btn--in2' : ''}`}
        onClick={() => {
          props.onLayerChange('in2');
        }}
      >
        In2
      </button>
    </>
  );
}

function LayerViaPill(props: {
  readonly layer: PcbRouteLayer;
  readonly layerCount: 1 | 2 | 4;
  readonly routingActive: boolean;
  readonly onLayerChange: (layer: PcbRouteLayer) => void;
  readonly onDropVia: () => void;
}): ReactElement {
  return (
    <div
      className="pcb-pill-group"
      data-testid="pcb-layer-pill"
      role="group"
      aria-label="PCB layer and via"
    >
      <button
        type="button"
        data-testid="pcb-layer-top"
        aria-pressed={props.layer === 'top'}
        className={`pcb-pill-btn${props.layer === 'top' ? ' pcb-pill-btn--top' : ''}`}
        onClick={() => {
          props.onLayerChange('top');
        }}
      >
        Top
      </button>
      {props.layerCount === 4 && (
        <InnerLayerButtons layer={props.layer} onLayerChange={props.onLayerChange} />
      )}
      <button
        type="button"
        data-testid="pcb-layer-bottom"
        aria-pressed={props.layer === 'bottom'}
        disabled={props.layerCount < 2}
        title={
          props.layerCount < 2 ? 'Switch to 2-Layer PCB first' : 'Switch active copper to Bottom'
        }
        className={`pcb-pill-btn${props.layer === 'bottom' ? ' pcb-pill-btn--bot' : ''}`}
        onClick={() => {
          props.onLayerChange('bottom');
        }}
      >
        Bottom
      </button>
      <button
        type="button"
        data-testid="pcb-drop-via"
        disabled={props.layerCount < 2}
        title={
          props.layerCount < 2 ? 'Switch to 2-Layer PCB to drop vias' : 'Drop via & flip layer'
        }
        className={`pcb-pill-btn${props.routingActive ? ' pcb-pill-btn--accent' : ''}`}
        onClick={props.onDropVia}
      >
        Via
      </button>
    </div>
  );
}

function AngleAndAssistPill(props: {
  readonly angleMode: PcbRouteAngleMode;
  readonly bendFlip: PcbBendFlip;
  readonly assistMode: PcbRoutingAssistMode;
  readonly onAngleModeChange: (mode: PcbRouteAngleMode) => void;
  readonly onToggleBendFlip: () => void;
  readonly onAssistModeChange: (mode: PcbRoutingAssistMode) => void;
  readonly onQuickRoute: () => void;
}): ReactElement {
  return (
    <div className="pcb-pill-group" role="group" aria-label="Routing assist and bend angle">
      <button
        type="button"
        data-testid="pcb-angle-45"
        aria-pressed={props.angleMode === '45'}
        className={`pcb-pill-btn${props.angleMode === '45' ? ' pcb-pill-btn--on' : ''}`}
        onClick={() => {
          props.onAngleModeChange('45');
        }}
      >
        45°
      </button>
      <button
        type="button"
        data-testid="pcb-angle-90"
        aria-pressed={props.angleMode === '90'}
        className={`pcb-pill-btn${props.angleMode === '90' ? ' pcb-pill-btn--on' : ''}`}
        onClick={() => {
          props.onAngleModeChange('90');
        }}
      >
        90°
      </button>
      <button
        type="button"
        data-testid="pcb-flip-bend"
        title={`Toggle corner bend (${props.bendFlip.toUpperCase()})`}
        className="pcb-pill-btn"
        onClick={props.onToggleBendFlip}
      >
        Bend {props.bendFlip.toUpperCase()}
      </button>
      {(['manual', 'walk-around', 'push-shove'] as const).map((m) => (
        <button
          key={m}
          type="button"
          data-testid={`pcb-assist-${m}`}
          aria-pressed={props.assistMode === m}
          className={`pcb-pill-btn${props.assistMode === m ? ' pcb-pill-btn--on' : ''}`}
          onClick={() => {
            props.onAssistModeChange(m);
          }}
        >
          {m === 'manual' ? 'Man' : m === 'walk-around' ? 'Walk' : 'Push'}
        </button>
      ))}
      <button
        type="button"
        data-testid="pcb-quick-route"
        className="pcb-pill-btn pcb-pill-btn--accent"
        onClick={props.onQuickRoute}
      >
        Quick
      </button>
    </div>
  );
}

/**
 * Floating inner-screen-friendly control bar on the 2D PCB canvas:
 * one-tap `Top | (In1 | In2) | Bottom | Via` pill, `45° | 90°`, `Walk | Push | Quick` assists, and net chip.
 */
export function PcbFloatingControls(props: {
  readonly layer: PcbRouteLayer;
  readonly layerCount: 1 | 2 | 4;
  readonly angleMode: PcbRouteAngleMode;
  readonly bendFlip: PcbBendFlip;
  readonly assistMode: PcbRoutingAssistMode;
  readonly highlightedNetName: string | null;
  readonly routingActive: boolean;
  readonly onLayerChange: (layer: PcbRouteLayer) => void;
  readonly onDropVia: () => void;
  readonly onAngleModeChange: (mode: PcbRouteAngleMode) => void;
  readonly onToggleBendFlip: () => void;
  readonly onAssistModeChange: (mode: PcbRoutingAssistMode) => void;
  readonly onQuickRoute: () => void;
  readonly onClearNet: () => void;
}): ReactElement {
  return (
    <div
      className="pcb-float-bar"
      data-testid="pcb-floating-controls"
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
      }}
    >
      <LayerViaPill
        layer={props.layer}
        layerCount={props.layerCount}
        routingActive={props.routingActive}
        onLayerChange={props.onLayerChange}
        onDropVia={props.onDropVia}
      />
      <AngleAndAssistPill
        angleMode={props.angleMode}
        bendFlip={props.bendFlip}
        assistMode={props.assistMode}
        onAngleModeChange={props.onAngleModeChange}
        onToggleBendFlip={props.onToggleBendFlip}
        onAssistModeChange={props.onAssistModeChange}
        onQuickRoute={props.onQuickRoute}
      />
      {props.highlightedNetName && (
        <button
          type="button"
          data-testid="pcb-clear-net"
          className="pcb-pill-btn pcb-pill-btn--on"
          onClick={props.onClearNet}
        >
          Net: {props.highlightedNetName} ×
        </button>
      )}
    </div>
  );
}
