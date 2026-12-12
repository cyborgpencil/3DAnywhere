import type { ReactElement } from 'react';
import type { DisplayUnit } from '@3da/core';
import type { EnclosureEvaluation } from './enclosureTypes';
import { formatParamLength } from '../paramUnits';

function SlidingPreviewSvg(props: {
  readonly evaluation: EnclosureEvaluation;
  readonly displayUnit: DisplayUnit;
}): ReactElement {
  const { doorMeta, params } = props.evaluation;
  const u = props.displayUnit;
  return (
    <div
      className="paddon-encl-door-preview"
      data-testid="enclosure-door-preview"
      data-door-mode="sliding"
    >
      <svg width="108" height="58" viewBox="0 0 108 58" aria-label="Sliding bypass top-down view">
        <rect x="8" y="8" width="92" height="40" fill="none" stroke="#667380" strokeWidth="1.5" />
        <line x1="10" y1="22" x2="62" y2="22" stroke="#2ec4c6" strokeWidth="3.2" />
        <line x1="46" y1="34" x2="98" y2="34" stroke="#ff8a3d" strokeWidth="3.2" />
        {params.slidingFingerPull !== 'none' ? (
          <>
            <circle cx="17" cy="22" r="2.4" fill="#d9dde1" />
            <circle cx="91" cy="34" r="2.4" fill="#d9dde1" />
          </>
        ) : null}
      </svg>
      <div className="paddon-encl-door-meta">
        <strong>2-Panel Sliding Bypass · No hinges</strong>
        <div>
          Panels: {formatParamLength(doorMeta.slidingPanelW, u)} ×{' '}
          {formatParamLength(doorMeta.slidingPanelH, u)} (
          {formatParamLength(params.slidingOverlapMm, u)} overlap)
        </div>
        <div>
          Grooves: {formatParamLength(doorMeta.slidingGrooveW, u)} W · Top{' '}
          {formatParamLength(params.slidingTopGrooveMm, u)}/Bot{' '}
          {formatParamLength(params.slidingBottomGrooveMm, u)} (
          {formatParamLength(doorMeta.slidingTopEngagementMm, u)} eng.)
        </div>
      </div>
    </div>
  );
}

function HingedPreviewSvg(props: {
  readonly evaluation: EnclosureEvaluation;
  readonly displayUnit: DisplayUnit;
}): ReactElement {
  const { doorMeta, params } = props.evaluation;
  const u = props.displayUnit;
  const isSingle = doorMeta.leafCount === 1;
  const isRight = isSingle && doorMeta.hingeSide === 'right';
  const showHinges = params.doorStyle !== 'liftOff';
  return (
    <div
      className="paddon-encl-door-preview"
      data-testid="enclosure-door-preview"
      data-door-mode={params.doorStyle}
      data-hinge-side={isSingle ? doorMeta.hingeSide : 'both'}
    >
      <svg width="108" height="62" viewBox="0 0 108 62" aria-label="Door swing arc top-down view">
        <rect x="10" y="6" width="88" height="20" fill="none" stroke="#667380" strokeWidth="1.5" />
        {isSingle ? (
          <>
            <line x1="12" y1="26" x2="96" y2="26" stroke="#2ec4c6" strokeWidth="3" />
            {showHinges ? <circle cx={isRight ? 96 : 12} cy="26" r="3.5" fill="#ff8a3d" /> : null}
            {showHinges ? (
              <path
                data-testid="enclosure-swing-arc"
                d={isRight ? 'M 12 26 A 84 32 0 0 0 96 58' : 'M 96 26 A 84 32 0 0 1 12 58'}
                fill="none"
                stroke="#ff8a3d"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            ) : null}
            <rect x={isRight ? 12 : 91} y="21" width="5" height="5" fill="#2ec4c6" />
          </>
        ) : (
          <>
            <line x1="12" y1="26" x2="52" y2="26" stroke="#2ec4c6" strokeWidth="3" />
            <line x1="56" y1="26" x2="96" y2="26" stroke="#2ec4c6" strokeWidth="3" />
            <circle cx="12" cy="26" r="3.2" fill="#ff8a3d" />
            <circle cx="96" cy="26" r="3.2" fill="#ff8a3d" />
            <path
              data-testid="enclosure-swing-arc"
              d="M 52 26 A 40 28 0 0 1 12 54"
              fill="none"
              stroke="#ff8a3d"
              strokeWidth="1.4"
              strokeDasharray="3 2"
            />
            <path
              d="M 56 26 A 40 28 0 0 0 96 54"
              fill="none"
              stroke="#ff8a3d"
              strokeWidth="1.4"
              strokeDasharray="3 2"
            />
          </>
        )}
      </svg>
      <div className="paddon-encl-door-meta">
        <strong>
          {isSingle
            ? showHinges
              ? `Single Door (${doorMeta.hingeSide === 'right' ? 'Right' : 'Left'} Hinge)`
              : 'Lift-off Door Panel'
            : 'French Double Doors'}
        </strong>
        <div>
          Leaf: {formatParamLength(doorMeta.leafW, u)} × {formatParamLength(doorMeta.leafH, u)} (A=
          {formatParamLength(doorMeta.overlayMm, u)})
        </div>
        <div>
          {showHinges
            ? `${String(doorMeta.hingeCountPerLeaf)} × ${params.hingeType}/leaf · ${params.latchType} catch`
            : 'Removable panel · no swing hinges'}
        </div>
      </div>
    </div>
  );
}

/** Compact top-down SVG preview of door swing arcs or sliding bypass tracks. */
export function EnclosureDoorPreview(props: {
  readonly evaluation: EnclosureEvaluation;
  readonly displayUnit?: DisplayUnit | undefined;
}): ReactElement | null {
  const { doorMeta } = props.evaluation;
  const unit = props.displayUnit ?? props.evaluation.params.units;
  if (!doorMeta.enabled) return null;
  if (doorMeta.isSliding)
    return <SlidingPreviewSvg evaluation={props.evaluation} displayUnit={unit} />;
  return <HingedPreviewSvg evaluation={props.evaluation} displayUnit={unit} />;
}
