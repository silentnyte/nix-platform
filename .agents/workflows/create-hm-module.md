---
description: Create a new custom Home Manager module in hm-modules
---

# Workflow: Create a New hmModule

This workflow describes how to create a new custom Home Manager module within the `hm-modules` repository.

## Steps

1. **Choose a module name** (`hmCamelCase`, e.g., `hmNewFeature`). This becomes the `hmModules.<name>` option key.

2. **Create the module directory**:
   ```bash
   mkdir -p /persist/storage/nix-platform/hm-modules/hm<Name>
   ```

3. **Create `default.nix`** using the template at hmTemplate/default.nix

   Style rules:
   - Use `with lib; let ... in { ... }` for readability
   - All options must have a `description`
   - The `enable` option must default to `false` (implicit in `mkEnableOption`)

4. **Generate README**: Run the documentation generator to write option tables and usage configurations:
   ```bash
   nix run nixpkgs#python3 -- /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py hm-modules hm<Name>
   ```

5. **Auto-discovery**: `hm-modules/default.nix` uses `lib.myLib.readSubdirs` — do not manually register the module.

6. **Crucial Git Rule**: DO NOT COMMIT CHANGES. DO NOT AUTOMATICALLY STAGE FILES. The user will handle all git updates. Wait for the user to stage the files before validating.

6. **Update the hub**:
   ```bash
   nix flake update hm-modules --flake /persist/storage/nix-platform/nix-system-config
   ```

7. **Enable the module** in the relevant `home-<user>.nix` inside `nix-system-config`:
   ```nix
   hmModules = lib.myLib.enableModules [ "hm<Name>" ];
   ```

8. **Validate** using the `nix-eval-validator` skill before proposing a rebuild.