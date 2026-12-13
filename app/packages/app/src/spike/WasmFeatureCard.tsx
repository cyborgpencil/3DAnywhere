import { wasmFeatureRows, type WasmFeatureReport } from './wasmProbe';

/** Read-only capability list on the Phase 0 spike page. */
export function WasmFeatureCard({ report }: { readonly report: WasmFeatureReport }) {
  return (
    <section className="spike-card" data-testid="spike-wasm-features">
      <h2>Wasm features</h2>
      <dl className="spike-dl">
        {wasmFeatureRows(report).map((row) => (
          <div
            key={row.id}
            className="spike-dl-row"
            data-testid={`spike-wasm-${row.id}`}
            data-feature={row.id}
            data-supported={row.supported ? 'true' : 'false'}
          >
            <dt>{row.label}</dt>
            <dd>{row.supported ? 'yes' : 'no'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
