---
name: tarow-module-migrator
description: Migrates NixOS system or Home Manager modules from https://github.com/Tarow/nix-config into the local nix-system-modules or hm-modules format.
---

# tarow-module-migrator

Translates upstream modules from `/persist/storage/nix-platform/_tarowRef/nix-config/modules/{home-manager,nixos,shared}/<name>/` into `/persist/storage/nix-platform/hm-modules/modules/hm<Name>/` or `/persist/storage/nix-platform/nix-system-modules/modules/ns<Name>/`.

Follow [nix-style-guide.md](../../rules/nix-style-guide.md), [module-isolation.md](../../rules/module-isolation.md), [documentation.md](../../rules/documentation.md), and `create-hm-module` / `create-ns-module` (including `hmTemplate` / `nsTemplate`).

## 1. Classification & Naming

- `modules/home-manager/` → `hm-modules/modules/hm<PascalCase>/` (`hmModules.hm<PascalCase>`, e.g. `ssh-client` → `hmSshClient`).
- `modules/nixos/` → `nix-system-modules/modules/ns<PascalCase>/` (`nsModules.ns<PascalCase>`, e.g. `ssh-client` → `nsSshClient`).
- `modules/shared/` → assign by options (`home.*` → HM; `services.*` / `system.*` → NixOS).
- Drop `virtualisation.quadlet.*` (use `create-stack` / `nps-migrator`) and GUI/desktop options (Hyprland, GNOME, Stylix).

## 2. Option & Context Mapping

| Upstream (`tarow`) | Local HM | Local NixOS |
|---|---|---|
| `config.tarow.<name>` | `config.hmModules.hm<Name>` | `config.nsModules.ns<Name>` |
| `config.tarow.<otherModule>` | `config.hmModules.hm<Other>` | `config.nsModules.ns<Other>` |
| `tarow.facts.username` / `person.name` | `config.hmCommon.userName` | `config.users.users` or explicit option |
| `tarow.facts.person.email` | `config.hmCommon.email` | Explicit option |
| `tarow.facts.uid` / `gid` | `config.hmCommon.uid` / `gid` | Hub user config |
| `tarow.facts.ip4Address` | Explicit option | Explicit option |
| `inputs` / `osConfig` / `submoduleSupport` | Drop unless actually needed | Drop unless actually needed |
| LLDAP group bootstrap | Handled in `nix-quadlet-stacks` via `hmStacks.lldap.bootstrap.groups`, not HM/NixOS modules | Same |

## 3. Finalize & Validate

1. Register `./hm<Name>` or `./ns<Name>` alphabetically in `modules/default.nix`.
2. Run `/nix-platform-documenter` for `hm-modules hm<Name>` or `nix-system-modules ns<Name>`.
3. Follow [flake-integrity.md](../../rules/flake-integrity.md) to wait for user staging, update the hub flake input, and validate with `nix-eval-validator`.
