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
   - Host key, age key & backup permissions (`/etc/ssh/ssh_host_ed25519_key`, `nix-private/secrets/keys.txt` mode `0600` vs `0644`, stale `.bak`/`.old` files, and `nix-private` `flake = false` metadata copied into world-readable `/nix/store`).
   - `.sops.yaml` creation rules and `nix-system-config/modules/sops/default.nix`: does `vps` decrypt `apps-common.yaml`, `oidc-default.yaml`, DB/LDAP/backup keys it does not run?
   - Lateral pivot: firewall rules, Headscale/Tailscale ACLs, Traefik `X-Forwarded-*` / `trustedProxies` / ForwardAuth header trust on internal upstreams, IoT VLAN firewall rules paired with `networks = ["host"]` on internal servers.
   - Backup integrity: can a compromised host (`vps`, `m1s`, `nixos-pveVM`) delete/overwrite/prune its own Borg archives (append-only vs full repo write)?
   - Monitoring exposure: Alloy/Loki/Prometheus/OpenObserve/Grafana auth (`private-chain` / `*-edge`), secret leakage in scraped configs/logs, edge reachability.
2. **Host Hardening & Workstation (`wsl`)**:
   - `security.sudo.wheelNeedsPassword`, `nix.settings.trusted-users`, SSH `PermitRootLogin` / `PasswordAuthentication` / authorized keys source (declarative vs dynamic), duplicate UIDs in `nix-private/system-users.nix`.
   - Privileges of the deploy user and SSH keys/local sockets (`hmPodman.enableWslSocket`) on `wsl`.
3. **Container & Sandboxing (`nix-quadlet-stacks`)**:
   - Flat container & backend bridge networking: `stack-defaults.nix` `traefik-proxy` attachment (and `mkForce ["host"]` workarounds), `socket-proxy` missing `networkConfig.internal = true`.
   - Socket exposure (`socket-proxy` vs direct `/run/user/*/podman/podman.sock` mount).
   - Image tag mutability (`"latest"` or unpinned tags vs immutable digests `@sha256:`).
   - Secrets injection: native `stack-secrets` file mounts (`/run/secrets/*`) vs `type = "env"` / `sops.templates` (`/proc/<pid>/environ`) / Nix store exposure.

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
  - Secret path options use `types.path` with **no `File` suffix** (e.g. `dbPassword`, not `dbPasswordFile`); separate secret-path `*File` violations from legacy generated-config `settings*File` options when triaging **#0** output.
- **`stack-files` Contract & Usage**:
  - Config files are staged via `stack-files` (`src:dest[:mode]` or `{ source, dest, ... }`) rather than direct Nix-store bind mounts in `containerConfig.volumes` or manual `ExecStartPre` `cp`/`install` scripts.
  - String entries have no container volume flags (`:ro` or `:rw` appended), and attrset entries supply `format` when `source` is not a `mkSettingsOption` (`__format`), path, or derivation.
  - `dest` is a host-side path inside a directory mounted into `containerConfig.volumes` (e.g., `${configDir}/...`), not an unmounted container-only path.
  - Secret-bearing templates staged via `stack-files` use restrictive modes (`:0400` or `:0440`); pure secrets use `stack-secrets` instead.
- **Dead Commented Code & Comment Hygiene**:
  - Commented-out Nix attribute blocks, disabled imports (`# ./foo`), obsolete patterns (`mkHome`, old `traefik-ext`/`settingsFile`), and stale debug overrides across production `.nix` files (exclude intentional starter examples in `template/`, `hmTemplate/`, `nsTemplate/` and documented `flake.nix` production input references).
  - Non-standard settings (`mkForce`, `Restart = "no"`, `:rw,U` exceptions, hardcoded workarounds) missing a concise 1-line `#` *why* comment per `nix-style-guide.md`.
- **Option Surface (`readOnly` / `visible` / `internal`) Audit**:
  Evaluate declared options across `nix-system-modules`, `hm-modules`, and `nix-quadlet-stacks` against Nixpkgs evaluation and `gen-docs` rendering (`readOnly = true` marks outputs `*(read-only)*` in tables and omits them from snippets; `visible = false` hides from both tables and snippets; `internal = true` filters out at `lib.optionAttrSetToDocList` evaluation time):
  - **Should be `readOnly = true` (`default = ...`)**: Derived/computed outputs meant for operators or peers to read (e.g., resolved endpoints/URLs) that must never be overridden. Never apply to options hosts customize in `configuration.nix`, `home-<user>.nix`, or `stacks-<user>.nix`.
  - **Should be `visible = false`**: Supported cross-stack plumbing or advanced overrides hidden from user-facing `README.md` docs (pair `readOnly = true; visible = false;` for cross-stack computed outputs like `socket-proxy.{address, sections}`).
  - **Should be `internal = true` (or removed)**: Strictly private intra-module glue between files of the same stack/extension (pair with `readOnly = true` when fixed, e.g., `immich.settingsFile`). Flag `internal` candidates that don't need an option at all and can become plain `let` bindings or function arguments.
  - **Should remain `visible = true` (default)**: Normal user-configurable options and operator-relevant read-only outputs.
- **Required Deliverables** (when findings exist):
  - **Contract & Naming Report**: `Location | Check (naming / stack-files / imports) | Issue | Fix`.
  - **Option Surface (`readOnly` / `visible` / `internal`) Report**: `Option Path | Location | Current | Recommended (readOnly / visible / internal / remove) | Rationale`.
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
# 0. Phase 0 Batch Inventory (flake.lock revs, block-aware consumers, *File/surface flags, broken links)
python3 -c '
import glob, json, os, re

root = "/persist/storage/nix-platform"

def extract_blocks(txt, key):
    out = []
    for m in re.finditer(rf"\b{key}\s*=\s*\{{", txt):
        i, depth = m.end(), 1
        while i < len(txt) and depth > 0:
            if txt[i] == "{": depth += 1
            elif txt[i] == "}": depth -= 1
            i += 1
        out.append(txt[m.end():i-1])
    return out

print("=== FLAKE LOCKS ===")
for lf in sorted(glob.glob(f"{root}/*/flake.lock")):
    repo = os.path.basename(os.path.dirname(lf))
    nodes = json.load(open(lf)).get("nodes", {})
    revs = {k: nodes[k]["locked"].get("rev", "?")[:10] for k in ("nixpkgs", "home-manager", "quadlet-nix", "sops-nix", "disko") if k in nodes and "locked" in nodes[k]}
    print(f"{repo}: {revs}")

print("=== CONSUMER COUNTS (BLOCK-AWARE) ===")
host_files = sorted(glob.glob(f"{root}/nix-system-config/systems/**/*.nix", recursive=True))
for ns_prefix, label, dirs in [
    ("hmStacks", "stacks", glob.glob(f"{root}/nix-quadlet-stacks/quadlet-stacks/*/default.nix")),
    ("nsModules", "nsModules", glob.glob(f"{root}/nix-system-modules/modules/*/default.nix")),
    ("hmModules", "hmModules", glob.glob(f"{root}/hm-modules/modules/*/default.nix")),
]:
    names = sorted(os.path.basename(os.path.dirname(p)) for p in dirs if "template" not in p.lower())
    counts = {n: 0 for n in names}
    for hf in host_files:
        txt = re.sub(r"#.*", "", open(hf).read())
        blks = "\n".join(extract_blocks(txt, ns_prefix))
        for n in names:
            if re.search(rf"\b{ns_prefix}\.{re.escape(n)}\b", txt) or re.search(rf"(?m)^\s*{re.escape(n)}\s*(\.|\{{|=)", blks):
                counts[n] += 1
    print(f"{label}: total={len(names)} zero_consumers={[n for n, c in counts.items() if c == 0]}")

print("=== *File OPTIONS & SURFACE FLAGS ===")
for base in ("nix-quadlet-stacks/quadlet-stacks", "nix-system-modules/modules", "hm-modules/modules"):
    sops_files, cfg_files, flags = [], [], 0
    for f in sorted(glob.glob(f"{root}/{base}/**/*.nix", recursive=True)):
        if "template" in f.lower(): continue
        t = open(f).read()
        flags += len(re.findall(r"\b(readOnly|visible|internal)\s*=", t))
        for m in re.finditer(r"\b([A-Za-z0-9_]+File)\s*=\s*mkOption\b", t):
            rel = f"{os.path.relpath(f, root)}:{m.group(1)}"
            (cfg_files if m.group(1).startswith("settings") else sops_files).append(rel)
    print(f"{base}: surface_flags={flags} secret_File={sops_files} settings_File={len(cfg_files)}")

print("=== BROKEN MARKDOWN LINKS ===")
md_files = [p for p in glob.glob(f"{root}/**/*.md", recursive=True) if not any(x in p for x in ("/_archive/", "/_review-", "/_plans/", "/.git/"))]
broken = []
for md in md_files:
    txt = re.sub(r"```.*?```", "", open(md).read(), flags=re.S)
    for m in re.finditer(r"\[[^\]]+\]\(([^)#\s]+)(?:#[^)]*)?\)", txt):
        tgt = m.group(1)
        if re.match(r"^[a-z]+:", tgt): continue
        resolved = tgt if tgt.startswith("/") else os.path.normpath(os.path.join(os.path.dirname(md), tgt))
        if not os.path.exists(resolved):
            broken.append((os.path.relpath(md, root), tgt))
print(f"checked_md={len(md_files)} broken_links={len(broken)} {broken}")
'

# 1. Flake input metadata
nix flake metadata /persist/storage/nix-platform/nix-system-config

# 2. Cross-host eval coupling
rg 'outputs\.nixosConfigurations|systemsConfig' /persist/storage/nix-platform/nix-system-config/

# 3. Sops IFD, key permissions, secret modes, & user registry UIDs
rg 'remarshal|fromYAML|readYAML|sopsFiles' /persist/storage/nix-platform/
bat /persist/storage/nix-platform/nix-system-config/modules/sops/default.nix
stat -c '%a %n' /persist/storage/nix-platform/nix-private/secrets/*
rg -n 'uid\s*=' /persist/storage/nix-platform/nix-private/system-users.nix | sort -t= -k2

# 4. Dead/imported template modules
rg 'template|Unused' /persist/storage/nix-platform/*/modules/ /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/default.nix

# 5. Container network overrides, internal bridge isolation, socket mounts, env secrets, and image pinning
rg 'mkBefore.*networks|networks.*mkForce|podman\.sock|socketProxy|imageVersion.*latest' /persist/storage/nix-platform/nix-quadlet-stacks/
rg -n -A6 'virtualisation\.quadlet\.networks\.' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/
rg -n 'type\s*=\s*"env"' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/

# 6. Contiguous dead commented-out Nix blocks (>= 4 lines, excluding templates & JSDoc/section banners)
python3 -c '
import glob, os
root = "/persist/storage/nix-platform"
for p in sorted(glob.glob(f"{root}/**/*.nix", recursive=True)):
    if any(x in p for x in ("/template/", "Template/", "/_archive/", "/_examples/", "/_plans/", "/_tarowRef/")): continue
    run = []
    for ln, line in enumerate(open(p), 1):
        s = line.lstrip()
        if s.startswith("#"): run.append((ln, s))
        else:
            if len(run) >= 4 and not any(l[1].startswith(("# >", "# ===", "# @", "# Example")) for l in run) and any(k in l[1] for l in run for k in ("=", "./", ";", "{")):
                print(f"{os.path.relpath(p, root)}:{run[0][0]}-{run[-1][0]}")
            run = []
'

# 7. Option readOnly / visible / internal usage across leaf modules (supplemental grep; Phase 0 counts per repo)
rg -n 'readOnly|visible|internal' /persist/storage/nix-platform/nix-system-modules/modules /persist/storage/nix-platform/hm-modules/modules /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks

# 8. Privacy pre-flight check against generated review artifacts (strip blank/# comment lines; print filenames/counts only)
rg -v '^\s*(#|$)' /persist/storage/nix-platform/nix-private/.privacy-patterns | rg -l -i -F -f - /persist/storage/nix-platform/_review-YYYY-MM-DD/

# 9. File/option naming & stack-files hygiene
rg -n 'volumes\s*=.*\$\{cfg\.(settings|.*File)|pkgs\.writeText' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks
rg -n -A8 'stack-files\s*=' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks /persist/storage/nix-platform/nix-system-config/systems | rg ':(ro|rw)"'
rg -n 'ExecStartPre.*(install|cp)\s' /persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks
```

*(Note: For **#8**, strip blank/`#` lines before piping to `rg -l -i -F -f -`, pair with RFC1918/CGNAT/private-key regex count checks, and inspect match counts/line numbers only without echoing literal pattern strings into output.)*

