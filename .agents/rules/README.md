---
trigger: always_on
---

# Workspace Rules

This directory contains rules for the Antigravity agent to follow when working on this workspace.

| Rule Name                               | Purpose               | Summary                                                                                                                                                |
| :-------------------------------------- | :-------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Nix Style Guide](nix-style-guide.md)   | Consistency           | Use `alejandra`. Prefer `with lib;` at the top of modules to reduce boilerplate. Use `let…in` for local variables.                                     |
| [Flake Integrity](flake-integrity.md)   | Dependency Management | Never use `nix-shell` or run `git add`/`commit`. Wait for user to stage leaf changes before `nix flake update`; run `nix-eval-validator`.              |
| [Module Isolation](module-isolation.md) | Clean Architecture    | `nsModules.*` = NixOS system config. `hmModules.*` = user config. `hmStacks.*` = containers. Keep boundaries clean, static `default.nix` imports, and `rg` hub consumers on option renames. |
| [Sops Secrets](sops-secrets.md)         | Secret Safety         | All sops secret paths are bound in `stacks-<user>.nix` in the hub. Never hard-code secrets. Always use `lib.types.path` for secret options.            |
| [Agent Planning](planning.md)           | Streamlined Workflow  | Do not create planning artifacts (`implementation_plan.md`, `task.md`, `walkthrough.md`). Execute directly.                                            |
| [Container Permissions](container-permissions.md) | File Ownership       | Follow the 4 container permission archetypes. Never use `keep-id` without `user = "1000:100"`. Always use `:rw,U` for DBs in `keep-id` pods.           |
| [Documentation](documentation.md)       | Automated Docs        | Never manually edit module or stack `README.md` files. Always use `/nix-platform-documenter`.                                                                   |
| [Privacy & Sensitive Data](privacy-leak-prevention.md) | Data Protection | Never add patterns from `nix-private/.privacy-patterns` outside `nix-private`, and never echo or commit secret values. |
| [User Environment](user-environment.md) | User Shell & CLI Tools | User runs `fish` shell. Always format user terminal commands for Fish. Prefer modern Rust/Go tools (`rg`, `fd`, `bat`, `eza`, `duf`, `dust`, `procs`, etc.). |
