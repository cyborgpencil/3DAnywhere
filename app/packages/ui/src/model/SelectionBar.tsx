import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { useSelectOptionsHost } from './selectOptionsHost';
import './selection-bar.css';

/**
 * What a click picks in Part mode: `auto` lights and picks the single topmost vertex, edge or
 * face under the pointer; the others pick whole bodies or one kind of sub-element.
 */
export type SelectionBarMode = 'auto' | 'body' | 'vertex' | 'edge' | 'face';

/** Pick filters derived from the bar (`filtersForMode` in the app). */
export type SelectionFilterState = {
  readonly body: boolean;
  readonly face: boolean;
  readonly edge: boolean;
  readonly vertex?: boolean | undefined;
  readonly xray?: boolean | undefined;
};

export type SelectionBarProps = {
  readonly mode: SelectionBarMode;
  readonly xray: boolean;
  /** X-ray is on only because a tool preview is open (shows an `auto` tag; not the user's toggle). */
  readonly xrayAuto?: boolean | undefined;
  readonly onMode: (mode: SelectionBarMode) => void;
  readonly onToggleXray: () => void;
  /** Touch has no Shift key, so Multi adds to the selection (shown on coarse pointers). */
  readonly multi?: boolean | undefined;
  readonly onToggleMulti?: (() => void) | undefined;
};

const MODES: readonly {
  readonly mode: SelectionBarMode;
  readonly label: string;
  readonly key?: string;
}[] = [
  { mode: 'auto', label: 'Auto' },
  { mode: 'body', label: 'Body' },
  { mode: 'vertex', label: 'Vertex', key: '1' },
  { mode: 'edge', label: 'Edge', key: '2' },
  { mode: 'face', label: 'Face', key: '3' },
];

/**
 * Part-mode Select options: Select [Auto | Body | Vertex 1 | Edge 2 | Face 3] [X-ray] [Multi].
 * One mode at a time; keys 1, 2 and 3 pick the sub-element modes. Inside a screen with a
 * `SelectOptionsHostProvider` the options live only in the click+hold menu on the rail Select
 * button (nothing on screen otherwise, and picking a mode closes the menu); without a provider
 * they render inline as a bar.
 */
export function SelectionBar(props: SelectionBarProps): ReactElement | null {
  const host = useSelectOptionsHost();
  if (host === null) return null;
  const bar = (
    <div
      className={host ? 'selection-bar selection-bar--menu' : 'selection-bar'}
      data-testid="selection-bar"
      role={host ? 'group' : 'toolbar'}
      aria-label="Select"
    >
      {host ? (
        <div className="select-popup__hd">PICK</div>
      ) : (
        <span className="selection-bar__label">Select</span>
      )}
      <div className="selection-bar__seg" role="radiogroup" aria-label="Select mode">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            role="radio"
            aria-checked={props.mode === m.mode}
            className={props.mode === m.mode ? 'is-sel' : ''}
            data-testid={`select-mode-${m.mode}`}
            title={m.key ? `${m.label} (${m.key})` : m.label}
            onClick={() => {
              props.onMode(m.mode);
              host?.close();
            }}
          >
            {m.label}
            {m.key ? <span className="selection-bar__kb">{m.key}</span> : null}
          </button>
        ))}
      </div>
      <div className="selection-bar__seg">
        <button
          type="button"
          aria-pressed={props.xray}
          className={props.xray || props.xrayAuto ? 'is-sel' : ''}
          data-testid="select-xray"
          title={props.xrayAuto ? 'X-ray is on while the tool is open' : undefined}
          onClick={props.onToggleXray}
        >
          X-ray
        </button>
        {props.xrayAuto ? (
          <span className="selection-bar__auto" data-testid="select-xray-auto">
            auto
          </span>
        ) : null}
        {props.onToggleMulti ? (
          <button
            type="button"
            aria-pressed={Boolean(props.multi)}
            className={`selection-bar__multi${props.multi ? ' is-sel' : ''}`}
            data-testid="select-multi"
            onClick={props.onToggleMulti}
          >
            Multi
          </button>
        ) : null}
      </div>
    </div>
  );
  return host ? createPortal(bar, host.slot) : bar;
}
