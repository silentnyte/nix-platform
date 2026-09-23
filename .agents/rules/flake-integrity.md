# Flake Integrity

**Purpose**: Dependency management across the multi-repo workspace

## Rules

1. **Never run `nix-shell`**. Always use `nix develop` for entering a dev shell.

2. **Each repo has its own `flake.lock`**. Never manually edit lock files. Update with:
   - Single input: `nix flake update <input-name> --flake /persist/storage/nix-platform/nix-system-config`
   - All inputs: `nix flake update --flake /persist/storage/nix-platform/nix-system-config`

3. **After editing a leaf repo** (`hm-modules`, `nix-system-modules`, or `nix-quadlet-stacks`):
   - Commit the change in the leaf repo first
   - Then run `nix flake update <repo-name>` in `nix-system-config` to pick up the new commit
   - The hub uses `path:` URLs locally, so changes are visible immediately without pushing

4. **Local path inputs** (currently active):
   ```nix
   nix-quadlet-stacks.url = "path:/persist/storage/nix-platform/nix-quadlet-stacks";
   hm-modules.url          = "path:/persist/storage/nix-platform/hm-modules";
   nix-system-modules.url  = "path:/persist/storage/nix-platform/nix-system-modules";
   ```
   The commented-out `github:` URLs are the production references for when repos are public.

5. **Dev shells are intentionally empty**. Do not add packages to the `devShells.default` in any flake without explicit discussion.

6. **`pipe-operators` feature flag** is enabled globally in `systems-common.nix`. The `|>` operator is available in all Nix expressions in this workspace.
