---
name: nix-platform-reviewer
description: >-
    Audits the multi-repo nix-platform infrastructure for architecture, threat-model
    security, simplification opportunities, and documentation/AI-customization hygiene.
    Use when reviewing changes, planning refactors, auditing a host/stack/module,
    or checking root docs, rules, and skills for duplication, broken links, or token bloat.
---

# nix-platform-reviewer

Evidence-based architectural, security, simplification, and documentation reviewer for the `nix-platform` multi-repository NixOS ecosystem.

## Ground Rules

1. **Read-Only Audit**: Do not edit `.nix` files or operational configs during a review. Cite exact `file:line` or attribute paths for every finding; mark anything unverified as `suspicion`.
2. **Strict Privacy**: Follow Privacy & Sensitive Data Protection in [AGENTS.md](../../../AGENTS.md#2-privacy--sensitive-data-protection). Never output private domains, usernames, internal IPs, or secret values/hashes/tokens. Use RFC placeholders (`example.com`, `192.0.2.1`) or attribute refs (`systemInfo.domain`).
3. **Concrete Cost Only**: Never flag style-only preferences. Flag complexity only when it incurs concrete cost in readability, debuggability, evaluation time, security, or maintenance. Also record **Abstractions Earning Their Keep** so valuable patterns are preserved.
4. **Token-Disciplined Inspection**: For targeted reviews, read only changed files and their consumers. Load [audit-checklists.md](./references/audit-checklists.md) and [docs-hygiene-criteria.md](./references/docs-hygiene-criteria.md) only when performing a deep or full-repo audit.

## Intended Architecture & Threat Model

- **Workspace Topology**: Umbrella root (`nix-platform/`, not a flake) → deployment hub ([nix-systems](../../../nix-systems/README.md)) → peer leaf flakes ([nix-modules](../../../nix-modules/README.md) `nsModules.*`, [hm-modules](../../../hm-modules/README.md) `hmModules.*`, [nix-quadlet-stacks](../../../nix-quadlet-stacks/README.md) `hmStacks.*`) + `nix-private` (`flake = false`). `nix-systems/private/` is the **example private/secrets config** posted to GitHub (do not flag it as a legacy duplicate to delete; only flag if it tracks real keys or leaks private data). See [README.md](../../../README.md) and [AGENTS.md](../../../AGENTS.md#3-module-isolation).
- **Core Contracts**:
    - Explicit, alphabetically sorted static `imports = [ ... ]` in each leaf `default.nix` (no importing template dirs).
    - Secrets bound exclusively in `nix-systems/systems/<host>/stacks-<user>.nix` as `types.path` (no `File` suffix) and injected via `stack-secrets`. See [AGENTS.md](../../../AGENTS.md#5-sops-secrets).
    - Rootless Podman permission archetypes (`root -> 1000`, `keep-id` + `1000:100`, `:rw,U` for pod daemons). See [container-permissions](../container-permissions/SKILL.md).
    - `stack-defaults.nix` `meta.*` contract, `stack-files` config staging, and `mkSettingsOption` pattern.
- **Host Roles & Threat Model** (assume `vps` **will** be probed or compromised):
    - `vps` (public edge: Traefik ingress, Headscale, CrowdSec) — primary attack surface.
    - `m1s` (LAN/VPN: Blocky DNS, Authelia SSO, LLDAP, Forgejo, primary DB/storage) — crown jewel; compromise here is worst case.
    - `nixvm` (LAN/VPN: monitoring stack, Borg backup target, media/web apps).
    - `wsl` (admin/dev workstation where deployments via `nh` and sops edits originate).
    - `nixos-pc` / `rpi` (secondary hosts under `nix-systems/systems/`) — out-of-scope for standard 4-host audits unless explicitly requested; shared modules they consume remain covered.

## Review Modes

- **Targeted Review** (PR, module, stack, or single-pass ask): Run only the applicable pass(es) below on the scoped files and return concise, evidence-cited findings inline.
- **Full Infrastructure Audit**: Execute all 7 passes in order and write timestamped reports under `_review-YYYY-MM-DD/`:
    - `00-summary.md` — Executive matrix & deploy-safe roadmap
    - `01-architecture.md` — Flake graph, eval coupling, repo boundaries, deploy/rollback safety
    - `02-security.md` — Threat-model findings ordered by exploitability from `vps` inward
    - `03-simplification.md` — Over-engineering, dead code, low-value layers, plus abstractions to keep
    - `04-contract-hygiene.md` — Naming, `stack-files`/`stack-secrets` contracts, `readOnly`/`visible`/`internal` option surface, and dead comments
    - `05-docs-and-ai-hygiene.md` — Root docs, rules, and skills audit (duplication, links, drift, token cost)
    - `06-review-retrospective.md` — Blind spots, noisy checks, verification gaps, and concrete edits to improve this skill for the next review

## Audit Passes

Load [audit-checklists.md](./references/audit-checklists.md) for detailed checks and fast read-only verification commands.

0. **Phase 0 — Batch Inventory** _(Full Infrastructure Audits)_: Before opening individual `.nix` or `.md` files, run `/persist/storage/nix-platform/nix-systems/scripts/audit-scan` (`# 0` in [audit-checklists.md](./references/audit-checklists.md)) plus `# 3`/`# 5` fast scans to collect `flake.lock` revisions, block-aware `hmStacks`/`nsModules`/`hmModules` consumer counts, per-option usage & bloat counts, `mkOption` surface flags (`readOnly`/`visible`/`internal`), `*File` option triage, dead commented blocks, and broken markdown links in one pass.
1. **Pass 1 — Architecture & Flake Dependency Graph**: Inspect `flake.nix`/`flake.lock` `follows` hygiene, leaf-to-hub commit/lock workflow ([AGENTS.md](../../../AGENTS.md#7-flake-integrity)), cross-host eval coupling (`outputs.nixosConfigurations` in `specialArgs`), 5-repo boundary discipline, and `nh` deploy/rollback survivability (especially `vps`).
2. **Pass 2 — Threat-Model Security (Ordered by Exploitability)**: Trace `vps` compromise blast radius (host age/SSH key readability, `.sops.yaml` & `modules/sops` per-host secret scoping, Headscale/Tailscale ACLs, Traefik header spoofing, monitoring exposure, Borg append-only backup integrity), auth/escalation (`sudo`, `trusted-users`, SSH keys), and container sandboxing (network segmentation, socket mounts, image pinning, `stack-secrets`). Before recommending `authelia-ext.enable = true` (ForwardAuth) for any stack, **always check whether the upstream app natively supports OIDC** — prefer native `./oidc.nix` over ForwardAuth when available, reserving `authelia-ext` for apps without native OIDC.
3. **Pass 3 — Simplification & Over-Engineering**: Hunt IFD (`fromYAML`/`readYAML`) and dead helpers in `lib/default.nix` (`modules/sops/default.nix` now uses pure-Nix `readSopsKeys`), imported templates, string wrappers breaking LSP, thin 1–2 option modules with 0–1 consumers, excessive/unused per-module options (custom options with 0 hub/peer consumers or bloated option surfaces foldable into `let` bindings or catch-alls per [nix-options-guide](../nix-options-guide/SKILL.md)), cross-repo split concerns, and `stack-defaults.nix` forced overrides. Leave intentional test modules (`nsTestQuadlet`), test stacks (`test`), `# NOTE: Unused` dormant stacks/modules (`frpc`, `frps`, etc.), FRP helpers (`getRemoteFrpConfig`, `edge-frp-sync`), and Standalone Home Manager scaffolding (`mkHome` / `homeConfigurations` in `nix-systems/flake.nix`) in the config (note their presence if relevant, but do not tag them as dead/unused or recommend removing them). Produce `ID | Location | Verdict (inline/merge/keep) | Cost today | Effort`, before/after sketches, "Abstractions Earning Their Keep", and flag conflicts with Pass 2.
4. **Pass 4 — Module & Stack Contract Hygiene**: Run exhaustive per-module/stack checklist verification:
    - **File, module & service naming**: `ns*`/`hm*`/`<stack>` alignment, container/pod naming, alphabetical `imports`, and no `File` suffix on secret `types.path` options.
    - **`stack-files` & `stack-secrets` compliance**: No direct Nix-store config mounts in `volumes`, no hand-rolled `ExecStartPre` `cp`/`install` scripts, valid `src:dest[:mode]` syntax (no `:ro`/`:rw` flags) targeting mounted host paths, and restrictive modes (`0400`/`0440`) on secret-bearing templates.
    - **Option API surface (`readOnly` / `visible` / `internal`)**: Audit option flags against [nix-options-guide](../nix-options-guide/SKILL.md) (mis-flagged host-configurable options, derived outputs missing `readOnly = true`, cross-stack plumbing missing `visible = false`, or intra-module glue better expressed as `internal = true` / `let` bindings).
    - **Dead commented-out code & comment hygiene**: Audit every `FIXME` and commented block instead of blindly deleting — never remove `FIXME`s or valid future-option comments. Verify whether each `FIXME` can now be fixed upstream/in config, and distinguish valid future options (keep) from obsolete/never-implement code (safe to delete with rationale; exclude `template/` examples and Standalone Home Manager `mkHome`/`homeConfigurations` in `nix-systems/flake.nix`). Audit `backup-ext` coverage across stacks to confirm whether any DBs should or should not be backed up. Flag missing _why_ comments on non-standard settings.
      Produce a **Contract & Naming Report**, **Option Surface (`readOnly` / `visible` / `internal`) Report**, and **Dead Commented Code Report** when findings exist.
5. **Pass 5 — Documentation, AI Rules & Skills Hygiene**: Load [docs-hygiene-criteria.md](./references/docs-hygiene-criteria.md) and audit root `README.md`s, `ARCHITECTURE.md`, [AGENTS.md](../../../AGENTS.md), and `.agents/skills/*/SKILL.md` for:
    - Repetition across layers (duplicating rules/templates instead of linking a single source of truth).
    - Missing or broken cross-links (including dead links to removed `_review-*` or non-existent files).
    - Drift/contradictions against live code (e.g., NixOS version mismatch, stale option contracts).
    - Token bloat during routine edits (oversized always-on rules or context files bogging down the agent).
6. **Pass 6 — Review Retrospective & Skill Improvement**: Capture blind spots, noisy checks/false positives, `[suspicion]` items that need new `rg`/`nix eval` commands, pass-scoping or token-efficiency bottlenecks observed during the review, and propose concrete diffs to `SKILL.md` / `references/*` for the next run (without modifying files during a read-only audit).
7. **Pass 7 — Master Summary & Deploy-Safe Roadmap**: Rank all findings by `(Risk Reduced or Complexity Removed) per Unit Effort`, group into thematic clusters, and define a deploy-safe execution order (no SSH lockout, no cross-host breakages, leaf commits before hub `flake.lock` updates).

## Privacy Pre-Flight Check

Before finishing any review, run the privacy pre-flight pipeline (`rg -v '^\s*(#|$)' nix-private/.privacy-denylist | rg -l -i -F -f -`, command `# 7` in [audit-checklists.md](./references/audit-checklists.md), counts/filenames only — never echo matching literals, accounting for any exemptions in `nix-private/.privacy-allowlist`) alongside RFC1918/CGNAT/key regex checks across all drafted outputs and `_review-YYYY-MM-DD/*.md`. Replace any private domain, username, internal IP range, or secret literal with RFC examples or `systemInfo.*` attribute references.
