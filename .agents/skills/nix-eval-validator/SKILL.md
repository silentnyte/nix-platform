---
name: nix-eval-validator
description: Validates Nix syntax, formatting, lints, and flake evaluation across small, medium, and cross-repo changes.
---

# nix-eval-validator

Enforces the Validation Gate in [flake-integrity.md](../../rules/flake-integrity.md). Scale validation to the blast radius of the change so small edits stay fast and large changes cover every host.

## Tiered Workflow

### 1. Small Changes (single file, option description, alias, or isolated fix)

Run fast static checks + targeted evaluation without building full closures:

```bash
# Format check + unused/anti-pattern lints (run statix from repo root)
alejandra --check <file.nix>
deadnix <file.nix>
statix check --config <repo>/statix.toml <file.nix>

# Syntax check (if alejandra --check isn't available)
nix-instantiate --parse <file.nix>

# Fast eval-only flake check (leaf repo) or targeted hub option eval
nix flake check --no-build /persist/storage/nix-platform/<leaf-repo>
nix eval --json /persist/storage/nix-platform/nix-system-config#nixosConfigurations.<host>.config.<attrPath> \
  --override-input nix-private path:/persist/storage/nix-platform/nix-private
```

*(Note: `alejandra --check` also validates Nix syntax and handles `|>` pipe operators without needing `--extra-experimental-features`.)*

### 2. Medium Changes (new module/stack, option wiring, or single-host config)

1. Run Tier 1 formatting/lint checks on modified `.nix` files.
2. Build leaf checks (`ci-eval`, `ci-oidc-eval`) on any modified leaf repo:
   ```bash
   nix flake check /persist/storage/nix-platform/<leaf-repo>
   ```
   Supported leaf repos: `hm-modules`, `nix-system-modules`, `nix-quadlet-stacks`.
3. Dry-build the affected host in `nix-system-config` (enable new modules/stacks in the host config first so lazy evaluation actually evaluates `config`):
   ```bash
   nixos-rebuild dry-build --flake /persist/storage/nix-platform/nix-system-config#<host> \
     --override-input nix-private path:/persist/storage/nix-platform/nix-private
   ```
   Available hosts: `m1s`, `nixos-pveVM`, `vps`, `wsl`.
   *(If testing uncommitted leaf edits before updating `nix-system-config/flake.lock`, also pass `--override-input <leaf-repo> path:/persist/storage/nix-platform/<leaf-repo>`.)*
4. **Quadlet permission lint** (for new/edited `nix-quadlet-stacks` pods/containers):
   ```bash
   inspect-container --lint-quadlets <rendered-quadlet-dir>
   ```

### 3. Large Changes (`stack-defaults.nix`, `system-common.nix`, `home-common.nix`, option renames, multi-repo)

1. Verify every host evaluates cleanly (evals `.drvPath` across all 4 hosts without forcing full remote builds):
   ```bash
   nix eval --raw /persist/storage/nix-platform/nix-system-config#nixosConfigurations.<host>.config.system.build.toplevel.drvPath \
     --override-input nix-private path:/persist/storage/nix-platform/nix-private
   ```
   Run for each of: `m1s`, `nixos-pveVM`, `vps`, `wsl`.
2. After the user stages leaf changes and `sync-flakes` updates `nix-system-config/flake.lock`, run the full 4-repo sweep:
   ```bash
   /persist/storage/nix-platform/nix-system-config/scripts/nix-check-all
   ```

## Error Handling & Trigger

- If any step fails, fix the issue and restart from Tier 1 on the changed file(s).
- Required before finishing `.nix` edits, presenting new/updated `.nix` files, or recommending `nh os switch` / `nh-remote` / `nhp`.
