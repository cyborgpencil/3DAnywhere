# Carvera Air Wi-Fi LAN Bridge & Discovery Setup (Phase 4)

Browser PWAs cannot open raw TCP sockets or bind raw UDP broadcast listeners directly. To connect 3DAnywhere (`CAM Mode > Air Ctrl`, behind default-OFF `carveraWifiBridge: false`) to a Carvera Air over Wi-Fi, run a tiny local WebSocket relay on the host computer or LAN companion device.

## 1. Ports & Protocol Contract

| Link Leg              | Transport                                       | Details                                                                                                |
| --------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Browser <-> Relay     | WebSocket (`ws://127.0.0.1:8765`, configurable) | Text frames carry JSON control messages; binary frames carry raw machine stream bytes.                 |
| Relay <-> Carvera Air | Raw TCP to `<machine-ip>:2222`                  | `SOCK_STREAM` with `TCP_NODELAY = 1`. Carries Makera `0x8668...0x55AA` binary frames or Smoothie text. |
| Discovery Broadcast   | UDP port `3333`                                 | Machine periodically broadcasts CSV datagrams: `<machine_name>,<host>,<tcp_port>,<busy>`.              |

## 2. Relay JSON Control Messages

Host -> Relay (JSON text frames):

- `{"type":"health"}` -> reply `{"type":"health","ok":true,"message":"Bridge ready"}`
- `{"type":"discover","udpPort":3333}` -> start forwarding UDP `3333` beacons
- `{"type":"connect","host":"<machine-host>","tcpPort":2222,"tcpNoDelay":true}` -> open TCP stream; reply `{"type":"tcp_open","host":"...","tcpPort":2222}` or `{"type":"busy","host":"...","tcpPort":2222,"reason":"Another controller is connected (busy=1)"}`
- `{"type":"disconnect"}` -> close TCP `2222` cleanly so the machine returns `busy=0`

Relay -> Host (JSON text frames):

- `{"type":"beacon","csv":"carvera-air-01,carvera-air-01.local,2222,0"}` (or structured `{ type: "beacon", name, host, tcpPort, busy }`)
- `{"type":"tcp_closed","reason":"..."}` when remote TCP `2222` closes or drops after idle timeout
- `{"type":"error","message":"..."}`

## 3. Firmware Keepalive (`10 s` Timeout) & Single-Client Limit

- **10 s idle timeout (`tcp_timeout_s`):** Carvera Air Wi-Fi firmware drops idle TCP `2222` clients after `10 s`. While idle, 3DAnywhere automatically sends `?` keepalive polls every `<= 2 s` (`5 Hz` default) and triggers a clean `lost` state if silence exceeds `10 s`. Polling pauses cleanly during active `0xB0`–`0xB6` `8192 B` transfers.
- **Single active client (`busy=1`):** When `busy=1`, `Air Ctrl` marks the machine **Busy (1 client)** and disables Connect to avoid displacing another controller. Always click **Disconnect** or **Switch Machine** when done so the firmware releases the socket cleanly.
- **Security:** Bind the local WebSocket relay to loopback (`127.0.0.1`) and never expose port `8765` on an untrusted public network without TLS (`wss://`) and authentication.
