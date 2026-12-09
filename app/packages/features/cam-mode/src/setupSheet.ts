import type {
  CamFixturePresetId,
  CamOperation,
  CamStockBox,
  CamStockSetup,
  CamTool,
} from '@3da/core';
import type { CamKeepOutBox } from './fixtures';
import { getMachineProfile } from './machineProfiles';

export type SetupSheetInput = {
  readonly projectName: string;
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly materialName?: string | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly keepOuts?: readonly CamKeepOutBox[] | undefined;
  readonly flipped?: boolean | undefined;
  readonly flipAxis?: 'x' | 'y' | undefined;
  readonly tools: readonly CamTool[];
  readonly operations: readonly CamOperation[];
  readonly estimatedMinutes?: number | undefined;
  readonly warnings?: readonly string[] | undefined;
};

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtSize(stock: CamStockBox): string {
  const dx = (stock.max.x - stock.min.x).toFixed(1);
  const dy = (stock.max.y - stock.min.y).toFixed(1);
  const dz = (stock.max.z - stock.min.z).toFixed(1);
  return `${dx} x ${dy} x ${dz} mm`;
}

function probingStepsHtml(setup: CamStockSetup, flipped?: boolean, flipAxis?: 'x' | 'y'): string {
  const steps =
    setup.machine === 'carvera-air'
      ? [
          'Home machine (<code>G28.2</code>) and clear fixture work area.',
          `Mount stock and verify zero datum at <b>${esc(setup.wcsCode)}</b> (${esc(setup.wcsOrigin)}).`,
          'Run Z / margin probe (<code>M495</code>) and auto tool-length check (<code>M491</code>).',
        ]
      : [
          `Set <b>${esc(setup.wcsCode)}</b> work zero at ${esc(setup.wcsOrigin)}.`,
          'Verify spindle RPM and safe clearance Z before starting.',
        ];
  if (flipped) {
    steps.push(
      `Flip setup active: rotate workpiece 180 deg around ${esc((flipAxis ?? 'x').toUpperCase())} axis and re-probe datum.`,
    );
  }
  return steps.map((s) => `<li>${s}</li>`).join('');
}

/** Generates a self-contained printable HTML Setup Sheet for offline export or print. */
export function generateSetupSheetHtml(input: SetupSheetInput): string {
  const profile = getMachineProfile(input.setup.machine);
  const toolMap = new Map(input.tools.map((t) => [t.id, t]));
  const opsRows =
    input.operations.length > 0
      ? input.operations
          .map((op, idx) => {
            const tool = toolMap.get(op.toolId);
            const toolLabel = tool ? `T${String(tool.toolNumber)} ${tool.name}` : op.toolId;
            return `<tr><td>${String(idx + 1)}</td><td>${esc(op.name)}</td><td>${esc(op.kind)}</td><td>${esc(toolLabel)}</td><td>${esc(input.setup.wcsCode)}</td></tr>`;
          })
          .join('')
      : '<tr><td colspan="5">No operations queued yet.</td></tr>';
  const keepOutText =
    input.keepOuts && input.keepOuts.length > 0
      ? input.keepOuts.map((k) => esc(k.name)).join(', ')
      : esc(input.fixturePreset ?? 'none');
  const defaultWarn =
    'Dry-run with spindle off first; verify rapid Z clearance above fixtures and stock top.';
  const warnItems = input.warnings && input.warnings.length > 0 ? input.warnings : [defaultWarn];
  const warningsHtml = warnItems.map((w) => `<li>${esc(w)}</li>`).join('');
  const estStr =
    input.estimatedMinutes !== undefined ? `${input.estimatedMinutes.toFixed(1)} min` : 'TBD';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Setup Sheet - ${esc(input.projectName)}</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;margin:24px;color:#111827;background:#fff}
h1{font-size:20px;margin:0 0 8px}
.meta{color:#4b5563;font-size:13px;margin-bottom:16px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
.box{border:1px solid #d1d5db;border-radius:8px;padding:12px;font-size:13px}
.box h2{font-size:13px;text-transform:uppercase;color:#0f766e;margin:0 0 6px}
table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:14px}
th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}
th{background:#f3f4f6}
.warn{background:#fff7ed;border:1px solid #fb923c;border-radius:8px;padding:10px 14px;font-size:13px}
</style>
</head>
<body>
<h1>CAM Setup Sheet: ${esc(input.projectName)}</h1>
<div class="meta">Machine: <b>${esc(profile.name)}</b> | Max RPM: ${String(profile.maxRpm)} | Safe Z: ${input.setup.safeZMm.toFixed(1)} mm | Est. Time: ${esc(estStr)}</div>
<div class="grid">
  <div class="box">
    <h2>Stock &amp; WCS</h2>
    <div>Stock: <b>${fmtSize(input.stock)}</b> (${esc(input.materialName ?? 'Default Material')})</div>
    <div>WCS: <b>${esc(input.setup.wcsCode)}</b> | Origin: ${esc(input.setup.wcsOrigin)}</div>
    <div>Origin Coords: (${input.stock.wcsOriginMm.x.toFixed(2)}, ${input.stock.wcsOriginMm.y.toFixed(2)}, ${input.stock.wcsOriginMm.z.toFixed(2)}) mm</div>
    <div>Fixtures: ${keepOutText}</div>
  </div>
  <div class="box">
    <h2>Probing &amp; Zeroing Checklist</h2>
    <ol style="margin:0;padding-left:18px">${probingStepsHtml(input.setup, input.flipped, input.flipAxis)}</ol>
  </div>
</div>
<table>
  <thead><tr><th>#</th><th>Operation</th><th>Kind</th><th>Tool</th><th>WCS</th></tr></thead>
  <tbody>${opsRows}</tbody>
</table>
<div class="warn"><b>Safety Checks:</b><ul style="margin:6px 0 0;padding-left:18px">${warningsHtml}</ul></div>
</body>
</html>`;
}
