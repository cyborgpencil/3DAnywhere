import { useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type CommandSearchEntry = {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
};

export type CommandSearchProps = {
  readonly commands: readonly CommandSearchEntry[];
  readonly onRun: (id: string) => void;
  readonly onClose: () => void;
};

function matches(command: CommandSearchEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle === '' || command.label.toLowerCase().includes(needle);
}

/** Small searchable command list. Enter runs the highlighted row, Esc closes. */
export function CommandSearch(props: CommandSearchProps): ReactElement {
  const menuRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  useDialogAutoFocus(menuRef);
  const shown = useMemo(
    () => props.commands.filter((command) => matches(command, query)),
    [props.commands, query],
  );
  const active = Math.min(index, Math.max(shown.length - 1, 0));
  const runActive = (): void => {
    const command = shown[active];
    if (command) props.onRun(command.id);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      props.onClose();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((current) => {
        const next = Math.min(current, Math.max(shown.length - 1, 0)) + step;
        return (next + shown.length) % Math.max(shown.length, 1);
      });
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      runActive();
    }
  };
  return (
    <section
      ref={menuRef}
      tabIndex={-1}
      className="settingsm cmdsearch"
      role="dialog"
      aria-label="Command search"
      data-testid="command-search"
      onKeyDown={onKeyDown}
    >
      <div className="morem__hd">COMMANDS</div>
      <input
        className="cmdsearch__input"
        data-testid="command-search-input"
        placeholder="Search commands"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setIndex(0);
        }}
      />
      {shown.map((command, row) => (
        <button
          key={command.id}
          type="button"
          role="menuitem"
          className={`morem__item${row === active ? ' morem__item--on' : ''}`}
          data-testid={`command-search-item-${command.id}`}
          onClick={() => {
            props.onRun(command.id);
          }}
        >
          <span>{command.label}</span>
          {command.shortcut ? <span className="morem__tag">{command.shortcut}</span> : null}
        </button>
      ))}
    </section>
  );
}
