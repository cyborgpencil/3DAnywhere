import type { ReactElement } from 'react';
import type { SchematicSheet } from '@3da/core';

/** Renders hierarchical sub-sheet ports and module blocks on the schematic SVG canvas. */
export function SchematicHierarchyLayer(props: { readonly sheet: SchematicSheet }): ReactElement {
  const { sheet } = props;
  const ports = sheet.ports ?? [];
  const modules = sheet.modules ?? [];
  if (ports.length === 0 && modules.length === 0) return <></>;
  return (
    <g data-testid="sch-hierarchy-layer">
      {ports.map((port) => {
        const color = port.direction === 'power' ? '#ff9f1c' : '#2ec4c6';
        return (
          <g key={port.id} data-testid={`sch-port-${port.id}`}>
            <polygon
              points={`${String(port.xMm - 4)},${String(port.yMm - 2)} ${String(port.xMm + 2)},${String(port.yMm - 2)} ${String(port.xMm + 4)},${String(port.yMm)} ${String(port.xMm + 2)},${String(port.yMm + 2)} ${String(port.xMm - 4)},${String(port.yMm + 2)}`}
              fill="rgba(46,196,198,0.16)"
              stroke={color}
              strokeWidth={0.45}
            />
            <text x={port.xMm} y={port.yMm + 0.9} fontSize={2.4} fill="#e5e9ed" textAnchor="middle">
              {port.name}
            </text>
          </g>
        );
      })}
      {modules.map((mod) => (
        <g key={mod.id} data-testid={`sch-module-${mod.id}`}>
          <rect
            x={mod.xMm}
            y={mod.yMm}
            width={mod.wMm}
            height={mod.hMm}
            rx={1.2}
            fill="rgba(46,196,198,0.08)"
            stroke="#2ec4c6"
            strokeWidth={0.6}
            strokeDasharray="2.2 1.2"
          />
          <text
            x={mod.xMm + mod.wMm / 2}
            y={mod.yMm + 4.5}
            fontSize={3.1}
            fill="#e5e9ed"
            fontWeight={700}
            textAnchor="middle"
          >
            {mod.name}
          </text>
          {mod.ports.map((mp) => (
            <g key={mp.id}>
              <circle cx={mod.xMm + mp.relXMm} cy={mod.yMm + mp.relYMm} r={0.9} fill="#2ec4c6" />
              <text
                x={mp.relXMm === 0 ? mod.xMm + 2.2 : mod.xMm + mod.wMm - 2.2}
                y={mod.yMm + mp.relYMm + 0.8}
                fontSize={2.3}
                fill="#c7d0d9"
                textAnchor={mp.relXMm === 0 ? 'start' : 'end'}
              >
                {mp.name}
              </text>
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}
