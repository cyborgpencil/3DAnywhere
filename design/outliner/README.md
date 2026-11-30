# Outliner (Step 5)

Dockable hierarchy panel. Opens from the top-rail Outliner button.

## Decided (2026-11-27; v1 frames 3dv-03 and 3dv-04, now shown in `main-ui-inner-v2-outliner`)

- Side panel on the left half of the inner screen (left of the fold). Can be undocked, docked, and moved.
- Tools: show/hide, isolate, lock, rename, delete, duplicate, drag to reorder or regroup, search and filter.
- Each sketch lists its constraints. Hierarchy is Assembly › Component (nestable) › Body and Sketch, plus folders, planes, and axes.

## Guesses recorded 2026-11-28

- Starts closed. Stays open until the Outliner button or Close is used. Floating position is session-only.
- Docked width is 360 px, left of the fold crease (x < 376), below the top rail and above the bottom rails. Dropping a floating panel on the left half, or tapping Dock, docks it.
- Search filters by name substring and keeps ancestor rows visible.
- Eye and lock sit on each row. The row menu is Isolate, Rename, Duplicate, Delete, Move up, and Move down (Move up/down are for accessibility and tests; the ⋮⋮ handle still drags to reorder or reparent).
- Isolate hides every other body, sketch, folder, and component under the same parent, in one undo batch. Show all unhides every node in the project.
- Duplicate is enabled for component, folder, and sketch only (not assembly, body, plane, or axis). Names get a numeric suffix. A duplicated sketch keeps its plane. A duplicated component copies features with remapped ids and gets its own base planes.
- Delete has no confirmation (undo is enough). The root assembly, the last component, and locked nodes cannot be deleted.
- Lock blocks rename, delete, reparent, and reorder; show/hide still works.
- Single selection. Tapping a sketch opens it. Tapping a component makes it active. Tapping a body selects it in Model selection when a body mesh exists.
- Header actions: Add folder and Add component (under the selected container, or the active component / root assembly). A new component includes XY/XZ/YZ planes and becomes active.
- Reparent: folder → assembly/component/folder; component → assembly/component; body/sketch/plane/axis → component only. A node cannot move into its own descendant.
- Hidden nodes, or nodes with a hidden ancestor, are omitted from the 3D solid view.
