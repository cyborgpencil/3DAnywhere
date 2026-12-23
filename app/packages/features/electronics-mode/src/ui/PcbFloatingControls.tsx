import type { ReactElement } from 'react';
import type { PcbBendFlip, PcbRouteAngleMode, PcbRouteLayer } from '../model/pcbRouting';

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

function AngleLockPill(props: {
  readonly angleMode: PcbRouteAngleMode;
  readonly bendFlip: PcbBendFlip;
  readonly onAngleModeChange: (mode: PcbRouteAngleMode) => void;
  readonly onToggleBendFlip: () => void;
}): ReactElement {
  return (
    <div className="pcb-pill-group" role="group" aria-label="Routing bend angle">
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
    </div>
  );
}

/**
 * Floating inner-screen-friendly control bar on the 2D PCB canvas:
 * one-tap `Top | Bottom | Via` layer/via pill, clear `45° | 90°` angle lock, bend flip, and net chip.
 */
export function PcbFloatingControls(props: {
  readonly layer: PcbRouteLayer;
  readonly layerCount: 1 | 2 | 4;
  readonly angleMode: PcbRouteAngleMode;
  readonly bendFlip: PcbBendFlip;
  readonly highlightedNetName: string | null;
  readonly routingActive: boolean;
  readonly onLayerChange: (layer: PcbRouteLayer) => void;
  readonly onDropVia: () => void;
  readonly onAngleModeChange: (mode: PcbRouteAngleMode) => void;
  readonly onToggleBendFlip: () => void;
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
      <AngleLockPill
        angleMode={props.angleMode}
        bendFlip={props.bendFlip}
        onAngleModeChange={props.onAngleModeChange}
        onToggleBendFlip={props.onToggleBendFlip}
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
