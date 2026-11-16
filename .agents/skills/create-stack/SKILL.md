---
name: create-stack
description: Create a new rootless Podman Quadlet stack in nix-quadlet-stacks.
---

# Create a New Quadlet Stack

Create a rootless Podman stack in `nix-quadlet-stacks`. Follow [nix-style-guide.md](../../rules/nix-style-guide.md), [nix-options-guide.md](../../rules/nix-options-guide.md), [module-isolation.md](../../rules/module-isolation.md), [sops-secrets.md](../../rules/sops-secrets.md), [container-permissions.md](../../rules/container-permissions.md), [documentation.md](../../rules/documentation.md), and [flake-integrity.md](../../rules/flake-integrity.md).

## Prerequisites

Review [ARCHITECTURE.md](../../../nix-quadlet-stacks/ARCHITECTURE.md) and [quadlet-stacks/template/default.nix](../../../nix-quadlet-stacks/quadlet-stacks/template/default.nix) for the `meta.*` pipeline, auto-injected defaults, and `lib/` helpers.

## Steps

1. **Create stack directory**: Use kebab-case (`<name>`, option namespace `hmStacks.<name>`):
   ```fish
   mkdir -p /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/<name>
   ```
2. **Author `default.nix`** from `quadlet-stacks/template/default.nix`:
   - Define `stack = "<name>";` locally (never use the implicit `name` argument).
   - Derive external/internal URLs from `appCfg.meta.externalUrl` and `appCfg.meta.internalUrl`.
   - Rely on `stack-defaults.nix` (do **not** manually set `autoStart`, `Restart*`, `autoUpdate`, `networks`, `addHosts`, `/etc/localtime`, `/etc/timezone`, or `systemd.user.tmpfiles.rules` for volume dirs).
   - Set `meta.port` and `meta.healthPath` (auto-configures `traefik-ext`, `homepage-ext`, `gatus-ext`); add explicit `*-ext` overrides only when needed.
   - Use `stack-secrets` for secrets (`types.path` options without a `File` suffix) and `stack-files` (`"src:dest[:mode]"` or `{ source, dest, format, mode, name }`, default `0640`) for configs.
   - Use `mkSettingsOption { format = <fmt>; ... }` for generated config files (`cfg.settings` works in `stack-files` and `mkDefault` attrsets). For companion `settings-config.nix`, export a pure attrset or `{ lib, cfg, appCfg ? null, stackCommon ? null, systemInfo ? null, ... }:`.
   - Follow the **4-Tier Provisioning Architecture**:
     1. **Tier 1 (Preferred)**: Native RO mounts or `stack-files` (`mkSettingsOption` + `pkgs.formats.<fmt>`).
     2. **Tier 2**: Idempotent `serviceConfig.ExecStartPre` (`pkgs.writeShellApplication`) for seeding missing mutable files or patching local state.
     3. **Tier 3**: `serviceConfig.ExecStartPost` (`podman exec`) with readiness retry loops unless `Notify=healthy` guarantees readiness.
     4. **Tier 4**: Companion `Type = "oneshot"` container with `RemainAfterExit = "no"; Restart = "no";` (overrides `stack-defaults.nix`) for REST API bootstrapping.
   - For OIDC, copy `quadlet-stacks/template/oidc.nix`, import `./oidc.nix`, use `groups = { admin = ...; user = ...; }`, and reference `cfg.adminUser`.
3. **Register the stack**: Add `./<name>` (and `./<name>/<name>-ext.nix` if present) alphabetically to [quadlet-stacks/default.nix](../../../nix-quadlet-stacks/quadlet-stacks/default.nix).
4. **Generate `README.md`**: Run `/nix-platform-documenter` for `quadlet-stacks <name>`.
5. **Enable & validate**: Enable `hmStacks.<name>` (and bind sops paths) in `nix-system-config/systems/<host>/stacks-<user>.nix`, then follow [flake-integrity.md](../../rules/flake-integrity.md) (wait for the user to stage leaf changes, update the hub flake input, and run `nix-eval-validator`).
