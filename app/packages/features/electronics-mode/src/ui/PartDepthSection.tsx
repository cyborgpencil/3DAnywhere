import { useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, SchematicPartInstance } from '@3da/core';
import { getLibraryPart, STARTER_LIBRARY_PARTS } from '../library';
import {
  addAssemblyVariant,
  addAttributeSet,
  applyAttributeSet,
  autoRenumberRefDes,
  changePackageVariant,
  invokeNextGate,
  replacePart,
  resolveEffectivePartFields,
  setActiveVariant,
  setVariantPartOverride,
  swapGates,
  swapPins,
  updatePartAttributes,
} from '../model/gateAndPartOps';
import {
  exportPartListCsv,
  exportUnifiedNetlistJson,
  exportUnifiedNetlistText,
} from '../model/schematicExport';

function downloadText(filename: string, content: string, mime: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 500);
}

function VariantControls(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const [variantName, setVariantName] = useState('');
  const variants = props.data.variants ?? [{ id: 'var-default', name: 'Default', overrides: {} }];
  const activeId = props.data.activeVariantId ?? 'var-default';
  return (
    <div className="elec-fields" data-testid="elec-variant-controls">
      <div className="elec-inline-row">
        <select
          className="elec-select"
          data-testid="elec-variant-select"
          aria-label="Assembly variant"
          value={activeId}
          onChange={(e) => {
            props.onCommit(setActiveVariant(props.data, e.target.value), 'Switch variant');
          }}
        >
          {variants.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-variant-name-input"
          placeholder="New variant"
          value={variantName}
          onChange={(e) => {
            setVariantName(e.target.value);
          }}
        />
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-variant-add"
          onClick={() => {
            props.onCommit(
              addAssemblyVariant(props.data, variantName).data,
              'Add assembly variant',
            );
            setVariantName('');
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}

function PartPackageAndReplaceSelects(props: {
  readonly data: ElectronicsProjectData;
  readonly part: SchematicPartInstance;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data, part, onCommit } = props;
  const lib = getLibraryPart(part.libraryPartId);
  return (
    <>
      {lib?.packageVariants && lib.packageVariants.length > 0 ? (
        <label className="elec-field">
          <span>Package variant</span>
          <select
            className="elec-select"
            data-testid="elec-pkg-variant-select"
            value={part.packageVariant ?? lib.footprintId}
            onChange={(e) => {
              onCommit(changePackageVariant(data, part.id, e.target.value), 'Change package');
            }}
          >
            {lib.packageVariants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.footprintId}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="elec-field">
        <span>Replace part</span>
        <select
          className="elec-select"
          data-testid="elec-replace-part-select"
          value={part.libraryPartId}
          onChange={(e) => {
            onCommit(replacePart(data, part.id, e.target.value), 'Replace part');
          }}
        >
          {STARTER_LIBRARY_PARTS.filter((p) => !p.powerSymbol).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function PartGateAndVariantActions(props: {
  readonly data: ElectronicsProjectData;
  readonly part: SchematicPartInstance;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data, part, onCommit } = props;
  const lib = getLibraryPart(part.libraryPartId);
  const eff = resolveEffectivePartFields(data, part);
  const canSwapPins = Boolean(
    lib?.swappablePinGroups?.length ||
    lib?.gates?.find((g) => g.id === part.gateId)?.swappablePinGroups?.length,
  );
  const sibling = part.deviceGroupId
    ? data.sheets
        .flatMap((s) => s.parts)
        .find((p) => p.deviceGroupId === part.deviceGroupId && p.id !== part.id)
    : undefined;
  return (
    <div className="elec-fields" data-testid="elec-part-depth-actions">
      <div className="elec-action-grid">
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-act-next-gate"
          disabled={!lib?.gates || lib.gates.length < 2}
          onClick={() => {
            const res = invokeNextGate(data, part.id);
            if (res) onCommit(res.data, 'Invoke next gate');
          }}
        >
          Next Gate
        </button>
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-act-swap-gate"
          disabled={!sibling}
          onClick={() => {
            if (sibling) onCommit(swapGates(data, part.id, sibling.id), 'Swap gates');
          }}
        >
          Swap Gate
        </button>
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-act-swap-pins"
          disabled={!canSwapPins}
          onClick={() => {
            onCommit(swapPins(data, part.id), 'Swap pins');
          }}
        >
          Swap Pins
        </button>
        <button
          type="button"
          className={`elec-btn elec-btn--sm${eff.dnp ? ' elec-btn--on' : ''}`}
          data-testid="elec-act-dnp"
          onClick={() => {
            onCommit(setVariantPartOverride(data, part.id, { dnp: !eff.dnp }), 'Toggle DNP');
          }}
        >
          {eff.dnp ? 'DNP: ON' : 'DNP: OFF'}
        </button>
      </div>
      <PartPackageAndReplaceSelects data={data} part={part} onCommit={onCommit} />
    </div>
  );
}

function AttributeSetRow(props: {
  readonly data: ElectronicsProjectData;
  readonly part: SchematicPartInstance;
  readonly entries: readonly (readonly [string, string])[];
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const sets = props.data.attributeSets ?? [];
  return (
    <div className="elec-inline-row">
      <button
        type="button"
        className="elec-btn elec-btn--sm"
        data-testid="elec-attr-save-set"
        disabled={props.entries.length === 0}
        onClick={() => {
          props.onCommit(
            addAttributeSet(
              props.data,
              `Set ${String(sets.length + 1)}`,
              props.part.attributes ?? {},
            ),
            'Save attribute set',
          );
        }}
      >
        + Attr Set
      </button>
      {sets[0] ? (
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-attr-apply-set"
          onClick={() => {
            const first = sets[0];
            if (first) {
              props.onCommit(
                applyAttributeSet(props.data, props.part.id, first.id),
                `Apply ${first.name}`,
              );
            }
          }}
        >
          Apply {sets[0].name}
        </button>
      ) : null}
    </div>
  );
}

function PartAttributesEditor(props: {
  readonly data: ElectronicsProjectData;
  readonly part: SchematicPartInstance;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const [attrKey, setAttrKey] = useState('');
  const [attrVal, setAttrVal] = useState('');
  const entries = Object.entries(props.part.attributes ?? {});
  return (
    <div className="elec-fields" data-testid="elec-attr-editor">
      <div className="elec-inline-row">
        <input
          type="text"
          className="elec-input"
          data-testid="elec-attr-key"
          placeholder="Key"
          value={attrKey}
          onChange={(e) => {
            setAttrKey(e.target.value);
          }}
        />
        <input
          type="text"
          className="elec-input"
          data-testid="elec-attr-val"
          placeholder="Val"
          value={attrVal}
          onChange={(e) => {
            setAttrVal(e.target.value);
          }}
        />
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-attr-add"
          onClick={() => {
            props.onCommit(
              updatePartAttributes(props.data, props.part.id, attrKey, attrVal),
              'Set attribute',
            );
            setAttrKey('');
            setAttrVal('');
          }}
        >
          Add
        </button>
      </div>
      {entries.map(([k, v]) => (
        <div key={k} className="elec-attr-pill">
          <span>
            {k}={v}
          </span>
          <button
            type="button"
            className="elec-btn elec-btn--sm"
            aria-label={`Remove attribute ${k}`}
            onClick={() => {
              props.onCommit(
                updatePartAttributes(props.data, props.part.id, k, null),
                'Remove attribute',
              );
            }}
          >
            ×
          </button>
        </div>
      ))}
      <AttributeSetRow
        data={props.data}
        part={props.part}
        entries={entries}
        onCommit={props.onCommit}
      />
    </div>
  );
}

function ExportButtonsSection(props: { readonly data: ElectronicsProjectData }): ReactElement {
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <>
      <h3 className="elec-subhead">Exports</h3>
      <div className="elec-action-grid">
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-export-netlist"
          onClick={() => {
            const text = exportUnifiedNetlistText(props.data);
            setPreview(text);
            downloadText('schematic-netlist.txt', text, 'text/plain');
          }}
        >
          Netlist
        </button>
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-export-netlist-json"
          onClick={() => {
            const text = exportUnifiedNetlistJson(props.data);
            setPreview(text);
            downloadText('schematic-netlist.json', text, 'application/json');
          }}
        >
          Netlist JSON
        </button>
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="elec-export-partlist"
          onClick={() => {
            const text = exportPartListCsv(props.data);
            setPreview(text);
            downloadText('schematic-parts.csv', text, 'text/csv');
          }}
        >
          Part List CSV
        </button>
      </div>
      {preview ? (
        <pre className="elec-export-preview" data-testid="elec-export-preview">
          {preview}
        </pre>
      ) : null}
    </>
  );
}

/** Composes Phase 2 depth controls (variants, gates, packages, attributes, renumber, exports). */
export function PartDepthSection(props: {
  readonly data: ElectronicsProjectData;
  readonly selectedPart: SchematicPartInstance | null;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  return (
    <div className="elec-fields">
      <h3 className="elec-subhead">Variants & Tools</h3>
      <VariantControls data={props.data} onCommit={props.onCommit} />
      <button
        type="button"
        className="elec-btn elec-btn--sm"
        data-testid="elec-act-renumber"
        onClick={() => {
          props.onCommit(autoRenumberRefDes(props.data), 'Auto-renumber RefDes');
        }}
      >
        Auto-Renumber RefDes
      </button>
      {props.selectedPart ? (
        <>
          <PartGateAndVariantActions
            data={props.data}
            part={props.selectedPart}
            onCommit={props.onCommit}
          />
          <PartAttributesEditor
            data={props.data}
            part={props.selectedPart}
            onCommit={props.onCommit}
          />
        </>
      ) : null}
      <ExportButtonsSection data={props.data} />
    </div>
  );
}
