import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';

export type BottomTabItem = {
  readonly id: string;
  readonly label: string;
  readonly kind: 'part' | 'sketch';
  readonly active: boolean;
};

export type BottomTabsProps = {
  readonly tabs: readonly BottomTabItem[];
  readonly projectName: string;
  readonly newSketchOpen: boolean;
  readonly filesMenuOpen: boolean;
  readonly onSelectTab: (tab: BottomTabItem) => void;
  readonly onAddSketch: () => void;
  readonly onToggleFilesMenu: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
  readonly cursorReadout?: string | null | undefined;
};

/** Bottom document tab strip for parts, open sketch, + New sketch, and Files. */
export function BottomTabs(props: BottomTabsProps): ReactElement {
  return (
    <nav className="bottom-tabs" data-testid="bottom-tabs" aria-label="Parts and sketches">
      {props.tabs.map((tab, index) => (
        <button
          key={`${tab.kind}-${tab.id}`}
          type="button"
          className={`bottom-tabs__tab${tab.active ? ' bottom-tabs__tab--sel' : ''}`}
          aria-current={tab.active ? 'page' : undefined}
          data-tooltip={tab.label}
          onClick={() => {
            props.onButtonHint?.(null);
            props.onSelectTab(tab);
          }}
          onPointerEnter={() => {
            props.onButtonHint?.(tab.label);
          }}
          onPointerLeave={() => {
            props.onButtonHint?.(null);
          }}
          data-testid={`bottom-tab-${String(index)}`}
        >
          <span
            className={`bottom-tabs__dot${tab.kind === 'sketch' ? ' bottom-tabs__dot--sketch' : ''}`}
            aria-hidden="true"
          />
          <span>{tab.label}</span>
        </button>
      ))}
      <button
        type="button"
        className={`bottom-tabs__tab bottom-tabs__add${props.newSketchOpen ? ' bottom-tabs__tab--sel' : ''}`}
        aria-label="New sketch"
        aria-expanded={props.newSketchOpen}
        data-tooltip="New sketch"
        onClick={() => {
          props.onButtonHint?.(null);
          props.onAddSketch();
        }}
        onPointerEnter={() => {
          props.onButtonHint?.('New sketch');
        }}
        onPointerLeave={() => {
          props.onButtonHint?.(null);
        }}
        data-testid="bottom-tab-add"
      >
        <UiIcon name="plus" size={14} />
      </button>
      <div className="bottom-tabs__spacer">
        {props.cursorReadout ? (
          <span className="bottom-tabs__cursor" data-testid="cursor-readout">
            {props.cursorReadout}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className={`bottom-tabs__tab bottom-tabs__files${props.filesMenuOpen ? ' bottom-tabs__tab--sel' : ''}`}
        aria-expanded={props.filesMenuOpen}
        data-tooltip={`Files · ${props.projectName}`}
        onClick={() => {
          props.onButtonHint?.(null);
          props.onToggleFilesMenu();
        }}
        onPointerEnter={() => {
          props.onButtonHint?.(`Files · ${props.projectName}`);
        }}
        onPointerLeave={() => {
          props.onButtonHint?.(null);
        }}
        data-testid="bottom-files"
      >
        <UiIcon name="folder" size={14} />
        <span>Files</span>
        <span className="bottom-tabs__project">· {props.projectName}</span>
      </button>
    </nav>
  );
}
