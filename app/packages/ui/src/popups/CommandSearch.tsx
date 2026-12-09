import { useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type CommandSearchEntry = {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly disabledReason?: string | undefined;
};

export type CommandSearchProps = {
  readonly commands: readonly CommandSearchEntry[];
  readonly recentIds?: readonly string[] | undefined;
  readonly onRun: (id: string) => void;
  readonly onClose: () => void;
};

const MAX_RECENT = 3;

function matches(command: CommandSearchEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  if (command.label.toLowerCase().includes(needle)) return true;
  return Boolean(command.disabledReason?.toLowerCase().includes(needle));
}

function partitionCommands(
  commands: readonly CommandSearchEntry[],
  recentIds: readonly string[] | undefined,
  query: string,
): {
  readonly recent: readonly CommandSearchEntry[];
  readonly shown: readonly CommandSearchEntry[];
  readonly flat: readonly CommandSearchEntry[];
} {
  if (query.trim() === '' && recentIds && recentIds.length > 0) {
    const byId = new Map(commands.map((c) => [c.id, c]));
    const recent: CommandSearchEntry[] = [];
    const recentSet = new Set<string>();
    for (const id of recentIds) {
      if (recentSet.has(id)) continue;
      const entry = byId.get(id);
      if (entry) {
        recent.push(entry);
        recentSet.add(id);
      }
      if (recent.length >= MAX_RECENT) break;
    }
    const rest = commands.filter((c) => !recentSet.has(c.id));
    return { recent, shown: rest, flat: [...recent, ...rest] };
  }
  const filtered = commands.filter((command) => matches(command, query));
  return { recent: [], shown: filtered, flat: filtered };
}

function CommandRow(props: {
  readonly command: CommandSearchEntry;
  readonly active: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { command, active, onSelect } = props;
  const cls = `morem__item${active ? ' morem__item--on' : ''}${command.disabled ? ' morem__item--disabled' : ''}`;
  return (
    <button
      key={command.id}
      type="button"
      role="menuitem"
      aria-disabled={command.disabled ? 'true' : undefined}
      className={cls}
      data-testid={`command-search-item-${command.id}`}
      onClick={() => {
        if (!command.disabled) onSelect();
      }}
    >
      <span className="cmdsearch__main">
        <span>{command.label}</span>
        {command.disabled && command.disabledReason ? (
          <span className="cmdsearch__reason" data-testid={`command-search-reason-${command.id}`}>
            {command.disabledReason}
          </span>
        ) : null}
      </span>
      {command.shortcut ? <span className="morem__tag">{command.shortcut}</span> : null}
    </button>
  );
}

function handleSearchKey(
  event: KeyboardEvent<HTMLElement>,
  flat: readonly CommandSearchEntry[],
  active: number,
  setIndex: React.Dispatch<React.SetStateAction<number>>,
  props: Pick<CommandSearchProps, 'onRun' | 'onClose'>,
): void {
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
      const next = Math.min(current, Math.max(flat.length - 1, 0)) + step;
      return (next + flat.length) % Math.max(flat.length, 1);
    });
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    const command = flat[active];
    if (command && !command.disabled) props.onRun(command.id);
  }
}

function CommandListSections(props: {
  readonly recent: readonly CommandSearchEntry[];
  readonly shown: readonly CommandSearchEntry[];
  readonly active: number;
  readonly onRun: (id: string) => void;
}): ReactElement {
  const { recent, shown, active, onRun } = props;
  return (
    <>
      {recent.length > 0 ? (
        <>
          <div className="morem__hd" data-testid="command-search-recent-hd">
            RECENT
          </div>
          {recent.map((command, row) => (
            <CommandRow
              key={`recent:${command.id}`}
              command={command}
              active={row === active}
              onSelect={() => {
                onRun(command.id);
              }}
            />
          ))}
          {shown.length > 0 ? <div className="morem__hd">COMMANDS</div> : null}
        </>
      ) : null}
      {shown.map((command, row) => (
        <CommandRow
          key={command.id}
          command={command}
          active={recent.length + row === active}
          onSelect={() => {
            onRun(command.id);
          }}
        />
      ))}
    </>
  );
}

/** Searchable command list with session RECENT pinning, disabled-reason rows, Enter runs enabled, Esc closes. */
export function CommandSearch(props: CommandSearchProps): ReactElement {
  const menuRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  useDialogAutoFocus(menuRef);
  const { recent, shown, flat } = useMemo(
    () => partitionCommands(props.commands, props.recentIds, query),
    [props.commands, props.recentIds, query],
  );
  const active = Math.min(index, Math.max(flat.length - 1, 0));
  const disabledCount = flat.filter((c) => c.disabled).length;
  const enabledCount = flat.length - disabledCount;
  return (
    <section
      ref={menuRef}
      tabIndex={-1}
      className="settingsm cmdsearch"
      role="dialog"
      aria-label="Command search"
      data-testid="command-search"
      onKeyDown={(e) => {
        handleSearchKey(e, flat, active, setIndex, props);
      }}
    >
      <div className="cmdsearch__hd">
        <span className="morem__hd">COMMANDS</span>
        {disabledCount > 0 && query.trim() !== '' ? (
          <span className="cmdsearch__meta" data-testid="command-search-status">
            {`${String(enabledCount)} enabled · ${String(disabledCount)} unavailable`}
          </span>
        ) : (
          <span className="cmdsearch__meta">Ctrl+K or /</span>
        )}
      </div>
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
      <CommandListSections recent={recent} shown={shown} active={active} onRun={props.onRun} />
      {flat.length === 0 ? (
        <div className="cmdsearch__empty" data-testid="command-search-empty">
          No matching commands
        </div>
      ) : null}
      <div className="cmdsearch__footer">
        <span>
          {disabledCount > 0
            ? 'Disabled items cannot run · Enter runs enabled row'
            : '↑ ↓ move · Enter runs · Esc closes'}
        </span>
        <span>
          {query.trim() === ''
            ? `${String(flat.length)} commands`
            : `${String(flat.length)} ${flat.length === 1 ? 'match' : 'matches'}`}
        </span>
      </div>
    </section>
  );
}
