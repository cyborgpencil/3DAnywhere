import type { ReactElement } from 'react';
import './popups.css';

export type MoreMenuProps = {
  readonly appVersion?: string | undefined;
};

/** Step 1 placeholder More menu (project-files & settings arrive in later steps). */
export function MoreMenu({ appVersion = '0.0.0' }: MoreMenuProps): ReactElement {
  return (
    <section className="morem" role="menu" aria-label="More options" data-testid="more-menu">
      <div className="morem__hd">PROJECT & APP</div>
      <button type="button" role="menuitem" className="morem__item" disabled>
        <span>New project</span>
        <span className="morem__tag">Step 6</span>
      </button>
      <button type="button" role="menuitem" className="morem__item" disabled>
        <span>Open / Import…</span>
        <span className="morem__tag">Step 6</span>
      </button>
      <button type="button" role="menuitem" className="morem__item" disabled>
        <span>Export .3da</span>
        <span className="morem__tag">Step 6</span>
      </button>
      <button type="button" role="menuitem" className="morem__item" disabled>
        <span>Command search</span>
        <span className="morem__tag">Later</span>
      </button>
      <button type="button" role="menuitem" className="morem__item" disabled>
        <span>Settings</span>
        <span className="morem__tag">Later</span>
      </button>
      <button type="button" role="menuitem" className="morem__item" disabled>
        <span>About</span>
        <span className="morem__tag">v{appVersion}</span>
      </button>
    </section>
  );
}
