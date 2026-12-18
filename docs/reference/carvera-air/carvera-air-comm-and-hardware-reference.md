# Makera Carvera Air — Communication Protocol & Hardware-Level Control Reference

Verified directly from `Carvera-Community/Carvera_Controller`, `Carvera-Community/Carvera_Community_Firmware`, `hagmonk/carvera-cli`, and the Carvera Community GitBook documentation.

## 1. Transports & Connection Setup

### USB Serial

- **Hardware bridge:** External FTDI USB-to-UART serial bridge into LPC1768 UART0 (standard FTDI VID `0x0403`; exact PID varies by FTDI chip—`Carvera_Controller` lists any USB serial port reporting a `VID:PID` and remembers `VID:PID` + USB serial string across port renumbering).
- **Serial settings:** `115200` baud default, `8N1`, no flow control (`xonxoff=False`, `rtscts=False`), `0.3 s` timeout.
- **Open handshake:** `DTR = 0` -> sleep `0.5 s` -> flush input -> `DTR = 1` -> sleep `0.5 s` -> send `\n;\n`.
- **Runtime baud boost (Community FW >= 2.1.0c):** Send `baud <rate>` (`1`–`4000000` bps, e.g., `baud 1500000`), then immediately reopen host serial at `<rate>` with `DTR=False, RTS=False`. Reverts to `115200` after ~15 s of serial RX inactivity.
- **Reset caveat:** Community Controller blocks `reset` over USB (power-cycle instead; `reset` works over Wi-Fi).

### Wi-Fi / Network

- **Hardware:** `M8266WIFI` (ESP8266-based SPI Wi-Fi module) wired to LPC1768 `SSP1` (`nCS = P0.6`, `nRESET = P2.10`). Runs in STA mode on LAN or SoftAP (the module's fixed factory-default gateway address).
- **LAN discovery:** Machine broadcasts UTF-8 CSV beacon to **UDP port `3333`** (`udp_send_port`, default `3333`; machine also binds `udp_recv_port` default `4444`):
  `<machine_name>,<ip>,<tcp_port>,<busy>` (`busy=1` if `client_num > 0`).
- **Connection:** Raw **TCP stream (`SOCK_STREAM`) to `<ip>:2222`** (no HTTP/WebSocket). Enable `TCP_NODELAY = 1`.
- **Keepalive & single-client limit:** Firmware auto-disconnects idle TCP clients after `tcp_timeout_s` (default `10 s`)—clients must poll continuously (e.g., `?`). Effectively single active controller (`busy=1` while connected).

### Model Identification

- Query via `model` console command or `C:` field in status reports: `1` = Carvera (`C1`), `2` = Carvera Air (`CA1`), `3` = Makera Z1 (`Z1`), `4` = Z1 Pro (`Z1PRO`).
- C1 and CA1 share identical USB/Wi-Fi wire protocols; differences are hardware/command-level (Air omits ATC, vacuum, and air-assist headers; uses manual tool change `M490.2` instead of `M490.4`).

## 2. Dual Wire Protocol & Framing (Community FW >= 2.2.0c)

Base firmware is a Smoothieware v1 fork supporting two wire protocols:

1. **`makera` (default in 2.2.0c+):** Binary CRC-16/CCITT framed protocol.
2. **`smoothie`:** Classic newline-delimited Smoothieware ASCII.

- **Autodetect:** Flush RX, send raw ASCII `echo echo\n` up to 3 times (`0.1 s` wait each). Plaintext reply containing `echo` -> `smoothie`; 3 timeouts -> `makera`.
- **Switching:** `M485` (report), `M485.1` (runtime `smoothie`), `M485.2` (runtime `makera`), `config-set sd protocol smoothie|makera` (persist boot default).

### Makera Binary Frame Layout (Big-Endian)

`Header (2B: 0x8668) | Length (2B) | Type (1B) | Payload (N bytes) | CRC-16/CCITT (2B) | Footer (2B: 0x55AA)`

- `Length = 1 (Type) + N (Payload) + 2 (CRC)`, max `8200`.
- **CRC-16/CCITT:** poly `0x1021`, init `0x0000`, computed over `Length + Type + Payload`.
- **Packet Types:**
  - `0xA1` (`PTYPE_CTRL_SINGLE`, Host->Machine): 1-byte real-time command.
  - `0xA2` (`PTYPE_CTRL_MULTI`, Host->Machine): single G-code/console command, **no trailing `\n`**.
  - `0xB0` (`PTYPE_FILE_START`, Host->Machine): `upload <path>\n` or `download <path>\n` (**requires trailing `\n`**).
  - `0x81` (`PTYPE_STATUS_RES`), `0x82` (`PTYPE_DIAG_RES`), `0x83`–`0x85` (`LOAD_INFO`/`FINISH`/`ERROR`), `0x90` (`PTYPE_NORMAL_INFO`, buffer until `0x0A`).
  - `0xB1`–`0xB6` (File transfer): `MD5`, `VIEW`, `DATA`, `END`, `CAN`, `RETRY`.

### Real-Time Bytes & Status Polling

Raw bytes in `smoothie` mode; wrapped in `0xA1` in `makera` mode:

- `?` (`0x3F`): Status query -> `<State|MPos:x,y,z[,a]|WPos:x,y,z[,a]|R:rot|G:wcs|C:model,func,inch,abs|F:cur,tar,ov|S:cur,tar,ov,vac,temp,...|T:tool,tlo,target,collet|W:probe_v|L:mode,state,test,pwr,scale|P:lines,pct,sec,playing|...>`.
- `!` (`0x21`): Feed hold / pause (at line start in `smoothie` mode).
- `~` (`0x7E`): Cycle start / resume.
- `0x18` (`Ctrl-X`): E-stop / halt / soft reset.
- `0x19` (`Ctrl-Y`): Stop current action / cancel continuous jog (`$J -c`).
- Continuous jog keepalive: `?` + `0x1A` (`Ctrl-Z`) in `makera` mode; `?1` in `smoothie` mode.

### Console Commands, Path Escaping & Key M-Codes

- **Path escaping (`upload`, `download`, `play`):** `\` -> `/`, space -> `\x01`, `?` -> `\x02`, `&` -> `\x03`, `!` -> `\x04`, `~` -> `\x05`.
- **Console commands:** `ls`, `cd`, `pwd`, `cat`, `rm`, `mv`, `mkdir`, `md5sum`, `play <path> [-O]`, `progress`, `abort`, `suspend`, `resume`, `upload <path>`, `download <path>`, `config-get`, `config-set`, `config-get-all -e`, `config-restore`, `config-default`, `version`, `model`, `ftype`, `diagnose`, `mem`, `net`, `ap`, `wlan`, `time [unix]`, `baud [rate]`, `reset`, `dfu`, `sleep`, `power`, `switch`, `test`, `check_4th`, `check_led`.
- **Key M-codes:** `M3`/`M5` (spindle), `M6` (tool change), `M220` / `$F S<pct>` (feed override), `M321`–`M325` (laser), `M400` (planner sync), `M460`–`M469` (3D probing & calibration), `M470`–`M472` (wireless probe), `M480` (Makera probing wrappers), `M485`/`M485.1`/`M485.2` (protocol switch), `M490.2` (manual tool change on Air) / `M490.4` (ATC on C1), `M496.1`–`M496.5` (goto positions).

## 3. File Transfer, Config & Firmware Flashing

- **Block sizes:** `128` bytes over USB, `8192` bytes over Wi-Fi (pause `?` polling during transfers).
- **Smoothie mode:** Modified XMODEM-CRC (`SOH`/`STX`/`EOT`/`ACK`/`NAK`/`CAN`/`C`) + MD5 check after `upload <path>\n` or `download <path>\n`.
- **Makera mode:**
  - Upload: `PTYPE_FILE_START` -> host sends `MD5` (32-char hex) -> machine sends `VIEW` -> host replies `>IH` (`uint32 total_packets`, `uint16 packet_size`) -> machine requests 1-indexed chunks via `DATA` (`>I seq`) -> host replies `DATA` (`>I seq` + bytes) -> machine sends `END` (or `CAN`/`RETRY`).
  - Download: `PTYPE_FILE_START` -> machine sends `MD5` (host can send `CAN` to skip if MD5 matches) -> host sends `VIEW` -> machine replies `>I total_packets` -> host requests chunks `1..N` -> host sends `END` + verifies MD5.
- **Compression:** QuickLZ (`.lz` extension, `\x00\x00` prefix).
- **Config & firmware:** `config-get-all -e` / `config-set` or `/sd/config.txt`. Flash by uploading validated ARM `.bin` to `/sd/firmware.bin` + `reset` (or power-cycle over USB).

## 4. Hardware-Level Control (Carvera Air)

- **MCU:** NXP LPC1768 (ARM Cortex-M3; `src/config2.default` for `CARVERA_AIR`). Single 24 V PSU (LRS-450-24 / UHP-500-24) + internal 12 V rail (`power on|off 12|24`, `sleep`).
- **Stepper axes (Step/Dir/Enable; `M907`/digipot disabled, current is hardware-set):**
  - X (`alpha`): Step `1.28`, Dir `1.29`, En `0.1`, `640 steps/mm`, Endstop `0.24^`, Alarm `0.1^`.
  - Y (`beta`): Step `1.26`, Dir `1.27!`, En `0.0`, `640 steps/mm`, Endstop `0.25^` (max travel `380 mm`), Alarm `0.0^`.
  - Z (`gamma`): Step `1.24`, Dir `1.25`, En `3.25`, `640 steps/mm`, Endstop `1.1^` (max travel `150 mm`), Alarm `3.25^`.
  - A / 4th (`delta`): Step `1.21`, Dir `1.23!`, En `1.30`, `888.888889 steps/deg`, Endstop `1.9^`, max rate `1800 deg/min`.
- **Spindle:** PWM `2.5` (`hwpwm`, period `10000`, `max_pwm 0.9`, default `10000 RPM`), tach `2.7` (`2 pulses/rev`), alarm `0.19^`, spindle NTC `1.31` (halts `70 C`), PSU NTC `0.26` (halts `60 C`). FW >= 2.2.0c `spindle.type`: `pwm`, `pid_pwm`, `analog`, `vesc`.
- **Laser:** Enable `2.12`, PWM `2.4` (`20 us`), TTL `1.30`, Air offset `X0 Y0 Z-7.0`, test power `0.01`.
- **Probes & safety inputs:** Z-probe `2.6v` (debounce `1 ms`), E-stop `0.20^`, Cover interlock `1.8!^`, Front button `2.13!^`, `extendin` `0.21`.
- **Auxiliary switches (`M801`–`M862`):** `powerfan` (`2.3` hwpwm, `M801`/`M802` — note C1 uses `M801`/`M802` for vacuum), `spindlefan` (`2.1` hwpwm, `M811`/`M812`), `light` (`2.0`, `M821`/`M822`), `toolsensor` (`0.11`, `M831`/`M832`), `probecharger` (`0.23`, `M841`/`M842`), `extendout` (`2.2` hwpwm, `M851`/`M852`, Air `chip_clear_switch`), `beep` (`1.14`, `M861`/`M862`).
- **Direct low-level commands:** `diagnose`, `M119` (endstops/cover/probe), `M17`/`M18`/`M84` (steppers), `G53` (raw machine coords), `switch <name>`, `M801`–`M862`, `power on|off 12|24`, `sleep`, `test jog`, `test circle`, `check_4th`, `check_led`. (`M42` raw GPIO and `M907` motor current are disabled.)
- **Safety:** Direct `M3`/`M321`/`M323`/`G53` bypass CAM checks; never disable `e_stop_pin`, `cover_endstop`, or thermal cutoffs; back up `/sd/config.txt` before `config-set`; never power-cycle mid-flash.

## 5. Reference Repositories & Docs

- Carvera Community Controller: https://github.com/Carvera-Community/Carvera_Controller
- Carvera Community Firmware: https://github.com/Carvera-Community/Carvera_Community_Firmware
- Carvera Community Docs: https://carvera-community.gitbook.io/docs
- `carvera-cli`: https://github.com/hagmonk/carvera-cli
- `carve-control`: https://github.com/GridSpace/carve-control
- Makera Official Controller Releases: https://github.com/MakeraInc/CarveraController
