---
name: nix-eval-validator
description: Validates Nix syntax and flake integrity before proposing or committing changes.
---

# nix-eval-validator

## Capability

Verifies syntax and evaluation integrity of Nix files before they are presented or committed. Must be used whenever a `.nix` file is created or modified.

## Instructions

Note to Agent: There is no `scripts/validate.sh` wrapper script. You must manually execute the commands below using your `run_command` tool.

### 1. Syntax-Only Check (fast, single file)

Run this first for any changed `.nix` file:

```bash
nix-instantiate --parse <path/to/file.nix>
```

A clean exit (no output) means valid syntax. Any error must be fixed before proceeding.

### 2. Flake Check (leaf repos)

After modifying a leaf repo, validate its flake:

```bash
# For hm-modules changes:
nix flake check /persist/storage/nix-platform/hm-modules

# For nix-system-modules changes:
nix flake check /persist/storage/nix-platform/nix-system-modules

# For nix-quadlet-stacks changes:
nix flake check /persist/storage/nix-platform/nix-quadlet-stacks
```

### 3. Hub Dry-Run Build (full evaluation)

For changes that affect the hub or after updating a flake input, run a dry build for the affected host.
**Crucial Note**: Nix evaluation is lazy. If you created a new module or stack, you **must enable it** in the appropriate configuration file in `nix-system-config` (e.g., `stacks-<user>.nix` or `configuration.nix`) before running the dry build. Otherwise, its `config` block will not be evaluated and errors will be missed.

```bash
# Replace nixos-pveVM with the target hostname from systems-config.nix
nixos-rebuild dry-build --flake /persist/storage/nix-platform/nix-system-config#nixos-pveVM
```

Available hostnames: `nixos-pveVM`, `nixos-vps`, `nixos-arm`

### 4. Order of Operations

Always validate in this order:
1. `nix-instantiate --parse` on the changed file(s)
2. `nix flake check` on the affected leaf repo (if applicable)
3. `nixos-rebuild dry-build` on the hub (before suggesting a rebuild to the user)

If any step fails: fix the error and re-validate from step 1.

### 5. Trigger

This skill **must** be used before:
- Presenting a new `.nix` file as a final answer
- Suggesting `nixos-rebuild switch`
- Committing changes to any repo
