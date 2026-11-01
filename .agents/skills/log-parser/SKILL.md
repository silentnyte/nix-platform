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

The parsing engine is located in:
```
/persist/storage/nix-platform/.agents/skills/log-parser/scripts/parse_logs.py
```
A symlink `parse-logs` is also available in the same directory.

---

## Command Reference (Fish Shell)

Always run commands formatted for `fish`:

### 1. Quick Overview & Health Summary

Scan all host and service logs in `/persist/storage/nix-platform/_logs` for errors and warnings:

```fish
python3 .agents/skills/log-parser/scripts/parse_logs.py
```

### 2. Severity Filtering

Filter by minimum severity level (`warning`, `error`, `fatal`):

```fish
# Show only errors and fatal failures (excludes warnings)
python3 .agents/skills/log-parser/scripts/parse_logs.py -l error

# Show only fatal crashes
python3 .agents/skills/log-parser/scripts/parse_logs.py -l fatal

# Match an exact severity level
python3 .agents/skills/log-parser/scripts/parse_logs.py --only-level error
```

### 3. Host and Service Filtering

Scope analysis to a specific target host or service:

```fish
# Inspect all services on a specific host
python3 .agents/skills/log-parser/scripts/parse_logs.py -H m1s -l error

# Inspect a specific container stack across all hosts
python3 .agents/skills/log-parser/scripts/parse_logs.py -s traefik

# Inspect multiple matching services using regex
python3 .agents/skills/log-parser/scripts/parse_logs.py -s "authelia|forgejo" -l error
```

### 4. Time Window Filtering

Filter issues by relative duration or absolute timestamp:

```fish
# Issues occurring within the last 30 minutes
python3 .agents/skills/log-parser/scripts/parse_logs.py --since 30m

# Issues occurring within the last 2 hours
python3 .agents/skills/log-parser/scripts/parse_logs.py --since 2h

# Issues since a specific date/time
python3 .agents/skills/log-parser/scripts/parse_logs.py --since "2026-11-01 11:00:00"
```

### 5. Pattern Matching & Noise Exclusion

Target specific symptoms or ignore known benign warnings:

```fish
# Search for certificate or ACME issues
python3 .agents/skills/log-parser/scripts/parse_logs.py -q "certificate|acme|handshake"

# Search for network connection or timeout failures
python3 .agents/skills/log-parser/scripts/parse_logs.py -q "timeout|connection refused"

# Exclude specific non-actionable warning patterns
python3 .agents/skills/log-parser/scripts/parse_logs.py -x "maxResponseBodySize|ExperimentalWarning"
```

### 6. Context Capture

Display preceding log lines to understand why a failure occurred:

```fish
# Include 3 lines of preceding context for each issue
python3 .agents/skills/log-parser/scripts/parse_logs.py -s authelia -l error -C 3
```

### 7. Output Formats

Generate structured output for terminal review, reports, or pipelines:

```fish
# Compact tabular output
python3 .agents/skills/log-parser/scripts/parse_logs.py --format table -n 20

# GitHub Markdown report (ideal for saving to a file)
python3 .agents/skills/log-parser/scripts/parse_logs.py --format markdown -o report.md

# Machine-readable JSON
python3 .agents/skills/log-parser/scripts/parse_logs.py --format json
```

### 8. Streaming / Stdin Mode

Parse live streams or direct command outputs by passing `-`:

```fish
# Parse output from journalctl directly
journalctl -u podman-traefik.service -n 200 --no-pager | python3 .agents/skills/log-parser/scripts/parse_logs.py - -l error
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

- **Duplicate Prevention**: By default (`--source services`), `_all.log` is skipped when directory scanning to prevent duplicate counts between container-specific logs and aggregate files.
- To inspect only `_all.log`, use `--source all`.
- Target a single log file directly: `python3 .agents/skills/log-parser/scripts/parse_logs.py /persist/storage/nix-platform/_logs/m1s/traefik.log`.

---

## Common Workflows

### Post-Deployment Verification
After deploying new quadlet stacks or system changes, verify if any container failed to start:
```fish
python3 .agents/skills/log-parser/scripts/parse_logs.py --since 15m -l error
```

### Triage Crashlooping Services
Find which containers exited or failed health checks:
```fish
python3 .agents/skills/log-parser/scripts/parse_logs.py -q "fatal|failed|exit-code|stopped" -l error
```

### Investigate Upstream Auth & Reverse Proxy Errors
Identify TLS, routing, or authentication token issues:
```fish
python3 .agents/skills/log-parser/scripts/parse_logs.py -s "traefik|authelia" -l error
```

