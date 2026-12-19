# Carvera Air machine and fixtures

Technical reference for published and measured dimensions of the Makera Carvera Air and its accessories, used for CAM mockups and in-app machine shapes. See also [CAM Mode](../cam-mode/README.md) for machine facts and post-processor rules.

**Communication and hardware-level control:** see [carvera-air-comm-and-hardware-reference.md](carvera-air-comm-and-hardware-reference.md) (USB serial and Wi-Fi transports, makera and smoothie wire protocols, file transfer, pin map, switches and safety). The clean-room connection spec for the app is [carvera-air-connection](../carvera-air-connection/README.md).

**Beginner projects:** see [carvera-air-beginner-projects.md](carvera-air-beginner-projects.md) (the beginner projects that ship with the Air, minus the laser one, with stock, tools and the similar own projects used as CAM night tests).

**Community tool library:** see [carvera-air-community-tools.md](carvera-air-community-tools.md) (verified 129-entry tool list from `Carvera-Community/Carvera_Community_Profiles` commit `215b6388`, post-number convention, and mapping to app starter kit tools `T11`–`T13`).

## Key facts

| Item            | Value                                                                                                    | Confidence                |
| --------------- | -------------------------------------------------------------------------------------------------------- | ------------------------- |
| Work area       | 300 × 200 × 130 mm; 120 mm gantry clearance                                                              | Published                 |
| Bed             | Threaded-hole grid, no T-slots; Anchor 1 = lower-left L-bracket, Anchor 2 = middle                       | Published                 |
| Spindle         | 200 W, 0–13,000 RPM closed loop, runout under 0.01 mm                                                    | Published                 |
| Collets         | Makera quick-change collets, not ER11; 1/8 in built in; 1/4 in, 6, 4, 3 mm optional; bit collars         | Published                 |
| Spindle nose    | About Ø16 × 20 mm with a Ø33.6 step                                                                      | Measured from Makera STEP |
| 4th axis        | Ø92 × 200 mm work envelope, harmonic drive, 0.01°; base about 336 × 102.5 × 12 mm                        | Published / measured      |
| Probes          | Wired 3D probe fits the Air; Makera's wireless 3D probe does not                                         | Published                 |
| Fixtures in use | SMW 1/4"-20 fixture plate (about 306 × 222 × 17.8 mm) and a Hobby Mod Vise (95.5 mm jaws, 27.05 mm tall) | Measured                  |

## Confidence tags

- **P:** published as text by Makera.
- **M:** measured from Makera's own STEP files (bounding boxes, approximate).
- **3P:** third-party listing.
- **U:** not published.

## Sources

- Makera Carvera Air product and compare pages, the Air instruction manual PDF, the Makera Wiki Air tool kit page, and Makera's STEP files (MDF bed, simplified machine with 4th axis) from `MakeraInc/CarveraProfiles` releases.
- Design specs: [design/DESIGN.md](../../../design/DESIGN.md) §15 (`CM2` and Carvera Air primitive dimensions).
