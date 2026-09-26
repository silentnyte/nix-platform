# Automated Documentation

**Purpose**: Ensure consistent, automated generation of module and stack documentation across all repositories.

## Rules

1. **NEVER manually create or edit `README.md` files** for modules or container stacks in `hm-modules`, `nix-system-modules`, or `nix-quadlet-stacks`.

2. **Always use the `/nix-platform-documenter` skill** to generate or update `README.md` documentation:
   ```bash
   python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py <repo_key> [module_name ...]
   ```

3. **Repo Keys**:
   - `nix-system-modules` (or `ns`): For NixOS system modules under `modules/`
   - `hm-modules` (or `hm`): For Home Manager modules under `modules/`
   - `quadlet-stacks` (or `stacks`): For Quadlet stacks under `quadlet-stacks/`

4. Run the documenter tool whenever:
   - Creating a new module or container stack.
   - Adding, modifying, or removing options, defaults, types, or descriptions in a module.
