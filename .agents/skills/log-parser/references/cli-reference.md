# `parse-logs` CLI Reference (Fish Shell)

Script path (on `$PATH` via `nix-system-config/scripts`): `/persist/storage/nix-platform/nix-system-config/scripts/parse-logs`.

## Supported Log Formats

- **Systemd Journal Exports**: Extracts timestamp, host, service/unit, PID, and payload.
- **Embedded JSON**: Unpacks JSON structures (Traefik, Alloy, Caddy) extracting `level`, `message`, `error`, and contextual fields.
- **Logfmt**: Parses key-value pairs (CrowdSec, Grafana, Promtail) extracting `level=...`, `msg=...`, and `error=...` with escaped/nested quote support.
- **Service/Runtime Formats**: Detects PostgreSQL `FATAL:`/`ERROR:`, Python/Node tracebacks, s6-overlay container lifecycle logs, and kernel messages.
- **Systemd Unit Failures**: Identifies service termination (`status=1/FAILURE`, `Failed with result`, `Failed to start`).

## Directory & Source Modes (`--source`)

```text
/persist/storage/nix-platform/_logs/
├── <host>/
│   ├── _all.log          # Full host journal & container aggregation
│   ├── _host.log         # Host systemd & kernel logs
│   └── <service>.log     # Individual container/service logs
```

- `services` (default): Scans container logs and `_host.log` inside `<host>/`, skipping `_all.log`.
- `containers`: Scans **only** container logs (`<host>/<service>.log`).
- `host`: Scans **only** `<host>/_host.log`.
- `all`: Scans **only** `<host>/_all.log`.
- Single file target: `parse-logs /persist/storage/nix-platform/_logs/m1s/traefik.log`.

## Flag Recipes

### Overview & Severity (`-l`, `--only-level`, `--no-dedup`)

```fish
parse-logs
parse-logs --source containers -l error --show-clean
parse-logs -l fatal
parse-logs --only-level error
parse-logs -s authelia -l all --no-dedup -q "admin|forward-auth"
```

### Host & Service Filtering (`-H`, `-s`)

```fish
parse-logs -H m1s -l error
parse-logs -s traefik
parse-logs -s "authelia|forgejo|grafana|immich|jellyfin|paperless|vaultwarden" -l error --show-clean
```

### Time Window (`--since`)

```fish
parse-logs --since 30m
parse-logs --since 2h
parse-logs --since "2026-11-01 11:00:00"
```

### Pattern Matching, Exclusion & Context (`-q`, `-x`, `-C`)

```fish
parse-logs -q "certificate|acme|handshake"
parse-logs -q "timeout|connection refused"
parse-logs -x "maxResponseBodySize|ExperimentalWarning"
parse-logs -s authelia -l error -C 3
```

### Output Formats (`-f`, `--format`, `-n`, `-o`)

```fish
parse-logs --source containers -f detailed --show-clean
parse-logs --format table -n 20
parse-logs --format markdown -o report.md
# JSON keys: host, service, level, fingerprint, count, first_seen, last_seen, sample_message, sample_file, sample_line_num, context
parse-logs --format json
```

### Streaming / Stdin (`-`)

```fish
journalctl -u podman-traefik.service -n 200 --no-pager | parse-logs - -l error
```
