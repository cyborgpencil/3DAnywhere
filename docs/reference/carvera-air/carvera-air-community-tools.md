# Carvera Air Community Tool Library Reference

Verified reference summary of the community-maintained Makera Carvera / Carvera Air tool libraries published by the Carvera Community project.

## Source

- **Repository:** [Carvera-Community/Carvera_Community_Profiles](https://github.com/Carvera-Community/Carvera_Community_Profiles)
- **Branch / Commit:** `main` at commit `215b6388` (`2026-12-04`)
- **Folder:** [`CAM_Post_Processors/Fusion360-profiles/Tool Files/`](https://github.com/Carvera-Community/Carvera_Community_Profiles/tree/main/CAM_Post_Processors/Fusion360-profiles/Tool%20Files)
- **Formats included upstream:** Fusion 360 `.tools` libraries alongside `.csv` and `.hsmlib` copies.

## Units and Post-Number Convention

- All tool dimensions are in **millimeters (`mm`)** unless explicitly labeled in inches (e.g., `1/8 in` shank).
- Upstream Fusion 360 post numbers are **category defaults**, not unique per-tool numbers:
  - `#1` — milling and engraving bits (ball endmills, corn bits, O-flute bits, engraving V-bits, chamfering bit)
  - `#3` — UV solder mask removal tool
  - `#5` — drill bits
  - `#6` — thread mills
  - `#0` — lasers
- When importing into 3D Anywhere's CAM Tool Library, assign unique tool numbers (`T#`) while preserving starter kit tools `T11`, `T12`, and `T13`.

## Verified Community Tool Groups (129 Entries Total)

| Group | Count | Tool Type | Key Geometry & Sizes (`mm`) | Fusion Default `#` |
| --- | --- | --- | --- | --- |
| `Makera Ball Endmills` | 18 | Ball end mill (2 flute) | `D 1, 1.5, 2, 2.5, 3.175` on `3.175` shank, plus `4 mm` and `6 mm` shank sizes | `#1` |
| `Makera Corn Bits` | 20 | Flat end mill (2 flute, corn/chip-breaker) | `D 0.6` to `3.175`, `3.175` shank | `#1` |
| `Makera Drill Bits` | 30 | Drill (`118 deg`, 2 flute) | `D 0.2` to `3.175`, `3.175` shank | `#5` |
| `Makera Engraving Bits` | 21 | Chamfer mill / V-bits | 2-flute `6 mm` `20 deg` (`0.3, 0.4, 0.5` tip); 1-flute `30 deg` (`0.1` to `0.5` tip on `4 mm` or `3.175` shank); 1-flute `60 deg` (`0.1` tip) | `#1` |
| `Makera O Flute Bits` | 25 | Flat end mill (1 flute, O-flute spiral) | `D 1` to `6` | `#1` |
| `Makera Other Tools` | 2 | Specialty | Chamfering Bit (`1/8 in` shank, `90 deg` included, 2 flute); UV Solder Mask Removal Tool (`D 2`, `0.3` tip) | `#1` / `#3` |
| `Makera Thread Mills` | 8 | Thread mill (3 flute) | `M1, M2, M2.5, M3, M4, M5, M6, M8` | `#6` |
| `Makera Lasers` | 2 | Laser module | `Carvera Air Laser Core`, `Carvera C1 Laser Core` | `#0` |
| `Makera ToolHolders` | 3 | Tool holder | `Carvera ToolHolder`, `Carvera ToolHolderWithoutCollar`, `Carvera Air Laser` | — |

## Mapping to Existing App Starter Kit Tools

From the Carvera Air beginner projects reference, the app preserves the existing Makera starter kit numbering:

| Kit No. | App Tool # | Description | Community Group Equivalent |
| --- | --- | --- | --- |
| No. 1 | `T11` | `3.175 × 25 mm` single-flute spiral | `Makera O Flute Bits` |
| No. 2 | `T12` | `30 deg`, `0.2 mm` tip V-bit | `Makera Engraving Bits` |
| No. 3 | `T13` | `0.8 mm` corn bit | `Makera Corn Bits` |
| No. 4 | — | `3.175 × 12 mm` single-flute spiral for metal | `Makera O Flute Bits` |
| No. 5 | — | UV solder mask removal bit (`D 2`, `0.3 mm` tip) | `Makera Other Tools` |

## Status in 3DAnywhere (Built)

1. **CAM Mode Tool Library:** Includes the `Carvera Community` tool group (`124` cutters `T101`–`T224`, `2` lasers, `3` holders), category sub-filters, `T11`–`T13` preserved, `Tapered Ball` (`tapered`) in the `Type` dropdown, and `+ New tool` / `Duplicate` / `Delete` actions persisted offline (`3da.cam.toolLibrary.v1`).
2. **Export for machine › CNC router:** Per-layer picker offers `Standard CNC`, `CAM Tool Library`, and `Carvera Community` optgroups plus an inline `Edit` toggle for `Type`, `Diameter mm`, `V / Taper°`, and `Tip Ø mm`, driving toolpaths, simulation, and G-code output and persisted offline (`3da.machineExport.cnc.v1`).
3. **CAM Simulation:** `3D Stock Simulation` includes `Show mill head & holder` (default ON); toggling OFF hides the spindle nose, head, X carriage, and tool holder so only the cutting bit animates in live playback and `Clean View` (`3da.cam.showMillHeadAndHolder.v1`).
