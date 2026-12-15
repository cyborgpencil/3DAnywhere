import { useState, type ReactElement } from 'react';
import type { ParametricObjectDefinition, ParametricObjectInstance } from '@3da/core';
import {
  OptionHelpBadge,
  OptionHelpPopover,
  useLongPressHelp,
  type OptionHelpEntry,
} from '@3da/ui';
import { resolveDefinitionTooltip } from './paramFieldHelp';

function ParamAddonDefinitionCard(props: {
  readonly definition: ParametricObjectDefinition;
  readonly active: boolean;
  readonly helpActive: boolean;
  readonly onToggleHelp: () => void;
  readonly bindLongPress: ReturnType<typeof useLongPressHelp>['bindLongPress'];
  readonly onSelectDef: (defId: string) => void;
  readonly onExportDef: (def: ParametricObjectDefinition) => void;
  readonly onDeleteDef: (id: string) => void;
}): ReactElement {
  const def = props.definition;
  const tip = resolveDefinitionTooltip(def);
  return (
    <div
      className={`paddon-card${props.active ? ' paddon-card--selected' : ''}`}
      data-tooltip={tip}
      data-testid={`param-addon-card-${def.id}`}
      {...props.bindLongPress({ key: def.id, title: def.name, text: tip })}
    >
      <button
        type="button"
        className="paddon-card__main"
        data-testid={`param-addon-def-${def.id}`}
        onClick={() => {
          props.onSelectDef(def.id);
        }}
      >
        <div className="paddon-card__top">
          <strong>{def.name}</strong>
          <span className={`paddon-badge${def.builtin ? '' : ' paddon-badge--custom'}`}>
            {def.builtin
              ? `Built-in${
                  def.bodyCountEstimate
                    ? ` · ${String(def.bodyCountEstimate)} ${def.bodyCountEstimate === 1 ? 'body' : 'bodies'}`
                    : ''
                }`
              : 'Custom JSON'}
          </span>
        </div>
        <p>{def.description}</p>
      </button>
      <div className="paddon-card__tools">
        <OptionHelpBadge
          label={def.name}
          helpText={tip}
          active={props.helpActive}
          testId={`param-card-help-${def.id}`}
          onToggle={props.onToggleHelp}
        />
        <button
          type="button"
          className="paddon-mini-btn"
          data-testid={`param-addon-export-def-${def.id}`}
          onClick={() => {
            props.onExportDef(def);
          }}
        >
          JSON
        </button>
        {!def.builtin ? (
          <button
            type="button"
            className="paddon-mini-btn paddon-mini-btn--warn"
            data-testid={`param-addon-delete-def-${def.id}`}
            onClick={() => {
              props.onDeleteDef(def.id);
            }}
          >
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ParamAddonLibraryView(props: {
  readonly definitions: readonly ParametricObjectDefinition[];
  readonly selectedDefId: string;
  readonly importError: string | null;
  readonly onSelectDef: (defId: string) => void;
  readonly onConfigure: (defId: string) => void;
  readonly onExportDef: (def: ParametricObjectDefinition) => void;
  readonly onDeleteDef: (id: string) => void;
  readonly onImportJson: (jsonText: string) => void;
}): ReactElement {
  const [activeHelp, setActiveHelp] = useState<OptionHelpEntry | null>(null);
  const { bindLongPress } = useLongPressHelp((entry) => {
    setActiveHelp(entry);
  });

  return (
    <div className="paddon-body">
      <OptionHelpPopover
        entry={activeHelp}
        onDismiss={() => {
          setActiveHelp(null);
        }}
      />
      <div className="paddon-list">
        {props.definitions.map((def) => (
          <ParamAddonDefinitionCard
            key={def.id}
            definition={def}
            active={def.id === props.selectedDefId}
            helpActive={activeHelp?.key === def.id}
            onToggleHelp={() => {
              const tip = resolveDefinitionTooltip(def);
              setActiveHelp((prev) =>
                prev?.key === def.id ? null : { key: def.id, title: def.name, text: tip },
              );
            }}
            bindLongPress={bindLongPress}
            onSelectDef={props.onSelectDef}
            onExportDef={props.onExportDef}
            onDeleteDef={props.onDeleteDef}
          />
        ))}
      </div>
      {props.importError ? (
        <div className="paddon-error" role="status" data-testid="param-addon-import-error">
          {props.importError}
        </div>
      ) : null}
      <div className="paddon-footer">
        <label className="paddon-btn" data-testid="param-addon-import-trigger">
          Import JSON
          <input
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="param-addon-import-input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void file.text().then((txt) => {
                props.onImportJson(txt);
              });
              e.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          className="paddon-btn paddon-btn--primary"
          data-testid="param-addon-configure"
          onClick={() => {
            props.onConfigure(props.selectedDefId);
          }}
        >
          Configure →
        </button>
      </div>
    </div>
  );
}

export function ParamAddonTabsBar(props: {
  readonly tab: 'library' | 'configure' | 'project';
  readonly libraryCount: number;
  readonly instanceCount: number;
  readonly onSelectTab: (tab: 'library' | 'project') => void;
}): ReactElement {
  return (
    <div className="paddon-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={props.tab === 'library'}
        className={`paddon-tab${props.tab === 'library' ? ' paddon-tab--active' : ''}`}
        data-testid="param-addon-tab-library"
        onClick={() => {
          props.onSelectTab('library');
        }}
      >
        Library ({props.libraryCount})
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={props.tab === 'project'}
        className={`paddon-tab${props.tab === 'project' ? ' paddon-tab--active' : ''}`}
        data-testid="param-addon-tab-project"
        onClick={() => {
          props.onSelectTab('project');
        }}
      >
        In Project ({props.instanceCount})
      </button>
    </div>
  );
}

function ParamAddonProjectCard(props: {
  readonly inst: ParametricObjectInstance;
  readonly animatingInstanceId?: string | null | undefined;
  readonly canAnimate: boolean;
  readonly onAnimateInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onPreviewInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onEditInstance: (instance: ParametricObjectInstance) => void;
  readonly onRemoveInstance: (instanceId: string, deleteGeometry: boolean) => void;
}): ReactElement {
  const { inst } = props;
  return (
    <div
      className="paddon-card"
      data-testid={`param-addon-inst-${inst.id}`}
      onMouseEnter={() => {
        props.onPreviewInstance?.(inst);
      }}
      onFocus={() => {
        props.onPreviewInstance?.(inst);
      }}
    >
      <div className="paddon-card__main">
        <div className="paddon-card__top">
          <strong>{inst.name}</strong>
          <span className="paddon-badge">
            {inst.ownedFeatureIds.length} features · {inst.ownedSketchIds.length} sketches
          </span>
        </div>
        <p>
          {Object.entries(inst.values)
            .slice(0, 6)
            .map(([k, v]) => `${k}=${String(v)}`)
            .join(' · ')}
        </p>
      </div>
      <div className="paddon-card__tools">
        {props.onAnimateInstance && props.canAnimate ? (
          <button
            type="button"
            className="paddon-mini-btn paddon-btn--animate"
            data-testid={`param-addon-instance-animate-${inst.id}`}
            onClick={() => {
              props.onAnimateInstance?.(inst);
            }}
          >
            {props.animatingInstanceId === inst.id ? 'Animating…' : 'Animate'}
          </button>
        ) : null}
        <button
          type="button"
          className="paddon-btn paddon-btn--primary"
          data-testid={`param-addon-instance-edit-${inst.id}`}
          onClick={() => {
            props.onEditInstance(inst);
          }}
        >
          Edit
        </button>
        <button
          type="button"
          className="paddon-mini-btn paddon-mini-btn--warn"
          data-testid={`param-addon-instance-remove-${inst.id}`}
          onClick={() => {
            props.onRemoveInstance(inst.id, true);
          }}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

export function ParamAddonProjectInstancesView(props: {
  readonly instances: readonly ParametricObjectInstance[];
  readonly animatingInstanceId?: string | null | undefined;
  readonly canAnimateInstance?: ((instance: ParametricObjectInstance) => boolean) | undefined;
  readonly onAnimateInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onPreviewInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onEditInstance: (instance: ParametricObjectInstance) => void;
  readonly onRemoveInstance: (instanceId: string, deleteGeometry: boolean) => void;
}): ReactElement {
  if (props.instances.length === 0) {
    return (
      <div className="paddon-body">
        <div className="paddon-empty" data-testid="param-addon-empty-instances">
          No generated parametric objects in this project yet. Pick one from Library to generate.
        </div>
      </div>
    );
  }
  return (
    <div className="paddon-body">
      <div className="paddon-list">
        {props.instances.map((inst) => (
          <ParamAddonProjectCard
            key={inst.id}
            inst={inst}
            animatingInstanceId={props.animatingInstanceId}
            canAnimate={Boolean(props.canAnimateInstance?.(inst))}
            onAnimateInstance={props.onAnimateInstance}
            onPreviewInstance={props.onPreviewInstance}
            onEditInstance={props.onEditInstance}
            onRemoveInstance={props.onRemoveInstance}
          />
        ))}
      </div>
    </div>
  );
}
