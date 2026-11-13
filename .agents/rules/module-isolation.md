# Module Isolation

**Purpose**: Clean architectural boundaries across the five repositories

## Repo Responsibility Map

| Repo | Namespace | Scope |
|---|---|---|
| `nix-system-config` | — (hub) | Per-host wiring, secrets binding, flake inputs, machine deployments |
| `nix-system-modules` | `nsModules.*` | NixOS system-level options (services, programs, virtualisation, networking) |
| `hm-modules` | `hmModules.*` | User-level Home Manager options (shell, editor, git, user packages) |
| `nix-quadlet-stacks` | `hmStacks.*` | Rootless Podman container definitions (`virtualisation.quadlet.*`) |
| `nix-private` | — (private data) | Host topology (`system-info.nix`), user directory (`system-users.nix`), SOPS YAMLs |

## Hard Boundaries

- **Never** add `virtualisation.quadlet.*` options to `nix-system-modules`. All container configuration lives in `nix-quadlet-stacks`.
- **Never** add `services.*` or system-level NixOS options to `hm-modules`. Those belong in `nix-system-modules` or the hub.
- **Never** reference sops secret paths inside `hm-modules` or `nix-quadlet-stacks`. Secret paths are always bound in `nix-system-config/systems/<host>/stacks-<user>.nix`.
- **Never** import leaf repos from each other. They are peers; only the hub (`nix-system-config`) imports all of them.
- **Never** commit private domains, usernames, or IP literals to any repo other than `nix-private`.

## Consumer Pattern (hub only)

The user configures everything from `nix-system-config`. They should never need to edit files in the leaf repos for normal operation:

```
nix-system-config/systems/<host>/
├── configuration.nix   → nsModules.*.enable = true
├── home-<user>.nix     → hmModules.<name>.enable = true; imports stacks-<user>.nix
└── stacks-<user>.nix   → hmStacks.*.enable = true; all secret paths bound here
```

## Explicit Static Imports (No Dynamic Discovery)

Dynamic filesystem discovery (`readSubdirs` / `builtins.readDir`) has been eliminated across all leaf repositories. Modules and stacks are **never** auto-discovered.

Whenever creating, renaming, or removing a module or stack in a leaf repository, you **must explicitly update the main imports list in that repository's `default.nix`**:

| Repo | Main Imports File | Import Pattern |
|---|---|---|
| `nix-system-modules` | `modules/default.nix` | `./ns<Name>` |
| `hm-modules` | `modules/default.nix` | `./hm<Name>` |
| `nix-quadlet-stacks` | `quadlet-stacks/default.nix` | `./<stack-name>` (plus `./<stack-name>/<stack-name>-ext.nix` if extension exists) |

### Import Rules:
1. **Always add new modules/stacks to `default.nix`**: A newly created module file will NOT be evaluated until its path is added to `imports = [ ... ]` in the repository's main `default.nix`.
2. **Keep lists alphabetically sorted**: Maintain alphabetical order within `imports = [ ... ]` for clean diffs and maintainability.
3. **Never reintroduce filesystem scanning**: Do not use `readSubdirs`, `builtins.readDir`, or custom directory walkers in `default.nix`.
4. **Never import templates or scratch directories**: E.g., `quadlet-stacks/template` is a reference scaffold and must remain excluded from `quadlet-stacks/default.nix`.
5. **Option Refactor Check**: Before renaming or changing an option's name, type, or signature in any leaf repo, search `nix-system-config` with `rg` for all consumers of that option and update them (or coordinate the hub update) so builds do not break silently.

## `systemInfo` Thread

`systemInfo` (from `system-info.nix`) is passed as `specialArgs` to both NixOS and HM modules. Use it in stack files to access host metadata (`domain`, `hostIP`, `adminEmail`, etc.) without creating cross-repo dependencies.
