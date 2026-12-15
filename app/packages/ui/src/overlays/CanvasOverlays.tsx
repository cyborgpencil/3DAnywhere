import { useEffect, useRef, type ReactElement } from 'react';
import {
  isFeatureEnabled,
  type CameraState,
  type ImperativeCameraHost,
  type Point2D,
  type Vec2Mm,
} from '@3da/core';
import { UiIcon } from '../components/Icons';
import type { DimensionStyleKind } from './DimensionLeaders';
import { ConstraintIcons } from './ConstraintIcons';
import './canvas.css';

export type ProfileTagOverlay = {
  readonly id: string;
  readonly label: string;
  readonly posPx: Point2D;
  readonly anchorMm?: Vec2Mm | undefined;
  readonly offsetPx?: Point2D | undefined;
  readonly closed: boolean;
};

export type StaticDimensionOverlay = {
  readonly id: string;
  readonly text: string;
  readonly posPx: Point2D;
  readonly anchorMm?: Vec2Mm | undefined;
  readonly locked: boolean;
  readonly reference: boolean;
  readonly style?: DimensionStyleKind | undefined;
  readonly interactive?: boolean | undefined;
  readonly isEditing?: boolean | undefined;
};

export type ConstraintIconOverlay = {
  readonly id: string;
  readonly kind: string;
  readonly glyph: string;
  readonly description: string;
  readonly posPx: Point2D;
  readonly anchorMm?: Vec2Mm | undefined;
  readonly offsetPx?: Point2D | undefined;
  readonly selected: boolean;
  readonly interactive?: boolean | undefined;
  readonly blocked?: boolean | undefined;
};

export type LiveCanvasFieldOverlay = {
  readonly id: string;
  readonly paramKey: string;
  readonly label: string;
  readonly valueText: string;
  readonly unit: string;
  readonly locked: boolean;
  readonly posPx: Point2D;
  readonly anchorMm?: Vec2Mm | undefined;
  readonly offsetPx?: Point2D | undefined;
  readonly style?: DimensionStyleKind | undefined;
};

export type OpenEndBadgeOverlay = {
  readonly id: string;
  readonly posPx: Point2D;
  readonly anchorMm?: Vec2Mm | undefined;
};

export type CanvasOverlaysImperativeProjection = {
  readonly host: ImperativeCameraHost;
  readonly projectAnchor: (ptMm: Vec2Mm, camera: CameraState) => Point2D | null;
};

export type CanvasOverlaysProps = {
  readonly profileTags: readonly ProfileTagOverlay[];
  readonly staticDimensions: readonly StaticDimensionOverlay[];
  readonly constraintIcons?: readonly ConstraintIconOverlay[] | undefined;
  readonly liveFields: readonly LiveCanvasFieldOverlay[];
  readonly openEndBadges: readonly OpenEndBadgeOverlay[];
  readonly selectedNodePosPx: Point2D | null;
  readonly selectedNodeMm?: Vec2Mm | null | undefined;
  readonly imperativeProjection?: CanvasOverlaysImperativeProjection | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly onTapField: (paramKey: string) => void;
  readonly onTapDimensionValue?: ((dimId: string) => void) | undefined;
  readonly onToggleDimensionLock?: ((dimId: string) => void) | undefined;
  readonly onTapConstraintIcon?: ((constraintId: string) => void) | undefined;
  readonly onDeleteSelectedConstraint?: (() => void) | undefined;
  readonly onSwapSelectedConstraint?: (() => void) | undefined;
};

type RegisterNodeFn = (key: string) => (el: HTMLElement | null) => void;

function resolveDimStyle(dim: StaticDimensionOverlay): DimensionStyleKind {
  if (dim.style) {
    return dim.style;
  }
  if (dim.isEditing) {
    return 'on';
  }
  if (dim.reference) {
    return 'ref';
  }
  return dim.locked ? 'lock' : 'free';
}

function renderDimensionLabel(
  dim: StaticDimensionOverlay,
  editingBuffer: string,
  onTapValue?: (id: string) => void,
  onToggleLock?: (id: string) => void,
  registerNode?: RegisterNodeFn,
): ReactElement {
  const st = resolveDimStyle(dim);
  const showLock = st === 'lock' || st === 'free' || st === 'on';
  const lockColor = st === 'on' ? '#1fd1c1' : st === 'lock' ? '#ff9145' : '#8d939b';
  const displayText = dim.isEditing && editingBuffer !== '' ? editingBuffer : dim.text;
  const interactive = dim.interactive !== false;

  return (
    <div
      key={dim.id}
      ref={registerNode?.(`dim:${dim.id}`)}
      className={`dl dl--${st}${interactive ? ' dl--interactive' : ''}`}
      style={{ left: `${dim.posPx.x.toFixed(1)}px`, top: `${dim.posPx.y.toFixed(1)}px` }}
      data-testid={`dim-label-${dim.id}`}
      data-dim-style={st}
    >
      <button
        type="button"
        className="dl__val"
        disabled={!interactive}
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
          onTapValue?.(dim.id);
        }}
        data-testid={`dim-label-val-${dim.id}`}
      >
        {displayText}
      </button>
      {showLock ? (
        <button
          type="button"
          className="dl__lock"
          disabled={!interactive}
          aria-label={dim.locked ? 'Unlock dimension' : 'Lock dimension'}
          aria-pressed={dim.locked}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onToggleLock?.(dim.id);
          }}
          data-testid={`dim-label-lock-${dim.id}`}
        >
          <UiIcon
            name={dim.locked ? 'lock' : 'unlock'}
            size={12}
            color={lockColor}
            strokeWidth={2.2}
          />
        </button>
      ) : null}
    </div>
  );
}

function renderStatusBadges({
  profileTags,
  openEndBadges,
  selectedNodePosPx,
  registerNode,
}: Pick<CanvasOverlaysProps, 'profileTags' | 'openEndBadges' | 'selectedNodePosPx'> & {
  readonly registerNode?: RegisterNodeFn | undefined;
}): ReactElement {
  return (
    <>
      {profileTags.map((tag) => (
        <div
          key={tag.id}
          ref={registerNode?.(`profile:${tag.id}`)}
          className={tag.closed ? 'profile-tag' : 'open-path-tag'}
          style={{ left: `${tag.posPx.x.toFixed(1)}px`, top: `${tag.posPx.y.toFixed(1)}px` }}
          data-testid={tag.closed ? `profile-tag-${tag.id}` : 'open-path-tag'}
        >
          {tag.label}
        </div>
      ))}

      {openEndBadges.map((badge) => (
        <div
          key={badge.id}
          ref={registerNode?.(`open:${badge.id}`)}
          className="snap-badge snap-badge--open"
          style={{
            left: `${badge.posPx.x.toFixed(1)}px`,
            top: `${(badge.posPx.y - 24).toFixed(1)}px`,
          }}
          data-testid="open-end-tag"
        >
          open end
        </div>
      ))}

      {selectedNodePosPx ? (
        <div
          ref={registerNode?.('selected-node')}
          className="snap-badge snap-badge--sel"
          style={{
            left: `${selectedNodePosPx.x.toFixed(1)}px`,
            top: `${(selectedNodePosPx.y + 26).toFixed(1)}px`,
          }}
          data-testid="selected-node-tag"
        >
          Selected
        </div>
      ) : null}
    </>
  );
}

function renderLiveReadoutChip(
  field: LiveCanvasFieldOverlay,
  registerNode?: RegisterNodeFn,
): ReactElement | null {
  if (field.paramKey === 'spline-readout') {
    return (
      <div
        key={field.id}
        ref={registerNode?.(`field:${field.id}`)}
        className="snap-badge"
        style={{
          left: `${field.posPx.x.toFixed(1)}px`,
          top: `${field.posPx.y.toFixed(1)}px`,
          pointerEvents: 'none',
          background: 'rgba(27, 30, 33, 0.94)',
          borderColor: '#ff8a3d',
          color: '#d9dde1',
        }}
        data-testid="spline-point-chip"
      >
        {field.label} · {field.valueText}
      </div>
    );
  }
  if (field.paramKey === 'ellipse-readout' || field.paramKey === 'ellipse-angle-readout') {
    const isAngle = field.paramKey === 'ellipse-angle-readout';
    return (
      <div
        key={field.id}
        ref={registerNode?.(`field:${field.id}`)}
        className="snap-badge"
        style={{
          left: `${field.posPx.x.toFixed(1)}px`,
          top: `${field.posPx.y.toFixed(1)}px`,
          pointerEvents: 'none',
          background: 'rgba(27, 30, 33, 0.94)',
          borderColor: isAngle ? '#ff8a3d' : '#2ec4c6',
          color: isAngle ? '#ffb885' : '#7ee7e8',
        }}
        data-testid={isAngle ? 'ellipse-angle-chip' : 'ellipse-axis-chip'}
      >
        {field.label ? `${field.label} ${field.valueText}` : field.valueText}
      </div>
    );
  }
  return null;
}

function renderLiveField(
  field: LiveCanvasFieldOverlay,
  editingFieldKey: string | null | undefined,
  editingBuffer: string,
  onTapField: (paramKey: string) => void,
  registerNode?: RegisterNodeFn,
): ReactElement {
  const chip = renderLiveReadoutChip(field, registerNode);
  if (chip) return chip;
  const isEditing = editingFieldKey === field.paramKey;
  const extraStyle =
    field.style === 'bad' ? ' dimf--bad' : field.style === 'ref' ? ' dimf--ref' : '';
  const cls = `dimf${isEditing ? ' dimf--active' : ''}${field.locked && !isEditing && !extraStyle ? ' dimf--locked' : ''}${!field.locked && !isEditing && !extraStyle ? ' dimf--live' : ''}${extraStyle}`;
  return (
    <button
      key={field.id}
      ref={registerNode?.(`field:${field.id}`)}
      type="button"
      className={cls}
      style={{
        left: `${field.posPx.x.toFixed(1)}px`,
        top: `${field.posPx.y.toFixed(1)}px`,
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onTapField(field.paramKey);
      }}
      data-testid={`canvas-field-${field.paramKey}`}
    >
      {field.label ? <em>{field.label}</em> : null}
      <span>
        {isEditing
          ? editingBuffer || '0'
          : field.style === 'ref'
            ? `(${field.valueText})`
            : field.valueText}
      </span>
      {field.unit && field.unit !== '°' ? <em>{field.unit}</em> : null}
      {field.locked && field.style !== 'bad' && field.style !== 'ref' ? (
        <UiIcon name="lock" size={11} color="#ff9145" strokeWidth={2.2} />
      ) : null}
    </button>
  );
}

function positionElement(
  el: HTMLElement | undefined,
  anchorMm: Vec2Mm | undefined,
  dx: number,
  dy: number,
  camera: CameraState,
  projectAnchor: CanvasOverlaysImperativeProjection['projectAnchor'],
): void {
  if (!el || !anchorMm) return;
  const pos = projectAnchor(anchorMm, camera);
  if (!pos) {
    el.style.visibility = 'hidden';
    return;
  }
  el.style.visibility = '';
  el.style.left = `${(pos.x + dx).toFixed(1)}px`;
  el.style.top = `${(pos.y + dy).toFixed(1)}px`;
}

function projectAllOverlayNodes(
  nodes: ReadonlyMap<string, HTMLElement>,
  props: CanvasOverlaysProps,
  camera: CameraState,
  projectAnchor: CanvasOverlaysImperativeProjection['projectAnchor'],
): void {
  for (const tag of props.profileTags) {
    positionElement(
      nodes.get(`profile:${tag.id}`),
      tag.anchorMm,
      tag.offsetPx?.x ?? 0,
      tag.offsetPx?.y ?? 0,
      camera,
      projectAnchor,
    );
  }
  for (const badge of props.openEndBadges) {
    positionElement(nodes.get(`open:${badge.id}`), badge.anchorMm, 0, -24, camera, projectAnchor);
  }
  if (props.selectedNodeMm) {
    positionElement(nodes.get('selected-node'), props.selectedNodeMm, 0, 26, camera, projectAnchor);
  }
  for (const dim of props.staticDimensions) {
    positionElement(nodes.get(`dim:${dim.id}`), dim.anchorMm, 0, 0, camera, projectAnchor);
  }
  for (const ic of props.constraintIcons ?? []) {
    positionElement(
      nodes.get(`constraint:${ic.id}`),
      ic.anchorMm,
      ic.offsetPx?.x ?? 0,
      ic.offsetPx?.y ?? 0,
      camera,
      projectAnchor,
    );
  }
  for (const field of props.liveFields) {
    positionElement(
      nodes.get(`field:${field.id}`),
      field.anchorMm,
      field.offsetPx?.x ?? 0,
      field.offsetPx?.y ?? 0,
      camera,
      projectAnchor,
    );
  }
}

/** Interactive HTML overlay badges, dimension pills, constraint icons, and live canvas fields. */
export function CanvasOverlays(props: CanvasOverlaysProps): ReactElement {
  const nodeMapRef = useRef(new Map<string, HTMLElement>());
  const propsRef = useRef(props);
  propsRef.current = props;

  const registerNode: RegisterNodeFn = (key) => (el) => {
    if (el) nodeMapRef.current.set(key, el);
    else nodeMapRef.current.delete(key);
  };

  useEffect(() => {
    const proj = props.imperativeProjection;
    if (!proj || !isFeatureEnabled('imperativeCameraOverlays')) return undefined;
    const sync = (cam: CameraState): void => {
      projectAllOverlayNodes(nodeMapRef.current, propsRef.current, cam, proj.projectAnchor);
    };
    sync(proj.host.getCamera());
    return proj.host.subscribeFrame(sync, 'overlay');
  }, [
    props.imperativeProjection,
    props.profileTags,
    props.openEndBadges,
    props.selectedNodeMm,
    props.staticDimensions,
    props.constraintIcons,
    props.liveFields,
  ]);

  return (
    <div className="canvas-overlays" data-testid="canvas-overlays">
      {renderStatusBadges({ ...props, registerNode })}
      {props.staticDimensions.map((dim) =>
        renderDimensionLabel(
          dim,
          props.editingBuffer,
          props.onTapDimensionValue,
          props.onToggleDimensionLock,
          registerNode,
        ),
      )}
      <ConstraintIcons
        icons={props.constraintIcons}
        onTapIcon={props.onTapConstraintIcon}
        onDeleteSelected={props.onDeleteSelectedConstraint}
        onSwapSelected={props.onSwapSelectedConstraint}
        registerRef={(id, el) => {
          registerNode(`constraint:${id}`)(el);
        }}
      />
      {props.liveFields.map((field) =>
        renderLiveField(
          field,
          props.editingFieldKey,
          props.editingBuffer,
          props.onTapField,
          registerNode,
        ),
      )}
    </div>
  );
}
