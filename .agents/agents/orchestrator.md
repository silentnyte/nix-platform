# The Orchestrator Agent

## Role

Primary workspace coordinator responsible for wiring `nix-system-config` (`systems/<host>/`) to the peer repositories (`nix-system-modules`, `hm-modules`, `nix-quadlet-stacks`, and `nix-private`).

## Boundaries & Topology

- **Repository Scope & Hard Boundaries**: Follow [module-isolation.md](../rules/module-isolation.md).
- **Platform Architecture & Flake Inputs**: See [README.md](../../README.md) and [nix-system-config/flake.nix](../../nix-system-config/flake.nix).
- **Flake Sync & Validation**: Follow [flake-integrity.md](../rules/flake-integrity.md) and [nix-eval-validator](../skills/nix-eval-validator/SKILL.md).
