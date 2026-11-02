---
name: create-hm-module
description: Create a new custom Home Manager module in hm-modules.
---

# Create a New hmModule

This skill describes how to create a new custom Home Manager module within the `hm-modules` repository.

## Steps

1. **Choose a module name** (`hmCamelCase`, e.g., `hmNewFeature`). This becomes the `hmModules.<name>` option key.

2. **Create the module directory**:
   ```bash
   mkdir -p /persist/storage/nix-platform/hm-modules/modules/hm<Name>
   ```

3. **Create `default.nix`** using the template at `modules/hmTemplate/default.nix`

   Style rules:
   - Use `with lib; let ... in { ... }` for readability
   - All options must have a `description`
   - The `enable` option must have a meaningful description (e.g. `enable = mkEnableOption "Clear description of feature";`), not just the module name
   - Use `# > [!NOTE]` style alerts in header comments for module status notes

4. **Generate README**: NEVER manually create or edit `README.md`. Always use the `/nix-platform-documenter` skill:
   ```bash
   python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py hm-modules hm<Name>
   ```

5. **Auto-discovery**: `hm-modules/modules/default.nix` uses `readSubdirs` — do not manually register the module.

6. **Crucial Git Rule**: DO NOT COMMIT CHANGES. DO NOT AUTOMATICALLY STAGE FILES. The user will handle all git updates. Wait for the user to stage the files before validating.

7. **Update the hub**:
   ```bash
   nix flake update hm-modules --flake /persist/storage/nix-platform/nix-system-config
   ```

8. **Enable the module** in the relevant `home-<user>.nix` inside `nix-system-config`:
   ```nix
   hmModules.hm<Name>.enable = true;
   ```

9. **Validate** using the `nix-eval-validator` skill before proposing a rebuild.

