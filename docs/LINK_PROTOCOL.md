# TWIN Link protocol v1

Project launchers offer [protocol 2](LINK_PROJECTS.md#protocol-2). The v1 Studio demo and single-file companion continue to use this contract. [Studio project mode](LINK_STUDIO.md) requires v2 with the describe capability and a versioned FTC compatibility layer in the hello response. The [Pedro measurement and trajectory extension](LINK_PROJECTS.md#link-053--optional-pedro-extension) belongs exclusively to protocol 2.

## Contract

The [TypeScript codec](../packages/protocol/src/wire.ts) and [Java parser](../runtimes/java/src/main/java/twin/link/Protocol.java) use ordered, bounded request/reply frames. Each frame is printable ASCII, fields separated by a single space with no trailing space or newline. One request may be outstanding. The caller must authenticate before any operation. There are no unsolicited updates, path fields or per-read requests.

Every header has five fields, in order.

| Field | Encoding |
| --- | --- |
| Protocol | Literal `1`. HELLO offers one version. Echo accepts, any other value fails. No silent fallback. |
| Session | `-` in HELLO request. The supervisor issues a random 32-character lowercase hex ID. Each run uses a fresh ID. |
| Sequence | Decimal 0 on HELLO. Increment by one per request including heartbeat. |
| Action | Exact lowercase verb in the table below. |
| Tick | Decimal simulation timestamp, seconds = tick / 120. Begin at 0. Only a successful loop increments the next expected tick. |

Sequence and tick range from 0 to 999999999 with no leading zeros. All replies echo the header, except HELLO replaces the session placeholder. Each session binds a single authorized program to exactly four DC motors with normalized power, logical direction and shaft encoder counts. Slots 0–3 are stable for the session and correspond to FL, FR, RL, RR after robot mapping.

| Action | Legal previous state | Request fields following header | Success and next state |
| --- | --- | --- | --- |
| `hello` | No active session | None | Runtime version as three dot-separated integers and authorized class name. Connected. |
| `init` | Connected | Class name then four unique motor names | Batch. Initialized with zero counts and centered input at tick zero. |
| `init_loop` | Initialized | Snapshot | Batch. Initialized. |
| `start` | Initialized | Snapshot | Batch. Running. |
| `loop` | Running | Snapshot | Batch. Running. Apply and step once. |
| `stop` | Initialized or running | Snapshot | Batch with zero powers. Closed. |
| `heartbeat` | Any open state | None | Header alone. No state change. |
| `disconnect` | Any open state | None | Header alone. Close immediately without a callback. |

- Class names contain ASCII identifiers separated by dots, starting each identifier with a letter or underscore, then letters, digits or underscores. Maximum 128 characters. Only the launch selection is accepted. Motor names match `[a-zA-Z][a-zA-Z0-9_.-]{0,31}`, case sensitive, with `imu` reserved.
- Snapshot fields are four signed integer shaft counts (absolute value ≤ 2147483647, nearest integer via JavaScript Math.round), then left X, left Y, right X. Axes and powers use finite decimal numbers in [−1, 1], with optional minus, fraction and signed exponent.
- Batch fields are `ok`, four pairs of logical power and direction sign (`1` or `-1`), telemetry and log. The client multiplies each pair once and submits by the bound name. Only a loop batch can move the robot. The client must validate the complete frame before mutation.
- Text fields use standard padded Base64 of UTF-8, or `-` for empty. Telemetry permits 1,024 Java UTF-16 code units per callback. Overflow fails the callback. Standard output and error share the first 1,024 bytes per callback. Studio retains the most recent 4,096 log characters. Runtime failures replace the entire success payload with `error` and a Base64 diagnostic.
- Maximum request is 1,024 bytes and reply is 12,288 bytes. Invalid authentication, framing, version and foreign session IDs are rejected before dispatch. Invalid transitions, stale tick/sequence within the session, program errors and watchdog expiry retire the session. A client must cut power on any rejection, loss or timeout and start a fresh session after resetting Core. Never replay an uncertain callback.

A short exchange with an illustrative session ID follows. Each adjacent pair is a request and its reply. The loop snapshot describes tick zero. The next timestamp is tick one.

```text
1 - 0 hello 0
1 0123456789abcdef0123456789abcdef 0 hello 0 0.4.0 examples.Drive
1 0123456789abcdef0123456789abcdef 1 init 0 examples.Drive frontLeft frontRight rearLeft rearRight
1 0123456789abcdef0123456789abcdef 1 init 0 ok 0.0 1 0.0 1 0.0 1 0.0 1 RHJpdmUgPSBGb3VyIG1vdG9ycyByZWFkeQo= -
1 0123456789abcdef0123456789abcdef 2 start 0 0 0 0 0 0 0 0
1 0123456789abcdef0123456789abcdef 2 start 0 ok 0.0 1 0.0 1 0.0 1 0.0 1 - RHJpdmUgc3RhcnRlZAo=
1 0123456789abcdef0123456789abcdef 3 loop 0 0 0 0 0 0 -0.5 0
1 0123456789abcdef0123456789abcdef 3 loop 0 ok 0.5 1 0.5 1 0.5 1 0.5 1 VGltZSAocykgPSAwLjAwMApFbmNvZGVycyAodGlja3MpID0gMCAwIDAgMAo= -
1 0123456789abcdef0123456789abcdef 4 stop 1 0 0 0 0 0 0 0
1 0123456789abcdef0123456789abcdef 4 stop 1 ok 0.0 1 0.0 1 0.0 1 0.0 1 - RHJpdmUgc3RvcHBlZAo=
```

## Local HTTP binding

POST one frame per body to `http://127.0.0.1:10100/link`. Supply `Authorization: Bearer <token>` on every POST. The 256-bit lowercase hex token comes from the local launcher terminal, is separate from the session ID and rotates on restart. No cookies, redirects, query strings or token persistence. Never publish this local endpoint. The supervisor checks the exact numeric loopback Host including port. A browser Origin must match `http://localhost:5173`, `http://127.0.0.1:5173` or `http://127.0.0.1:4178`. OPTIONS is for preflight only. A native client may omit Origin. Tests can assign an ephemeral server port via `TWIN_LINK_PORT=0`.

HTTP 200 carries a reply including session-scoped errors. Non-success HTTP responses carry bounded plain diagnostic text. Treat all of them as failure. Heartbeats or valid callbacks renew a five-second idle lease. The supervisor checks expiration every 250 ms and on requests, with a 120-second maximum session lifetime. Each worker reply has a 1.5-second wall deadline. The client allows three seconds per HTTP request and cuts out after 3.5 seconds without a new request. Timers depend on process scheduling. Wall time never determines distance traveled.
