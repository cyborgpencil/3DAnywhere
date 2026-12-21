# xTool D1 Pro 20W — Machine Profile, Protocol & Safety Reference

Reference notes for integrating the **xTool D1 Pro 20W** (including the `P5010154` extension kit and enclosure add-on) into 3DAnywhere CAM Laser Mode. Prepared from vendor documentation and public community protocol analyses; hardware behavior noted as **UNVERIFIED** must be confirmed on the physical machine before enabling direct browser send (`camDirectSend: true`).

---

## 1. Machine Specifications & Work Area

| Item                       | Value                                                                         | Verification             |
| -------------------------- | ----------------------------------------------------------------------------- | ------------------------ |
| Primary profile            | `xtool-d1-pro` (20W diode laser)                                              | Vendor / owner confirmed |
| Standard work area         | `430 × 390 mm` (LightBurn `.lbdev`: `430 × 400 mm`)                           | Vendor / `.lbdev`        |
| Extension kit (`P5010154`) | `430 × 930 mm` (`936 × 432 mm` in earlier workshop notes — open check)        | Vendor / LightBurn       |
| Workpiece Z height         | `50 mm` standard, `190 mm` with 2 risers                                      | Vendor                   |
| Z focus travel             | Manual focus lever/collar `0–6 mm` (multi-pass focus step software-supported) | Vendor                   |
| Axis kinematics            | `100 steps/mm`; X max `18000 mm/min`; Y max accel `300 mm/s²`                 | Vendor                   |
| Spindle / Power scale      | `S0..S1000`, start macro `M106 S0`, Y origin mirrored per `.lbdev`            | Vendor `.lbdev`          |
| Endstop / Safety sensors   | Limit switch, tilt sensor, flame detector, motion check                       | Vendor / community       |

---

## 2. Firmware & G-code Dialect

The D1 Pro runs ESP32 monolithic GRBL-like firmware (`ok [xTool D1Pro:ver ...]`) with four-value `MPos` reports and xTool-specific M-codes:

- **Header/setup codes (community/XCS/LightBurn profiles):** `M17 S1` (enable steppers), `M207 S1`, `M106 S0` (red-cross pointer off), `M205 X430 Y390` (work area), `M101` (flat mode; `M102` rotary), `G21`, `G90`, `G92 X0 Y0`.
- **Job control & footer:** `M4` dynamic power (or `M3` constant power fallback), `S0..S1000`, `M5` laser off, `M18` disable steppers, `M2` / `M30` end, `M22 S0|S1|S2` (resume / pause / cancel), `M108` cancel.
- **Warning:** Generic GRBL `$$` writes are disabled (`$32`/`$` settings must NOT be pushed blindly from the browser).

---

## 3. Connections & Browser Constraints

### 3a. USB Serial (CH340)

- **Chip / ID:** QinHeng CH340 (`VID 0x1A86`, `PID 0x7523`), **230400 baud** (8N1, DTR enabled). Wrong baud (such as `115200`) produces garbled text.
- **Exclusivity:** Only one host program can hold the serial port at a time.
- **Browser support:** Works on desktop Chrome and Edge via HTTPS Web Serial (`navigator.serial.requestPort`). Android Chrome has no Web Serial API support for general USB-C OTG serial use here, so mobile displays an `Unsupported browser` note pointing to Offline TF Card `tmp.gcode`. Read-only **Detect D1 (USB)** runs without requiring `camDirectSend`; active USB G-code streaming stays gated behind `camDirectSend: false` until verified on physical hardware.
- **Stream strategy:** Wait for `ok [xTool D1Pro...]` greeting, poll `?`, use send-response (wait `ok` per line) before character counting, keep `!` feed hold, `~` cycle resume, and `0x18` soft reset always accessible.

#### Read-Only Detect D1 (USB) Flow (Built)

- **Port picker:** Filter CH340 (`usbVendorId: 0x1A86`, `usbProductId: 0x7523`) first; if no device matches (`NotFoundError`), fall back once to an unfiltered `requestPort({})` listing all serial ports.
- **Open parameters:** `230400` baud, `8N1`, `dataTerminalReady: true`.
- **Strictly read-only probe:** Read startup greeting (e.g. `ok [xTool D1Pro:ver 40.31.006.01 B2]`). If no greeting/version arrives before the initial read window expires, send only `?` or `$I` (enforced by a read-only allowlist guard). Never send motion, homing, framing, or laser-fire commands (`G0`/`G1`/`G28`/`$H`/`$J`/`M3`/`M4`/`M17`/`M106`/`S`).
- **Clean close:** Always cancel/release reader and writer locks and `close()` the port in `finally` so XCS, LightBurn, or subsequent checks are never blocked.
- **Honest UI states (`CAM Mode › Laser › Connect`):**
  1. `Unchecked` (initial default — replaces the earlier hardcoded `ok:IDLE` status banner).
  2. `Detecting` (button disabled while opening at `230400` baud and listening).
  3. `Connected / Detected` (shows parsed firmware greeting/version, machine state, and `Port closed cleanly (read-only)`).
  4. `Port busy / Error` (`NetworkError` / `InvalidStateError` / timeout with hint to close xTool Creative Space (XCS), LightBurn, or another browser tab, and verify `230400` baud / USB cable).
  5. `Unsupported browser` (note for browsers without Web Serial including Android Chrome, directing mobile users to Offline TF Card `tmp.gcode`).
- **Design guesses & open checks:** See `design/DESIGN.md` §15 (`XTOOL-USB-G1..G6`) and `design/cam-mode/README.md` (`CAM-G23`). Hardware check #5 below confirms exact startup greeting and `?` / `$I` responses on physical D1 Pro firmware.

### 3b. Wi-Fi (HTTP :8080 + WebSocket :8081)

- **Ports:** HTTP API on TCP **8080**, push-only status WebSocket on `ws://<IP>:8081/`, UDP discovery on `20000` (unreachable directly from browsers; prompt for IP or `.local` hostname).
- **HTTP endpoints (community documented):**
  - `POST /cnc/data?filetype=1` — multipart G-code upload as `/tmp.gcode` on TF card (`filetype=0` writes `/frame.gcode`).
  - `GET /cnc/data?action=pause|resume|stop`, `GET /progress`, `GET /peripherystatus`, `GET /system?action=version`.
  - **NEVER call `GET /read?file=/tmp.gcode`** from the app because it triggers immediate unattended remote laser firing.
- **Status WebSocket (`ws://<IP>:8081/`):** `ok:IDLE`, `ok:WORKING_ONLINE`, `ok:WORKING_OFFLINE`, `ok:WORKING_FRAMING`, `ok:PAUSING`, `WORK_STOPPED`, and alarm prefixes `err:tiltCheck`, `err:movingCheck`, `err:limitCheck`, `err:flameCheck`.
- **Browser constraints:** HTTPS pages reaching `http://<IP>:8080` require Chrome Local Network Access (`local-network`) permission, and embedded HTTP CORS headers are **UNVERIFIED** (uploads may use `mode: 'no-cors'` while `ws://:8081` reads live status without CORS).

### 3c. Offline TF Card Fallback (Primary Verified Path)

- MicroSD/TF card jobs MUST be named **`tmp.gcode`** in the card root and started manually via the physical start button after disconnecting USB.
- **Stale file hazard:** Any pre-existing `tmp.gcode` on the card will burn immediately when the physical start button is pressed; the UI warns the user to confirm the newly downloaded `tmp.gcode` timestamp.

---

## 4. Mandatory Laser Safety Rules

1. **No remote start:** Upload / export `tmp.gcode` and frame (`<= 2%` low-power perimeter) only; physical button press required to fire the job.
2. **Pre-job confirmation:** Require explicit check-off that the operator is at the machine, enclosure is closed, exhaust/ventilation is running, and 450 nm OD laser safety goggles are worn.
3. **Never burn PVC, vinyl, or unknown plastics.**
4. **Always-visible Hold / Stop:** Keep Feed Hold (`!`) and Cancel (`M22 S2` / `/cnc/data?action=stop` / `0x18`) exposed at all times, and surface any `err:*` status alarm prominently.

---

## 5. Open Hardware Verification Checks

1. Confirm extension-kit Y travel (`430 × 930 mm` LightBurn vs `936 × 432 mm` workshop note).
2. Check whether port `:8080` returns `Access-Control-Allow-Origin` headers (`curl -i -H "Origin: https://example.com" http://<IP>:8080/ping`).
3. Verify Chrome Local Network Access prompt and USB-C OTG CH340 visibility on Android mobile devices.
4. Inspect a real XCS G-code export header (`M3` vs `M4` and startup sequence).
5. Verify read-only `$$`, `$I`, and `?` responses over `230400` baud serial.
