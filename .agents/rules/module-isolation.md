# Module Isolation

**Purpose**: Clean architectural boundaries across the four repos

## Repo Responsibility Map

| Repo | Namespace | Scope |
|---|---|---|
| `nix-system-config` | — (hub) | Per-host wiring, secrets binding, flake inputs |
| `nix-system-modules` | `nsModules.*` | NixOS system-level options (services, programs, virtualisation, networking) |
| `hm-modules` | `hmModules.*` | User-level Home Manager options (shell, editor, git, user packages) |
| `nix-quadlet-stacks` | `hmStacks.*` | Rootless Podman container definitions (`virtualisation.quadlet.*`) |

## Hard Boundaries

- **Never** add `virtualisation.quadlet.*` options to `nix-system-modules`. All container configuration lives in `nix-quadlet-stacks`.
- **Never** add `services.*` or system-level NixOS options to `hm-modules`. Those belong in `nix-system-modules` or the hub.
- **Never** reference sops secret paths inside `hm-modules` or `nix-quadlet-stacks`. Secret paths are always bound in `nix-system-config/systems/<host>/stacks-<user>.nix`.
- **Never** import leaf repos from each other. They are peers; only the hub (`nix-system-config`) imports all of them.

## Consumer Pattern (hub only)

The user configures everything from `nix-system-config`. They should never need to edit files in the leaf repos for normal operation:

```
nix-system-config/systems/<host>/
├── configuration.nix   → nsModules.*.enable = true
├── home-<user>.nix     → hmModules.enableModules [...]; imports stacks-<user>.nix
└── stacks-<user>.nix   → hmStacks.*.enable = true; all secret paths bound here
```

## `systemInfo` Thread

`systemInfo` (from `systems-config.nix`) is passed as `specialArgs` to both NixOS and HM modules. Use it in stack files to access host metadata (domain, persistRootDir, adminEmail, etc.) without creating cross-repo dependencies.
