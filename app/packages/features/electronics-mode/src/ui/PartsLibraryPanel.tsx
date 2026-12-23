import { useMemo, useState, type ReactElement } from 'react';
import {
  getLibraryPart,
  LIBRARY_CATEGORIES,
  searchLibraryParts,
  type ElectronicsLibraryCategory,
  type ElectronicsLibraryPart,
} from '../library';
import type { ElectronicsToolId } from '../electronicsTools';

export type PartsLibraryPanelProps = {
  readonly selectedLibraryPartId: string;
  readonly activeTool: ElectronicsToolId;
  readonly onSelectLibraryPart: (partId: string) => void;
  readonly onStartPlace: (partId: string) => void;
  readonly onRotatePlacement: () => void;
  readonly onPickPower: (partId: string) => void;
};

const QUICK_POWER_IDS = ['pwr-5v', 'pwr-3v3', 'pwr-vcc', 'pwr-gnd'] as const;

function SelectedPartCard(props: {
  readonly part: ElectronicsLibraryPart;
  readonly placeActive: boolean;
  readonly onStartPlace: (partId: string) => void;
  readonly onRotatePlacement: () => void;
}): ReactElement {
  const { part } = props;
  return (
    <div className="elec-selected-card" data-testid="elec-lib-selected">
      <div className="elec-selected-card__title">{part.name}</div>
      <div className="elec-selected-card__meta">
        Pkg: {part.footprintId || 'Power Symbol'} · Val: {part.defaultValue} · {part.pins.length}{' '}
        pins
      </div>
      <div className="elec-btn-row">
        <button
          type="button"
          data-testid="elec-place-btn"
          className={`elec-btn elec-btn--primary${props.placeActive ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onStartPlace(part.id);
          }}
        >
          Place Part
        </button>
        <button
          type="button"
          data-testid="elec-lib-rotate-btn"
          className="elec-btn"
          onClick={props.onRotatePlacement}
        >
          Rotate 90°
        </button>
      </div>
    </div>
  );
}

function PowerQuickStrip(props: {
  readonly activeTool: ElectronicsToolId;
  readonly selectedId: string;
  readonly onPickPower: (partId: string) => void;
}): ReactElement {
  return (
    <div className="elec-power-strip" aria-label="Quick power symbols">
      {QUICK_POWER_IDS.map((id) => {
        const p = getLibraryPart(id);
        if (!p) return null;
        const active = props.activeTool === 'power' && props.selectedId === id;
        return (
          <button
            key={id}
            type="button"
            data-testid={`elec-quick-${id}`}
            className={`elec-btn elec-btn--sm${active ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onPickPower(id);
            }}
          >
            {p.defaultValue}
          </button>
        );
      })}
    </div>
  );
}

/** Offline clean-room starter parts library browser (`electronics-mode` frames 1 & 6). */
export function PartsLibraryPanel(props: PartsLibraryPanelProps): ReactElement {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ElectronicsLibraryCategory>('all');
  const filtered = useMemo(() => searchLibraryParts(query, category), [query, category]);
  const selected = getLibraryPart(props.selectedLibraryPartId) ?? filtered[0] ?? null;

  return (
    <div className="elec-panel__body" data-testid="elec-library-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">Parts Library</h2>
        <span className="elec-panel__sub">{filtered.length} offline</span>
      </div>
      <input
        type="search"
        className="elec-input"
        data-testid="elec-lib-search"
        aria-label="Search parts library"
        placeholder="Search ams1117, 0805, esp32..."
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
        }}
      />
      <div className="elec-chip-row" role="tablist" aria-label="Part categories">
        {LIBRARY_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={category === cat.id}
            data-testid={`elec-cat-${cat.id}`}
            className={`elec-chip${category === cat.id ? ' elec-chip--on' : ''}`}
            onClick={() => {
              setCategory(cat.id);
            }}
          >
            {cat.label}
          </button>
        ))}
      </div>
      <PowerQuickStrip
        activeTool={props.activeTool}
        selectedId={props.selectedLibraryPartId}
        onPickPower={props.onPickPower}
      />
      <ul className="elec-part-list" role="listbox" aria-label="Starter parts">
        {filtered.map((part) => (
          <li key={part.id}>
            <button
              type="button"
              role="option"
              aria-selected={part.id === selected?.id}
              data-testid={`elec-lib-item-${part.id}`}
              className={`elec-part-row${part.id === selected?.id ? ' elec-part-row--on' : ''}`}
              onClick={() => {
                props.onSelectLibraryPart(part.id);
              }}
            >
              <span className="elec-part-row__name">{part.name}</span>
              <span className="elec-part-row__meta">
                {part.footprintId || 'Symbol'} · {part.pins.length}p
              </span>
            </button>
          </li>
        ))}
      </ul>
      {selected ? (
        <SelectedPartCard
          part={selected}
          placeActive={props.activeTool === 'place'}
          onStartPlace={props.onStartPlace}
          onRotatePlacement={props.onRotatePlacement}
        />
      ) : null}
    </div>
  );
}
