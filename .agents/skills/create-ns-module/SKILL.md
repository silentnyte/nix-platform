---
name: create-ns-module
description: Create a new custom NixOS system module in nix-system-modules.
---

# Create a New nsModule

Create a NixOS system-level module in `nix-system-modules`. Follow [AGENTS.md](../../../AGENTS.md) and [nix-options-guide](../nix-options-guide/SKILL.md).

## Steps

1. **Create directory & `default.nix`**: Name the directory `ns<PascalCase>` (namespace `nsModules.ns<PascalCase>`) using [nsTemplate/default.nix](../../../nix-system-modules/modules/nsTemplate/default.nix):
   ```fish
   mkdir -p /persist/storage/nix-platform/nix-system-modules/modules/ns<Name>
   ```
   - Ensure `enable = mkEnableOption "<informative description>";` describes what the module does.
   - Do **not** add `virtualisation.quadlet.*` options (those belong in `nix-quadlet-stacks`).
2. **Register the module**: Add `./ns<Name>` alphabetically to `imports = [ ... ]` in [nix-system-modules/modules/default.nix](../../../nix-system-modules/modules/default.nix).
3. **Generate `README.md`**: Run `/nix-platform-documenter` for `nix-system-modules ns<Name>`.
4. **Enable & validate**: Enable `nsModules.ns<Name>.enable = true;` in `nix-system-config/systems/<host>/configuration.nix`, then follow the Flake Integrity section of [AGENTS.md](../../../AGENTS.md#7-flake-integrity) (wait for the user to stage leaf changes, update the hub flake input, and run `nix-eval-validator`).
