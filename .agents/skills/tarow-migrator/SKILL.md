---
name: tarow-migrator
description: Migrates Quadlet container stacks from Tarow/nix-podman-stacks (nps) into nix-quadlet-stacks, or NixOS/Home Manager modules from Tarow/nix-config into nix-modules / hm-modules.
---

# tarow-migrator

Translates upstream modules from `/persist/storage/nix-platform/_tarowRef/`:

- **Container stacks**: `_tarowRef/nix-podman-stacks/modules/<name>/` → `nix-quadlet-stacks/quadlet-stacks/<name>/`
- **HM / NixOS modules**: `_tarowRef/nix-config/modules/{home-manager,nixos,shared}/<name>/` → `hm-modules/modules/hm<Name>/` or `nix-modules/modules/ns<Name>/`

Always follow [AGENTS.md](../../../AGENTS.md), [nix-options-guide](../nix-options-guide/SKILL.md), and the corresponding scaffolding skill (`create-stack`, `create-hm-module`, or `create-ns-module`).

---

## 1. Quadlet Stacks (`nps` → `nix-quadlet-stacks`)

Read [ARCHITECTURE.md](../../../nix-quadlet-stacks/ARCHITECTURE.md), [quadlet-stacks/template/default.nix](../../../nix-quadlet-stacks/quadlet-stacks/template/default.nix), and [container-permissions](../container-permissions/SKILL.md).

| Upstream (`nps`)                                                                                                                       | Local (`nix-quadlet-stacks`)                                                                              |
| :------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| `config.nps.stacks.<name>`                                                                                                             | `config.hmStacks.<name>`                                                                                  |
| `config.nps.stacks.<name>.containers.<name>`                                                                                           | `config.virtualisation.quadlet.containers.<name>`                                                         |
| `config.nps.containers.<name>.traefik.serviceUrl`                                                                                      | `appCfg.meta.externalUrl`                                                                                 |
| `config.nps.storageBaseDir` / `mediaStorageBaseDir`                                                                                    | `stackCommon.stacksDataDir` / `stackCommon.stacksMediaDir`                                                |
| `config.nps.defaultUid` / `defaultGid`                                                                                                 | Follow `container-permissions` (`userns` unset vs `keep-id` + `1000:100`)                                 |
| `services.podman.containers.<name>.volumeMap.x = "h:c"`                                                                                | `containerConfig.volumes = [ "h:c" ]`                                                                     |
| `services.podman.containers.<name>.image`                                                                                              | Pin tag via `imageVersion` `default` (never `"latest"`)                                                   |
| `services.podman.containers.<name>.environment` / `extraEnv.KEY = val`                                                                 | `containerConfig.environments`                                                                            |
| `services.podman.containers.<name>.extraEnv.KEY.fromFile`                                                                              | `stack-secrets` (`type = "file"` or `type = "env"`) per [AGENTS.md §5](../../../AGENTS.md#5-sops-secrets) |
| `services.podman.containers.<name>.environmentFile`                                                                                    | `containerConfig.environmentFiles` (fallback only; prefer `stack-secrets`)                                |
| `services.podman.containers.<name>.port` / `traefik.name`                                                                              | `meta.port` / `meta.subdomain`                                                                            |
| `services.podman.containers.<name>.wantsContainer` / `dependsOnContainer`                                                              | `unitConfig.Wants` (`Requires` for hard deps) + `unitConfig.After`                                        |
| `services.podman.containers.<name>.homepage.*`                                                                                         | `meta.displayName`, `meta.group`, `meta.description`, `meta.icon` (plus `homepage-ext.widget` if needed)  |
| `services.podman.containers.<name>.glance.*` / `stack`                                                                                 | **Skip**                                                                                                  |
| `nps.stacks.authelia.oidc.clients.<name>` / `clientSecretFile`                                                                         | `hmStacks.authelia.oidc.clients.<name>` / `clientSecret` (via `./oidc.nix` from `template/oidc.nix`)      |
| Upstream `autoStart`, `Restart*`, `autoUpdate`, `networks = ["traefik-proxy"]`, `addHosts`, `/etc/localtime`, Alloy scrape boilerplate | **Drop** — injected automatically by `stack-defaults.nix`                                                 |

For pods, define `virtualisation.quadlet.pods.<name>`, set `containerConfig.pod = "<name>.pod"` on member containers (sharing `localhost:<port>`), and add `:rw,U` on DB/cache volumes in `keep-id` pods.

---

## 2. System & Home Manager Modules (`tarow` → `hm-modules` / `nix-modules`)

### Classification & Naming

- `modules/home-manager/` → `hm-modules/modules/hm<PascalCase>/` (`hmModules.hm<PascalCase>`, e.g. `ssh-client` → `hmSshClient`).
- `modules/nixos/` → `nix-modules/modules/ns<PascalCase>/` (`nsModules.ns<PascalCase>`).
- `modules/shared/` → assign by options (`home.*` → HM; `services.*` / `system.*` → NixOS).
- Drop `virtualisation.quadlet.*` (use Section 1 / `create-stack`) and GUI/desktop options (Hyprland, GNOME, Stylix).

### Option & Context Mapping

| Upstream (`tarow`)                         | Local HM                                                                                    | Local NixOS                             |
| :----------------------------------------- | :------------------------------------------------------------------------------------------ | :-------------------------------------- |
| `config.tarow.<name>`                      | `config.hmModules.hm<Name>`                                                                 | `config.nsModules.ns<Name>`             |
| `config.tarow.<otherModule>`               | `config.hmModules.hm<Other>`                                                                | `config.nsModules.ns<Other>`            |
| `tarow.facts.username` / `person.name`     | `hmUser.name` (or explicit option)                                                          | `config.users.users` or explicit option |
| `tarow.facts.person.email`                 | `hmUser.email` (or explicit option)                                                         | Explicit option                         |
| `tarow.facts.uid` / `gid`                  | `hmUser.uid` (or explicit option)                                                           | Hub user config (`system-users.nix`)    |
| `tarow.facts.ip4Address`                   | Explicit option                                                                             | Explicit option                         |
| `inputs` / `osConfig` / `submoduleSupport` | Drop unless actually needed                                                                 | Drop unless actually needed             |
| LLDAP group bootstrap                      | Handled in `nix-quadlet-stacks` via `hmStacks.lldap.bootstrap.groups`, not HM/NixOS modules | Same                                    |

_(Note: `hmUser` is passed to Home Manager modules via `_module.args` from `nix-private/system-users.nix`; accept `hmUser ? {},` in module args when needed.)_

---

## 3. Finalize & Validate

1. Register alphabetically in the target root `default.nix`:
    - `nix-quadlet-stacks/quadlet-stacks/default.nix` (`./<name>`, plus `./<name>/<name>-ext.nix` if present)
    - `hm-modules/modules/default.nix` (`./hm<Name>`)
    - `nix-modules/modules/default.nix` (`./ns<Name>`)
2. Run `/nix-platform-documenter` for the new stack or module (`gen-docs <stacks|hm|ns> <name>`).
3. Follow [AGENTS.md §7](../../../AGENTS.md#7-flake-integrity) to wait for user staging, update the hub flake input, and validate with `nix-eval-validator`.
