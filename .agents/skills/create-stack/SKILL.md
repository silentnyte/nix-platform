---
name: create-stack
description: Create a new rootless Podman Quadlet stack in nix-quadlet-stacks.
---

# Create a New Quadlet Stack

This skill handles the creation of a new rootless Podman container stack within the `nix-quadlet-stacks` repository.

## Prerequisites

Read `nix-quadlet-stacks/AI_CONTEXT.md` before starting — it describes the extension system, auto-injected defaults, the `stack-files` config pattern, the `stack-secrets` pattern, and the `settingsFile` attrset pattern so you don't duplicate boilerplate.

## Steps

1. **Choose a stack name** (kebab-case, e.g., `my-app`). This becomes the `hmStacks.<name>` option key and the container name.

2. **Create the stack directory**:
   ```bash
   mkdir -p /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/<name>
   ```

3. **Create `default.nix`** using the template at `quadlet-stacks/template/default.nix`. Follow these rules:
   - Use `with lib; let ... in { ... }` for readability in modules
   - Define `stack = "<name>";` as a local constant — **never use the implicit `name` argument** (avoids shadowing)
   - Define `stackMeta`, `cfg`, `appCfg`, `dataDir`, and `configDir` in the `let` block
   - Derive `url` and `internalUrl` from `traefik-ext` computed attributes via `appCfg` (e.g. `appCfg.traefik-ext.url`), never hardcode domain strings
   - Do **not** set `autoStart`, `serviceConfig.Restart*`, `containerConfig.autoUpdate`, `containerConfig.networks`, `containerConfig.addHosts`, `/etc/localtime`, or `/etc/timezone` — `stack-defaults.nix` injects these automatically
   - Do **not** use `systemd.user.tmpfiles.rules` to create host directories — `stack-defaults.nix` auto-creates all volume host dirs via `ExecStartPre`
   - Always include `traefik-ext`, `homepage-ext`, and `gatus-ext` blocks
   - Use `stack-files` for all generated or static config file copies (default mode `0640`), adhering to Tier 1 of the provisioning architecture
   - Use `stack-secrets` for all secret injection (not `environmentFiles` or sops templates)
   - If a generated config file is needed, use the **Standard Two-Option Contract**: declare `settings` (`type = <fmt>.type; default = {};`) and `settingsFile` (`type = types.path; default = <fmt>.generate "filename" cfg.settings;`), set defaults with `mkDefault { ... }` in the config block (or import from `settings-config.nix`), and pass `cfg.settingsFile` to `stack-files`
   - For companion `settings-config.nix` files: export pure static attribute sets if no dynamic context is required, or accept a single attribute set argument (`{ lib, cfg, appCfg ? null, stackCommon ? null, systemInfo ? null, ... }:`) if dynamic inputs are needed
   - Follow the **4-Tier Provisioning Architecture**:
     - **Tier 1 (Preferred)**: Native file/directory mounts via `volumes` or `stack-files`
     - **Tier 2**: Pre-start host scripts (`ExecStartPre`) via `pkgs.writeShellApplication` for seeding missing files or patching state
     - **Tier 3**: Post-start in-container CLI commands (`ExecStartPost`) via `podman exec` with readiness/health-check retry loops
     - **Tier 4**: Dedicated one-shot companion containers (`Type = "oneshot"`) for complex REST API bootstrapping
   - If OIDC is needed, create `oidc.nix` using `quadlet-stacks/template/oidc.nix` and import it in `default.nix`
   - **No 'File' Suffix**: Do NOT append `File` to the end of secret option names (e.g. use `password`, not `passwordFile`)
   - **Template Compliance**: OIDC groups must use the `groups = { admin = ...; user = ...; }` structure. Admin users must be referenced from `cfg.adminUser` (provided by `systemInfo.adminUser`)
   - **Permissions & Namespaces**: Follow [container-permissions.md](../rules/container-permissions.md):
     - Default rootless (`userns` unset) for containers running as root internally (Traefik, Home Assistant, Gatus, Ntfy, S6-overlay/Jellyfin).
     - Set `userns = "keep-id";` AND `user = "1000:100";` for non-root application images (Prometheus, Grafana, Loki, n8n, etc.). Never set `keep-id` without `user = "1000:100"`.
     - Pods with `userns = "keep-id"` containing database or cache daemons (Postgres, Valkey, Redis) must use `:rw,U` on persistent data volumes (e.g. `"${dataDir}/db:/var/lib/postgresql:rw,U"`).

4. **Generate `README.md`**: NEVER manually create or edit `README.md`. Always use the `/nix-platform-documenter` skill:
   ```bash
   python3 /persist/storage/nix-platform/.agents/skills/nix-platform-documenter/scripts/generate_readmes.py quadlet-stacks <name>
   ```

5. **Crucial Git Rule**: DO NOT COMMIT CHANGES. DO NOT AUTOMATICALLY STAGE FILES. The user will handle all git updates. Wait for the user to stage the files before proceeding to validation.

6. **Update the hub's flake input**:
   ```bash
   nix flake update nix-quadlet-stacks --flake /persist/storage/nix-platform/nix-system-config
   ```

7. **Enable the stack** in `nix-system-config/systems/<host>/stacks-<user>.nix`:
   ```nix
   hmStacks.<name> = {
     enable       = true;
     imageVersion = "x.y.z";
     # Bind sops secret paths to stack options, e.g.:
     # secret    = config.sops.secrets."<name>/service_token".path;
     # secretEnv = config.sops.secrets."<name>/api_key".path;
   };
   ```

8. **Validate** using the `nix-eval-validator` skill before proposing a rebuild.

