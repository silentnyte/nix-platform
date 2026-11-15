---
trigger: always_on
---

# Flake Integrity

1. **No `nix-shell`**: Use `nix develop`. Leaf flake `devShells.default` are intentionally empty (only the `nix-system-config` hub operator shell includes core/sops tooling) — never add packages to leaf `devShells.default` without discussion.
2. **Lock Files**: Never manually edit `flake.lock`. Update via:
   - `nix flake update <input> --flake /persist/storage/nix-platform/nix-system-config` (or omit `<input>` for all)
3. **Git Boundary & Leaf Sync**:
   - **Never** run `git add`, `git commit`, or `git push`.
   - After editing a leaf repo (`hm-modules`, `nix-system-modules`, `nix-quadlet-stacks`), wait for the user to stage/commit there, then run `nix flake update <repo-name>` in `nix-system-config`.
   - Keep active local `path:` inputs in `nix-system-config/flake.nix`; do not switch them to the commented `github:` references.
4. **Validation Gate**: Validate `.nix` changes with `nix-eval-validator` (tier-appropriate: `alejandra --check` / `deadnix` / `statix` + targeted `nix eval`, up to `nix flake check` / `nixos-rebuild dry-build` / `nix-check-all`) before finishing or recommending a rebuild.
5. **`pipe-operators`**: Enabled globally in `system-common.nix`; `|>` is available across all Nix expressions.
