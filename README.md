# nix-platform

The umbrella workspace and declarative platform hub for a multi-repository NixOS configuration system. This repository manages the sub-repositories, coordinates deployment targets, and enforces architectural boundaries across system, user, container, and private data layers.

---

## System Architecture

The platform is structured into **five isolated layers** to enforce separation of concerns, least-privilege security boundaries, and modular reuse:

```mermaid
graph TD
    nix_platform["nix-platform (Umbrella Workspace)"]
    nix_system_config["nix-system-config (Target Deployments)"]
    nix_system_modules["nix-system-modules (NixOS Modules)"]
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

| Repository | Namespace | Role & Scope | Primary Documentation |
| :--- | :--- | :--- | :--- |
| **[nix-system-config](nix-system-config/README.md)** | `—` (Hub) | Central deployment hub, machine profiles (`m1s`, `nixos-pveVM`, `vps`, `wsl`), Sops secret bindings, and network topology. | [Hub README](nix-system-config/README.md) |
| **[nix-system-modules](nix-system-modules/README.md)** | `nsModules.*` | Reusable host-level NixOS modules (Podman host setup, Tailscale, persistence, Node Exporter, CrowdSec bouncer). | [System Modules README](nix-system-modules/README.md) |
| **[hm-modules](hm-modules/README.md)** | `hmModules.*` | Reusable Home Manager user environment modules (shell configuration, Neovim via NVF, Git, user-level Podman). | [HM Modules README](hm-modules/README.md) |
| **[nix-quadlet-stacks](nix-quadlet-stacks/README.md)** | `hmStacks.*` | Declarative rootless Podman Quadlet container stacks managed via Home Manager (over 30 services, Traefik ingress, OIDC). | [Quadlet Stacks README](nix-quadlet-stacks/README.md) |
| **`nix-private`** | `—` (Private) | Air-gapped private registry for host topologies, user accounts, and SOPS encryption keys. Excluded from public commits. | [Privacy Guidelines](.agents/rules/privacy-leak-prevention.md) |

---

## System Nodes & Topologies

| Host | Architecture | Primary Role | Core Services |
| :--- | :--- | :--- | :--- |
| **`m1s`** | `aarch64-linux` | Identity, DNS, and primary data storage | Blocky DNS, Authelia SSO, LLDAP, Forgejo, Ntfy, Home Assistant |
| **`nixos-pveVM`** | `x86_64-linux` | Telemetry aggregation, media streaming & backups | Prometheus, Loki, OpenObserve, Grafana, Gatus, Homepage, Jellyfin |
| **`vps`** | `x86_64-linux` | Public edge ingress & VPN coordination | Traefik reverse proxy, Headscale control plane, CrowdSec |
| **`wsl`** | `x86_64-linux` | Development and deployment workstation | Nix build harness, development shells, administration tooling |

For host configuration specifics and networking flow diagrams, see [nix-system-config/README.md](nix-system-config/README.md).

---

## Workflow & Deployment

### 1. Leaf Repositories & Flake Locks
Leaf repositories are peers and never import one another. After modifying a leaf repository:
1. Commit the change within the leaf repository.
2. Update the corresponding flake input in `nix-system-config`:
   ```fish
   nix flake update <leaf-repo-name> --flake /persist/storage/nix-platform/nix-system-config
   ```
For complete dependency management rules, see [.agents/rules/flake-integrity.md](.agents/rules/flake-integrity.md).

### 2. Deployment
System deployments are executed from the workstation or target hosts using `nh` or `nixos-rebuild`:
```fish
# Deploy to local or target host
nh os switch /persist/storage/nix-platform/nix-system-config --target <hostname>

# Or using nixos-rebuild directly:
nixos-rebuild switch --flake /persist/storage/nix-platform/nix-system-config#<hostname>
```

---

## Architecture Reviews & AI Agent Guidelines

- **Architecture & Security Audits**:
  - [00-summary.md](_review-2026-10-29/00-summary.md) — Comprehensive executive summary and ranked ROI roadmap.
  - [01-architecture.md](_review-2026-10-29/01-architecture.md) — Multi-repo flake graph, evaluation performance, and module isolation.
  - [02-security.md](_review-2026-10-29/02-security.md) — Edge compromise threat modeling, secret isolation, and container sandboxing.
  - [03-simplification.md](_review-2026-10-29/03-simplification.md) — Over-engineering analysis and dead code pruning.
- **Agent Rules & Development Guidelines**:
  - [.agents/rules/README.md](.agents/rules/README.md) — Master index of workspace rules (Nix style, container permissions, Sops secrets, privacy).
  - [.agents/rules/documentation.md](.agents/rules/documentation.md) — Automated documentation generation policy (`/nix-platform-documenter`).
