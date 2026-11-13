---
name: log-parser
description: Efficiently parses system and container log files to find, aggregate, filter, and report errors and warnings across hosts and services.
---

# log-parser

## Capability

The `log-parser` skill provides high-performance scanning, parsing, intelligent deduplication, and structured reporting for container and system logs stored in `/persist/storage/nix-platform/_logs`.

It processes logs across multiple hosts and service pods, automatically recognizing log structures (systemd journal, embedded JSON, logfmt, PostgreSQL, Python tracebacks, and kernel messages) while filtering noise and preventing double-counting between individual service logs and host aggregations.

## Supported Log Formats

- **Systemd Journal Exports**: Extracts timestamp, host, service/unit, PID, and payload.
- **Embedded JSON**: Unpacks JSON structures (Traefik, Alloy, Caddy) extracting `level`, `message`, `error`, and contextual fields.
- **Logfmt**: Parses key-value pairs (CrowdSec, Grafana, Promtail) extracting `level=...`, `msg=...`, and `error=...` with full support for escaped and nested quotes.
- **Service/Runtime Formats**: Detects PostgreSQL `FATAL:`/`ERROR:`, Python/Node tracebacks, s6-overlay container lifecycle logs, and kernel messages.
- **Systemd Unit Failures**: Identifies service termination (`status=1/FAILURE`, `Failed with result`, `Failed to start`).

## Script Location

Installed on `$PATH` (via `nix-system-config/scripts`):
```
/persist/storage/nix-platform/nix-system-config/scripts/parse-logs
```

If `_logs` is stale or empty, refresh logs from remote hosts first with `pull-logs <host> --since 15m`.

---

## Command Reference (Fish Shell)

Always run commands formatted for `fish`:

### 1. Quick Overview & Health Summary

Scan all host and service logs in `/persist/storage/nix-platform/_logs` for errors and warnings:

```fish
parse-logs
```

To inspect **only container logs** (excluding `_host.log` noise like `tailscaled`/`kernel`), use `--source containers`:

```fish
# Check all container services across all hosts without host-log noise
parse-logs --source containers -l error --show-clean
```

### 2. Severity Filtering

Filter by minimum severity level (`warning`, `error`, `fatal`, `all`):

```fish
# Show only errors and fatal failures (excludes warnings)
parse-logs -l error

# Show only fatal crashes
parse-logs -l fatal

# Match an exact severity level
parse-logs --only-level error

# Include INFO/DEBUG lines (e.g. for tracing login flows or 302 redirects)
parse-logs -s authelia -l all --no-dedup -q "admin|forward-auth"
```

### 3. Host and Service Filtering

Scope analysis to a specific target host or service:

```fish
# Inspect all services on a specific host
parse-logs -H m1s -l error

# Inspect a specific container stack across all hosts
parse-logs -s traefik

# Inspect multiple matching services in ONE call using regex (do NOT loop one by one)
parse-logs -s "authelia|forgejo|grafana|immich|jellyfin|paperless|vaultwarden" -l error --show-clean
```

### 4. Time Window Filtering

Filter issues by relative duration or absolute timestamp:

```fish
# Issues occurring within the last 30 minutes
parse-logs --since 30m

# Issues occurring within the last 2 hours
parse-logs --since 2h

# Issues since a specific date/time
parse-logs --since "2026-11-01 11:00:00"
```

### 5. Pattern Matching & Noise Exclusion

Target specific symptoms or ignore known benign warnings:

```fish
# Search for certificate or ACME issues
parse-logs -q "certificate|acme|handshake"

# Search for network connection or timeout failures
parse-logs -q "timeout|connection refused"

# Exclude specific non-actionable warning patterns
parse-logs -x "maxResponseBodySize|ExperimentalWarning"
```

### 6. Context Capture

Display preceding log lines to understand why a failure occurred:

```fish
# Include 3 lines of preceding context for each issue
parse-logs -s authelia -l error -C 3
```

### 7. Output Formats

Generate structured output for terminal review, reports, or pipelines:

```fish
# Full untruncated error messages + Time Range Scanned + Clean Services list
parse-logs --source containers -f detailed --show-clean

# Compact tabular output
parse-logs --format table -n 20

# GitHub Markdown report (ideal for saving to a file)
parse-logs --format markdown -o report.md

# Machine-readable JSON (returns a JSON list of issue objects)
# Keys: host, service, level, fingerprint, count, first_seen, last_seen, sample_message, sample_file, sample_line_num, context
parse-logs --format json
```

### 8. Streaming / Stdin Mode

Parse live streams or direct command outputs by passing `-`:

```fish
# Parse output from journalctl directly
journalctl -u podman-traefik.service -n 200 --no-pager | parse-logs - -l error
```

---

## Directory & Log Structure Notes

The log directory `/persist/storage/nix-platform/_logs` follows this structure:

```
/persist/storage/nix-platform/_logs/
├── <host>/
│   ├── _all.log          # Full host journal & container aggregation
│   ├── _host.log         # Host systemd & kernel logs
│   ├── <service>.log     # Individual container/service logs
│   └── ...
└── ...
```

- **Source Modes (`--source`)**:
  - `services` (default): Scans container logs and `_host.log` inside `<host>/` subdirectories, skipping `_all.log` and root-level files in `_logs/`.
  - `containers`: Scans **only** container logs (`<host>/<service>.log`), skipping `_host.log` and `_all.log`. Ideal for verifying stack/container deployments without host-level `tailscaled`/`kernel` noise.
  - `host`: Scans **only** `<host>/_host.log`.
  - `all`: Scans **only** `<host>/_all.log`.
- Target a single log file directly: `parse-logs /persist/storage/nix-platform/_logs/m1s/traefik.log`.

---

## AI Agent Best Practices

- **Do not write ad-hoc Python wrapper scripts (`python3 -c`)** to filter or reformat `parse-logs` output. Use `--source containers`, `-s`, `-H`, `-q`, `-x`, `-l`, `--no-dedup`, `-f detailed`, and `--show-clean`.
- **Do not loop `parse-logs -s <svc>` one service at a time.** Use `parse-logs --source containers --show-clean` or a single regex `-s "svc1|svc2|svc3"` to inspect multiple services in one call.
- **Use `-f detailed` for full messages.** `-f summary` truncates messages at 300 characters; `-f detailed` prints full untruncated messages (so you rarely need `sed`/`head`/`tail` on raw log files).
- **Check log freshness from the summary header.** `Time Range Scanned` is printed automatically in `summary`/`detailed` output—no need to run `ls -l` or `head`/`tail` on log files first.
- **Trace `INFO` events with `-l all --no-dedup`.** User logins, forward-auth redirects, and OIDC flow IDs are often logged at `INFO`; use `-l all --no-dedup -q "<pattern>"` instead of `rg`.

---

## Common Workflows

### Post-Deployment Verification
After deploying new quadlet stacks or system changes, verify if any container failed to start:
```fish
parse-logs --since 15m -l error
```

### Triage Crashlooping Services
Find which containers exited or failed health checks:
```fish
parse-logs -q "fatal|failed|exit-code|stopped" -l error
```

### Investigate Upstream Auth & Reverse Proxy Errors
Identify TLS, routing, or authentication token issues:
```fish
parse-logs -s "traefik|authelia" -l error
```

