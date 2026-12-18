# Carvera Air Connection & Controller Protocol Reference (CAM v4)

Clean-room technical specification for connecting 3DAnywhere (`CAM v4`, `camV4Connect`) to a **Makera Carvera Air** (`model: CA1`) over USB serial, WebUSB-FTDI, or an external local WebSocket-to-TCP relay.

> **Licensing rule (CRITICAL):** Both Carvera Community Controller (`GPL-2.0`) and Official Makera Controller / Firmwares (`GPL-3.0`) are copyleft repositories. Community post-processor profiles carry no permissive license. **Do not copy or port controller code into 3DAnywhere (MIT).** Implement only public protocol facts (wire framing, CRC16-CCITT, commands, and status formats) from scratch.

**See also:** [carvera-air-comm-and-hardware-reference.md](../carvera-air/carvera-air-comm-and-hardware-reference.md) for the full protocol, file-transfer handshake, pin map and hardware-level command reference this spec builds on, and [wifi-bridge-setup.md](./wifi-bridge-setup.md) for the Phase 4 local WebSocket-to-TCP `2222` / UDP `3333` bridge setup contract.

---

## 1. Transports & Browser Constraints

| Path                                | Parameters / Ports                                                                                                                                         | Browser Support & Notes                                                                                                                                                                                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **USB Web Serial**                  | FTDI `FT232R` (`VID 0x0403`, `PID 0x6001` — unverified on Air unit); `115200 8N1`, no flow control                                                         | Desktop Chrome/Edge HTTPS. Open toggles **DTR low→high** (MCU reset, ~1 s settle, flush `\n;\n`). Community FW ≥ `2.1.0c` supports temporary `baud <rate>` (falls back to `115200` after ~15 s idle). Mobile OTG `navigator.serial` support is hardware-dependent (unverified). |
| **WebUSB-FTDI (fallback)**          | Claim FTDI vendor interface via WebUSB                                                                                                                     | Optional mobile browser fallback when OS serial service does not enumerate FTDI COM ports (strip 2-byte FTDI status headers per USB packet).                                                                                                                                    |
| **Wi-Fi via external WS→TCP relay** | Machine TCP server **port 2222**; UDP discovery broadcast **port 3333** (`<name>,<host>,<tcp_port>,<busy>`); UDP **4444**; single network client at a time | Normal browsers cannot open raw TCP sockets or UDP broadcast listeners. Static PWA connects to an external local WebSocket relay (`ws://localhost:8222` or LAN relay) with framing/CRC in 3DAnywhere JS.                                                                        |
| **Offline fallback (verified)**     | Save `.nc` directly                                                                                                                                        | Always active when `camDirectSend: false` or offline.                                                                                                                                                                                                                           |

---

## 2. Wire Protocols (`M485` Mode Detection)

`M485` reports active wire protocol; `M485.1` selects Smoothie legacy text; `M485.2` selects Makera Framed (default since Community FW `2.2.0c`; `config-set sd protocol <mode>` persists).

### 2a. Makera Framed Binary Layout (`0x8668 ... 0x55AA`)

- **Packet layout:** `header(2B = 0x8668)` | `len(2B big-endian = 1 + N + 2)` | `type(1B)` | `payload(N <= 8200)` | `CRC16-CCITT(2B big-endian over len+type+payload, poly 0x1021, init 0)` | `footer(2B = 0x55AA)`.
- **Host → Machine frame types:**
  - `0xA1`: single realtime byte (`?`, `!`, `~`, `0x18`, jog keepalive `0x1A` / stop `0x19`)
  - `0xA2`: command line string (one per frame, no trailing newline)
  - `0xB0`..`0xB6`: framed file transfer (`0xB0` start `upload <path>`/`download <path>`, `0xB1` MD5, `0xB2` view/size, `0xB3` sequence+data 8 KB Wi-Fi / 128 B USB, `0xB4` end, `0xB5` cancel, `0xB6` retry)
- **Machine → Host frame types:** `0x81` status report, `0x82` diagnostics, `0x83`/`0x84`/`0x85` load info/finish/error, `0x90` text console fragments.

### 2b. Smoothie Legacy Text Protocol

- Newline-terminated ASCII commands + raw realtime bytes (`?`, `!`, `~`, `0x18`).
- Reserved characters inside paths/commands (`? & ! ~`) escape to `\x02 \x03 \x04 \x05`, and spaces become `\x01`.
- Legacy upload uses XMODEM-CRC (`128 B` USB / `8192 B` Wi-Fi). Framed upload transfers QuickLZ `.lz` chunks by sequence (`0xB3`); whether uncompressed upload is accepted on stock Air firmware is **unverified**.

---

## 3. Status Report & Carvera Air (`CA1`) Controller Feature Set

Bracketed status string (`?` / frame `0x81`):
`<Idle|MPos:x,y,z,a|WPos:x,y,z,a|F:cur,tar,ovr|S:rpm,tar,ovr,…|T:tool,tlo,target,collet|L:...|P:lines,%,sec,playing|A:atc|C:model,func,inch,abs|R:rot|G:wcs|W:v|H:halt>`
Parsers **must tolerate field-count variations** between Community FW `2.2.0c` and `2.3.0c` (where `S:` dropped PWM value and shifted fields).

- **Identity & SD Files:** `model` (`CA1`), `version`, `ls -e -s /sd/gcodes/`, `rm`, `mv`, `mkdir`, `md5sum`, `play <file>` (`P:` gives line/percent/sec; whole jobs run from SD card, never streamed line-by-line).
- **Execution & Safety:** `!` feed hold, `~` resume, `suspend` / `resume`, `abort`, `0x18` Ctrl-X reset, `$X` unlock.
- **Homing, Jog & WCS:** `$H` home (`A` homes last in `2.3.0c`), `$J X1 F1000` step jog, `$J -c` continuous jog (community FW keepalive `< 400 ms`), `G54`–`G59.3`, `G10 L20 P0 X0 Y0 Z0` Set Zero.
- **Spindle & Manual Tooling (`CA1`):** `M3 S<rpm>` clamped **`<= 13,000 RPM`**, `M5` off, `$O S%` / `M223 S%` override. Carvera Air has **no ATC** — `M6 T<n>` prompts physical operator button confirmation (`T0` wired Z, `T999990+` 3D probe), `M491` tool length setter.
- **Probing & Auto-Level:** `M495` (margin/Z/auto-level grid), `M495.3` XYZ block, `M370` clear level map, `M460–M469.6` community 3D-probe macros (crash-protected for probe tool IDs).
- **Settings & Lights:** `config-get-all -e`, `config-set sd <key> <val>`, `M821`/`M822` enclosure light, `M337` Air LED bar.

---

## 4. Safety & Open Hardware Checks

- **Safety gates:** Require operator presence confirmation before `play`, disable Jog and `play` whenever status is `H:` halted / `Alarm` or `camDirectSend: false`, never auto-start after reconnect, and require 450 nm goggles before laser commands (`M321`–`M325`).
- **Open checks before enabling `camDirectSend: true`:**
  1. Confirm Air USB bridge chip VID:PID (`0403:6001` FT232R vs variant) and physical connector on the unit.
  2. Test Chrome Web Serial & WebUSB-FTDI enumeration over USB-C OTG on mobile hardware.
  3. Confirm active firmware and controller versions (`2.2.0c` vs `2.3.0c`) and lockstep compatibility.
  4. Verify whether framed upload accepts uncompressed `.nc` or requires QuickLZ `.lz`.
  5. Confirm Air laser module (`M321`/`M322`/`M325`) behavior if attached.
