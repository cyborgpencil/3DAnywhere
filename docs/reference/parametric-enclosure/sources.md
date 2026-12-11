# Sources for the Generalized Enclosure Building Guide

Tags used in the guide: **[V]** verified in a source below, **[K]** general shop convention, not independently verified, **[G]** guess or design default, **[I]** read from an image or diagram.

## Fans, ducts, glands, grommets

- DeviceTests, How To Measure PC Fan Size: https://devicetests.com/how-to-measure-pc-fan-size (hole spacing 71.5 / 82.5 / 105 / 124.5 mm, 25 mm thickness)
- Tactical Gear Guy, PC Fan Size Chart: https://tacticalgearguy.com/pc-fan-size-chart-measure/ (same spacing table; some 140 mm fans use about 130 mm)
- LaptopJudge, 92 mm Fan Mounting Hole Spacing: https://laptopjudge.com/92mm-fan-mounting-hole-spacing/ (82.5 mm, 4.75 mm from the frame edge)
- BuildYour3D, Custom PC Fan Grille: https://www.buildyour3d.com/en/blog/custom-pc-fan-grille-configure-3d-printable-fan-guard (4.3 mm hole, 8.5 mm countersink, 105 mm for 120 mm)
- Level1Techs forum, Hole cutting for 120mm fans: https://forum.level1techs.com/t/hole-cutting-for-120mm-fans/90312 (inner opening about 116-118 mm; 4.5 in hole saw slightly small). Forum anecdote.
- Workshop duct sizing calculator: https://workshopcalc.com/calculators/duct-sizing (dust-collection flow figures)
- Exyte/Exentec duct catalog: https://edge.sitecorecloud.io/exytemanage33d3-exyteredesidecc-productionc2b7-ec2e/media/Exentec-new/Literature/fume-exhaust-duct-catalog-260222.pdf (duct diameter 4 in = 101.6 mm, 6 in = 152.4 mm)
- GHX cable gland hole size chart: https://cncablegland.com/cable-gland-hole-size-chart/ (hole = thread OD to OD + 0.2 mm, PG hole table, wall thickness and sealing-face rules, M20 across flats 22 mm)
- Furnica, cable grommet hole sizes: https://furnica.co.uk/blogs/guides/desk-cable-grommet-hole-size-guide-60mm-80mm (60 / 80 mm holes)

## Hinges, doors, seals, drawers

- Hettich Hinges catalog (2020): https://web.hettich.com/fileadmin/Company_website/HUK/Media/Hinges_2020_HUK.pdf. Page 14 (Sensys 110 degree) was downloaded and the rendered page image was viewed to confirm the overlay diagrams and the formulas `D = C + 12.5 - A` (full), `D = C + 3 - A` (half), `D = C - 4 + F` (inset), the minimum-reveal table, and cup/door-thickness data. The reading of "D" as the plate distance from the side panel is an interpretation of the diagram. Another Hettich page prints -3.5 for inset.
- Woodsmath hinge calculator (Blum data): https://woodsmath.com/hinge-calculator/ (Blum height/weight hinge table, overlay = fixed distance + boring distance - plate height, fixed distance 11 mm full and 1.5 mm half, cup 35 mm x 13 mm, plate screws 45 mm apart and 9.5 mm behind cup center, Hager butt hinge rules, top-hinge pull-out formula)
- Furnica, half-overlay concealed hinges: https://furnica.com/blogs/guides/fitting-half-overlay-concealed-hinges-guide (cup distance 3-6 mm, hinge position 100-150 mm from the door ends, reveal 2-3 mm)
- Titus concealed hinge guide: https://www.gelmar.co.za/media/diy-leaflets/new/TitusConcealedHinges.pdf (adjustment ranges, 45 mm and 9.5 mm drilling pattern, `A = B + X - 16`)
- Jako concealed hinge sheet: https://www.jakohardware.com/web/image/135686?unique=84e9d85889e946d8357e013d0ca30803bec154e9 (1-3/8 in cup, door thickness range)
- The Plan Stack, European hinge adjustment: https://theplanstack.com/european-hinge-adjustment/ (35 mm flat-bottom bore, plate steps 0/3/6/9 mm, 3-7 mm rim distance)
- Elasto Proxy, Door Seal Design Guide: https://www.elastoproxy.com/door-seal-design-guide/ (25-50% compression, hinge-side compression, corner radii)
- ShopCraft Pro, drawer box sizing: https://shopcraftapp.com/guides/25-drawer-box-sizing-formula-side-mount-vs-undermount-slides.html (side-mount and undermount slide formulas)
- Caster load guidance: https://tacticalgearguy.com/match-caster-wheel-load-capacity/ (divide by three on four casters) and https://castercentral.com/blogs/blog/caster-load-distribution-how-many-carry-the-load and https://casterhq.com/blogs/caster-university/caster-load-ratings-explained (`W / (C - 1)` form)

## Glazing

- ACRYLITE, expansion and contraction of acrylic: https://www.acrylite.co/resources/knowledge-base/article/-how-do-i-figure-out-expansion-and-contraction-of-acrylic-for-a-glazing-application (coefficients, 1.4 factor for dark sheets, 3x metals and 8x glass)
- Plexiglas coefficients (eplastics): https://www.eplastics.com/blog/plexiglass-coefficients-thermal-expansion (0.062 in/ft per 100 F; aluminum and plate glass comparison; channel frame advice)
- Plazcryl guidebook, extruded acrylic glazing: https://plaskolite.com/docs/default-source/fab/fab108_opx_extruded_eu.pdf (0.07 mm/m-C, expansion clearance, sealant compatibility, rebate table)
- S-Polytec, thermal expansion of plastic sheets: https://www.s-polytec.com/blog/calculate-thermal-expansion-plastic-sheets.html (glass about 0.009 mm/m-K, acrylic about 0.07)
- JT polycarbonate, thermal expansion and gap allowance: https://jtpcsheet.com/polycarbonate-sheet-thermal-expansion-gap-allowance/ (0.065 mm/m-C, oversized holes 2-3 mm, snug fasteners)
- 3DX.info, DIY 3D printer enclosure: https://3dx.info/diy-3d-printer-enclosure/ (acrylic burns, PC 132 C vs acrylic 95 C deflection per Plaskolite data, PSU outside, chamber temperatures)

## Plywood, joinery, hardware

- Berta Store plywood thickness chart: https://bertastore.com/blogs/hub/plywood-thickness-chart; Turn2Engineering plywood chart (PS 1-22 ranges): https://turn2engineering.com/charts-and-tables/plywood-thickness-chart (23/32, 15/32, ranges)
- Rockler, Getting Dadoes and Plywood Thickness to Match: https://www.rockler.com/learn/getting-dadoes-and-plywood-thickness-to-match (plywood about 1/32 in thin, undersized bits, 3/64 in tolerance)
- Woodycalc dado joint calculator: https://woodycalc.com/dado-joint-calculator/ (depth 1/3, max 1/2, width = real thickness, slip fit +1/64 in)
- Woodworking Advisor, Kreg screw length: https://woodworkingadvisor.com/kreg-screw-length/; ScrewBoltSize pocket hole guide: https://screwboltsize.com/articles/pocket-hole-screw-size-guide.html; NR Tech Studio pocket hole calculator: https://nrtechstudio.com/tools/pocket-hole-screw-length-calculator/ (length by thickness, coarse thread for plywood, thickness + 5/8 in rule)
- JHFix, Confirmat screw size chart: https://www.jhfix.com/blog/confirmat-screw-size-chart; Holz & Leim, Confirmat know-how (German): https://www.holzundleim.de/2026/07/know-how-fuer-moebelbauer-alles-ueber-confirmat-schrauben-und-ihre-verarbeitung/ (7 x 50 for 16-19 mm, 2x panel thickness engagement, hole sizes)
- WoodWeb, Confirmat screw spacing: https://woodweb.com/knowledge_base/Confirmat_screw_spacing.html (128 mm on center, 36 mm from edges, forum statement)
- Furnica, cam lock (Minifix) guide: https://furnica.com/blogs/guides/fit-cam-lock-connectors-minifix-guide (15 mm bore, 12.5/14.5 mm depth, 8 mm edge bore, 24/34 mm bolt distance, 5 mm bolt hole, 37 mm System 32)
- Woodworking Advisor, biscuit thickness: https://woodworkingadvisor.com/how-thick-are-wood-biscuits/ (4 mm thickness, sizes, 1/2 in minimum stock)
- CutPath CAD, CNC flat-pack generator: https://dev.to/cutpathcad/free-cnc-flat-pack-plywood-furniture-dxf-generator-28-pt-dogbones-136-kg-deflection-drc-4x8-bfh (dogbone radius `bitDia/2 + 0.05`, `0.31` clamp, E = 10,500 MPa for Baltic birch, center-load deflection formula, DXF layer names, MaxRects nesting)
- The Spool List, plywood laser kerf compensation: https://thespoollist.com/tools/laser-calculator/kerf-plywood (offset by half the kerf)

## Not verified online (marked [K] or [G] in the guide)

Domino tenon sizes, dowel sizes, cross-dowel and T-nut bores, piano and flag hinge details, magnetic catch forces, cast versus extruded acrylic machining differences, acrylic notch radii, HEPA and carbon cassette conventions, blast gate and damper details, wood density, and all window bite, web and margin defaults.
