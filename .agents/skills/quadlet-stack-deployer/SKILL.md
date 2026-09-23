---
name: quadlet-stack-deployer
description: Previews rendered Quadlet files using podman tools.
---

# quadlet-stack-deployer

## Capability

Allows the agent to inspect how a Quadlet stack will render after NixOS activation, and to verify that generated systemd units and container configurations are correct.

## Instructions

### 1. Pre-Deployment Validation

Always run the `nix-eval-validator` skill first to confirm Nix syntax and evaluation succeed before touching a running system.

### 2. Inspect Generated Quadlet Unit Files

After `nixos-rebuild switch`, quadlet-nix writes unit files to:

```bash
ls ~/.config/containers/systemd/
```

For each container defined in Nix, there will be a corresponding `.container` or `.pod` file. Inspect the generated unit to verify volumes, environments, and labels translated correctly:

```bash
cat ~/.config/containers/systemd/<name>.container
```

### 3. Check Service Status

```bash
# Check if the container service started correctly
systemctl --user status <name>.service

# Check pod service (for pod-based stacks)
systemctl --user status <name>-pod.service

# View recent logs
journalctl --user -u <name>.service -n 50
```

### 4. Socket Activation Verification

For containers using `stack-sockets`:

```bash
# Check the socket unit
systemctl --user status <name>-<port>.socket

# List all active sockets
systemctl --user list-sockets
```

### 5. Traefik Label Verification

To confirm Traefik labels were generated correctly:

```bash
podman inspect <container-name> --format '{{json .Config.Labels}}' | jq
```

### 6. Trigger

Use this skill when:
- A new stack has been activated and you need to verify correct rendering
- A container fails to start after a rebuild
- Socket activation or Traefik routing appears misconfigured
