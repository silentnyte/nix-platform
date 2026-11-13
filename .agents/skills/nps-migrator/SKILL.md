---
name: nps-migrator
description: Migrates a quadlet module from https://github.com/Tarow/nix-podman-stacks (nps) into the local nix-quadlet-stacks format.
---

# nps-migrator

Translates an upstream module from `/persist/storage/nix-platform/_tarowRef/nix-podman-stacks/modules/<name>/` into `/persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/<name>/`.

Follow [nix-style-guide.md](../../rules/nix-style-guide.md), [module-isolation.md](../../rules/module-isolation.md), [sops-secrets.md](../../rules/sops-secrets.md), [container-permissions.md](../../rules/container-permissions.md), [documentation.md](../../rules/documentation.md), and [create-stack](../create-stack/SKILL.md).

## Prerequisites

Read [ARCHITECTURE.md](../../../nix-quadlet-stacks/ARCHITECTURE.md) and [quadlet-stacks/template/default.nix](../../../nix-quadlet-stacks/quadlet-stacks/template/default.nix). Use `create-stack` instead when authoring a stack with no upstream reference.

## 1. Option Namespace Mapping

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
| `services.podman.containers.<name>.extraEnv.KEY.fromFile` | `stack-secrets` (`type = "file"` or `type = "env"`) |
| `services.podman.containers.<name>.environmentFile` | `containerConfig.environmentFiles` (fallback only; prefer `stack-secrets`) |
| `services.podman.containers.<name>.port` / `traefik.name` | `meta.port` / `meta.subdomain` |
| `services.podman.containers.<name>.wantsContainer` / `dependsOnContainer` | `unitConfig.Wants` (`Requires` for hard deps) + `unitConfig.After` |
| `services.podman.containers.<name>.homepage.*` | `meta.displayName`, `meta.group`, `meta.description`, `meta.icon` (and `homepage-ext.widget` if needed) |
| `services.podman.containers.<name>.glance.*` / `stack` | **Skip** |

Do **not** copy upstream `autoStart`, `Restart*`, `autoUpdate`, `networks = ["traefik-proxy"]`, `addHosts`, `/etc/localtime`, or Alloy scrape boilerplate — `stack-defaults.nix` injects these automatically.

## 2. OIDC & Multi-Container Mapping

- **OIDC**: Create `oidc.nix` from `quadlet-stacks/template/oidc.nix` and import `./oidc.nix`:
  - `clientSecretFile` → `clientSecret` (no `File` suffix); `clientSecretHash` → `clientSecretHash`.
  - `nps.stacks.authelia.oidc.clients.<name>` → `hmStacks.authelia.oidc.clients.<name>`.
  - `redirect_uris = ["${appCfg.meta.externalUrl}/path"]`, `authorization_policy = mkDefault stack`.
  - LLDAP groups → `hmStacks.lldap.bootstrap.groups`; Authelia policies → `hmStacks.authelia.settings`.
- **Pods**: Define `virtualisation.quadlet.pods.<name>` and set `containerConfig.pod = "<name>.pod"` on member containers (share `localhost:<port>`; use `:rw,U` on DB/cache volumes in `keep-id` pods).

## 3. Secrets (`extraEnv.fromFile` Migration)

Prefer `stack-secrets` (`type = "file"` → `/run/secrets/<name>`, or `type = "env"` with `target = "VAR"`). Fall back to `*_FILE` volume mounts or `environmentFiles` only if the app cannot use `stack-secrets`.

## 4. Finalize & Validate

1. Register `./<name>` (and any `./<name>/<name>-ext.nix`) alphabetically in `quadlet-stacks/default.nix`.
2. Run `/nix-platform-documenter` for `quadlet-stacks <name>`.
3. Follow [flake-integrity.md](../../rules/flake-integrity.md) to wait for user staging, update `nix-quadlet-stacks` in `nix-system-config`, and validate with `nix-eval-validator`.
