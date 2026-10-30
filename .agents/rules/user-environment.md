# User Environment & Shell Conventions

**Purpose**: Format commands for the user's interactive shell and prefer modern CLI tools.

## Interactive Shell: Fish

The user runs **`fish`**. Format all terminal commands and one-liners suggested to the user for Fish:
- **Environment variables**: `set -x VAR val` or `env VAR=val command` (never `export VAR=val`)
- **Command substitution**: `(command)` (never `$(command)`)
- **Agent execution note**: The agent's automated `run_command` runs in `bash`. Use standard Bash syntax for internal tool calls.

## Modern CLI Tools

When suggesting commands for searching, inspecting, or troubleshooting, prefer these over legacy GNU tools:

| Purpose | Command | Legacy Replacement |
| :--- | :--- | :--- |
| **Code / Log Search** | `rg <pattern>` | `grep` |
| **File Finding** | `fd <name>` | `find` |
| **File Viewing** | `bat <file>` | `cat` |
| **Directory Tree / Listing** | `eza -la` / `eza -T` | `ls` / `tree` |
| **Process Inspection** | `procs <name>` | `ps aux` |
| **Disk Space / Usage** | `duf` / `dust` | `df` / `du` |
