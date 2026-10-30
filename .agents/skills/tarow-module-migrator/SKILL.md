---
name: tarow-module-migrator
description: Migrates NixOS system or Home Manager modules from https://github.com/Tarow/nix-config into the local nix-system-modules or hm-modules format.
---

# tarow-module-migrator

## Capability

Translates NixOS system or Home Manager modules from the upstream `Tarow/nix-config` repository into the local `nix-system-modules` and `hm-modules` repositories. The two systems differ primarily in option namespaces and a few shared context values (facts).

## Reference Paths

| Repo | Path |
|------|------|
| Upstream HM modules (read-only) | `/persist/storage/nix-platform/_tarowRef/nix-config/modules/home-manager/<name>/` |
| Upstream NixOS modules (read-only) | `/persist/storage/nix-platform/_tarowRef/nix-config/modules/nixos/<name>/` |
| Upstream shared modules (read-only) | `/persist/storage/nix-platform/_tarowRef/nix-config/modules/shared/<name>/` |
| Local HM modules target | `/persist/storage/nix-platform/hm-modules/hm<Name>/` |
| Local NixOS modules target | `/persist/storage/nix-platform/nix-system-modules/ns<Name>/` |

## Instructions

### 0. Prerequisites

Before starting a migration:

1. Use the `/create-hm-module` workflow (HM) or `/create-ns-module` workflow (NixOS) to understand the exact local module template and naming conventions.
2. Run the `nix-eval-validator` skill after creating files.
3. If the upstream module has no counterpart in the local repos, create it from scratch using the appropriate workflow instead.

---

### 1. Identify the Module Type

- **Home Manager module**: lives in `modules/home-manager/` upstream → goes into `hm-modules/hm<Name>/` locally.
- **NixOS module**: lives in `modules/nixos/` upstream → goes into `nix-system-modules/ns<Name>/` locally.
- **Shared module**: lives in `modules/shared/` upstream → determine which type it becomes based on its content (`home.*` → HM, `services.*` / `system.*` → NixOS).

---

### 2. Naming Convention

| Upstream name | Local HM name | Local NixOS name |
|---|---|---|
| `git` | `hmGit` → `hmModules.hmGit` | N/A |
| `podman` | N/A | `nsPodman` → `nsModules.nsPodman` |
| `ssh-client` | `hmSshClient` → `hmModules.hmSshClient` | `nsSshClient` → `nsModules.nsSshClient` |

- HM modules: `hm<PascalCase>` directory, `hmModules.hm<PascalCase>` option namespace.
- NixOS modules: `ns<PascalCase>` directory, `nsModules.ns<PascalCase>` option namespace.

---

### 3. Option Namespace Mapping

#### Common

| Upstream | Local |
|---|---|
| `config.tarow.<name>` | `config.hmModules.hm<Name>` (HM) or `config.nsModules.ns<Name>` (NixOS) |
| `options.tarow.<name>` | `options.hmModules.hm<Name>` (HM) or `options.nsModules.ns<Name>` (NixOS) |

#### Facts / Shared Context

The upstream `tarow.facts` and `tarow.facts.person` values map to local shared options:

| Upstream | Local HM | Local NixOS |
|---|---|---|
| `config.tarow.facts.username` | `config.hmCommon.userName` | (use `config.users.users` directly or pass via hub) |
| `config.tarow.facts.person.email` | `config.hmCommon.email` | N/A |
| `config.tarow.facts.person.name` | `config.hmCommon.userName` | N/A |
| `config.tarow.facts.uid` | `config.hmCommon.uid` | (set in hub config) |
| `config.tarow.facts.gid` | `config.hmCommon.gid` | (set in hub config) |
| `config.tarow.facts.ip4Address` | No direct equivalent — pass as an explicit option | same |

#### Inter-module References

| Upstream | Local |
|---|---|
| `config.tarow.<otherModule>.enable` | `config.hmModules.hm<OtherModule>.enable` / `config.nsModules.ns<OtherModule>.enable` |
| `config.tarow.networkManager.enable` | `config.nsModules.nsNetworkManager.enable` (if that module exists locally) |

---

### 4. Template References

**HM module template** (from `/create-hm-module` workflow):
```nix
# hm-modules/hm<Name>/default.nix
{
  config,
  lib,
  pkgs,
  ...
}:
with lib; let
  cfg = config.hmModules.hm<Name>;
in {
  options.hmModules.hm<Name> = {
    enable = mkEnableOption "<Short description>";

    # Typed options here
  };

  config = mkIf cfg.enable {
    # Home Manager settings: home.packages, programs.*, home.shellAliases, etc.
  };
}
```

**NixOS module template** (from `/create-ns-module` workflow):
```nix
# nix-system-modules/ns<Name>/default.nix
{
  config,
  lib,
  pkgs,
  ...
}:
with lib; let
  cfg = config.nsModules.ns<Name>;
in {
  options.nsModules.ns<Name> = {
    enable = mkEnableOption "<Short description>";

    # Typed options here
  };

  config = mkIf cfg.enable {
    # NixOS settings: services.*, programs.*, virtualisation.*, networking.*, etc.
    # Do NOT add virtualisation.quadlet.* here — that belongs in nix-quadlet-stacks.
  };
}
```

---

### 5. Style Rules (Both Module Types)

- Use `with lib; let ... in { ... }` for readability in modules
- All options must have a `description`
- `enable` must use `mkEnableOption` (defaults to `false` implicitly)
- Always register the new module in `modules/default.nix` in the corresponding repo — `readSubdirs` dynamic discovery has been removed in favor of explicit static imports
- Do **not** add `virtualisation.quadlet.*` to NixOS modules — those belong in `nix-quadlet-stacks`
- Drop upstream UI-specific options (e.g. Hyprland, GNOME, Stylix theming) that don't apply to the local server-focused setup

---

### 6. What to Drop / Skip

The following upstream patterns have no local equivalent and should be skipped:

| Upstream pattern | Action |
|---|---|
| `with lib;` style | Keep or adopt for the local module |
| `inputs` flake arg (unless actually needed) | Drop from function signature |
| `osConfig` parameter | Drop — not used in local setup |
| `config.tarow.facts` person/email (in NixOS modules) | Drop or make it an explicit option |
| Hyprland / GNOME / Stylix / display modules | Skip entirely — server environment only |
| `lib.mkAliasOptionModule` for user paths | Evaluate if useful; usually skip |
| LLDAP group bootstrap | Not available locally |
| `submoduleSupport.enable` checks | Drop |

---

### 7. Validation

**Crucial Git Rule**: DO NOT COMMIT CHANGES. DO NOT AUTOMATICALLY STAGE FILES. The user will handle all git updates.

Run `nix-eval-validator` skill after the user has staged the files.

**HM module:**
```bash
nix flake update hm-modules --flake /persist/storage/nix-platform/nix-system-config
```

**NixOS module:**
```bash
nix flake update nix-system-modules --flake /persist/storage/nix-platform/nix-system-config
```

---

### 8. Enabling After Migration

**HM module** — in `nix-system-config/systems/<host>/home-<user>.nix`:
```nix
hmModules.hm<Name>.enable = true;
```

**NixOS module** — in `nix-system-config/systems/<host>/configuration.nix`:
```nix
nsModules.ns<Name>.enable = true;
```

---

### 9. Trigger

Use this skill when:
- The user asks to "migrate", "port", or "add" a HM or NixOS module that exists in `/persist/storage/nix-platform/_tarowRef/nix-config/modules/`
- Understanding how an upstream option/feature was implemented before writing the local version

---

### 10. Migration Checklist

Before declaring a migration complete:

- [ ] Correct naming convention applied (`hm<Name>` / `ns<Name>`)
- [ ] Option namespace is `hmModules.hm<Name>` or `nsModules.ns<Name>`
- [ ] `tarow.facts.*` references replaced with `hmCommon.*` or local options
- [ ] `tarow.<otherModule>` cross-references updated to local namespaces
- [ ] Uses `with lib;` for readable option/helper usage
- [ ] All options have a `description`
- [ ] Skipped desktop/GUI-only options (Hyprland, GNOME, Stylix)
- [ ] No `virtualisation.quadlet.*` in NixOS modules
- [ ] Module registered in `modules/default.nix` explicit `imports = [ ... ]` list
- [ ] `git add` run before `nix-eval-validator`
- [ ] `nix-eval-validator` skill passes
