---
name: log-parser
description: Efficiently parses system and container log files to find, aggregate, filter, and report errors and warnings across hosts and services.
---

# log-parser

Scans, deduplicates, and reports container and system logs stored in `/persist/storage/nix-platform/_logs` using `parse-logs` (`/persist/storage/nix-platform/nix-systems/scripts/parse-logs`). Automatically recognizes systemd journal, JSON, logfmt, PostgreSQL, Python/Node tracebacks, s6-overlay, and kernel logs.

If `parse-logs` shows stale or missing logs, refresh from remote hosts first:

```fish
pull-logs <host> --since 15m
```

## Core Commands (Fish Shell)

| Goal                                         | Command                                                                           |
| -------------------------------------------- | --------------------------------------------------------------------------------- |
| Quick error/warning overview                 | `parse-logs`                                                                      |
| Container errors only (skip host noise)      | `parse-logs --source containers -l error --show-clean`                            |
| Specific host or multi-service regex         | `parse-logs -H m1s -s "traefik\|authelia" -l error`                               |
| Time-windowed + full untruncated messages    | `parse-logs --since 30m -f detailed`                                              |
| Pattern search / noise exclusion / context   | `parse-logs -q "acme\|timeout" -x "ExperimentalWarning" -C 3`                     |
| Trace `INFO` flows (logins, redirects, OIDC) | `parse-logs -s authelia -l all --no-dedup -q "admin\|forward-auth"`               |
| Pipe live `journalctl` stream                | `journalctl -u podman-traefik.service -n 200 --no-pager \| parse-logs - -l error` |

Top flags: `--source {services,containers,host,all}`, `-H <host>`, `-s <regex>`, `-l {warning,error,fatal,all}`, `--since <dur|ts>`, `-q <regex>`, `-x <regex>`, `-C <lines>`, `-f {summary,detailed,table,markdown,json}`, `--show-clean`, `--no-dedup`.

For exhaustive flag recipes, JSON schema keys, log formats, and `_logs/` layout, see [references/cli-reference.md](references/cli-reference.md).

## AI Agent Best Practices

- **`_logs/` is gitignored (`_*` in `.gitignore`) — never use gitignore-aware tools to inspect it**: Workspace/editor listing, glob, and search tools (e.g., `list_directory`, `find_by_name`, `grep_search`) and default `fd`/`rg` silently return empty results on `_logs/`. Always run `parse-logs` directly (or `ls` / `eza` / `fd --no-ignore` / `rg --no-ignore` if checking files) and never assume `_logs/` is empty based on a gitignore-filtered tool.
- **Never write ad-hoc `python3 -c` wrappers** to filter or reformat `parse-logs` output; use `--source`, `-s`, `-H`, `-q`, `-x`, `-l`, `--no-dedup`, `-f detailed`, and `--show-clean`.
- **Never loop `parse-logs -s <svc>` one service at a time**; use `--source containers --show-clean` or a regex `-s "svc1|svc2|svc3"`.
- **Use `-f detailed` for full messages** (`summary` truncates at 300 chars; avoids `sed`/`head`/`tail`).
- **Check log freshness from `Time Range Scanned`** in `summary`/`detailed` output rather than running `ls -l` or `head`/`tail`.
- **`m1s` clock resets on every reboot**: Early-boot log timestamps on `m1s` will look wrong until network time sync completes, which can skew `Time Range Scanned` and cause `--since` to filter out boot entries. Omit `--since` when inspecting `m1s` boot/reboot logs, and expect a timestamp jump once time sync succeeds.
- **Trace `INFO` events with `-l all --no-dedup`** instead of `rg`.

## Common Workflows

```fish
# Post-deployment verification
parse-logs --since 15m -l error

# Triage crashlooping services
parse-logs -q "fatal|failed|exit-code|stopped" -l error

# Upstream auth & reverse proxy errors
parse-logs -s "traefik|authelia" -l error
```
