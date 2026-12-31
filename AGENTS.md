# Workspace Agent Instructions

Always-on rules for the `nix-platform` multi-repository workspace. On-demand workflows and specialized guides live in `.agents/skills/*/SKILL.md` (including `container-permissions` and `nix-options-guide`).

## 1. Agent Execution & Planning

- **No Planning Artifacts**: Never create, modify, or update `implementation_plan.md`, `task.md`, or `walkthrough.md`.
- **Direct Execution**: Modify source files and run commands directly without planning, task-list, or walkthrough phases.

## 2. Privacy & Sensitive Data Protection

Applies to all repositories except `nix-private` (`nix-quadlet-stacks`, `nix-modules`, `hm-modules`, `nix-systems`).

- **Private Domain & Identity Isolation**:
    - Never add or commit private domains, usernames, or host IPs matching `nix-private/.privacy-denylist` (unless exempted by `nix-private/.privacy-allowlist`) outside `nix-private`.
    - Reference host topology dynamically via `systemInfo` / `systemsConfig` (`systemInfo.domain`, `systemInfo.tsIP`, `systemsConfig.<host>.tsIP`).
    - Use RFC placeholders in generic modules, tests, and docs: `example.com` (RFC 2606), `192.0.2.0/24` / `192.0.2.1` (RFC 5737), `2001:db8::/32` / `2001:db8::1` (RFC 3849), `admin`.
- **Secret Value Isolation**:
    - Never echo, print, or commit secret values, API tokens, password hashes, or age keys from `nix-private` — reference secrets by attribute or key path only.

## 3. Module Isolation

| Repo                 | Namespace     | Scope                                                                                                |
| :------------------- | :------------ | :--------------------------------------------------------------------------------------------------- |
| `nix-systems`        | — (hub)       | Per-host wiring (`configuration.nix`, `home-<user>.nix`, `stacks-<user>.nix`), secrets, flake inputs |
| `nix-modules`        | `nsModules.*` | NixOS system options (services, programs, virtualisation, networking)                                |
| `hm-modules`         | `hmModules.*` | Home Manager user options (shell, editor, git, user packages)                                        |
| `nix-quadlet-stacks` | `hmStacks.*`  | Rootless Podman container stacks (`virtualisation.quadlet.*`)                                        |
| `nix-private`        | — (private)   | Host topology (`system-info.nix`), users (`system-users.nix`), SOPS YAMLs                            |

### Hard Boundaries

- Never add `virtualisation.quadlet.*` to `nix-modules` (belongs in `nix-quadlet-stacks`).
- Never add `services.*` or NixOS system options to `hm-modules` (belongs in `nix-modules` or hub).
- Never reference sops secret paths in `hm-modules` or `nix-quadlet-stacks` (bind them in `nix-systems/systems/<host>/stacks-<user>.nix`).
- Never reference `systemInfo`, `systemsConfig`, `hmUser`, or `osConfig.nsModules.*` inside leaf repos (`nix-modules`, `hm-modules`, `nix-quadlet-stacks`); declare typed options with standalone RFC defaults in the leaf repo and bind host/user context via `mkDefault` in `nix-systems` (`systems/system-common.nix`, `home/home-common.nix`, `home/home-vops.nix`).
- Never import leaf repos from each other; only `nix-systems` imports all peers.

### Static Imports & Refactors

Keep `imports = [ ... ]` explicit and **alphabetically sorted** in each leaf root (never use dynamic `builtins.readDir`, and keep `quadlet-stacks/template` and scratch dirs excluded):

- `nix-modules/modules/default.nix` (`./ns<Name>`)
- `hm-modules/modules/default.nix` (`./hm<Name>`)
- `nix-quadlet-stacks/quadlet-stacks/default.nix` (`./<stack-name>`, plus `./<stack-name>/<stack-name>-ext.nix` if present)

Before renaming or changing any leaf option name/type/signature, `rg` `nix-systems` for consumers and update or coordinate the hub change.

## 4. Nix Style Guide

- **Formatter**: Format with `alejandra` by running `nix fmt <file.nix>` inside the target repo. Never use `nixpkgs-fmt` or `nix shell nixpkgs#alejandra`.
- **Module Structure & Style**: Follow top-to-bottom order using `with lib;` and `let ... in` (avoid `rec {}` and inline computed paths inside deeply nested sets). Use `mkDefault` for consumer-overridable values (`stack-*.nix`, stack `default.nix`):
    ```nix
    {config, lib, pkgs, ...}:
    with lib; let
      cfg = config.hmStacks.myApp;
      dataDir = "${config.hmStacks.common.stacksDataDir}/myApp";
    in {
      imports = [];
      options.hmStacks.myApp = {
        enable = mkEnableOption "My App container stack";
        port = mkOption {type = types.port; default = 8080; description = "HTTP listen port.";};
      };
      config = mkIf cfg.enable {
        virtualisation.quadlet.containers.myApp.port = mkDefault cfg.port;
      };
    }
    ```
- **Options**:
    - Every option requires a `description`.
    - In `hm-modules` and `nix-modules`, `enable = mkEnableOption "<meaningful description>";` must describe what the module does (never just the module name — `gen-docs` extracts it).
    - Use GFM alerts in header comments for status/warnings (`# > [!NOTE]\n# > Unused module`).
    - Secret path options use `types.path` in `with lib;` code (`lib.types.path` in prose/docs).
- **Code Comments**:
    - **Comment the _why_, not the _what_**: Add a concise 1-line `#` comment directly above complex expressions or non-standard settings (`mkForce`, `Restart = "no"`, custom UID/volume flags, hardcoded ports/workarounds) explaining the specific reason (e.g., `# Upstream API hangs without trailing slash`).
    - **Keep comments minimal**: Skip self-explanatory attributes; use multi-line `#` only for multi-step ordering/workaround constraints.

## 5. Sops Secrets

All secret paths live in `nix-private/secrets/{apps-vops,systems-root}/*.yaml` and are bound **exclusively** in `nix-systems/systems/<host>/stacks-<user>.nix`. Leaf repos only declare `lib.types.path` options to receive them.

1. **Never hard-code secret values** in `.nix` files; keys must already exist in `nix-private/secrets/*.yaml` (`sops <file>`).
2. **Never re-import `sops`**: It is imported once in `mkSystem` via `./modules/sops` (and passed through to Home Manager via `home-common.nix`).
3. **Secret option naming & type**: Always declare secret paths as `types.path` (not `types.str`) and **never append `File`** (use `dbPassword`, not `dbPasswordFile`):
    ```nix
    # Leaf module option (types.path, no "File" suffix)
    dbPassword = mkOption {
      type = types.path;
      description = "Path to the sops-managed database password secret file.";
    };
    # Hub binding (nix-systems/systems/<host>/stacks-<user>.nix)
    hmStacks.myApp.dbPassword = config.sops.secrets."myapp/db_password".path;
    ```
4. **Prefer `stack-secrets`** over `sops.templates` / `environmentFiles` in quadlet containers (use `sops.templates."myapp-env".content` with `${config.sops.placeholder."..."}` only as a last resort for legacy apps requiring `environmentFiles`):
    ```nix
    virtualisation.quadlet.containers.myApp.stack-secrets = {
      "db_password" = { source = cfg.dbPassword; };                           # → /run/secrets/db_password
      "api_key"     = { source = cfg.apiKey; type = "env"; target = "API_KEY"; };
    };
    ```
5. **Keep `nix-systems/private/` demo fixture in sync**: Whenever secret keys are added, renamed, or removed in `nix-private/secrets/` (or wired into `nix-systems`), add/update matching dummy entries in **both** `nix-systems/private/decrypted/<group>/<file>.yaml` (gitignored plaintext mirror) and `nix-systems/private/secrets/<group>/<file>.yaml` (encrypted via `SOPS_AGE_KEY_FILE=private/secrets/keys.txt sops ...`) so CI (`--override-input nix-private path:./private`) stays green. Never copy real values from `nix-private` or print `keys.txt`.

## 6. Automated Documentation

1. **Never manually create or edit module/stack `README.md` files** in `hm-modules`, `nix-modules`, or `nix-quadlet-stacks`.
2. **Never manually edit generated Grafana dashboard JSONs** (`grafana_logs_dashboard.json`, `grafana_metrics_dashboard.json`). Edit specs under `dashboards-src/` and run `npm run build && npm run check && npm test`.
3. **Always use `/nix-platform-documenter`**: `/persist/storage/nix-platform/nix-systems/scripts/gen-docs <repo_key> [module_name ...]` (repo keys: `nix-modules` (`ns`), `hm-modules` (`hm`), `quadlet-stacks` (`stacks`)).
4. **When to run**: Whenever creating a module/stack or adding, modifying, or removing options, defaults, types, or descriptions.

## 7. Flake Integrity

1. **No `nix-shell`**: Use `nix develop`. Leaf flake `devShells.default` are intentionally empty (only the `nix-systems` hub operator shell includes core/sops tooling) — never add packages to leaf `devShells.default` without discussion.
2. **Lock Files**: Never manually edit `flake.lock`. Update via `nix flake update <input> --flake /persist/storage/nix-platform/nix-systems` (or omit `<input>` for all).
3. **Git Boundary & Leaf Sync**:
    - **Never** run `git add`, `git commit`, or `git push`.
    - After editing a leaf repo (`hm-modules`, `nix-modules`, `nix-quadlet-stacks`), wait for the user to stage/commit there, then run `nix flake update <repo-name>` in `nix-systems`.
    - Active leaf inputs in `nix-systems/flake.nix` use `github:silentnyte/<repo>` (with `nix-private` remaining local `git+file://`). When testing uncommitted local leaf edits, pass `--override-input <repo-name> path:/persist/storage/nix-platform/<repo-name>`; after pushing to GitHub, run `nix flake update <repo-name>` in `nix-systems`.
4. **Validation Gate**:
    - **Nix**: Validate `.nix` changes with `nix-eval-validator` (tier-appropriate: `alejandra --check` / `deadnix` / `statix` + targeted `nix eval`, up to `nix flake check` / `nixos-rebuild dry-build` / `nix-check-all`) before finishing or recommending a rebuild.
    - **Scripts**: Validate modified scripts in `nix-systems/scripts/` before finishing — run `ruff check` and `basedpyright` (in `standard` mode; zero errors/warnings) on Python scripts, and `bash -n` (plus `shellcheck` when available) on shell scripts.
5. **`pipe-operators`**: Enabled globally in `system-common.nix`; `|>` is available across all Nix expressions.

## 8. User Environment & Shell Conventions

- **Interactive Shell (`fish`)**: Format all user-facing commands for Fish:
    - Env vars: `set -x VAR val` or `env VAR=val cmd` (never `export`)
    - Command substitution: `(cmd)` (never `$(cmd)`)
    - Internal tool note: Agent command/terminal tools typically execute in `bash`; use Bash syntax internally.
- **Modern CLI Tools** (for commands suggested to the user): `rg` (over `grep`), `fd` (over `find`), `bat` (over `cat`), `eza -la` / `eza -T` (over `ls` / `tree`), `procs` (over `ps aux`), `duf` / `dust` (over `df` / `du`).
