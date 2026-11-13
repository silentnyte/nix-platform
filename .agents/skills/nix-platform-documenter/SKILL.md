---
name: nix-platform-documenter
description: Generates or updates the README.md documentation for modules across all layers (system-modules, hm-modules, quadlet-stacks).
---

# nix-platform-documenter

## Capability

Automatically parses options, types, descriptions, and comments across any repository layer to generate or update per-module `README.md` documentation **and** sync the module/stack summary tables in each leaf repository's root `README.md` (`<!-- BEGIN:AUTO_LIST -->` blocks). It supports:
- **`nix-quadlet-stacks`**: Rootless Podman stacks (maps `hmStacks.<item>` options, OIDC SSO specs, and system endpoints).
- **`hm-modules`**: Home Manager user environment configurations (maps `hmModules.<name>`).
- **`nix-system-modules`**: Custom system NixOS service configurations (maps `nsModules.<name>`).

---

## Instructions

Execute `/persist/storage/nix-platform/nix-system-config/scripts/gen-docs` (or `gen-docs` in Fish) with the repository key as the first argument, and optionally one or more module names:

```bash
/persist/storage/nix-platform/nix-system-config/scripts/gen-docs <repo_key> [module_name ...]
```

### Supported Repo Keys:
1.  **`quadlet-stacks`** (or `stacks`): Rootless Podman quadlet container definitions.
2.  **`hm-modules`** (or `hm`): Home Manager custom modules.
3.  **`nix-system-modules`** (or `ns`): System-level NixOS modules.

### Examples:
- Update all Home Manager module READMEs:
  ```bash
  gen-docs hm-modules
  ```
- Update specific modules (space or comma-separated):
  ```bash
  gen-docs quadlet-stacks alertmanager grafana jellyfin
  ```
- Update only the `nsPodman` system module README:
  ```bash
  gen-docs nix-system-modules nsPodman
  ```

---

## Trigger

Activate this skill whenever:
- A new module or container stack is created in any repository.
- Option defaults, types, or descriptions are modified.
- A user workflow step requests updating the documentation.
