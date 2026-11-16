---
name: nps-migrator
description: Migrates a quadlet module from https://github.com/Tarow/nix-podman-stacks (nps) into the local nix-quadlet-stacks format.
---

# nps-migrator

Translates an upstream module from `/persist/storage/nix-platform/_tarowRef/nix-podman-stacks/modules/<name>/` into `/persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/<name>/`.

Follow [create-stack](../create-stack/SKILL.md) (for `stack-defaults.nix` auto-injections, 4-tier provisioning, OIDC, and `stack-secrets`), [nix-style-guide.md](../../rules/nix-style-guide.md), [nix-options-guide.md](../../rules/nix-options-guide.md), [module-isolation.md](../../rules/module-isolation.md), [sops-secrets.md](../../rules/sops-secrets.md), [container-permissions.md](../../rules/container-permissions.md), and [documentation.md](../../rules/documentation.md).

## Prerequisites

Read [ARCHITECTURE.md](../../../nix-quadlet-stacks/ARCHITECTURE.md) and [quadlet-stacks/template/default.nix](../../../nix-quadlet-stacks/quadlet-stacks/template/default.nix). Use `create-stack` instead when authoring a stack with no upstream reference.

## Upstream-to-Local Delta

| Upstream (`nps`) | Local (`nix-quadlet-stacks`) |
|---|---|
| `config.nps.stacks.<name>` | `config.hmStacks.<name>` |
| `config.nps.stacks.<name>.containers.<name>` | `config.virtualisation.quadlet.containers.<name>` |
| `config.nps.containers.<name>.traefik.serviceUrl` | `appCfg.meta.externalUrl` |
| `config.nps.storageBaseDir` / `mediaStorageBaseDir` | `stackCommon.stacksDataDir` / `stackCommon.stacksMediaDir` |
| `config.nps.defaultUid` / `defaultGid` | Follow [container-permissions.md](../../rules/container-permissions.md) (`userns` unset vs `keep-id` + `1000:100`) |
| `services.podman.containers.<name>.volumeMap.x = "h:c"` | `containerConfig.volumes = [ "h:c" ]` |
| `services.podman.containers.<name>.image` | Pin tag via `imageVersion` `default` (instead of `"latest"` when pinned upstream) |
| `services.podman.containers.<name>.environment` / `extraEnv.KEY = val` | `containerConfig.environments` |
| `services.podman.containers.<name>.extraEnv.KEY.fromFile` | `stack-secrets` (`type = "file"` or `type = "env"`) per [sops-secrets.md](../../rules/sops-secrets.md) |
| `services.podman.containers.<name>.environmentFile` | `containerConfig.environmentFiles` (fallback only; prefer `stack-secrets`) |
| `services.podman.containers.<name>.port` / `traefik.name` | `meta.port` / `meta.subdomain` |
| `services.podman.containers.<name>.wantsContainer` / `dependsOnContainer` | `unitConfig.Wants` (`Requires` for hard deps) + `unitConfig.After` |
| `services.podman.containers.<name>.homepage.*` | `meta.displayName`, `meta.group`, `meta.description`, `meta.icon` (and `homepage-ext.widget` if needed) |
| `services.podman.containers.<name>.glance.*` / `stack` | **Skip** |
| `nps.stacks.authelia.oidc.clients.<name>` / `clientSecretFile` | `hmStacks.authelia.oidc.clients.<name>` / `clientSecret` (via `./oidc.nix` from `template/oidc.nix`) |
| Upstream `autoStart`, `Restart*`, `autoUpdate`, `networks = ["traefik-proxy"]`, `addHosts`, `/etc/localtime`, Alloy scrape boilerplate | **Drop** — injected automatically by `stack-defaults.nix` |

For pods, define `virtualisation.quadlet.pods.<name>`, set `containerConfig.pod = "<name>.pod"` on member containers (sharing `localhost:<port>`), and add `:rw,U` on DB/cache volumes in `keep-id` pods.

## Finalize & Validate

1. Register `./<name>` (and any `./<name>/<name>-ext.nix`) alphabetically in `quadlet-stacks/default.nix`.
2. Run `/nix-platform-documenter` for `quadlet-stacks <name>`.
3. Follow [flake-integrity.md](../../rules/flake-integrity.md) to wait for user staging, update `nix-quadlet-stacks` in `nix-system-config`, and validate with `nix-eval-validator`.
