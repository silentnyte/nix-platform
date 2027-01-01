---
name: nix-eval-validator
description: Validates Nix syntax, formatting, lints, and flake evaluation across small, medium, and cross-repo changes.
---

# nix-eval-validator

Enforces the Validation Gate in [AGENTS.md §7](../../../AGENTS.md#7-flake-integrity). Scale validation to the blast radius of the change so small edits stay fast and large changes cover every host.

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
nix eval --json /persist/storage/nix-platform/nix-systems#nixosConfigurations.<host>.config.<attrPath>
```

_(Note: `alejandra --check` also validates Nix syntax and handles `|>` pipe operators without needing `--extra-experimental-features`. `nix-systems/flake.nix` already declares `git+file:///persist/storage/nix-platform/nix-private`; only pass `--override-input nix-private <path>` when testing an uncommitted alternate `nix-private` directory or an older lock.)_

### 2. Medium Changes (new module/stack, option wiring, or single-host config)

1. Run Tier 1 formatting/lint checks on modified `.nix` files.
2. Build leaf checks (`ci-eval`, `ci-oidc-eval`) on any modified leaf repo:
    ```bash
    nix flake check /persist/storage/nix-platform/<leaf-repo>
    ```
    Supported leaf repos: `hm-modules`, `nix-modules`, `nix-quadlet-stacks`.
3. Dry-build the affected host in `nix-systems` (enable new modules/stacks in the host config first so lazy evaluation actually evaluates `config`):
    ```bash
    nixos-rebuild dry-build --flake /persist/storage/nix-platform/nix-systems#<host>
    ```
    Available hosts: `m1s`, `nixvm`, `vps`, `wsl`.
    _(If testing uncommitted leaf edits before updating `nix-systems/flake.lock`, also pass `--override-input <leaf-repo> path:/persist/storage/nix-platform/<leaf-repo>`.)_
4. **Quadlet permission lint** (for new/edited `nix-quadlet-stacks` pods/containers):
    ```bash
    inspect-container --lint-quadlets <rendered-quadlet-dir>
    ```

### 3. Large Changes (`stack-defaults.nix`, `system-common.nix`, `home-common.nix`, option renames, multi-repo)

1. Verify every host evaluates cleanly (evals `.drvPath` across all 4 hosts without forcing full remote builds):
    ```bash
    nix eval --raw /persist/storage/nix-platform/nix-systems#nixosConfigurations.<host>.config.system.build.toplevel.drvPath
    ```
    Run for each of: `m1s`, `nixvm`, `vps`, `wsl`.
2. After the user stages leaf changes and `sync-flakes` updates `nix-systems/flake.lock`, run the full 4-repo sweep:
    ```bash
    /persist/storage/nix-platform/nix-systems/scripts/nix-check-all
    ```

### 4. Pre-Commit VM Integration Tests (Only When Ready to Commit)

Do **not** run VM integration tests on every edit or line change — rely on Tiers 1–3 while iterating. Run the affected VM test(s) only once a stack, harness, or hub wiring change is ready to commit (always with a `timeout` cap and at most 2–3 VMs in parallel):

```bash
# nix-quadlet-stacks: affected stack (~1-2 min standard, ~4-6 min heavy)
timeout --kill-after=15 600 nix build path:/persist/storage/nix-platform/nix-quadlet-stacks#integrationTests.x86_64-linux.<stack>-integration --no-link --option sandbox false -L

# nix-quadlet-stacks: image/Renovate alignment check (fast; run whenever images change)
python3 /persist/storage/nix-platform/nix-quadlet-stacks/tests/check-renovate-images.py

# nix-systems: host-profile suites (~3 min each)
timeout --kill-after=15 600 nix build path:/persist/storage/nix-platform/nix-systems#integrationTests.x86_64-linux.vps-core --override-input nix-private path:/persist/storage/nix-platform/nix-systems/private --no-link --option sandbox false -L
```

## Error Handling & Trigger

- If any step fails, fix the issue and restart from Tier 1 on the changed file(s).
- Required before finishing `.nix` edits, presenting new/updated `.nix` files, or recommending `nh os switch` / `nh-remote` / `nhp`.
