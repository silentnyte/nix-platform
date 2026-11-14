# Audit Checklists & Verification Commands

Use these targeted checks during deep or full-repo reviews. Prefer fast static searches (`rg`, `fd`) and flake metadata inspection over full NixOS evaluations that lock `/nix/store` or take 30s+.

## Pass 1: Architecture & Flake Hygiene

- **Flake Lock & `follows` Drift**: Check whether leaf flakes or external inputs (`quadlet-nix`, `nixos-vscode-server`, `sops-nix`) pull duplicate `nixpkgs` revisions across `*/flake.lock`.
- **Cross-Host Evaluation Coupling**: Check if `outputs` (i.e. `self.nixosConfigurations`) is passed via `specialArgs` / `home-manager.extraSpecialArgs` and queried across hosts (e.g. `m1s` reading `nixos-pveVM` or vice versa). Measure cost: single syntax error breaking other hosts, eval latency/RAM spikes.
- **5-Repo Boundary Audit**: Verify `nsModules.*` (system), `hmModules.*` (user), `hmStacks.*` (containers), `nix-system-config` (wiring/secrets), and `nix-private` (private data) never cross boundaries or import peer leaves.
- **Deployment & Rollback Safety**: Verify `nh os switch --target-host` trust paths, remote build/activation privileges, and whether an edge `vps` failure leaves SSH/Tailscale/networking recoverable.

## Pass 2: Threat-Model Security

Order findings from externally reachable (`vps`) to internal (`m1s`, `nixos-pveVM`, `wsl`):

1. **Edge Blast Radius (`vps`)**:
   - Host key & age key permissions (`/etc/ssh/ssh_host_ed25519_key`, `keys.txt`).
   - `.sops.yaml` creation rules and `nix-system-config/modules/sops/default.nix`: does `vps` decrypt `apps-common.yaml`, `oidc-default.yaml`, DB/LDAP/backup keys it does not run?
   - Lateral pivot: firewall rules, Headscale/Tailscale ACLs, Traefik `X-Forwarded-*` / ForwardAuth header trust on internal upstreams.
   - Backup integrity: can a compromised host (`vps`, `m1s`, `nixos-pveVM`) delete/overwrite/prune its own Borg archives (append-only vs full repo write)?
   - Monitoring exposure: Alloy/Loki/Prometheus/OpenObserve/Grafana auth, secret leakage in scraped configs/logs, edge reachability.
2. **Host Hardening & Workstation (`wsl`)**:
   - `security.sudo.wheelNeedsPassword`, `nix.settings.trusted-users`, SSH `PermitRootLogin` / `PasswordAuthentication` / authorized keys source (declarative vs dynamic).
   - Privileges of the deploy user and SSH keys stored on `wsl`.
3. **Container & Sandboxing (`nix-quadlet-stacks`)**:
   - Flat container networking: `stack-defaults.nix` forcing `traefik-proxy` on DBs/caches (and `mkForce` workarounds for `host` network containers).
   - Socket exposure (`socket-proxy` vs direct `/run/user/*/podman/podman.sock` mount).
   - Image tag mutability (`"latest"` or unpinned tags vs immutable digests `@sha256:`).
   - Secrets injection: native `stack-secrets` vs env vars / `environmentFiles` / Nix store exposure.

## Pass 3: Simplification & Over-Engineering

- **Over-Engineered Abstractions**:
  - Unused or legacy helpers in `nix-system-config/lib/default.nix` and `nix-quadlet-stacks/lib/default.nix`.
  - IFD patterns (`fromYAML`, `readYAML`, `pkgs.remarshal`) breaking pure eval and causing store churn.
  - String wrappers (`enableModules`) or dynamic directory loaders (`readSubdirs`) breaking LSP jump-to-definition or pulling dead code into eval.
  - Complex runtime string parsers or forced defaults in `stack-defaults.nix` (e.g., duration parsing, forced `networks`).
- **Low-Value Layers**:
  - Modules wrapping 1–2 upstream options with 0–1 consumers.
  - Dead/unused modules imported into production evaluation (`# NOTE: Unused` or `./template` in leaf `default.nix`).
  - Single concerns split across multiple repos unnecessarily (e.g. Podman/VS Code Server across `nsModules`, `hmModules`, and hub).
- **Required Deliverables**:
  - Candidates table: `ID | Location | Verdict (inline / merge / keep) | Cost today | Effort`.
  - Concise before/after Nix sketches for each inline/merge candidate.
  - **Abstractions Earning Their Keep**: explicitly list well-justified helpers/patterns not to remove.
  - Flag any simplification that conflicts with a Pass 2 security recommendation.

## Pass 4: Module & Stack Contract Hygiene

- **File, Module & Service Naming**:
  - Directory/module alignment: `nix-system-modules/modules/ns<Name>` (`nsModules.ns<Name>`), `hm-modules/modules/hm<Name>` (`hmModules.hm<Name>`), `nix-quadlet-stacks/quadlet-stacks/<stack>` (`hmStacks.<stack>`, kebab-case matching primary container/pod `${stack}`).
  - Extension modules use `<name>-ext.nix` and declare `virtualisation.quadlet.containers.*.options.<name>-ext`.
  - Leaf `default.nix` `imports = [ ... ]` are explicit and **alphabetically sorted** (never dynamic `readDir`, never importing `template/`).
  - Secret path options use `types.path` with **no `File` suffix** (e.g. `dbPassword`, not `dbPasswordFile`).
- **`stack-files` Contract & Usage**:
  - Config files are staged via `stack-files` (`src:dest[:mode]` or `{ source, dest, ... }`) rather than direct Nix-store bind mounts in `containerConfig.volumes` or manual `ExecStartPre` `cp`/`install` scripts.
  - String entries have no container volume flags (`:ro` or `:rw` appended), and attrset entries supply `format` when `source` is not a `mkSettingsOption` (`__format`), path, or derivation.
  - `dest` is a host-side path inside a directory mounted into `containerConfig.volumes` (e.g., `${configDir}/...`), not an unmounted container-only path.
  - Secret-bearing templates staged via `stack-files` use restrictive modes (`:0400` or `:0440`); pure secrets use `stack-secrets` instead.
- **Dead Commented Code & Comment Hygiene**:
  - Commented-out Nix attribute blocks, disabled imports (`# ./foo`), obsolete patterns (`mkHome`, old `traefik-ext`/`settingsFile`), and stale debug overrides across production `.nix` files (exclude intentional starter examples in `template/`, `hmTemplate/`, `nsTemplate/` and documented `flake.nix` production input references).
  - Non-standard settings (`mkForce`, `Restart = "no"`, `:rw,U` exceptions, hardcoded workarounds) missing a concise 1-line `#` *why* comment per `nix-style-guide.md`.
- **Option Surface (`readOnly` & `visible`) Audit**:
  Evaluate declared options across `nix-system-modules`, `hm-modules`, and `nix-quadlet-stacks` against how `gen-docs` and consumers use them (`visible = false` hides from `README.md` tables & snippets; `readOnly = true` keeps in `README.md` tables as `*(read-only)*` and omits from example snippets):
  - **Should be `readOnly = true`**: Derived, computed, or exported output options populated inside `config` (e.g., generated file paths, resolved endpoints/URLs, exported dynamic configs) that consumers only read and must not override.
  - **Should NOT be `readOnly = true`**: Options that hosts/users legitimately need to customize or override in `configuration.nix`, `home-<user>.nix`, or `stacks-<user>.nix`.
  - **Should be `visible = false` (or `internal = true`)**: Framework/extension plumbing, internal glue options, or auto-injected system records (like `adminUser` context) that do not belong in user-facing `README.md` option tables or example snippets.
  - **Should remain `visible = true` (default)**: Real user-configurable options and read-only outputs that operators need documented in `README.md`.
- **Required Deliverables** (when findings exist):
  - **Contract & Naming Report**: `Location | Check (naming / stack-files / imports) | Issue | Fix`.
  - **Option Surface (`readOnly` / `visible`) Report**: `Option Path | Location | Current | Recommended (readOnly / visible) | Rationale`.
  - **Dead Commented Code Report**: `Location | Lines | Kind (commented block / disabled import / stale option) | Verdict (delete / keep with rationale)`.

## Fast Read-Only Verification Commands

Run in the workspace root (or target sub-repo) without modifying files:

```fish
# 1. Flake input metadata and lock hygiene
nix flake metadata /persist/storage/nix-platform/nix-system-config
rg '"locked"|"original"' /persist/storage/nix-platform/*/flake.lock

# 2. Cross-host eval coupling
rg 'outputs\.nixosConfigurations|systemsConfig' /persist/storage/nix-platform/nix-system-config/

# 3. Sops IFD & secret scoping
rg 'remarshal|fromYAML|readYAML|sopsFiles' /persist/storage/nix-platform/
bat /persist/storage/nix-platform/nix-system-config/modules/sops/default.nix

# 4. Dead/imported template modules
rg 'template|Unused' /persist/storage/nix-platform/*/modules/ /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/default.nix

# 5. Container network overrides, socket mounts, and image pinning
rg 'mkBefore.*networks|networks.*mkForce|podman\.sock|socketProxy|imageVersion.*latest' /persist/storage/nix-platform/nix-quadlet-stacks/

# 6. Dead commented-out Nix code & disabled imports (excluding templates)
rg -n '^\s*#\s*([a-zA-Z0-9_.-]+\s*=|\./)' /persist/storage/nix-platform --glob '*.nix' --glob '!*/template/*' --glob '!*Template*'

# 7. Option readOnly / visible / internal usage across leaf modules
rg -n 'readOnly|visible|internal' /persist/storage/nix-platform/nix-system-modules/modules /persist/storage/nix-platform/hm-modules/modules /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks

# 8. Privacy pre-flight check against generated review artifacts (never print private literals in output)
rg -n 'example\.com' /persist/storage/nix-platform/_review-YYYY-MM-DD/

# 9. File/option naming & stack-files hygiene
rg -n '[a-zA-Z0-9]+File\s*=\s*mkOption' /persist/storage/nix-platform/nix-quadlet-stacks /persist/storage/nix-platform/hm-modules /persist/storage/nix-platform/nix-system-modules
rg -n 'volumes\s*=.*\$\{cfg\.(settings|.*File)|pkgs\.writeText' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks
rg -n -A8 'stack-files\s*=' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks /persist/storage/nix-platform/nix-system-config/systems | rg ':(ro|rw)"'
rg -n 'ExecStartPre.*(install|cp)\s' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks
```

*(Note: When auditing against `.agents/rules/privacy-leak-prevention.md`, inspect `nix-private/system-info.nix` and `nix-private/system-users.nix` locally to obtain exact private domain/user/IP strings to grep for in `_review-YYYY-MM-DD/`, without echoing those strings into output.)*

