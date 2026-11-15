---
trigger: always_on
---

# Module Isolation

## Repository Scope

| Repo | Namespace | Scope |
| :--- | :--- | :--- |
| `nix-system-config` | — (hub) | Per-host wiring (`configuration.nix`, `home-<user>.nix`, `stacks-<user>.nix`), secrets, flake inputs |
| `nix-system-modules` | `nsModules.*` | NixOS system options (services, programs, virtualisation, networking) |
| `hm-modules` | `hmModules.*` | Home Manager user options (shell, editor, git, user packages) |
| `nix-quadlet-stacks` | `hmStacks.*` | Rootless Podman container stacks (`virtualisation.quadlet.*`) |
| `nix-private` | — (private) | Host topology (`system-info.nix`), users (`system-users.nix`), SOPS YAMLs |

## Hard Boundaries

- Never add `virtualisation.quadlet.*` to `nix-system-modules` (belongs in `nix-quadlet-stacks`).
- Never add `services.*` or NixOS system options to `hm-modules` (belongs in `nix-system-modules` or hub).
- Never reference sops secret paths in `hm-modules` or `nix-quadlet-stacks` (bind them in `nix-system-config/systems/<host>/stacks-<user>.nix`).
- Never import leaf repos from each other; only `nix-system-config` imports all peers.
- Use `systemInfo` (passed via `specialArgs` from `system-info.nix`) for host metadata (`domain`, `hostIP`, `adminUser.email`, etc.).

## Static Imports & Refactors

Keep `imports = [ ... ]` explicit and **alphabetically sorted** in each leaf root (never use dynamic `builtins.readDir`, and keep `quadlet-stacks/template` and scratch dirs excluded):
- `nix-system-modules/modules/default.nix` (`./ns<Name>`)
- `hm-modules/modules/default.nix` (`./hm<Name>`)
- `nix-quadlet-stacks/quadlet-stacks/default.nix` (`./<stack-name>`, plus `./<stack-name>/<stack-name>-ext.nix` if present)

Before renaming or changing any leaf option name/type/signature, `rg` `nix-system-config` for consumers and update or coordinate the hub change.
