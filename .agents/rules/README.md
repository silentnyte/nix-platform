# Workspace Rules

This directory contains Antigravity rules for this workspace. Files with `trigger: always_on` frontmatter are injected automatically; this index is for human reference only.

| Rule | Trigger | Summary |
| :--- | :--- | :--- |
| [Nix Style Guide](nix-style-guide.md) | `always_on` | `alejandra` (`nix fmt`), `with lib;` + `let…in`, `mkDefault`, `types.path`, concise *why* comments. |
| [Flake Integrity](flake-integrity.md) | `always_on` | No `nix-shell` or `git add`/`commit`/`push`; wait for user staging before `nix flake update`; `nix-eval-validator`. |
| [Module Isolation](module-isolation.md) | `always_on` | `nsModules.*` / `hmModules.*` / `hmStacks.*` boundaries, static sorted `default.nix`, `rg` hub check, `systemInfo`. |
| [Sops Secrets](sops-secrets.md) | `always_on` | Bind sops paths in `stacks-<user>.nix`; `types.path` (no `File` suffix); prefer `stack-secrets`. |
| [Container Permissions](container-permissions.md) | `model_decision` | 4 rootless Podman UID archetypes (`keep-id` + `1000:100`, `:rw,U` for DBs, `UID`/`GID` env trap). |
| [Nix Options Guide](nix-options-guide.md) | `model_decision` | When to declare dedicated options vs catch-alls (`settings`, `extraEnv`, `extraFlags`, `extraConfig`) vs `let`, and `readOnly`/`visible`/`internal`. |
| [Documentation](documentation.md) | `always_on` | Never hand-edit module/stack `README.md` files; always run `gen-docs` via `/nix-platform-documenter`. |
| [Privacy & Sensitive Data](privacy-leak-prevention.md) | `always_on` | Keep patterns from `nix-private/.privacy-patterns` in `nix-private` only; never print/commit secret values. |
| [Agent Planning](planning.md) | `always_on` | Do not create planning artifacts (`implementation_plan.md`, `task.md`, `walkthrough.md`); execute directly. |
| [User Environment](user-environment.md) | `always_on` | Format user commands for `fish` shell and prefer modern CLI tools (`rg`, `fd`, `bat`, `eza`, `procs`, `duf`, `dust`). |
