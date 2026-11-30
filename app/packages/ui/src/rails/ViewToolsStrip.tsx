import type { ReactElement } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';

export type ViewToolsProps = {
  readonly projection: 'orthographic' | 'perspective';
  readonly onRoll: (sign: 1 | -1) => void;
  readonly onHome: () => void;
  readonly onFitAll: () => void;
  readonly onZoom: (scaleOut: boolean) => void;
  readonly onPanHint: () => void;
  readonly onToggleProjection: () => void;
  readonly onLookAt: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

type ToolBtn = {
  readonly id: string;
  readonly label: string;
  readonly onClick: () => void;
  readonly icon?: UiIconName | undefined;
  readonly text?: string | undefined;
  readonly on?: boolean | undefined;
};

function toolsFor(props: ViewToolsProps): readonly ToolBtn[] {
  return [
    {
      id: 'roll-left',
      label: 'Roll 90° counter-clockwise',
      onClick: (): void => {
        props.onRoll(-1);
      },
      text: '↺',
    },
    { id: 'home', label: 'Home view', onClick: props.onHome, icon: 'home' },
    {
      id: 'roll-right',
      label: 'Roll 90° clockwise',
      onClick: (): void => {
        props.onRoll(1);
      },
      text: '↻',
    },
    { id: 'fit', label: 'Fit all', onClick: props.onFitAll, text: '⤢' },
    {
      id: 'zoom-in',
      label: 'Zoom in',
      onClick: (): void => {
        props.onZoom(false);
      },
      text: '+',
    },
    {
      id: 'zoom-out',
      label: 'Zoom out',
      onClick: (): void => {
        props.onZoom(true);
      },
      text: '−',
    },
    {
      id: 'pan',
      label: 'Pan (two fingers or Shift+middle mouse)',
      onClick: props.onPanHint,
      icon: 'pan',
    },
    {
      id: 'projection',
      label: 'Toggle perspective / orthographic',
      onClick: props.onToggleProjection,
      icon: 'cube',
      on: props.projection === 'orthographic',
    },
    { id: 'look-at', label: 'Look at sketch', onClick: props.onLookAt, icon: 'eye' },
  ];
}

/** Compact view-navigation tools on the view-cube card (roll, home, fit, zoom, pan, projection, look-at). */
export function ViewToolsStrip(props: ViewToolsProps): ReactElement {
  return (
    <div className="view-tools" data-testid="view-tools" role="toolbar" aria-label="View tools">
      {toolsFor(props).map((btn) => (
        <button
          key={btn.id}
          type="button"
          className={`view-tools__btn${btn.on ? ' view-tools__btn--on' : ''}`}
          aria-label={btn.label}
          title={btn.label}
          onClick={btn.onClick}
          onPointerEnter={() => {
            props.onButtonHint?.(btn.label);
          }}
          onPointerLeave={() => {
            props.onButtonHint?.(null);
          }}
          onPointerDown={() => {
            props.onButtonHint?.(btn.label);
          }}
          onPointerUp={() => {
            props.onButtonHint?.(null);
          }}
          data-testid={`view-cube-${btn.id}`}
        >
          {btn.icon ? <UiIcon name={btn.icon} size={13} /> : btn.text}
        </button>
      ))}
    </div>
  );
}
