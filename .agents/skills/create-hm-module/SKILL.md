---
name: create-hm-module
description: Create a new custom Home Manager module in hm-modules.
---

# Create a New hmModule

Create a Home Manager user module in `hm-modules`. Follow [nix-style-guide.md](../../rules/nix-style-guide.md), [nix-options-guide.md](../../rules/nix-options-guide.md), [module-isolation.md](../../rules/module-isolation.md), [documentation.md](../../rules/documentation.md), and [flake-integrity.md](../../rules/flake-integrity.md).

## Steps

1. **Create directory & `default.nix`**: Name the directory `hm<PascalCase>` (namespace `hmModules.hm<PascalCase>`) using [hmTemplate/default.nix](../../../hm-modules/modules/hmTemplate/default.nix):
   ```fish
   mkdir -p /persist/storage/nix-platform/hm-modules/modules/hm<Name>
   ```
   - Ensure `enable = mkEnableOption "<informative description>";` describes what the module does.
   - Keep only user-level Home Manager options (`home.*`, `programs.*`, `services.*` user units).
2. **Register the module**: Add `./hm<Name>` alphabetically to `imports = [ ... ]` in [hm-modules/modules/default.nix](../../../hm-modules/modules/default.nix).
3. **Generate `README.md`**: Run `/nix-platform-documenter` for `hm-modules hm<Name>`.
4. **Enable & validate**: Enable `hmModules.hm<Name>.enable = true;` in `nix-system-config/systems/<host>/home-<user>.nix`, then follow [flake-integrity.md](../../rules/flake-integrity.md) (wait for the user to stage leaf changes, update the hub flake input, and run `nix-eval-validator`).
