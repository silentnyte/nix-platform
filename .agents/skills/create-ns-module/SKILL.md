---
name: create-ns-module
description: Create a new custom NixOS system module in nix-system-modules.
---

# Create a New nsModule

This skill describes how to create a new custom NixOS system-level module within the `nix-system-modules` repository.

## Steps

1. **Choose a module name** (`nsCamelCase`, e.g., `nsNewFeature`). This becomes the `nsModules.<name>` option key.

2. **Create the module directory**:
   ```bash
   mkdir -p /persist/storage/nix-platform/nix-system-modules/modules/ns<Name>
   ```

3. **Create `default.nix`** using the template at `modules/nsTemplate/default.nix`

   Style rules:
   - Use `with lib; let ... in { ... }` for readability
   - All options must have a `description`
   - The `enable` option must have a meaningful description (e.g. `enable = mkEnableOption "Clear description of system feature";`), not just the module name
   - Use `# > [!NOTE]` style alerts in header comments for module status notes
   - Do **not** add `virtualisation.quadlet.*` options — those belong in `nix-quadlet-stacks`

4. **Generate README**: NEVER manually create or edit `README.md`. Always use the `/nix-platform-documenter` skill:
   ```bash
   python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py nix-system-modules ns<Name>
   ```

5. **Auto-discovery**: `nix-system-modules/modules/default.nix` uses `readSubdirs` — do not manually register the module.

6. **Crucial Git Rule**: DO NOT COMMIT CHANGES. DO NOT AUTOMATICALLY STAGE FILES. The user will handle all git updates. Wait for the user to stage the files before validating.

7. **Update the hub**:
   ```bash
   nix flake update nix-system-modules --flake /persist/storage/nix-platform/nix-system-config
   ```

8. **Enable the module** in the relevant `configuration.nix` inside `nix-system-config`:
   ```nix
   nsModules.ns<Name>.enable = true;
   ```

9. **Validate** using the `nix-eval-validator` skill before proposing a rebuild.

