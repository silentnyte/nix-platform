---
trigger: always_on
---

# User Environment & Shell Conventions

- **Interactive Shell (`fish`)**: Format all user-facing commands for Fish:
  - Env vars: `set -x VAR val` or `env VAR=val cmd` (never `export`)
  - Command substitution: `(cmd)` (never `$(cmd)`)
  - Internal tool note: `run_command` executes in `bash`; use Bash syntax internally.
- **Modern CLI Tools** (for commands suggested to the user):
  - Search/find: `rg` (over `grep`), `fd` (over `find`)
  - View/list: `bat` (over `cat`), `eza -la` / `eza -T` (over `ls` / `tree`)
  - System: `procs` (over `ps aux`), `duf` / `dust` (over `df` / `du`)
