# nix-platform

[![built with nix](https://img.shields.io/static/v1?logo=nixos&logoColor=white&label=&message=Built%20with%20Nix&color=41439a)](https://builtwithnix.org)
[![CI](https://github.com/silentnyte/nix-platform/actions/workflows/ci.yaml/badge.svg)](https://github.com/silentnyte/nix-platform/actions/workflows/ci.yaml)
[![Renovate](https://img.shields.io/badge/renovate-enabled-brightgreen.svg)](https://renovatebot.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

The umbrella workspace and declarative platform hub for a multi-repository NixOS configuration system. This repository manages the sub-repositories, coordinates deployment targets, and enforces architectural boundaries across system, user, container, and private data layers.

## Key Tooling

- [NixOS](https://nixos.org/) — Declarative host system configuration
- [Home Manager](https://github.com/nix-community/home-manager) — Declarative user environments and container operator config
- [quadlet-nix](https://github.com/SEIAROTg/quadlet-nix) — Rootless Podman Quadlet generation
- [sops-nix](https://github.com/Mic92/sops-nix) — Runtime secret decryption
- [impermanence](https://github.com/nix-community/impermanence) — Ephemeral root filesystem persistence
- [nvf](https://github.com/notashelf/nvf) — Modular Neovim configuration

---

## System Architecture

The platform is structured into **five isolated layers** to enforce separation of concerns, least-privilege security boundaries, and modular reuse:

```mermaid
graph TD
    nix_platform["nix-platform (Umbrella Workspace)"]
    nix_system_config["nix-systems (Target Deployments)"]
    nix_system_modules["nix-modules (NixOS Modules)"]
    hm_modules["hm-modules (Home Manager Modules)"]
    nix_quadlet_stacks["nix-quadlet-stacks (Container Stacks)"]
    nix_private["nix-private (Private Data Layer)"]

    nix_platform --> nix_system_config
    nix_platform --> nix_system_modules
    nix_platform --> hm_modules
    nix_platform --> nix_quadlet_stacks
    nix_platform --> nix_private

    nix_system_config -->|Imports system services| nix_system_modules
    nix_system_config -->|Imports user environments| hm_modules
    nix_system_config -->|Pins & imports rootless containers| nix_quadlet_stacks
    nix_system_config -->|Imports host registry & user accounts| nix_private
```

---

## Repository Roles & Documentation

Each repository maintains its own scope and explicit documentation. Refer to individual READMEs for detailed configuration specs:

| Repository                                                                 | Namespace     | Role & Scope                                                                                                                                                                                                                     | Primary Documentation                                                                         |
| :------------------------------------------------------------------------- | :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| **[nix-systems](https://github.com/silentnyte/nix-systems)**               | `—` (Hub)     | Central deployment hub, machine profiles (`m1s`, `nixvm`, `vps`, `wsl`), Sops secret bindings, and network topology.                                                                                                             | [Hub README](https://github.com/silentnyte/nix-systems/blob/main/README.md)                   |
| **[nix-modules](https://github.com/silentnyte/nix-modules)**               | `nsModules.*` | Reusable host-level NixOS modules (Podman host setup, Tailscale, persistence, Node Exporter, CrowdSec bouncer).                                                                                                                  | [System Modules README](https://github.com/silentnyte/nix-modules/blob/main/README.md)        |
| **[hm-modules](https://github.com/silentnyte/hm-modules)**                 | `hmModules.*` | Reusable Home Manager user environment modules (shell configuration, Neovim via NVF, Git, user-level Podman).                                                                                                                    | [HM Modules README](https://github.com/silentnyte/hm-modules/blob/main/README.md)             |
| **[nix-quadlet-stacks](https://github.com/silentnyte/nix-quadlet-stacks)** | `hmStacks.*`  | Declarative rootless Podman Quadlet container stacks managed via Home Manager (over 30 services, Traefik ingress, OIDC).                                                                                                         | [Quadlet Stacks README](https://github.com/silentnyte/nix-quadlet-stacks/blob/main/README.md) |
| **`dashboards-src/`**                                                      | `—` (DaC)     | TypeScript (`@grafana/grafana-foundation-sdk`) Dashboards-as-Code generator compiling Grafana JSONs into `nix-quadlet-stacks` and `nix-modules`. Kept outside `path:` flake inputs so `node_modules/` never enters `/nix/store`. | `npm run build` / `npm run check`                                                             |
| **`nix-private`**                                                          | `—` (Private) | Private registry for host topologies, user accounts, encrypted SOPS secrets, and the gitignored operator age key (`secrets/keys.txt`, excluded from Nix evaluation via `git+file://`). Excluded from public commits.             | [Privacy Guidelines](AGENTS.md#2-privacy--sensitive-data-protection)                          |

---

## System Nodes & Topologies

| Host        | Architecture    | Primary Role                                     | Core Services                                                  |
| :---------- | :-------------- | :----------------------------------------------- | :------------------------------------------------------------- |
| **`m1s`**   | `aarch64-linux` | Identity, DNS, and primary data storage          | Blocky DNS, Authelia SSO, LLDAP, Forgejo, Ntfy, Home Assistant |
| **`nixvm`** | `x86_64-linux`  | Telemetry aggregation, media streaming & backups | Prometheus, Loki, Grafana, Gatus, Homepage, Jellyfin           |
| **`vps`**   | `x86_64-linux`  | Public edge ingress & VPN coordination           | Traefik reverse proxy, Headscale control plane, CrowdSec       |
| **`wsl`**   | `x86_64-linux`  | Development and deployment workstation           | Nix build harness, development shells, administration tooling  |

For host configuration specifics and networking flow diagrams, see [nix-systems/README.md](https://github.com/silentnyte/nix-systems/blob/main/README.md).

---

## Workflow & Deployment

### 0. Workspace Layout

The peer repositories are standalone repos gitignored by `nix-platform` (no git submodules). Clone them directly inside `nix-platform/`:

```fish
for r in nix-systems nix-modules hm-modules nix-quadlet-stacks nix-installer nix-odroid-m1s
  git clone "https://github.com/silentnyte/$r.git"
end
```

### 1. Leaf Repositories & Flake Locks

Leaf repositories are peers and never import one another. After modifying a leaf repository:

1. Commit the change within the leaf repository.
2. Update the corresponding flake input in `nix-systems`:
    ```fish
    nix flake update <leaf-repo-name> --flake /persist/storage/nix-platform/nix-systems
    ```

For complete dependency management rules, see [AGENTS.md §7](AGENTS.md#7-flake-integrity).

### 2. Deployment

System deployments are executed from the workstation or target hosts using `nh` or `nixos-rebuild`:

```fish
# Deploy to remote host via helper (resolves tsIP -> .local -> hostIP)
nh-remote <hostname>

# Or run nh directly:
nh os switch /persist/storage/nix-platform/nix-systems -H <hostname> --target-host admin@<host>

# Or using nixos-rebuild directly:
nixos-rebuild switch --flake /persist/storage/nix-platform/nix-systems#<hostname>
```

---

## AI Agent Guidelines

- [AGENTS.md](AGENTS.md) — Always-on workspace rules (privacy, module isolation, Nix style, Sops secrets, documentation, flake integrity).
- [.agents/skills/nix-platform-reviewer/SKILL.md](.agents/skills/nix-platform-reviewer/SKILL.md) — Multi-pass architecture, security, simplification, and documentation audit skill.

---

## Acknowledgments

- **[Tarow/nix-config](https://github.com/Tarow/nix-config)** — Inspiration for NixOS and Home Manager structure.
- **[Tarow/nix-podman-stacks](https://github.com/Tarow/nix-podman-stacks)** — Inspiration for rootless podman container stack integration (uses `services.podman`; this platform uses `quadlet-nix`).
- **[SEIAROTg/quadlet-nix](https://github.com/SEIAROTg/quadlet-nix)** — NixOS and Home Manager module powering rootless Podman Quadlet stacks.
