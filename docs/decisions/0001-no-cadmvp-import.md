# ADR 0001: No `.cadmvp` Import

- **Status:** Accepted (2026-12-07, owner)
- **Deciders:** Owner & Docs Keeper
- **Closes:** `ARCHITECTURE.md` §18 item 7

## Context

`ARCHITECTURE.md` §18 item 7 kept an open assumption asking whether 3DAnywhere should import legacy `.cadmvp` project files from the earlier prototype application.

The earlier prototype stored unstructured `src/main.ts` state and a fat `ExtrudeOp` union without persistent `NodeId` references, sketch layers, or `schemaVersion` migrations.

## Decision

3DAnywhere will **not** build a `.cadmvp` importer. The earlier prototype application is retired.

Supported project and CAD/2D exchange formats remain:

- **Native project archive:** `.3da` (versioned schema with migration goldens under `app/packages/io/src/project/`)
- **3D mesh & solid exchange:** `STL`, `3MF`, `STEP`
- **2D vector exchange:** `SVG`

## Consequences

- `app/packages/io/` does not carry legacy `.cadmvp` parsing code, schema translation shims, or extra import safety-cap attack surface for zero current user value.
- Users migrating models from older tools or CAD packages use standard `STEP`, `STL`, `3MF`, or `SVG` import.

## Reversibility

If legacy `.cadmvp` import is ever revisited, it must ship as an isolated, lazy importer module under `app/packages/io/` that converts strictly into `CURRENT_SCHEMA_VERSION` behind all existing import safety caps (`ARCHITECTURE.md` §15), without changing the core document model or adding legacy fields to `ProjectDocument`.
