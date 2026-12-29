# Audit Checklists & Verification Commands

Use these targeted checks during deep or full-repo reviews. Prefer fast static searches (`rg`, `fd`) and flake metadata inspection over full NixOS evaluations that lock `/nix/store` or take 30s+.

## Pass 1: Architecture & Flake Hygiene

- **Flake Lock & `follows` Drift**: Check whether leaf flakes or external inputs (`quadlet-nix`, `home-manager`, `sops-nix`) pull duplicate `nixpkgs` revisions across `*/flake.lock`.
- **Cross-Host Evaluation Coupling**: Check if `outputs` (i.e. `self.nixosConfigurations`) is passed via `specialArgs` / `home-manager.extraSpecialArgs` and queried across hosts (e.g. `m1s` reading `nixvm` or vice versa). Measure cost: single syntax error breaking other hosts, eval latency/RAM spikes.
- **5-Repo Boundary Audit**: Verify `nsModules.*` (system), `hmModules.*` (user), `hmStacks.*` (containers), `nix-systems` (wiring/secrets), and `nix-private` (private data) never cross boundaries or import peer leaves. Note: `nix-systems/private/` is the example private/secrets config posted to GitHub (not a dead duplicate to remove).
- **Deployment & Rollback Safety**: Verify `nh os switch --target-host` trust paths, remote build/activation privileges, and whether an edge `vps` failure leaves SSH/Tailscale/networking recoverable.

## Pass 2: Threat-Model Security

Order findings from externally reachable (`vps`) to internal (`m1s`, `nixvm`, `wsl`):

1. **Edge Blast Radius (`vps`)**:
    - Host key, age key & backup permissions (`/etc/ssh/ssh_host_ed25519_key`, `nix-private/secrets/keys.txt` mode `0600` vs `0644`, stale `.bak`/`.old` files, and `nix-private` `flake = false` metadata copied into world-readable `/nix/store`).
    - `.sops.yaml` creation rules and `nix-systems/modules/sops/default.nix`: does `vps` decrypt `apps-common.yaml`, `oidc-default.yaml`, DB/LDAP/backup keys it does not run?
    - Lateral pivot: firewall rules, Headscale/Tailscale ACLs (including whether a compromised Headscale on `vps` can spoof `wsl.tsIP` to bypass `peerRules` + `private-chain` on internal UIs lacking auth — **always check whether an upstream app supports native OIDC** via docs/web search before recommending `authelia-ext.enable = true`; prefer native `./oidc.nix` over ForwardAuth when available), Traefik `X-Forwarded-*` / `trustedProxies` / ForwardAuth header trust on internal upstreams, IoT VLAN firewall rules paired with `networks = ["host"]` on internal servers.
    - Backup integrity: can a compromised host (`vps`, `m1s`, `nixvm`) delete/overwrite/prune its own Borg archives (append-only vs full repo write)? Verify `dumps` dir ownership (`0700 root root`, not `vops`) and server-side `borg compact` on `nixvm`.
    - Monitoring exposure: Alloy/Loki/Prometheus/OpenObserve/Grafana auth (`private-chain` / `*-edge`), secret leakage in scraped configs/logs, edge reachability.
2. **Host Hardening & Workstation (`wsl`)**:
    - `security.sudo.wheelNeedsPassword`, `nix.settings.trusted-users` (check whether `@wheel` undermines `wheelNeedsPassword = true` on `vps`), SSH `PermitRootLogin` / `PasswordAuthentication` / authorized keys source (declarative vs dynamic), duplicate UIDs in `nix-private/system-users.nix`.
    - Privileges of the deploy user and SSH keys/local sockets (`hmPodman.enableWslSocket`) on `wsl`.
3. **Container & Sandboxing (`nix-quadlet-stacks`)**:
    - Flat container & backend bridge networking: `stack-defaults.nix` `traefik-proxy` attachment (and `mkForce ["host"]` workarounds), `socket-proxy` missing `networkConfig.internal = true`.
    - Socket exposure (`socket-proxy` vs direct `/run/user/*/podman/podman.sock` mount).
    - Image tag mutability (`"latest"` or unpinned tags vs immutable digests `@sha256:`).
    - Secrets injection: native `stack-secrets` file mounts (`/run/secrets/*`) vs `type = "env"` / `sops.templates` (`/proc/<pid>/environ`) / Nix store exposure.

## Pass 3: Simplification & Over-Engineering

- **Over-Engineered Abstractions**:
    - Unused or legacy helpers in `nix-systems/lib/default.nix` and `nix-quadlet-stacks/lib/default.nix` (exception: `getRemoteFrpConfig` and `scripts/edge-frp-sync` are intentionally kept alongside `frpc`/`frps`).
    - IFD patterns (`fromYAML`, `readYAML`, `pkgs.remarshal`) breaking pure eval and causing store churn (`modules/sops/default.nix` now uses pure-Nix `readSopsKeys`).
    - String wrappers (`enableModules`) or dynamic directory loaders (`readSubdirs`) breaking LSP jump-to-definition or pulling dead code into eval.
    - Complex runtime string parsers or forced defaults in `stack-defaults.nix` (e.g., duration parsing, forced `networks`).
- **Low-Value Layers & Excessive Options**:
    - Modules wrapping 1–2 upstream options with 0–1 consumers.
    - Modules with excessive custom option surfaces (`>= 8` non-standard options) or multiple 0-consumer options (check via `audit-scan --only options`): fold constants/single-module values into `let` bindings, or consolidate rarely tweaked keys/env vars/flags into catch-alls (`settings`, `extraEnv`, `extraFlags`, `extraConfig`) per [nix-options-guide](../../nix-options-guide/SKILL.md).
    - Dead/unused modules imported into production evaluation (`./template` in leaf `default.nix`). Exception: note intentional test modules (`nsTestQuadlet`), test stacks (`test`), `# NOTE: Unused` dormant stacks/modules (`frpc`, `frps`, etc.), FRP helpers (`getRemoteFrpConfig`, `edge-frp-sync`), and Standalone Home Manager scaffolding (`mkHome` / `homeConfigurations` in `nix-systems/flake.nix`) if relevant, but leave them in the config (do not tag them as dead/unused or recommend removal).
    - Single concerns split across multiple repos unnecessarily (e.g. Podman/VS Code Server across `nsModules`, `hmModules`, and hub).
- **Required Deliverables**:
    - Candidates table: `ID | Location | Verdict (inline / merge / keep) | Cost today | Effort`.
    - Concise before/after Nix sketches for each inline/merge candidate.
    - **Abstractions Earning Their Keep**: explicitly list well-justified helpers/patterns not to remove.
    - Flag any simplification that conflicts with a Pass 2 security recommendation.

## Pass 4: Module & Stack Contract Hygiene

- **File, Module & Service Naming**:
    - Directory/module alignment: `nix-modules/modules/ns<Name>` (`nsModules.ns<Name>`), `hm-modules/modules/hm<Name>` (`hmModules.hm<Name>`), `nix-quadlet-stacks/quadlet-stacks/<stack>` (`hmStacks.<stack>`, kebab-case matching primary container/pod `${stack}`).
    - Extension modules use `<name>-ext.nix` and declare `virtualisation.quadlet.containers.*.options.<name>-ext`.
    - Leaf `default.nix` `imports = [ ... ]` are explicit and **alphabetically sorted** (never dynamic `readDir`, never importing `template/`).
    - Secret path options use `types.path` with **no `File` suffix** (e.g. `dbPassword`, not `dbPasswordFile`); separate secret-path `*File` violations from legacy generated-config `settings*File` options when triaging **#0** output.
- **`stack-files` Contract & Usage**:
    - Config files are staged via `stack-files` (`src:dest[:mode]` or `{ source, dest, ... }`) rather than direct Nix-store bind mounts in `containerConfig.volumes` or manual `ExecStartPre` `cp`/`install` scripts.
    - String entries have no container volume flags (`:ro` or `:rw` appended), and attrset entries supply `format` when `source` is not a `mkSettingsOption` (`__format`), path, or derivation.
    - `dest` is a host-side path inside a directory mounted into `containerConfig.volumes` (e.g., `${configDir}/...`), not an unmounted container-only path.
    - Secret-bearing templates staged via `stack-files` use restrictive modes (`:0400` or `:0440`); pure secrets use `stack-secrets` instead.
- **Dead Commented Code & Comment Hygiene**:
    - Never remove `FIXME` comments or valid commented future-option blocks. Audit every `FIXME` to check whether the upstream bug/limitation is now fixable, and audit commented Nix blocks to separate valid future options (**keep**) from obsolete/never-implement patterns like old `traefik-ext`/`settingsFile`/`dynamicConfigExport` (**delete** with rationale). Exclude starter examples in `template/`, `hmTemplate/`, `nsTemplate/`, documented `flake.nix` production input references, and Standalone Home Manager `mkHome`/`homeConfigurations` in `nix-systems/flake.nix`.
    - Audit `backup-ext` coverage across enabled stacks to verify whether any stateful PostgreSQL/SQLite DBs are missing backups or whether any ephemeral/declarative DBs are unnecessarily backed up.
    - Non-standard settings (`mkForce`, `Restart = "no"`, `:rw,U` exceptions, hardcoded workarounds) missing a concise 1-line `#` _why_ comment per [AGENTS.md §4](../../../../AGENTS.md#4-nix-style-guide).
- **Option Surface (`readOnly` / `visible` / `internal`) Audit**:
  Evaluate declared options across `nix-modules`, `hm-modules`, and `nix-quadlet-stacks` against the criteria in [nix-options-guide](../../nix-options-guide/SKILL.md):
    - Flag host-customized options mis-marked `readOnly = true`, derived outputs missing `readOnly = true`, cross-stack plumbing missing `visible = false`, and intra-module glue better expressed as `internal = true` or plain `let` bindings / function arguments.
- **Required Deliverables** (when findings exist):
    - **Contract & Naming Report**: `Location | Check (naming / stack-files / imports) | Issue | Fix`.
    - **Option Surface (`readOnly` / `visible` / `internal`) Report**: `Option Path | Location | Current | Recommended (readOnly / visible / internal / remove / fold-to-catchall) | Rationale`.
    - **Dead Commented Code Report**: `Location | Lines | Kind (commented block / disabled import / stale option) | Verdict (delete / keep with rationale)`.

## Pass 6: Review Retrospective & Skill Improvement

Reflect strictly on the review that just ran (not general repo docs covered by Pass 5) to sharpen `nix-platform-reviewer` for the next run:

- **Blind spots & missed bug classes**: Did manual inspection catch an issue (e.g., Traefik routing, quadlet healthchecks, cross-host `specialArgs`, or Nix precedence bugs) that no checklist item or fast verification command below flagged?
- **False positives & noisy checks**: Did any check repeatedly flag intentional patterns that should be narrowed, clarified, or excluded?
- **Verification & tooling gaps**: Which `[suspicion]` findings could become `[confirmed]` if a new `rg` query, `nix eval` expression, or eval check were added to **Fast Read-Only Verification Commands**?
- **Pass scope & token efficiency**: Did any pass overload context, duplicate file reads across passes, or need splitting/merging?
- **Skill patch proposals** (propose only; do not auto-edit skill files during a read-only audit):
    - **Deliverable**: `Target File | Gap / Friction Observed | Proposed Change | Expected Benefit for Next Review`.

## Fast Read-Only Verification Commands

Run in the workspace root (or target sub-repo) without modifying files. Start a full-repo audit with the batched **Phase 0 Inventory** command before opening individual `.nix` or `.md` files:

```fish
# 0. Phase 0 Batch Inventory (flake locks, consumers, *File/surface flags, broken links, option usage/bloat, dead comments)
/persist/storage/nix-platform/nix-systems/scripts/audit-scan
# Targeted subsets: --only inventory | links | options | comments

# 1. Flake input metadata & nix-private store leakage (filter by sibling system-info.nix to exclude example files)
nix flake metadata /persist/storage/nix-platform/nix-systems
nix eval --raw --impure --expr '(builtins.getFlake "path:/persist/storage/nix-platform/nix-systems").inputs.nix-private.outPath'
for p in /nix/store/*-source/secrets/keys.txt; test -f (path dirname (path dirname $p))/system-info.nix; and echo "$p roots="(nix-store --query --roots (path dirname (path dirname $p)) 2>/dev/null | count); end

# 2. Cross-host eval coupling
rg 'outputs\.nixosConfigurations|systemsConfig' /persist/storage/nix-platform/nix-systems/

# 3. Sops IFD, key permissions, secret modes, shared-bundle consumer diff, & user registry UIDs
rg 'remarshal|fromYAML|readYAML|sopsFiles' /persist/storage/nix-platform/
bat /persist/storage/nix-platform/nix-systems/modules/sops/default.nix
stat -c '%a %n' /persist/storage/nix-platform/nix-private/secrets/*
rg -n '^[a-zA-Z0-9_-]+:' /persist/storage/nix-platform/nix-private/secrets/apps-vops/apps-common.yaml
rg -o 'secrets\."[^"]+"' /persist/storage/nix-platform/nix-systems/systems/vps/
rg -n 'uid\s*=' /persist/storage/nix-platform/nix-private/system-users.nix | sort -t= -k2

# 4. Dead/imported template modules
rg 'template|Unused' /persist/storage/nix-platform/*/modules/ /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/default.nix

# 5. Container network overrides, internal bridge isolation, socket mounts, env secrets, and image pinning
rg 'mkBefore.*networks|networks.*mkForce|podman\.sock|socketProxy|imageVersion.*latest|image\s*=\s*(mkDefault\s+)?"[^"]*:latest"' /persist/storage/nix-platform/nix-quadlet-stacks/
rg -n -A6 'virtualisation\.quadlet\.networks\.' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/
rg -n 'type\s*=\s*"env"' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/

# 6. Option readOnly / visible / internal usage across leaf modules
rg -n '\b(readOnly|visible|internal)\s*=\s*(true|false)' --glob '!**/README.md' --glob '!*.json' /persist/storage/nix-platform/nix-modules/modules /persist/storage/nix-platform/hm-modules/modules /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks

# 7. Privacy pre-flight check against generated review artifacts (strip blank/# comment lines; print filenames/counts only)
rg -v '^\s*(#|$)' /persist/storage/nix-platform/nix-private/.privacy-denylist | rg -l -i -F -f - /persist/storage/nix-platform/_review-YYYY-MM-DD/

# 8. File/option naming, stack-files secret modes, & unquoted sops examples
rg -n 'volumes\s*=.*\$\{cfg\.(settings|.*File)|pkgs\.writeText' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks
rg -n -A8 'stack-files\s*=' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks /persist/storage/nix-platform/nix-systems/systems | rg ':(ro|rw)"'
rg -n -A8 'stack-files\s*=' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks | rg 'runtimeConfigPath|token|secret|auth'
rg -n 'example\s*=\s*config\.sops\.secrets' /persist/storage/nix-platform/nix-modules/modules /persist/storage/nix-platform/hm-modules/modules /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks
rg -n 'ExecStartPre.*(install|cp)\s' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks
```

_(Note: For **#7**, strip blank/`#` lines before piping to `rg -l -i -F -f -`, account for any exemptions in `nix-private/.privacy-allowlist`, pair with RFC1918/CGNAT/private-key regex count checks, and inspect match counts/line numbers only without echoing literal pattern strings into output.)_
