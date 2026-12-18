# Carvera Air beginner (example) projects

Reference for the example projects that ship with the Makera Carvera Air, used for 3D Anywhere CAM Mode night tests. Compiled 2026-12-17 from Makera's official pages, including the material images on each guide.

## Official list

Makera's **Carvera Air Examples Material Kit** (a free gift with the machine) lists **4 example projects**:

| # | Official project | Machine folder and files | Included in the night test? |
| --- | --- | --- | --- |
| 1 | LED Light | `Examples/LED`: `PCB-NO-UV-MASK.nc`, `PCB-UV-MASK (PART1).nc`, `PCB-UV-MASK (PART2).nc`, `ABS-Base.nc`, `ACRYLIC-XXXX.nc` (5 picture choices), `ALUMINUM-Button.nc` | Yes |
| 2 | Laser Engraving | `Examples/Laser`: `AudreyHepburn.nc` on 150 x 150 x 2 mm MDF | **No, excluded** (laser project) |
| 3 | Three-axis Relief | `Examples/Relief`: `PirateShip.nc` | Yes |
| 4 | 4th-axis Relief | `Examples/Rotation`: `NefertitiRough.nc`, `NefertitiFinish.nc` | Yes |

## 1. LED Light (four parts)

The guide says the LED light has four parts: the circuit, the base, the display light board and the touch switch.

| Part | Stock (from the guide images) | Tools | Operations | Work origin and probing |
| --- | --- | --- | --- | --- |
| Circuit (PCB) | Single side PCB 150 x 100 x 1.5 mm | No.2 30 degree 0.2 mm V-bit, No.3 0.8 mm corn bit, No.5 UV solder mask removal bit (optional) | PCB isolation, area clearing, drilling, contour cut-out with tabs; optional UV mask path splits into isolation plus clearing, then mask removal, drilling and contour | X 15, Y 10 from Anchor 1; Scan Margin; Auto Leveling 5 x 5 points, height 2 |
| Base | ABS plastic board 150 x 150 x 20 mm | No.1 3.175 x 25 mm single flute spiral, No.2 30 degree 0.2 mm V-bit | 2.5D: pockets, slots and outline with tabs (rounded base with an acrylic slot, seen in the product image) | X 15, Y 20 from Anchor 1; Auto Leveling 5 x 3 |
| Display board | Acrylic plate 150 x 180 x 4 mm | No.1 3.175 x 25 mm single flute spiral, No.2 30 degree 0.2 mm V-bit | V-bit engraving of a picture (light bulb with globe grid in the product image) plus V-groove outline that snaps off at a table edge | X 15, Y 25 from Anchor 1; Auto Leveling 5 x 5 |
| Touch switch | Aluminium plate 100 x 100 x 5 mm | No.4 3.175 x 12 mm single flute spiral for metal | 2.5D contour of a small button with tabs | X 10, Y 10 from Anchor 1; Auto Leveling 3 x 3 |

Assembly: glue the aluminium button to the side of the base, screw the PCB under the base with 4 screws, slide the acrylic into the base, plug in USB-C.

## 3. Three-axis Relief

- **Stock:** epoxy tooling board 100 x 150 x 10 mm.
- **Tools:** No.1 3.175 x 25 mm single flute spiral (roughing), No.2 30 degree 0.2 mm V-bit (finishing).
- **Operations:** 3D roughing then finishing of a pirate ship relief in one file (`PirateShip.nc`).
- **Setup:** X 3, Y 3 from Anchor 1; Scan Margin; Auto Z Probe at X 5, Y 5 from Path Origin; no Auto Leveling.

## 4. 4th-axis Relief

- **Stock:** epoxy tooling board for the 4th axis, held with corners up and down; the guide does not print the size.
- **Tools:** No.1 3.175 x 25 mm single flute spiral (roughing), No.2 30 degree 0.2 mm V-bit (finishing).
- **Operations:** rotary (A-axis) roughing, then rotary finishing, as two jobs so dust can be cleared between them. The sample model is a Nefertiti bust.
- **Setup:** X 50 from the right edge of the 4th axis headstock, Y 0; Auto Z Probe at a fixed position for roughing; no Auto Leveling; no dust shoe.

## Similar 3DA test projects (stated guesses for the night test)

| Project | Similar 3DA project |
| --- | --- |
| LED Light | Own LED lamp look-alike: PCB isolation test board about 60 x 40 mm with simple traces, pads, 4 mounting holes and an outline with tabs; ABS-style base 100 x 60 x 18 mm with a pocket, an acrylic slot and 4 screw holes; acrylic display 70 x 90 x 4 mm with an engraved light-bulb outline and a break groove; aluminium-style round touch button about 25 mm. |
| Three-axis Relief | Own low-relief model (a simple sailboat or wave relief) on 100 x 150 x 10 mm stock, 3D roughing plus finishing. |
| 4th-axis Relief | Own turned-and-carved rotary shape (a small vase or bust-like form) on square rotary stock about 35 x 35 x 80 mm (guess), rotary roughing plus finishing. |

## Sources

- Makera Wiki, Knowledge Sharing (project list and tutorial links): https://wiki.makera.com/en/knowledge-sharing
- Carvera Air Examples Material Kit: https://global.makera.com/en-ca/products/carvera-air-examples-material-kit
- LED Light guide: https://wiki.makera.com/en/Air/Manual/Air-LED-Light (video https://youtu.be/GakiriQ4G00)
- Three-axis relief guide: https://wiki.makera.com/en/Air/Manual/Air-Three-axis-relief (video https://youtu.be/7jX4fhHkPgY)
- 4th-axis relief guide: https://wiki.makera.com/en/Air/Manual/Air-4th-axis-relief (video https://youtu.be/loaVx0TT7IM)
- Laser engraving guide (excluded): https://wiki.makera.com/en/Air/Manual/Air-Laser-engraving
