# nix-platform

The parent repository and modular hub for a multi-repo NixOS configuration system. This repository ties together the entire platform, managing sub-repositories as Git submodules and documenting how they coordinate to deploy a secure, declarative infrastructure.

---

## The System Architecture

The configuration is divided into **five distinct layers** to enforce separation of concerns, clean boundaries, and repository isolation:

```mermaid
graph TD
    nix_platform["nix-platform (Parent Hub Repo)"]
    nix_system_config["nix-system-config (Target Deployments)"]
    nix_system_modules["nix-system-modules (System NixOS Modules)"]
    hm_modules["hm-modules (User Home Manager Modules)"]
    nix_quadlet_stacks["nix-quadlet-stacks (Container Stacks)"]

    nix_platform -->|Submodule| nix_system_config
    nix_platform -->|Submodule| nix_system_modules
    nix_platform -->|Submodule| hm_modules
    nix_platform -->|Submodule| nix_quadlet_stacks

    nix_system_config -->|Imports system settings| nix_system_modules
    nix_system_config -->|Imports user environments| hm_modules
    nix_system_config -->|Pins & imports container stacks| nix_quadlet_stacks
```

---

## Sub-Repository Roles

| Repository | Role | Purpose |
| :--- | :--- | :--- |
| [nix-system-config](file:///persist/storage/nix-platform/nix-system-config/README.md) | **Target Deployments** | Defines actual host configurations (`m1s`, `nixos-pveVM`, `vps`), maps users, and binds sops secrets to target options. |
| [nix-system-modules](file:///persist/storage/nix-platform/nix-system-modules/README.md) | **System NixOS Modules** | Custom host-level services (rootless Podman/Docker base packages, Prometheus node exporter, VS Code server services). |
| [hm-modules](file:///persist/storage/nix-platform/hm-modules/README.md) | **User HM Modules** | User environment modules (shell aliases, git options, VS Code user settings, custom Neovim configuration). |
| [nix-quadlet-stacks](file:///persist/storage/nix-platform/nix-quadlet-stacks/README.md) | **Container Stacks** | Rootless Podman Quadlet configurations (30+ services like Immich, Vaultwarden, Authelia) managed as Home Manager options. |

---

## Dependency & Configuration Flow

1. **System & User Baselines**: `nix-system-config` defines machines. Each machine imports host-level configurations from `nix-system-modules` (e.g. `nsPodman` to setup host packages) and registers shared Home Manager configurations from `hm-modules` (e.g. `hmNeoVim` or `hmShells`).
2. **Container Injection**: Stacks in `nix-quadlet-stacks` are imported as a Home Manager option suite (`hmStacks`). They are configured and enabled exclusively within `stacks-<user>.nix` files inside the `nix-system-config` host folders.
3. **Secret Safe Boundary**: No secret strings or decryption keys reside inside the modules or container stack repositories. The target deployment repository (`nix-system-config`) decrypts YAML secrets via sops-nix at runtime and passes the resulting path options (e.g. `config.sops.secrets.jwt.path`) down to the stacks.

---

## End-to-End Usage & Deployment Workflow

### 1. Adding or Modifying a Stack/Module
If you want to add a container stack (e.g. `my-app`):
- Create the module inside [nix-quadlet-stacks/quadlet-stacks/my-app](file:///persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks) using the template in `template/`.
- Commit the changes inside the leaf `nix-quadlet-stacks` repository first.
- Update the locked flake inputs in the hub's configuration:
  ```bash
  nix flake update nix-quadlet-stacks --flake /persist/storage/nix-platform/nix-system-config
  ```

### 2. Enabling Stacks on a Host
- Open [nix-system-config/systems/<hostname>/stacks-vops.nix](file:///persist/storage/nix-platform/nix-system-config/systems) and declare your configurations:
  ```nix
  hmStacks.my-app = {
    enable = true;
    imageVersion = "1.2.3";
    secret = config.sops.secrets."my-app/secret_token".path;
  };
  ```

### 3. Deploying System Configurations
- SSH into the target host.
- Navigate to the `nix-system-config` folder.
- Execute the rebuild command:
  ```bash
  nixos-rebuild switch --flake .#<hostname>
  ```
  *(e.g., `nixos-rebuild switch --flake .#nixos-pveVM` or `nixos-rebuild switch --flake .#m1s`)*
