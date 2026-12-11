# Building Wood and Sheet-Goods Enclosures: Engineering and CAD Reference for a Parametric Enclosure Tool

This reference covers doors, vents, pass-throughs, windows, joinery and connecting hardware for enclosures built from plywood, MDF or similar sheet goods. It ends with a blueprint for a parametric enclosure tool.

## How to Read This Document

Every number carries a confidence tag so the tool author knows what is safe to hard-code.

- **[V]** Verified against a published source listed in `sources.md` (manufacturer catalog, standards-style reference or technical guide).
- **[K]** Common shop or industry convention from general knowledge. It was not independently verified in this research, so treat it as a default the user can override.
- **[G]** A guess or design default chosen for the tool. It has no authoritative source, and it is repeated in "Open Questions & Defaults".
- **[I]** Detail read from an image or diagram in a source rather than from text. Only one is used: the Hettich hinge catalog diagram (see `sources.md`).

Rule for the tool: **never hard-code a vendor dimension that has a "varies by manufacturer" note.** Put it in a hardware library record that the user can edit.

Units: millimeters are canonical internally. Inches are shown for U.S. lumber-yard reality. 1 in = 25.4 mm.

---

## 1. Sheet-Goods Reality (Why Wall Thickness Must Be a Parameter)

### 1.1 Nominal vs. actual thickness

Plywood is sanded thinner than its label. The "3/4 in" sheet from a U.S. yard is usually 23/32 in. [V]

| Nominal | Typical actual (in) | Actual (mm) | Notes |
|---|---|---|---|
| 1/4 in | 7/32 (0.219) | 5.6 | Metric "6 mm" ply is a different product, often 5.5-6.0 mm [K] |
| 1/2 in | 15/32 (0.469) | 11.9 | Metric "12 mm" is often 11.5-12.0 mm [K] |
| 5/8 in | 19/32 (0.594) | 15.1 | PS 1-22 category range 14.68-15.48 mm [V] |
| 3/4 in | 23/32 (0.719) | 18.26 | PS 1-22 category range 0.703-0.734 in (17.86-18.65 mm) [V] |
| 18 mm Baltic birch | n/a | 17.8-18.2 batch to batch | Metric, not interchangeable with 23/32 in [V] |

- Plywood is manufactured to standards that allow thickness variation of up to about 3/64 in (1.2 mm) for nominal 1/4 in and thicker. No sheet is guaranteed to be an exact thickness. [V]
- Humidity also moves thickness, so measure with calipers at several points. [V]
- A 3/4 in router bit leaves a visibly sloppy fit in 23/32 in plywood. Undersized "plywood bits" of 23/32 in and 15/32 in exist for this reason. [V]
- Recycled plywood is worse: unknown ply count, glue-line wear, warp, and thickness that varies between salvaged sheets. Expect +/- 0.5 mm or more between pieces. [G]
- 3/16 in acrylic is 4.76 mm on paper. Many suppliers sell "4.5 mm" or "5 mm" instead. Treat glazing thickness as an editable measured value too. [K]

### 1.2 Consequences for the tool

- **`t` (actual sheet thickness) is a required, user-editable parameter.** Offer presets (23/32, 15/32, 7/32, 19/32, 18 mm, 12 mm, 6 mm) but always allow typing a caliper reading.
- Every joint feature (dado width, rabbet width, slot width, hinge-cup depth, cam-bore depth, Confirmat length) must be derived from `t`, never from a nominal label.
- Offer an optional **per-panel thickness override** (`panels[i].t`) for mixed or recycled stock. Default is the global `t`.
- Offer a **fit mode** for slots and grooves: `press` (width = t), `snug` (t + 0.1), `slip` (t + 0.4). The 0.4 mm (1/64 in) slip allowance is used by a dado calculator reference. [V]
- Show a warning when the user selects a nominal label but enters a `t` that differs from the preset by more than the sheet tolerance (about 1.2 mm).

### 1.3 Weight planning

- Birch plywood is roughly 650-700 kg/m3, so one 18 mm full sheet (1.22 x 2.44 m) weighs about 35-37 kg. [K]
- Glazing density: acrylic about 1.19 g/cm3, polycarbonate about 1.2 g/cm3, glass about 2.5 g/cm3. [K]
- The tool should sum panel volumes x density for a total weight. That number feeds caster sizing (section 8).

---

## 2. Wood Joinery Techniques

### 2.1 Choosing a method

| Method | Tools | Strength | Good for | Parametric notes |
|---|---|---|---|---|
| Butt + glue + screws | Drill | Fair | Quick boxes, hidden joints | Simplest cut list; needs edge screws or pockets |
| Pocket holes | Pocket jig | Good | Face-visible-from-inside boxes | Screws sized to `t`, 15 degree angle |
| Rabbet | Router, table saw | Good | Back panels, top/bottom to sides | Depth about `t/2`; width = mating thickness |
| Dado / housing | Router, dado stack | Very good | Shelves, tops/bottoms, drawers | Depth `t/3` to `t/2`; width = mating thickness |
| Box / finger joint | Table saw jig, CNC | Very good | Visible corners | Finger width about `t`; odd finger count |
| CNC tab-and-slot | CNC router, laser | Good with glue | Flat-pack, knock-down | Dogbone or T-bone relief required |
| Dowels | Jig, drill | Good | Alignment, hidden | Dowel diameter about `t/3` to `t/2` |
| Biscuits | Biscuit joiner | Alignment mostly | Panel glue-ups, light carcass | #0, #10, #20 |
| Floating tenon (Domino) | Domino joiner | Excellent | Strong hidden joints | Tenon thickness about `t/3` |

### 2.2 Butt joint with glue and screws

- Simplest joint: panel A's edge meets panel B's face. Add glue plus screws, pockets, Confirmats or corner hardware.
- End grain does not hold screws well in plywood edges. Use coarse-thread screws or Confirmats, and pre-drill. [K]
- Cut-list rule: the panel that is "between" is shorter by `2t`. See section 9.3.

### 2.3 Pocket-hole joints

- Jig angle is 15 degrees. [K]
- Screw length follows the material thickness being drilled, not the stack. [V]

| Actual thickness | Screw length | Jig setting |
|---|---|---|
| 1/2 in (12 mm) | 1 in (3/4 in if the tip shows) | 1/2 |
| 5/8 in (16 mm) | 1 in (1-1/4 in in some charts) | 5/8 |
| 3/4 in (18-19 mm) | 1-1/4 in (32 mm) | 3/4 |
| 1 in (25 mm) | 1-1/2 in | 1 |

- Use coarse-thread screws in plywood, MDF and softwood. Fine thread is for hardwoods. [V]
- Rule of thumb: screw length = thickness + 5/8 in (about 16 mm), giving about 1/2 in engagement in the mating piece. [V]
- 23/32 in plywood still uses the 3/4 in jig setting. [V]
- Pockets go on the hidden face. Space them roughly every 150-200 mm and keep the end pocket 25-40 mm from the corner. [G]

### 2.4 Rabbet joint

- A rabbet is a step cut along an edge. Typical depth is half the receiving panel's thickness (`t/2`) for carcass corners. [K]
- Back-panel rabbet: width equals the back's measured thickness (+ clearance); depth about `t/2`.
- The rabbet gives glue surface on two faces and registers the parts square.

### 2.5 Dado (housing) joint

- Depth is about one third of the receiving panel's thickness and never more than half. For 3/4 in sides that is about 1/4 in (6 mm). Maximum is about 3/8 in. [V]
- Width equals the **actual** thickness of the shelf or panel being housed. [V]
- A through dado is visible at the front edge. A stopped dado ends short of the front, and the housed panel then needs a notch at its front corner. [V]
- Glue fixed panels; use a slip fit without glue only for removable panels. [V]
- A groove (with the grain) for a 1/4 in back or bottom is typically 1/4-3/8 in deep (6-10 mm). [V]

| Side thickness | Depth at 1/3 | Maximum (1/2) | Wood left at 1/3 |
|---|---|---|---|
| 1/2 in | 5/32 in | 1/4 in | 11/32 in |
| 5/8 in | 7/32 in | 5/16 in | 13/32 in |
| 3/4 in | 1/4 in | 3/8 in | 1/2 in |
| 1 in | 11/32 in | 1/2 in | 21/32 in |

(Values from the dado calculator reference. [V])

### 2.6 Box (finger) joint

- Fingers are about as wide as the stock is thick, with an odd count so both ends start and finish with the same parity. [K]
- Finger width `f` is chosen so `n = (L) / f` is an odd integer; the tool should adjust `f` slightly to fit rather than leaving a partial finger. [G]
- Finger length equals the mating panel's thickness `t` (through joint).
- For CNC cutting, inside corners need relief (section 2.8).

### 2.7 CNC and laser tab-and-slot

- Tab length equals the mating thickness `t` for a through tab, or `t - 0.5` for a blind tab. [G]
- Slot width = `t` + clearance. Press-fit clearance is typically 0 to 0.15 mm, a loose slip fit 0.2-0.4 mm. The best value depends on the machine and kerf, so make it a parameter. [G]
- Laser kerf compensation: offset every cut line by half the measured kerf, outward on part outlines and inward on holes and slots. [V]
- Fixed-slot DXFs split veneers or rattle because actual birch ply varies about 17.8-18.2 mm batch to batch. Drive slot width from the measured `t`. [V]
- Tab spacing for a long edge: one tab every 60-120 mm, with at least 15 mm from the corner to the first tab. [G]

### 2.8 Dogbone and T-bone relief for round router bits

A round bit cannot cut a sharp inside corner. A 1/4 in (6.35 mm) bit leaves a 3.175 mm radius in a slot corner, so a square tab will not seat. [V]

- **Dogbone:** circular relief at each inside corner, center offset along the 45 degree diagonal. Source formula: `r = bitDia / 2 + 0.05 mm`, circle center at `corner +/- (r / sqrt(2), r / sqrt(2))`. [V]
- Clamp the relief so opposing corner arcs never touch: `r <= 0.31 * min(slotW, slotH)`. [V]
- **T-bone:** relief extends the slot along only one axis, so the notch hides behind the mating tab. It is cleaner looking but needs the relief direction chosen per slot. [K]
- Minimum slot width must exceed the bit diameter plus the dogbone relief, otherwise the slot cannot be cut. Validation rule in section 9.4.
- For laser or waterjet, no relief is needed. Use a small corner radius (0.1-0.2 mm) or none. [K]

### 2.9 Dowels, biscuits and floating tenons

**Dowels** [K]
- Common: 8 mm (5/16 in) dowel for 18-19 mm stock, 6 mm for 12 mm stock. Rule of thumb: diameter = `t/3` to `t/2`.
- Hole depth about 12-16 mm on each side for an 8 mm x 30-40 mm dowel; allow 1-2 mm extra depth for glue relief.
- Space dowels 100-150 mm apart. Use a doweling jig or CNC drill pattern.

**Biscuits** [V]
- All standard biscuits are about 4 mm (5/32 in) thick. Only length and width change.
- #0: about 44-48 x 14-16 mm. #10: about 53-56 x 19-22 mm. #20: about 56-60 x 23-25 mm.
- Minimum stock thickness is about 1/2 in (12.7 mm). Under that, use splines or pocket screws instead.
- Use #0 for 1/2-3/4 in stock and #10 for 3/4-1 in stock.
- Biscuits mostly align; for structural joints dowels or tenons are stronger. [V]

**Floating tenon (Domino-style)** [K]
- Tenon thickness is about one third of the stock, so 5-6 mm for 12-15 mm stock and 6-8 mm for 18-19 mm stock. Tenon mortises are slotted holes, easy to model as obround cutouts.
- Space tenons 100-150 mm apart and keep them 25-40 mm from the corner. [G]

---

## 3. Connecting and Knock-Down (KD) Hardware

### 3.1 Confirmat (one-piece KD screw)

- Standard for carcass work: **7 x 50 mm for 16-19 mm panels**; 5 x 40 or 5 x 50 mm for thin stock from 12 mm; 7 x 70 mm for 22 mm and thicker. [V]
- Three-step drilling for a 7 mm Confirmat: 10 mm head recess (or a 15 mm countersink), 7 mm clearance hole through the face panel, 4-5 mm pilot in the receiving edge. Pilot is slightly deeper than the screw's thread length. [V]
- Pilot cut depth is about 40 mm for 5 mm screws and 50 mm for 7 mm screws. [V]
- Strength rule: the screw should reach at least 2x the panel thickness into the edge. A 24 mm panel wants a 70 mm screw. [V]
- Spacing: a woodworking forum cites an AWI guideline of no more than 128 mm on center and no more than 36 mm from each edge (cabinet-shop practice, not a verified standard). [V as forum statement, treat as a default]
- Edge hole is centered on the panel thickness. Drill square to the face; a 1-2 degree error tilts the screw. [V]
- In plywood, do not ream the hole oversize. Over-tightening splits veneers. Use a clutch. [V]

### 3.2 Cam-lock / Minifix-style fasteners

- Two parts: a **cam housing** in the panel face and a **bolt** screwed into the mating panel's edge. [V]
- Cam housing bore: 15 mm diameter. Depth is about 12.5 mm in 16 mm stock and 14.5 mm in 19 mm stock. [V]
- Edge bore: 8 mm diameter, centered on the panel thickness, drilled square to the edge so it breaks into the cam bore. [V]
- Bolt distance from the panel edge to the cam bore center: **24 mm or 34 mm** depending on the bolt length. [V]
- Bolt hole in the mating panel: 5 mm, about 11-13 mm deep, for direct-thread (Euro) bolts. Metric M6 bolts use an 8 mm hole and a threaded insert or dowel nut. [V]
- System 32 puts the first hole 37 mm from the front edge, with 32 mm pitch. [V]
- In 18 mm plywood a 15 mm bore at about 14.5 mm deep leaves only about 3.5 mm of face veneer. Stay within the manufacturer's depth and check the face. [G]

### 3.3 Threaded inserts, barrel nuts, cross dowels, T-nuts

- **Threaded inserts + machine screws:** best for repeated assembly and for mounting fans, hinges, and panels. Hole size depends on the insert (hammer-in, screw-in, or Euro-style). Use the insert's datasheet; do not hard-code. [K]
- **Barrel nuts / cross dowels:** a cross hole across the panel intercepts a bolt entering the end or face. Typical 10 mm cross hole for an M6 bolt (6 mm bolt hole). Varies by maker. [K]
- **T-nuts:** hammer-in or pronged nuts on the back of a panel. An M6 T-nut commonly sits in an 8 mm bore. Varies by maker. [K]
- Always keep these fasteners at least 10-12 mm from panel edges and from other bores in plywood. [G]

### 3.4 Brackets, cleats, glue blocks, French cleats, edge banding

- **Corner brackets / angle cleats:** quick and strong inside corners. Use screws shorter than the combined thickness. [K]
- **Glue blocks / corner blocks:** triangular or rectangular strips glued along inside corners. Good for reinforcing a butt-jointed back or door frame. [K]
- **French cleat:** two 45-degree beveled strips, one on the wall and one on the panel, for hanging. The cleat is usually at least 3/4 in thick and holds heavy loads. [K]
- **Edge banding:** iron-on veneer or PVC covers plywood edges. It adds 0.4-3 mm to the finished edge. Do not alter the cut list if banding is thin, but record it in the BOM and bump panel size if it is thick (PVC/ABS banding). [K]

### 3.5 Hardware library schema (for the tool)

Keep every fastener as an editable record:

```
Fastener {
  id, name, type: confirmat|cam|insert|barrel|tnut|bracket|dowel|biscuit|domino|screw,
  holes: [{ diameter, depth, offsetFromEdge, pitch, face: "face"|"edge" }],
  minPanelT, maxPanelT, minEdgeDistance, minSpacing, maxSpacing,
  supplierNote
}
```

---

## 4. Carcass Squaring and Anti-Racking

- A rectangular plywood box racks (distorts into a parallelogram) unless something resists shear. The back panel is the single biggest racking resistor. [K]
- **Back panel in a rabbet or groove:** glued and screwed or nailed into a rabbet, it squares the carcass and ties all four edges. Best option. Back thickness is usually 1/4 in (about 5.6-6 mm). [K]
- **Overlay (nailed-on) back:** screwed to the rear edges. Simpler, but needs closely spaced fasteners (about every 100-150 mm) to resist racking. [G]
- **Stretchers / aprons / rails:** 2-3 in (50-75 mm) wide strips across the top and bottom front and rear, doubling as screw anchor points for tops and hardware. Use these where an open back or a large rear opening exists (for example a vented or fan-mounted back). [K]
- If the back panel has large cutouts (vents, pass-throughs), add stretchers or leave a wide solid frame around the cutout. See cutout margin rules in section 9.4.
- Check diagonals: with a tape, the two diagonals of the carcass front must match within about 1-2 mm before glue sets. [K]
- Doors with large windows (a frame-and-glazing door) also rack. Use mitered/halved corners or corner gussets. [G]

---

## 5. Doors

### 5.1 Door styles

| Style | How it sits | Notes |
|---|---|---|
| **Inset** | Flush inside the opening | Needs reveal (gap) on all four sides; hardest to fit |
| **Full overlay** | Covers the carcass edge | Forgiving; typical Euro-hinge default |
| **Half overlay** | Two doors share one partition | Each door covers half the partition thickness |
| **Single door** | One leaf | Hinge on left or right |
| **French (double) doors** | Two leaves meeting in the middle | Center gap equal to reveal |
| **Sliding / bypass** | Panels slide in a track | No swing space; needs rabbeted or grooved track |
| **Lift-off / removable panel** | Held by cleats, turnbuttons, magnets or flag hinges | Good for service access and top lids |

### 5.2 Reveal and gap tolerances

- Target reveal around the door is **2-3 mm (about 1/8 in)**, consistent on all sides. [V]
- The minimum reveal that a hinge physically allows depends on door thickness, hinge cup distance and door edge radius. Example from the Hettich 110 degree hinge table: 18 mm thick door, 3-5 mm cup distance gives about 0.6 mm minimum reveal, 19 mm gives about 0.8 mm. A square (0 mm radius) edge adds about 0.4 mm; a 3 mm radius subtracts about 0.6-0.8 mm. [V] (table read as text and confirmed in the rendered page image [I])
- So a 2-3 mm reveal is safe for 18 mm plywood doors with standard Euro hinges. Allow a smaller reveal only when checking a specific hinge datasheet.

### 5.3 European concealed (cup) hinges

**Cup bore**
- Cup diameter: **35 mm**, flat-bottomed (Forstner bit, not a spade). [V]
- Cup depth: about 11.6 mm (Hettich) to 13 mm (Blum). The hinge's own datasheet governs. [V]
- Door thickness range: typically 15-25 mm for Hettich 110 degree, and up to 26 mm for the Blum 110 degree. Thicker doors need special hinges. [V]
- Cup distance **C** (door edge to the edge of the 35 mm hole): 3-7 mm range (Blum), with 3-6 mm typical. [V]
- Cup center from the door edge: `C + 17.5 mm`. For C = 4 mm that is 21.5 mm. [V]
- Hinge position along the door height: usually 100-150 mm from the top and bottom edges. Keep clear of shelves and rails. [V]
- Mounting-plate screw pattern on the carcass: 45 mm between the two holes, about 9.5 mm behind the cup center line. [V]
- System 32 plate line: 37 mm from the front edge. [V]
- On the hinge arm, a wood screw or Euro screw goes into a 5 mm pilot. Plywood edges hold press-in dowels well. [V]

**Overlay formulas**

Overlay is how far the closed door covers the carcass edge.

- Blum form: `Overlay = FD + C - H`, where `FD` is the hinge's fixed distance, `C` is the cup distance (boring distance), and `H` is the mounting-plate height. [V]
  - Blum CLIP top 110 degree: `FD = 11 mm` full overlay, `FD = 1.5 mm` half overlay. [V]
  - Plates are commonly 0, 3, 6, 9 mm; changing one plate step changes overlay by 1 mm per mm. [V]
  - Example: full overlay, C = 5 mm, plate 0 mm gives 16 mm overlay. On a 3/4 in (19 mm) panel that leaves about 3.1 mm of edge showing. [V]
  - Two half-overlay doors on one shared 3/4 in panel each cover 6.5 mm. [V]
- Hettich form (Sensys 110 degree, drilling pattern TH 52 x 5.5): `D = C + B - A`, where `D` is the plate distance, `A` is the overlay, and `B` is 12.5 mm for full overlay and 3 mm for half overlay. For inset: `D = C - 4 mm + F` (F = reveal). [V][I] (A Hettich Intermat table prints `C + 12.5`, `C + 3` and `C - 3.5`, so constants vary by hinge model.)
- Titus form for inset/hinge position: `A = B + X - 16`, where `X` is a multiple of 32 mm. [V]
- **Tool rule:** store `FD` (or `B`) per hinge model in the hardware library, with presets for full, half and inset. Compute plate height `H` or `D` from the desired overlay and cup distance.

**Door width from overlay (frameless carcass)**
- Single full-overlay door: `leafW = W_i + 2A`, where `W_i` is the clear opening width and `A` is the overlay. Edge showing per side = `t - A`. Example in section 9.6. [G derived]
- French double full overlay: `leafW = (W_i + 2A - g) / 2`, with `g` = center gap (2-3 mm).
- Half overlay on a center partition of thickness `t_p`: each leaf covers `A_half = (t_p - g) / 2` on the partition.
- Inset: `leafW = W_i - 2g` (single) or `(W_i - 2g - g_c) / 2` (double). `leafH = H_i - 2g`.

**Hinge count** (Blum U.S. catalog table, count set by whichever of height or weight demands more) [V]

| Hinges | Door height | Door weight |
|---|---|---|
| 2 | up to 40 in (1016 mm) | under 15 lb (6.8 kg) |
| 3 | 40-60 in | 15-30 lb |
| 4 | 60-80 in | 30-45 lb |
| 5 | 80-100 in | 45-60 lb |

- Those counts apply to doors up to about 600 mm wide; add one hinge for wider doors (guidance goes to 650 mm). The span between the outer hinges should exceed the door width. Include the handle weight. [V]
- Top-hinge pull-out load: `F = W * (w / 2) / s` where `W` = door weight, `w` = door width, `s` = hinge span. [V]
- Note the European guidance in the same source is stricter: 2 hinges for 4-6 kg, 3 hinges for 6-12 kg. Use the stricter table for heavy glazed doors. [V]

**Adjustment** (all concealed hinges): side adjustment roughly +3/-0.5 mm (varies), depth +4/-0 mm, height +/- 2 mm. [V from Titus; varies by maker]

### 5.4 Butt (mortise) hinges

- The mortise depth equals one hinge leaf thickness so the door closes flush. [V]
- Count by height: 2 hinges up to 60 in, +1 for each extra 30 in (room-door guidance, Hager). [V]
- For shop enclosures, 2 hinges (about 40-50 mm / 1.5-2 in leaves) at about 100-150 mm from each end is typical for doors up to about 900 mm tall. [K]
- Inset doors on butt hinges need the hinge barrel clearance in the reveal; leave the gap on the hinge side at least as large as the barrel throw. [K]
- Mortise width = full leaf width; plan the gap so the closed barrel does not bind. Surface-mounted (non-mortise) butt hinges need a bigger reveal. [K]

### 5.5 Continuous (piano) hinges

- Length equals the door height minus a small gap (0-2 mm per end). [K]
- Screw every 75-100 mm (3-4 in). Use pre-drilled pilots and keep screws centered in the leaf. [K]
- Supports a long lid evenly. For a top lid, fit a lid stay or gas strut so the lid does not slam. [K]

### 5.6 Lift-off, flag and removable panels

- **Lift-off hinges:** the pin is separable, so the door lifts off straight up. Hinge pin axis is vertical. [K]
- **Flag hinges:** a flag-shaped leaf on a surface-mounted barrel for a door that lifts off. [K]
- **Removable panels:** hold with turnbuttons, magnets, clips or thumb screws into inserts, with a lip or rabbet to register. Allow 2-3 mm reveal. [G]
- For acrylic or glass lids, keep the removable panel's weight under what one person can lift (about 10 kg). [G]

### 5.7 Sliding and bypass doors

- Panels slide in a **grooved track**: a groove in the top rail deeper than the groove in the bottom rail so the panel can be lifted in, then dropped into the bottom track. Typical: top groove about 10 mm, bottom groove about 5 mm. [G]
- Panel height (lift-in formula): `panelH = H_open + topGroove - liftClearance` (with `liftClearance = 2 mm`), leaving `topEngagement = topGroove - bottomGroove - 2 mm` (`3 mm` with `10 / 5 mm` grooves). **Note / open question:** the earlier literal formula `opening height + top groove depth - bottom groove depth - 2 mm` would drop below the top groove once seated; keep the lift-in formula above and verify against a sliding-door millwork reference if needed. [G]
- Groove width = panel thickness + 1-2 mm. [G]
- Two-panel bypass: `panelW = (W_open + overlap) / 2` with overlap at least 25 mm. [G]
- Track options: wood grooves with wax, plastic track strips, or aluminum track.
- No swing space needed, which makes this attractive against a wall, but only half the opening is open at once.

### 5.8 Latches, catches and seals

**Catches**
- **Magnetic catch:** common pull force 3-10 lb (1.4-4.5 kg). Place near the latch edge, top and/or bottom. Strike plate is screwed to the door. [K]
- **Ball / roller catch:** mechanical, adjustable. [K]
- **Compression / draw latches:** pull the door tight onto a gasket; select a latch whose draw range covers the gasket compression. [K]
- Euro hinges plus a magnetic catch are a common pairing. Hinges with built-in soft-close usually need no extra catch. [K]

**Gasket compression** (seal design guide) [V]
- A door seal must be large enough to fill the gap and still compress.
- Compress the seal **25-50%**. Do not exceed 50%; over-compression does not seal better and causes compression set.
- Tool formula: `closedGap = gasketT * (1 - c)` with `c` in 0.25-0.5. To size the gasket for a closed gap `g` at `c = 0.3`: `gasketT = g / 0.7`. (Algebra from the source's rule.) [G derived]
- Gaskets compress more on the hinge side. Design the hinge plates so they do not overload the seal. [V]
- Measure the actual gap at several points and use the average. [V]
- Inside corners of a gasket loop need a radius or a mitered splice; a tight radius on a big seal kinks. [V]
- Compatible materials: EPDM and TPE are common; silicone for high heat. Use PSA-backed or channel-mounted seals. [V]

---

## 6. Vents and Pass-Throughs

### 6.1 Passive vents (natural convection)

- Hot air rises. Put **intake low** and **exhaust high**, on opposite sides if possible, to create a chimney effect. [K]
- Keep intake and exhaust area roughly equal; a smaller outlet limits flow. [K]
- **Slots:** 4-6 mm wide slots with at least 1.5x slot width of material between slots (and at least 8 mm). [G]
- **Round hole arrays:** 6-10 mm holes in a staggered pattern with at least 1.5x hole diameter web. [G]
- **Louvers:** angled slats (about 45 degrees) block direct line of sight and light. In plywood, the usual route is a separate 3D-printed or ripped-slat louver panel mounted over a rectangular cutout. [K]
- **Light and sound baffles:** a labyrinth with at least two 90 degree turns lined with foam. Gap between baffles at least equal to the vent width so flow is not choked. [G]
- For fume or heat management on an enclosure, passive venting alone is weak. See active fans below.

### 6.2 Axial (PC-style) fan mounts

Nominal size is the square frame width. Mounting hole spacing is center-to-center between adjacent holes. [V]

| Fan | Frame | Hole spacing (c-c) | Hole to frame edge | Typical thickness |
|---|---|---|---|---|
| 80 mm | 80 x 80 | **71.5 mm** | 4.25 mm | 25 mm |
| 92 mm | 92 x 92 | **82.5 mm** | 4.75 mm | 25 mm |
| 120 mm | 120 x 120 | **105 mm** | 7.5 mm | 25 mm (slim 15 mm) |
| 140 mm | 140 x 140 | **124.5 mm** | 7.75 mm | 25 mm |

- "Hole to frame edge" is `(frame - spacing) / 2`, calculated here. For the 92 mm fan the source states 4.75 mm. [V / derived]
- Some 140 mm fans use about 130 mm spacing, and a few fans (e.g., Noctua NF-A15) use the 120 mm pattern. **Always allow overriding the hole spacing.** [V]
- A 140 mm fan will not fit a 120 mm pattern, but some cases offer slotted hybrid mounts that accept both. [V]
- **Mounting hole diameter:** about 4.3 mm, with an 8.5 mm x 2 mm countersink in the example grille. Fans take M4 or self-tapping screws. [V]
- **Airflow opening (round cutout):** the fan's inner opening is about 116-118 mm for a 120 mm fan. A 4.5 in hole saw (114 mm) is slightly small. Cut about 116-117 mm. Too small causes turbulence and noise; slightly large is fine. [V]
- Suggested cutout diameters (frame minus about 3-5 mm): **80 mm fan about 76 mm, 92 mm about 88 mm, 120 mm about 116 mm, 140 mm about 136 mm**. Only the 120 mm figure is source-backed; the others follow the same ratio and must be checked against the chosen fan's datasheet. [V for 120, G for the rest]
- Add a 1-2 mm foam gasket between fan and panel to cut vibration noise. Put the fan on the interior face so the frame hides the cutout edge, or recess it with a pocket equal to the fan thickness. [K]
- Add a guard grille: openings of about 12 mm or less are a common finger-guard rule of thumb. [K]
- Fan direction: air moves from the label side toward the spoke side on most fans; the tool should include an intake/exhaust arrow in the drawing. [K]

### 6.3 Duct flanges and ports

Nominal sizes: 3 in (75 mm), 4 in (100 mm), 6 in (150 mm). [K]

- Duct and collar sizes are labeled by nominal diameter. A 4 in collar is about 101.6 mm (4.00 in) OD (the steel duct catalog lists 4 in = 101.6 mm). [V]
- Cut a through-port about nominal + 1 to 2 mm for a slip-through collar. For a screw-on flange, the cutout is the flange's throat diameter. [G]
- Flange plate: square or round, about nominal + 40-60 mm across, 4 corner screws. Three-dimensional printed or turned flanges are common. [G]
- For 3D-printer enclosure extraction, 4 in (100 mm) inline fans are the common size. Dust-collector duct flow figures (about 350 CFM at 4 in) are for chips, not fumes, and are not a design target here. [V for the dust figure]
- Use **flexible duct clamps** or hose clamps; keep the port off ply edges (see margin rule).

### 6.4 HEPA and activated-carbon filter cassettes

- A cassette is a slide-in frame holding a filter, guided by dados or by rails on the inside of the cabinet. [K]
- Typical sequence in a recirculating box: **pre-filter -> HEPA (particles) -> activated carbon (gases/odors) -> fan**. A HEPA does not remove fumes and gases; carbon does that. [K]
- Slot width = filter thickness + 1 mm. Seal the filter perimeter with foam gasket so air cannot bypass. [G]
- Cassette access: front or top door, or a slot on the side with a cover plate. Provide clearance equal to the filter height + 5 mm to slide it out.
- Filter dimensions vary by product; make `filter.w`, `filter.h`, `filter.d` parameters. [K]

### 6.5 Dampers and blast gates

- **Backdraft damper (flap):** prevents air flowing back through an unused port. Mounts in the duct. [K]
- **Blast gate:** a sliding gate in a duct, sized for the duct (3/4/6 in). A gate needs a slot through the duct, not the panel. [K]
- For an enclosure the usual pairing is exhaust port + inline fan + backdraft damper.

### 6.6 Cable glands

- The panel hole is the gland's thread OD **plus 0 to 0.2 mm**. The gland seals on a flat face around the hole, not in the thread. [V]
- Typical holes. [V]

| Thread | Hole (mm) | Thread | Hole (mm) |
|---|---|---|---|
| M16 x 1.5 | 16.0-16.2 | PG7 | 12.5-12.7 |
| M20 x 1.5 | 20.0-20.2 | PG9 | 15.2-15.4 |
| M25 x 1.5 | 25.0-25.2 | PG11 | 18.6-18.8 |
| M32 x 1.5 | 32.0-32.2 | PG13.5 | 20.4-20.6 |
| M40 x 1.5 | 40.0-40.2 | PG16 | 22.5-22.7 |
| M50 x 1.5 | 50.0-50.2 | PG21 | 28.3-28.5 |

- **PG sizes are not whole millimeters.** Do not round a PG hole to a metric hole; PG9 vs M16 differ by 0.8 mm. [V]
- **Wall thickness trap:** the gland's thread must stick out the far side far enough for a locknut. Many gland threads are shorter than an 18 mm plywood wall. For a thick wall, counterbore a recess on the outside so the remaining web is thin, or mount the gland on a thin plate (3-6 mm) let into the panel. [V rule, plywood application is a design inference]
- Leave room for the wrench: M20 across-flats is 22 mm, and neighboring holes need clearance for a spanner. [V]
- Keep a flat sealing annulus around the hole; keep holes away from edges and folds; deburr both faces. [V]

### 6.7 Brush grommets and cord pass-throughs

- Round desk-style grommets typically need a **60 mm or 80 mm** hole. [V]
- Rectangular brush-strip pass-throughs are common for harness bundles; make `w`, `h`, `cornerRadius` parameters. [K]
- For a printer enclosure with electronics outside, the pass-through carries the stepper, heater, thermistor and fan harnesses. Size the opening to the bundle with 30-50% spare area. [G]
- Cord pass-through notches along an edge should have rounded corners (at least 3 mm radius) so cords do not chafe. [G]
- Seal pass-throughs with a brush or foam so fumes and drafts do not leak around cables.

---

## 7. Windows

### 7.1 Glazing materials

| Property | Cast acrylic | Extruded acrylic | Polycarbonate | Tempered glass |
|---|---|---|---|---|
| Clarity | Excellent | Excellent | Good | Excellent |
| Impact | Moderate | Moderate | **Very high** | Shatters into granules |
| Heat limit | About 95 C deflection (acrylic, Plaskolite) [V] | Similar, a bit lower [K] | About 132 C deflection [V] | Very high |
| Burns | Yes, readily [V] | Yes | Self-extinguishes better [K] | No |
| Machining | Cuts and engraves cleanly [K] | Gums up when routed [K] | Tough, cuts well [K] | Cannot be cut or drilled after tempering [K] |
| Thickness tolerance | Looser [K] | Tighter [K] | Tight | Tight |
| Thermal expansion | See 7.3 | See 7.3 | See 7.3 | About 0.009 mm/m-C [V] |

- The 3D-printer enclosure source warns that acrylic burns vigorously and recommends non-combustible material at the top and bottom of an acrylic enclosure; keep power supply outside and use thermal runaway protection. [V]
- Enclosure target temperatures: ABS/ASA benefit from about 35 C or more; PLA and PETG need venting because chamber temperature should stay at least 10 C below the glass transition. [V]
- For typical 3D-printer enclosure temperatures, acrylic and polycarbonate are both below their limits; polycarbonate is chosen for impact and heat margin. [V / G]

**Common thicknesses**

| Nominal | Millimeters (true) | Typical use |
|---|---|---|
| 1/8 in | 3.2 | Small windows up to about 300-400 mm span |
| 3/16 in | 4.8 (often sold as 4.5-5) | Medium windows, doors up to about 600 mm |
| 1/4 in | 6.35 | Large doors or windows up to about 900 mm |

Span limits in the last column are guesses for an unloaded cabinet window; wind or impact loads need a separate check. [G] Manufacturers publish thickness-versus-load charts (Plazcryl has one) for glazing. [V that such charts exist]

### 7.2 Mounting methods

| Method | How | Pros | Cons |
|---|---|---|---|
| **Rabbeted frame + retainer strips** | Glazing sits in a rabbet; strips or turnbuttons hold it | Removable, clean look | Needs routed rabbet |
| **Dado / slot-in panel** | Glazing slides into a groove | No visible fasteners | Cannot replace without disassembly unless a side is open |
| **Surface-mount overlap** | Glazing screwed over the opening | Simplest | Visible fasteners; needs oversize holes |
| **Picture-frame sandwich** | Two frames clamp the glazing and gaskets | Strong, serviceable | More parts |

Geometry (all parameters, defaults in brackets):

- `view` = visible opening (w x h).
- `bite` = how much wood overlaps the glazing edge [12 mm; guess for small windows]. For large glazing the Plazcryl guide lists minimum rebate depths of about 30 mm at 1000 mm panels and 40-70 mm total at 3000 mm. [V for the large-panel table; G for small windows]
- `clearance` = perimeter expansion gap per side [2 mm default].
- Glazing size: `glazW = viewW + 2*bite`, `glazH = viewH + 2*bite`.
- Rabbet recess size: `rabW = glazW + 2*clearance`, `rabH = glazH + 2*clearance`.
- Rabbet depth: `R = t_g + g_in + g_out`, where `t_g` is glazing thickness and `g_in`, `g_out` are compressed gasket thicknesses (about 1-1.5 mm each). Cap so at least 6 mm of web remains: `R <= t - 6`. [G]
- Retainer strips: about 10-12 mm wide x 6 mm, screwed every 150 mm with a turnbutton at each corner. [G]
- Glazing points (push points) hold glass in wood rabbets in classic sash work; for removable acrylic prefer retainer strips or turnbuttons. [K]
- Slot-in groove: width = `t_g` + 1 mm (gasket allowance), depth at least 8-10 mm, plus the expansion clearance. [G]
- Surface-mount: overlap at least 12-15 mm. Fastener spacing 150-200 mm along edges and edge distance at least 2x the hole diameter (and 12 mm or more). [G]

### 7.3 Thermal expansion and clearance

| Material | Coefficient | Metric equivalent | Source |
|---|---|---|---|
| Acrylic, cast | 0.000040 in/in-F | about 0.072 mm/m-C | [V] Acrylite |
| Acrylic, extruded / LED grade | 0.000044 in/in-F | about 0.079 mm/m-C | [V] Acrylite |
| Acrylic, general | 0.07 mm/m-C | 0.07 | [V] Plazcryl, s-polytec |
| Plexiglas sheet | 0.062 in/ft per 100 F | about 0.093 mm/m-C (converted here) | [V] eplastics |
| Polycarbonate | about 0.065 mm/m-C | 0.065 | [V] jtpcsheet |
| Aluminum | 0.016 in/ft per 100 F | about 0.024 mm/m-C (converted here) | [V] eplastics |
| Plate glass | 0.006 in/ft per 100 F | about 0.010 mm/m-C (converted here) | [V] eplastics |
| Glass (generic) | about 0.009 mm/m-C | 0.009 | [V] s-polytec |

- The published acrylic figures spread from about 0.07 to 0.093 mm/m-C. **Default `alpha_acrylic = 0.09 mm/m-C` (conservative), `alpha_polycarbonate = 0.07`, `alpha_glass = 0.01`; all editable.** [G]

- Acrylic moves about 3x more than metals and 8x more than glass. [V]
- `movement = length * deltaT * alpha`. Dark or colored sheets get a 1.4 safety factor for absorbed energy. [V]
- Per-side clearance: `clearance = max(1.5 mm, 0.5 * movement * SF + 0.5 mm)` with `SF = 1.4` for tinted sheets. [G derived]
- Examples (alpha = 0.09 mm/m-C): a 600 mm panel with deltaT = 40 C moves 2.2 mm total, so about 1.1 mm per side before safety factor; a 900 mm panel moves 3.2 mm total, about 1.6 mm per side. [calculated]
- The 2-3 mm perimeter clearance often quoted is a conservative default and covers cut tolerance, humidity (acrylic also swells with humidity [V]) and plywood movement. Use `clearance = 2 mm` default, `3 mm` for panels over about 800 mm or dark tint. [G]
- Fasteners through plastic: drill holes **2-3 mm larger than the screw diameter**, never exact size, and tighten only snug. [V]
- Use **neutral-cure silicone only** with acrylic. Acetic-acid (vinegar-smell) silicones and non-rigid PVC or polyurethane foam are incompatible because plasticizers migrate. [V]
- Keep any rigid sealant from bridging the expansion gap. Leave at least half the calculated gap unfilled. [V]
- Dark sheet in direct sun can be 30-50 F hotter than the air. Enclosure windows near the printer bed or a heater can see similar hot spots. [V]
- Acrylic can bow reversibly when one face is hotter or wetter than the other. [V]

### 7.4 Gaskets and grooves

- Gasket groove or seat is sized so the compressed gasket is 25-50% thinner than free, with a target of about 30%. [V for 25-50%; G for 30]
- Groove width about 1.1 x gasket width so the gasket can deform sideways. [G]
- Foam tape, EPDM bulb, silicone cord and U-channel edge trim are the usual options. Heat near the printer favors silicone. [K]

### 7.5 Cutout geometry and stress relief

- Acrylic notches: inside corners should have a radius of at least 3 mm (1/8 in), or at least the sheet thickness. Sharp inside corners start cracks, especially in cast acrylic after machining. [K]
- Drill relief holes at corners before cutting an acrylic slot; do not cut in from a sharp corner. [K]
- Polycarbonate tolerates tighter radii (at least 1.5 mm) but also benefits from rounding. [K]
- Wood cutout inside corners follow the router bit: radius at least bit radius (3.2 mm for 1/4 in). [V logic]
- Margin of wood around a window (rails and stiles): at least 40 mm, or `2*t + 5 mm`, on any panel that carries load or hinges. [G]
- Cut thin acrylic with a fine-tooth blade or laser; chipping starts cracks. [K]

---

## 8. Base Module: Drawers and Casters

Included because the common use case (a printer cabinet on a drawer base) needs it. Keep this as an optional module.

### 8.1 Base carcass

- Base height `H_b` typical 300-450 mm. [G]
- Base top panel carries the enclosure and printer. Check deflection (section 9.4).
- Plinth/kick area: recess drawer fronts and add a toe space if casters hide under the box. [K]
- Mount casters to a **double-thickness plate** or to the base's frame members, not to a single 18 mm ply edge. [G]

### 8.2 Drawer sizing

Side-mount ball-bearing slides [V]
- Needs 1/2 in (12.7 mm) clearance per side.
- `drawerOuterW = openingW - 25.4 mm`.
- Drawer height at most `openingH - 12.7 mm`.
- Drawer depth equals the nominal slide length (14, 16, 18, 20, 22 in).
- Many builders cut 1-1/16 in narrower than the opening to avoid binding. [V]

Undermount soft-close slides (Blum Tandem 563H / Salice type) [V]
- `drawerInnerW = openingW - 42 mm` (1-21/32 in).
- Side stock at most 16 mm for 563H, 17.5-19 mm for 563F (the 3/4 in version).
- Bottom panel recess 12.7 mm up from the bottom edge.
- Drawer length = nominal slide length - 10 mm.
- Vertical clearance about 21 mm total (about 6 mm above, 14 mm below).
- Cut-list simplification: butt-jointed `front/back length = drawerOuterW - 2*sideT`.
- With 3/4 in ply, either buy the 3/4 in slide version or rabbet the drawer sides to 5/8 in. [V]

Drawer fronts: `frontW = cabinetW_opening + 2*A` for full overlay (same overlay logic as doors) or `opening - 2*g` for inset; keep 2-3 mm between stacked fronts. [G]

### 8.3 Caster sizing

- Required rating per caster: `(deadWeight + maxPayload) / 3 * SF` for a four-caster cart, because uneven floors can unload one caster. Use `SF` about 1.25-1.5. [V for divide-by-three; G for SF]
- Another published form: `R = W / (C - 1)`, load divided by one fewer caster than installed. [V]
- Use two swivel plus two rigid casters, or four swivels with two locking. Locking casters matter for a printer base, which should not roll during a print. [K]
- Wheel diameter: 3 in or larger for typical shop floors; soft wheels roll quieter and absorb vibration. [K]
- Top-plate bolt pattern comes from the caster datasheet; allow a 4-hole pattern parameter. [K]
- Vibration note: a printer on casters transmits motion; a leveling-foot option and locking casters are advisable. [G]

---

## 9. Parametric CAD Tool Blueprint for 3D Anywhere (3DA)

The goal: a user types overall size and picks options; the tool builds panels with joinery, door, vent and window features; validates; and exports a cut list, BOM, per-panel files and nested sheets.

### 9.1 Recommended module structure

```
enclosure/
  params/          schema, defaults, units, presets, validation of ranges
  materials/       sheet goods library (nominal, actual, density, E), glazing library
  hardware/        hinge, latch, fastener, caster, slide, fan, gland, gasket records (editable)
  joinery/         strategy per joint: butt | rabbet | dado | box | tabSlot | dowel | biscuit | tenon
  carcass/         panel generator (sides, top, bottom, back, shelves, rails)
  doors/           door styles, hinge placement, latch placement, gasket seats
  vents/           slot/round arrays, fan cutouts, duct ports, filter cassette, baffles
  windows/         glazing sizing, rabbet/dado/overlap/sandwich features, retainers
  passthroughs/    glands, grommets, notches
  base/            plinth, drawers, casters
  rules/           structural + manufacturing validators
  outputs/         cutlist, bom, dxf, step, stl, nesting
  ui/              parameter panels, 3D preview, 2D panel view, warnings
```

Design principles for the tool:
- Pure functions from `params` to a list of `Panel` objects (2D outline + features + thickness), so exports and previews share one source of truth.
- Each joint type is a strategy returning the shape of the two mating edges and the cut-list adjustments.
- Every dimension traces to a named parameter or hardware record. No literals.
- Tag every derived number with its confidence class in code comments, using the [V]/[K]/[G] scheme above.

### 9.2 Parameter schema

```
Enclosure {
  units: "mm" | "in",
  dimensionMode: "outside" | "inside",       // outside W/D/H or inside clear payload
  W, D, H,                                    // overall (outside) size of the carcass
  payload?: { w, d, h, sideClear, topClear, backClear, frontClear },  // inverse sizing
  sheet: {
    t,                                        // ACTUAL thickness (required, editable)
    presetId?: "ply-23/32" | "ply-15/32" | "ply-7/32" | "baltic-18" | ...,
    perPanelT?: { [panelId]: number },
    density, E,                               // optional, for weight and deflection
    sheetSize: { w, h },                      // for nesting (e.g. 1220 x 2440)
    grain: "length" | "width" | "free"
  },
  tolerance: { kerf, fit: "press"|"snug"|"slip", clearance },
  joinery: {
    carcass: "butt"|"rabbet"|"dado"|"box"|"tabSlot",
    layout: "sidesThrough" | "topBottomThrough",
    dadoDepthRatio: 0.33,                     // of t, max 0.5
    rabbetDepthRatio: 0.5,
    fasteners: "pocket"|"confirmat"|"cam"|"screw"|"dowel"|"biscuit"|"domino"|"glueOnly",
    cnc?: { bitDia, relief: "dogbone"|"tbone"|"none", tabSpacing }
  },
  back: { type: "none"|"overlay"|"rabbet"|"groove", t, setback, rabbetWidthRatio },
  doors: [{
    face: "front"|"back"|"left"|"right"|"top",
    style: "inset"|"fullOverlay"|"halfOverlay"|"french"|"sliding"|"liftOff",
    count: 1|2, hingeSide: "left"|"right",
    hinge: { type: "euro"|"butt"|"piano"|"flag", model, cupC, plateH, FD, count? },
    reveal: 2.5, centerGap: 3, overlay?: number,
    latch: { type: "magnet"|"ball"|"draw"|"none", count },
    gasket?: { thicknessFree, compression: 0.3, width },
    windows?: [Window]
  }],
  vents: [{
    face, kind: "slots"|"holes"|"louver"|"fan"|"duct"|"filter",
    cx, cy,                                   // center from face bottom-left
    fan?: { size: 80|92|120|140, spacing?, cutoutDia?, thickness, grille },
    duct?: { nominal: 75|100|150, flange },
    slots?: { w, h, count, pitch, orientation },
    filter?: { w, h, d, layers }
  }],
  windows: [{
    face, cx, cy, viewW, viewH, shape: "rect"|"rounded"|"circle", cornerR,
    glazing: { material, t, tint },
    mount: "rabbet"|"dado"|"overlay"|"sandwich",
    bite, clearance, gasket: { t, compression }, retainer: "strips"|"turnbuttons"
  }],
  passthroughs: [{ face, cx, cy, kind: "gland"|"grommet"|"notch"|"brush",
                   thread?: "M20"|"PG11"..., dia?, w?, h?, cornerR? }],
  base?: {
    enabled, height, style: "plinth"|"frame",
    drawers: [{ opening: {w,h,d}, slide: "side"|"under", slideLen, front: "inset"|"overlay" }],
    casters: { count: 4, dia, loadRating, locking: 2, plateT }
  },
  output: { cutlist, bom, dxf, step, stl, nest }
}
```

Dimension convention: **ask the user which dimension reference they want** (outside carcass, inside clear, or overall including door and handle). Default is outside carcass. [G]

### 9.3 Derived panel sizing and cut-list formulas

Notation: `t` sheet thickness, `d` dado depth (`t * dadoDepthRatio`, max `t/2`), `r` rabbet depth (`t * rabbetDepthRatio`), `W_i = W - 2t`, `H_i = H - 2t`, `D_i = D - back thickness effect`.

**Layout A: sides-through (sides full height; top and bottom between)**

| Panel | Width | Height / depth | Qty |
|---|---|---|---|
| Side | D x H | | 2 |
| Top / bottom, butt | (W - 2t) x D | | 2 |
| Top / bottom, dado in sides | (W - 2t + 2d) x D | | 2 |
| Top / bottom, rabbet in sides | (W - 2t + 2r) x D | | 2 |
| Top / bottom, tab-slot / box | (W - 2t + 2t) = W if through tabs | | 2 |

**Layout B: top-bottom-through**: swap roles so the top and bottom are full width `W x D` and the sides are `D x (H - 2t [+ 2d or 2r])`.

**Shelves / dividers:** shelf width = `clear width + 2d` for dado, `clear width` for butt. Depth = `D` less any back thickness.

**Back panel**
- Overlay back: `(W - 2*setback) x (H - 2*setback)`; setback 0-2 mm. [G]
- Rabbeted back: rabbet width in the carcass = `rw` (usually `t/2`), depth = back thickness `t_b`. Back size `(W_i + 2*rw - 2*c_b) x (H_i + 2*rw - 2*c_b)` with `c_b` about 0.5 mm clearance per side. [G derived]
- Grooved back: groove width = `t_b` + fit allowance, depth about 6-10 mm, back size = `inside + 2*grooveDepth - 2*c_b`.
- If the back is inset, adjust side depth so the back is flush with the rear edge or recessed on purpose.

**Doors (full overlay example)**
- `leafW = (W_i + 2A - g_c * (leaves - 1)) / leaves`, `leafH = H_i + 2A_v`, with `A` from the hinge formula and `A_v` the vertical overlay (default same as `A`). [G derived]
- Inset: `leafW = (W_i - 2g - g_c*(leaves-1)) / leaves`, `leafH = H_i - 2g`.
- Overall depth including door: `D_total = D + t_door + gasket (compressed) + handle projection`. [G]

**Windows**: see 7.2 for glazing and rabbet sizes. A window in a door adds frame width requirements: the door must keep at least the minimum rail/stile margin.

**Edge banding:** if thick banding is used, subtract banding thickness from the panel dimension on banded edges before nesting. [G]

**Kerf in nesting:** space parts by `kerf + 1-2 mm`.

**Worked example (all numbers computed, all inputs are defaults):**
Inputs: `W=700, D=600, H=800, t=18.3, d=6, back t_b=5.6, rw=9, c_b=0.5, hinge full overlay FD=11, C=5, plate 0, g_c=3, layout A, dado joints`.

| Part | Size (mm) | Qty |
|---|---|---|
| Side | 600 x 800 | 2 |
| Top / bottom | 675.4 x 600 | 2 |
| Back (rabbeted) | 680.4 x 780.4 | 1 |
| Door leaf (French, full overlay) | 346.2 x 795.4 | 2 |

- `W_i = 663.4`, `H_i = 763.4`, `A = 11 + 5 - 0 = 16`, edge showing per side = `18.3 - 16 = 2.3 mm`.
- Top/bottom = `700 - 36.6 + 12 = 675.4`.
- Door height 795.4 mm falls in the 2-hinge band (under 1016 mm), assuming a door weight under 6.8 kg.

### 9.4 Structural and manufacturing validation rules

Present these as **errors** (cannot build), **warnings** (buildable but risky), or **info**.

| Rule | Check | Level |
|---|---|---|
| Thickness range | Warn if `t` is outside the PS 1-22 band for the selected preset (about +/-0.4 mm) | Warning |
| Dado depth | `d <= t/2` error; `d > t/3` warning | Error / warning |
| Rabbet remaining web | `t - r >= t/3` | Warning |
| Cutout edge margin | Distance from any cutout to a panel edge `>= max(25 mm, 1.5t)` | Warning, error below 12 mm |
| Cutout to joint line | Keep `>= t + 10 mm` from dado, rabbet, tab, cam-bore and pocket zones | Error |
| Cutout to cutout web | `>= 1.5 * t` or 25 mm, whichever is larger | Warning |
| Open area fraction | Cutouts removing more than 50% of a panel's face area | Warning |
| Rail/stile around a window | `>= max(40 mm, 2t + 5)` | Warning |
| Fan cutout | Mounting holes fully inside the panel; hole to edge `>= 10 mm` | Error |
| Hinge zone | No cutout within 50 mm of a hinge cup (35 mm bore + 7.5 mm each side) | Error |
| Hinge count | Compare chosen count with Blum height/weight table and width rule | Warning |
| Door reveal | `reveal >= hinge minimum reveal` (about 0.6-0.8 mm for 18-19 mm door) and `<= 5 mm` | Warning |
| Gasket compression | `0.25 <= c <= 0.5` | Warning |
| Glazing clearance | `clearance >= computed thermal clearance` | Warning |
| Glazing hole size | Screw hole in plastic = screw dia + 2-3 mm | Info |
| Corner radius vs bit | Inside corner radius `>= bitDia / 2` | Error |
| Dogbone | `r = bitDia/2 + 0.05`; `r <= 0.31 * min(slotW, slotH)` | Error |
| Slot vs bit | `slotW >= bitDia + 0.5 mm`, otherwise uncuttable | Error |
| Thin web between slots | Web `>= t` | Warning |
| Gland wall | If gland thread length `< t`, flag counterbore or thin plate | Warning |
| Fastener edge distance | `>= 10-12 mm` from panel edge for inserts, T-nuts, cams | Warning |
| Confirmat | Length `>= 2t` of edge engagement, spacing `<= 128 mm`, end distance about 30-40 mm | Warning |
| Span deflection | `delta = P*L^3 / (48*E*I)` for a center load, `I = b*t^3 / 12`; warn when `delta > L/300` [G limit] | Warning |
| Caster load | Per-caster rating `>= (total weight)/3 * SF` | Error |
| Drawer fit | Slide clearances per section 8.2; drawer height fits opening | Error |
| Door swing | Door arc must not hit an adjacent door, wall or window when swung to 90 degrees; flag if clear space `< leafW` | Warning |
| Sheet size | Every panel fits the sheet; warn if the longest part exceeds sheet length | Error |

Deflection example [calculated, E from a published Baltic birch value]: an 18.3 mm panel, 600 mm span, 600 mm wide, center load of 25 kg (245 N), `E = 10,500 MPa`, deflects about 0.34 mm. [V for E and the center-load formula]

### 9.5 Hardware counts (BOM formulas)

| Item | Count rule |
|---|---|
| Euro hinges | Per door from the Blum height/weight table, +1 if the door is wider than 600 mm |
| Hinge plates | One per hinge |
| Confirmats | `ceil(jointLength / 128) + 1` per joint, ends 30-40 mm from corners |
| Pocket screws | One per 150-200 mm of joint, minimum 2 |
| Cam fasteners | One per 150-250 mm, plus end fasteners 37 mm from the edge (System 32) |
| Dowels | One per 100-150 mm |
| Biscuits | One per 100-150 mm |
| Retainer strip screws | One per 150 mm |
| Glazing gasket | Perimeter length x 1.05 |
| Door gasket | Door perimeter x 1.05 |
| Casters | 4 (or `casters.count`) |
| Drawer slides | 2 per drawer |
| Cable glands | One per `passthrough` of kind gland, plus locknut |
| Fan screws | 4 per fan, length = panel `t` + fan frame (plus gasket) + nut/insert engagement |

### 9.6 Output deliverables

- **Cut list (CSV and printable):** part id, name, qty, L, W, t, grain direction, edge banding, material, joinery notes.
- **BOM:** sheet goods (sheet count, waste %), glazing (area, thickness, material), hardware with counts and suppliers fields.
- **Per-panel files:** DXF, STEP, STL. DXF layers (a published CNC generator uses `CUT_OUTER`, `CUT_INNER`, `SHEET_BOUNDS`) [V]; add `POCKET`, `DRILL`, `ENGRAVE`, `NOTES` layers as needed. Export closed polylines with no splines for CNC compatibility. [G]
- **Nested sheets:** MaxRects-style 2D nesting on 4 x 8 ft, 5 x 5 ft and user-defined sheet sizes, honoring grain direction and `kerf + spacing`. A published generator runs two sort heuristics and keeps the better result. [V]
- **Assembly view:** exploded view, with joint callouts and hardware locations.
- **Print summary:** parameters, warnings, total weight and caster rating, glazing sizes with expansion clearance.

### 9.7 Suggested build order

1. Parameter schema, units, material presets and the `t`-everywhere rule.
2. Carcass generator with butt, rabbet, dado and tab-slot strategies and cut list.
3. Door module: overlay math, hinge placement, French/inset/overlay, hinge count.
4. Cutouts: fan, slot, duct, gland, grommet, window (rabbet and overlay first).
5. Validators and warnings panel.
6. Base module (drawers, casters) and weight check.
7. Exports: cut list, DXF, nesting, then STEP/STL.
8. Hardware library editor and per-vendor overrides.

---

## 10. Open Questions and Defaults

These are the places where standards differ by manufacturer, source or region, or where this document guessed.

**Questions for the user or product owner**
- Which dimension does the user type: outside carcass, inside clear space, or overall including doors? (Default: outside carcass.)
- Imperial or metric first? Plywood is sold in nominal inches in the U.S. but actual sizes are metric-like. (Default: store mm, display both.)
- Which CNC bit diameter and which kerf? (Default: 6.35 mm bit, kerf 0 for CNC, 0.15 mm for laser.)
- Which hinge brand/series does the user buy? Overlay constants differ (Blum 11 mm and 1.5 mm, Hettich Sensys 12.5 mm and 3 mm). (Default: Blum CLIP-top-style constants as editable values.)
- Is the cabinet expected to be airtight, light-tight, or fume-sealed? That changes gasket, baffle and filter defaults.

**Defaults and guesses used in this document**
- **[G]** Window bite 12 mm, clearance 2 mm (3 mm for panels over 800 mm or dark tint).
- **[G]** Retainer strip 10-12 x 6 mm, every 150 mm.
- **[G]** Wood margin around windows: 40 mm or `2t + 5`, whichever is greater.
- **[G]** Cutout edge margin: `max(25 mm, 1.5t)`.
- **[G]** Fan cutout diameters other than 120 mm (76, 88, 136 mm). Verify against the specific fan.
- **[G]** Duct port diameter nominal + 1-2 mm and flange plate size.
- **[G]** Baffle spacing, vent slot widths and web minimums.
- **[G]** Span limits for glazing thickness (1/8 in about 300-400 mm, 3/16 in about 600 mm, 1/4 in about 900 mm).
- **[G]** Gasket default compression 30% (the source gives the 25-50% range).
- **[G]** Deflection limit of `L/300`.
- **[G]** Caster safety factor 1.25-1.5.
- **[G]** Recycled-plywood thickness variation of about +/-0.5 mm or more.
- **[K]** Biscuit, Domino, dowel and cross-dowel details; piano and flag hinge details; magnet pull forces; French cleat rules.
- **[K]** Cast vs extruded acrylic differences (machining, thickness tolerance) and polycarbonate machining notes. The thermal-expansion and heat numbers are sourced; the qualitative differences are not.
- **[V as forum statement]** Confirmat spacing of 128 mm and 36 mm from edges is from a woodworking forum quoting an industry standard. Treat as a default.
- **Source disagreement:** pocket screw length for 5/8 in stock is 1 in in some charts and 1-1/4 in in others. The tool should allow override.
- **Source disagreement:** Hettich inset constant is -4 mm in the Sensys page and -3.5 mm in the Intermat page. Different hinge models use different constants.
- **Not verified:** the exact 3DA technology stack, so no export-library recommendation is made. The app chooses its built-in export formats (STL, 3MF, STEP, CSV).
- **Not verified:** that the standard 4.3 mm fan hole applies to every fan; some fans use 4.0-4.5 mm holes. Make it editable.

---

## Appendix A. Quick Reference Tables

### A.1 Euro hinge cup and plate geometry

| Item | Value |
|---|---|
| Cup diameter | 35 mm |
| Cup depth | 11.6-13 mm (model dependent) |
| Cup distance C | 3-7 mm (3-6 typical) |
| Cup center from edge | C + 17.5 mm |
| Door thickness | 15-25 mm (some to 26) |
| Plate screws | 45 mm apart, about 9.5 mm behind cup center |
| Plate line | 37 mm from front edge (System 32) |
| Hinge position | 100-150 mm from door ends |
| Full overlay (Blum, plate 0, C 5) | 16 mm |
| Half overlay (Blum, plate 0, C 5) | 6.5 mm |

### A.2 Fan quick reference

| Fan | Hole spacing | Hole dia | Cutout (suggested) |
|---|---|---|---|
| 80 | 71.5 | 4.3 | 76 |
| 92 | 82.5 | 4.3 | 88 |
| 120 | 105 | 4.3 | 116 |
| 140 | 124.5 (some 130) | 4.3 | 136 |

### A.3 Dado and rabbet defaults for 23/32 in ply

| Feature | Value |
|---|---|
| Dado depth | about 6 mm (max 9 mm) |
| Dado width | actual thickness (+0.4 mm for slip fit) |
| Back rabbet width | about 9 mm (t/2) |
| Back rabbet depth | back thickness (about 5.6 mm) |
| Pocket screw | #8 x 1-1/4 in, coarse |
| Confirmat | 7 x 50 mm |
| Cam bore | 15 mm x about 13.5-14.5 mm deep |

### A.4 Use-case notes: 3D-printer enclosures

- Keep the power supply and mainboard outside. [V]
- ABS/ASA want a warm, still chamber (about 35 C or more); PLA/PETG need venting or an open door. [V]
- Wood and acrylic burn. Keep thermal-runaway protection on and consider a smoke detector. [V]
- An enclosure alone does not remove fumes; add extraction or filtration. [V]
- Polycarbonate or tempered glass are the safer windows near heat; acrylic is cheaper but combustible. [V]
