import type { ReactElement } from 'react';
import type { BridgeOperation } from '@3da/core';
import type { ScanSolidsChromeProps } from '../scanSolidTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

function BridgeProfileInputs(p: ScanSolidsChromeProps): ReactElement {
  if (p.bridgeProfileKind === 'rect') {
    return (
      <>
        <div className="scan-panel__row">
          <span>Width (mm)</span>
          <ScanDraftNumberInput
            value={p.bridgeWidthMm}
            min={0.5}
            max={200}
            ariaLabel="Bridge width mm"
            testId="scan-solids-bridge-width"
            onCommit={p.onChangeBridgeWidth}
          />
        </div>
        <div className="scan-panel__row">
          <span>Thick (mm)</span>
          <ScanDraftNumberInput
            value={p.bridgeThicknessMm}
            min={0.5}
            max={200}
            ariaLabel="Bridge thickness mm"
            testId="scan-solids-bridge-thick"
            onCommit={p.onChangeBridgeThickness}
          />
        </div>
      </>
    );
  }
  if (p.bridgeProfileKind === 'round') {
    return (
      <div className="scan-panel__row">
        <span>Dia (mm)</span>
        <ScanDraftNumberInput
          value={p.bridgeDiameterMm}
          min={0.5}
          max={200}
          ariaLabel="Bridge diameter mm"
          testId="scan-solids-bridge-dia"
          onCommit={p.onChangeBridgeDiameter}
        />
      </div>
    );
  }
  return (
    <label className="scan-panel__row">
      <span>Profile</span>
      <select
        className="scan-panel__select"
        aria-label="Custom bridge sketch"
        data-testid="scan-solids-bridge-sketch"
        value={p.bridgeCustomSketchId ?? ''}
        onChange={(e) => {
          p.onChangeBridgeCustomSketch(e.target.value || null);
        }}
      >
        {p.closedSketches.map((sk) => (
          <option key={sk.id} value={sk.id}>
            {sk.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function BridgeFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__badge">
        Exact picked points only (incl. offset planes &amp; 3D sketches); zero auto-pick.
      </div>
      <label className="scan-panel__row">
        <span>Start (P1)</span>
        <select
          className="scan-panel__select"
          aria-label="Bridge start point"
          data-testid="scan-solids-bridge-p1"
          value={p.bridgeStartKey ?? ''}
          onChange={(e) => {
            p.onChangeBridgeStart(e.target.value || null);
          }}
        >
          {p.bridgePoints.length === 0 ? <option value="">No sketch points</option> : null}
          {p.bridgePoints.map((pt) => (
            <option key={pt.key} value={pt.key}>
              {pt.label}
            </option>
          ))}
        </select>
      </label>
      <label className="scan-panel__row">
        <span>End (P2)</span>
        <select
          className="scan-panel__select"
          aria-label="Bridge end point"
          data-testid="scan-solids-bridge-p2"
          value={p.bridgeEndKey ?? ''}
          onChange={(e) => {
            p.onChangeBridgeEnd(e.target.value || null);
          }}
        >
          {p.bridgePoints.length === 0 ? <option value="">No sketch points</option> : null}
          {p.bridgePoints.map((pt) => (
            <option key={pt.key} value={pt.key}>
              {pt.label}
            </option>
          ))}
        </select>
      </label>
      <div className="scan-panel__seg" role="group" aria-label="Bridge profile">
        {(['rect', 'round', 'sketch'] as const).map((k) => (
          <button
            key={k}
            type="button"
            className={`scan-panel__segbtn${p.bridgeProfileKind === k ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-solids-bridge-profile-${k}`}
            onClick={() => {
              p.onChangeBridgeProfileKind(k);
            }}
          >
            {k === 'rect' ? 'Rect' : k === 'round' ? 'Round' : 'Custom'}
          </button>
        ))}
      </div>
      <BridgeProfileInputs {...p} />
      <label className="scan-panel__row">
        <span>Result</span>
        <select
          className="scan-panel__select"
          aria-label="Bridge output"
          data-testid="scan-solids-bridge-op"
          value={p.bridgeOp}
          onChange={(e) => {
            p.onChangeBridgeOp(e.target.value as BridgeOperation);
          }}
        >
          <option value="new-body">New body</option>
          <option value="join">Join</option>
        </select>
      </label>
    </>
  );
}

function LoftFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__sub">Pick 2+ closed sketches in loft order:</div>
      <div className="scan-layers__list">
        {p.closedSketches.length === 0 ? (
          <div className="scan-panel__empty">No closed sketches available.</div>
        ) : (
          p.closedSketches.map((sk) => {
            const idx = p.loftSketchIds.indexOf(sk.id);
            const checked = idx >= 0;
            return (
              <label key={sk.id} className="scan-panel__check-row">
                <input
                  type="checkbox"
                  checked={checked}
                  data-testid={`scan-solids-loft-sk-${sk.id}`}
                  onChange={() => {
                    p.onToggleLoftSketch(sk.id);
                  }}
                />
                <span>
                  {checked ? `${String(idx + 1)}. ` : ''}
                  {sk.name}
                </span>
              </label>
            );
          })
        )}
      </div>
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          checked={p.loftRuled}
          data-testid="scan-solids-loft-ruled"
          onChange={(e) => {
            p.onChangeLoftRuled(e.target.checked);
          }}
        />
        <span>Ruled straight transition</span>
      </label>
    </>
  );
}

function FilletFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__badge">
        Retains previous valid solid if a radius fails. Pick edges in Parts mode for exact loops.
      </div>
      <div className="scan-panel__seg" role="group" aria-label="Edge finish mode">
        {(['fillet', 'chamfer'] as const).map((m) => (
          <button
            key={m}
            type="button"
            className={`scan-panel__segbtn${p.filletMode === m ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-solids-finish-${m}`}
            onClick={() => {
              p.onChangeFilletMode(m);
            }}
          >
            {m === 'fillet' ? 'Fillet' : 'Chamfer'}
          </button>
        ))}
      </div>
      <div className="scan-panel__row">
        <span>Radius (mm)</span>
        <ScanDraftNumberInput
          value={p.filletRadiusMm}
          min={0.05}
          max={100}
          ariaLabel="Fillet or chamfer radius mm"
          testId="scan-solids-fillet-radius"
          onCommit={p.onChangeFilletRadius}
        />
      </div>
    </>
  );
}

export function JoinTabFields(p: ScanSolidsChromeProps): ReactElement {
  if (p.joinKind === 'bridge') return <BridgeFields {...p} />;
  if (p.joinKind === 'loft') return <LoftFields {...p} />;
  return <FilletFields {...p} />;
}
