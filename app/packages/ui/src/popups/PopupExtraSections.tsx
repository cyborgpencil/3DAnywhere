import type { ReactElement } from 'react';

export type PopupPickItem = {
  readonly label: string;
  readonly value: string;
};

export type ConstrainGridItem = {
  readonly kind: string;
  readonly glyph: string;
  readonly label: string;
  readonly applicable: boolean;
  readonly selected: boolean;
};

export type ConstrainGridProps = {
  readonly items: readonly ConstrainGridItem[];
  readonly onSelect: (kind: string) => void;
};

export type OverConstraintBannerProps = {
  readonly message: string;
  readonly swapButtonLabel: string | null;
  readonly onSwap?: (() => void) | undefined;
};

/** Renders the PICKS section in Dimension and Constrain popups (dims.py & 3dv-05). */
export function PopupPicksSection({
  picks,
}: {
  readonly picks: readonly PopupPickItem[] | undefined;
}): ReactElement | null {
  if (!picks || picks.length === 0) {
    return null;
  }
  return (
    <>
      <div className="pop-sec">PICKS</div>
      {picks.map((pick, idx) => {
        const isEmpty = pick.value === '—' || pick.value === '';
        return (
          <div key={pick.label} className="fld">
            <span className="fld__label">{pick.label}</span>
            <div
              className={`inp inp--static${isEmpty ? ' inp--empty' : ''}`}
              data-testid={`popup-pick-${String(idx + 1)}`}
            >
              <span>{pick.value || '—'}</span>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Renders the 3-column 11-constraint grid with greyed inapplicable types (3dv-05). */
export function PopupConstrainGrid({
  grid,
}: {
  readonly grid: ConstrainGridProps | undefined;
}): ReactElement | null {
  if (!grid || grid.items.length === 0) {
    return null;
  }
  return (
    <div className="cg" role="group" aria-label="Constraint types" data-testid="constrain-grid">
      {grid.items.map((item) => (
        <button
          key={item.kind}
          type="button"
          className={`cg__btn${item.selected ? ' cg__btn--sel' : ''}${!item.applicable ? ' cg__btn--na' : ''}`}
          disabled={!item.applicable}
          aria-pressed={item.selected}
          onClick={() => {
            grid.onSelect(item.kind);
          }}
          data-testid={`constrain-type-${item.kind}`}
        >
          <i className="cg__glyph" aria-hidden="true">
            {item.glyph}
          </i>
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Renders the orange over-constraint warning and optional swap button (dim-09). */
export function PopupOverConstraintBanner({
  banner,
}: {
  readonly banner: OverConstraintBannerProps | undefined;
}): ReactElement | null {
  if (!banner) {
    return null;
  }
  return (
    <div data-testid="overconstraint-banner">
      <div className="warn" role="alert">
        <span aria-hidden="true">⚠ </span>
        {banner.message}
      </div>
      {banner.swapButtonLabel && banner.onSwap ? (
        <button
          type="button"
          className="refbtn"
          onClick={banner.onSwap}
          data-testid="overconstraint-swap-btn"
        >
          {banner.swapButtonLabel}
        </button>
      ) : null}
    </div>
  );
}
