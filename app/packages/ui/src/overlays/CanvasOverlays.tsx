import type { ReactElement } from 'react';
import type { Point2D } from '@3da/core';
import { UiIcon } from '../components/Icons';
import './canvas.css';

export type ProfileTagOverlay = {
  readonly id: string;
  readonly label: string;
  readonly posPx: Point2D;
  readonly closed: boolean;
};

export type StaticDimensionOverlay = {
  readonly id: string;
  readonly text: string;
  readonly posPx: Point2D;
  readonly locked: boolean;
  readonly reference: boolean;
};

export type LiveCanvasFieldOverlay = {
  readonly id: string;
  readonly paramKey: string;
  readonly label: string;
  readonly valueText: string;
  readonly unit: string;
  readonly locked: boolean;
  readonly posPx: Point2D;
};

export type OpenEndBadgeOverlay = {
  readonly id: string;
  readonly posPx: Point2D;
};

export type CanvasOverlaysProps = {
  readonly profileTags: readonly ProfileTagOverlay[];
  readonly staticDimensions: readonly StaticDimensionOverlay[];
  readonly liveFields: readonly LiveCanvasFieldOverlay[];
  readonly openEndBadges: readonly OpenEndBadgeOverlay[];
  readonly selectedNodePosPx: Point2D | null;
  readonly snapBadge: { readonly text: string; readonly posPx: Point2D } | null;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly onTapField: (paramKey: string) => void;
};

function renderStaticAndStatusBadges({
  profileTags,
  staticDimensions,
  openEndBadges,
  selectedNodePosPx,
  snapBadge,
}: Pick<
  CanvasOverlaysProps,
  'profileTags' | 'staticDimensions' | 'openEndBadges' | 'selectedNodePosPx' | 'snapBadge'
>): ReactElement {
  return (
    <>
      {profileTags.map((tag) => (
        <div
          key={tag.id}
          className={tag.closed ? 'profile-tag' : 'open-path-tag'}
          style={{ left: `${tag.posPx.x.toFixed(1)}px`, top: `${tag.posPx.y.toFixed(1)}px` }}
          data-testid={tag.closed ? `profile-tag-${tag.id}` : 'open-path-tag'}
        >
          {tag.label}
        </div>
      ))}

      {staticDimensions.map((dim) => (
        <div
          key={dim.id}
          className={`dim-static${dim.locked ? ' dim-static--locked' : ''}${dim.reference ? ' dim-static--ref' : ''}`}
          style={{ left: `${dim.posPx.x.toFixed(1)}px`, top: `${dim.posPx.y.toFixed(1)}px` }}
        >
          {dim.reference ? `(${dim.text})` : dim.text}
        </div>
      ))}

      {openEndBadges.map((badge) => (
        <div
          key={badge.id}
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

      {snapBadge ? (
        <div
          className="snap-badge"
          style={{
            left: `${(snapBadge.posPx.x + 62).toFixed(1)}px`,
            top: `${(snapBadge.posPx.y - 24).toFixed(1)}px`,
          }}
          data-testid="snap-badge"
        >
          {snapBadge.text}
        </div>
      ) : null}
    </>
  );
}

/** Interactive HTML overlay badges and tappable dimension fields over the sketch SVG. */
export function CanvasOverlays({
  profileTags,
  staticDimensions,
  liveFields,
  openEndBadges,
  selectedNodePosPx,
  snapBadge,
  editingFieldKey,
  editingBuffer,
  onTapField,
}: CanvasOverlaysProps): ReactElement {
  return (
    <div className="canvas-overlays" data-testid="canvas-overlays">
      {renderStaticAndStatusBadges({
        profileTags,
        staticDimensions,
        openEndBadges,
        selectedNodePosPx,
        snapBadge,
      })}

      {liveFields.map((field) => {
        const isEditing = editingFieldKey === field.paramKey;
        const cls = `dimf${isEditing ? ' dimf--active' : ''}${field.locked && !isEditing ? ' dimf--locked' : ''}${!field.locked && !isEditing ? ' dimf--live' : ''}`;
        return (
          <button
            key={field.id}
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
            <em>{field.label}</em>
            <span>{isEditing ? editingBuffer || '0' : field.valueText}</span>
            <em>{field.unit}</em>
            {field.locked ? (
              <UiIcon name="lock" size={11} color="#ff9145" strokeWidth={2.2} />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
