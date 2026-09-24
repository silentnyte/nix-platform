---
name: nix-platform-documenter
description: Generates or updates the README.md documentation for modules across all layers (system-modules, hm-modules, quadlet-stacks).
---

# nix-platform-documenter

## Capability

Automatically parses options, types, descriptions, and comments across any repository layer to generate or update `README.md` documentation. It supports:
- **`nix-quadlet-stacks`**: Rootless Podman stacks (maps `hmStacks.<item>` options, OIDC SSO specs, and system endpoints).
- **`hm-modules`**: Home Manager user environment configurations (maps `hmModules.<name>`).
- **`nix-system-modules`**: Custom system NixOS service configurations (maps `nsModules.<name>`).

---

## Instructions

Execute the script with the repository key as the first argument, and optionally one or more module names:

```bash
python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py <repo_key> [module_name ...]
```

### Supported Repo Keys:
1.  **`quadlet-stacks`** (or `stacks`): Rootless Podman quadlet container definitions.
2.  **`hm-modules`** (or `hm`): Home Manager custom modules.
3.  **`nix-system-modules`** (or `ns`): System-level NixOS modules.

### Examples:
- Update all Home Manager module READMEs:
  ```bash
  python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py hm-modules
  ```
- Update specific modules (space or comma-separated):
  ```bash
  python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py quadlet-stacks alertmanager grafana jellyfin
  ```
- Update only the `nsPodman` system module README:
  ```bash
  python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py nix-system-modules nsPodman
  ```

---

## Trigger

Activate this skill whenever:
- A new module or container stack is created in any repository.
- Option defaults, types, or descriptions are modified.
- A user workflow step requests updating the documentation.
