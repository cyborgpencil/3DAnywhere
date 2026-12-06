# Regular Polygon Tool (`sketch.polygon`)

Draws a regular polygon with 3 to 64 sides from a center point and radius, constrained with a dashed construction circumcircle, `N` vertex `coincident` (point-on-circle) constraints, and `N - 1` `equal` edge-length constraints.

## Parameters

- `radius` (`length`): corner radius for **Inscribed** fit or apothem (center-to-edge midpoint) for **Circumscribed** fit; locks a driving `radius` (inscribed) or `distance` (circumscribed) dimension when explicitly entered.
- `sides` (`number`): integer side count from `3` to `64` (default `6`, `ArrowUp`/`ArrowDown` adjusts while active).
- `centerX` / `centerY` (`length`): polygon center coordinates.
- `fit` (`enum`): `inscribed` (default) or `circumscribed`.
- `kind` (`enum`): `sketch` (default, forms a closed profile) or `construction`.
