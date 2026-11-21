# Documentation, AI Rules & Skills Hygiene Criteria

Use this reference for **Pass 5** to keep root docs, `AGENTS.md`, and `.agents/skills/` accurate, connected, non-repetitive, and token-efficient.

## Target Inventory

- **Root & Framework Docs**:
  - Umbrella: `README.md`
  - Hub & Leaves: `nix-system-config/README.md`, `nix-system-modules/README.md`, `hm-modules/README.md`, `nix-quadlet-stacks/README.md`
  - Architecture/Generated: `nix-quadlet-stacks/ARCHITECTURE.md`, `nix-quadlet-stacks/quadlet-stacks/*/README.md` (auto-generated — verify via [AGENTS.md §6](../../../../AGENTS.md#6-automated-documentation))
- **Always-On Rules**: `AGENTS.md` (loaded automatically into agent context — highest token sensitivity).
- **AI Skills**: `.agents/skills/*/SKILL.md` (metadata always visible; full body loaded on demand).

## Four Hygiene Dimensions

### 1. Non-Repetition (Single Source of Truth)
Assign each fact to **one** canonical home and link to it elsewhere:
- **Always-on conventions & hard boundaries** → `AGENTS.md` (concise rules only, minimal examples).
- **Step-by-step creation/migration/audit workflows** → `.agents/skills/*/SKILL.md` (link to `AGENTS.md` sections instead of restating them).
- **Repo purpose, topology, and human entrypoint** → each repo's root `README.md`.
- **Red flags**:
  - Same code snippet, permission table, or 4-tier provisioning list repeated across `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, and multiple skills.
  - Duplicated command files (e.g. `.kilo/commands/`) or ad-hoc context files duplicating `AGENTS.md` / skills.

### 2. Cross-Linking & Navigation
- Every flake/leaf `README.md` should link back to the umbrella `README.md`, `nix-system-config/README.md` (or vice versa), and the relevant `AGENTS.md#<section>` anchor or skill.
- Check for broken relative links or references to deleted/non-existent files (e.g., removed `_review-*` folders, deleted `.agents/rules/*.md`, uncreated `ARCHITECTURE.md` files, wrong sub-paths).

### 3. Drift & Contradictions vs. Live Code
Compare claims in docs/rules/skills against `flake.nix`, leaf `default.nix`, `stack-*.nix`, and `modules/sops/default.nix`:
- **Template Imports**: Does `default.nix` import `./template` / `./hmTemplate` / `./nsTemplate` in violation of [AGENTS.md §3](../../../../AGENTS.md#3-module-isolation)?
- **Channel & Version Claims**: Does `nixpkgs` branch in `README.md` match `flake.nix` (`nixos-26.05` vs `25.11`)?
- **Option Contracts & Defaults**: Do docs disagree on `mkSettingsOption` vs legacy `settings` + `settingsFile`, `stack-files` default mode (`0640`), or live option names (`modules.sops.sopsFiles`)?
- **Tooling References**: Do skills use deprecated/non-existent search tool names instead of `rg`/`fd`, or use Bash syntax instead of Fish per [AGENTS.md §8](../../../../AGENTS.md#8-user-environment--shell-conventions)?

### 4. Token & Context-Budget Efficiency
Always-on rules directly impact every turn:
- **AGENTS.md Size Budget**: Keep `AGENTS.md` crisp (target <=150 lines). Strip narrative filler and long multi-block tutorials; keep one canonical example only where syntax is non-obvious.
- **Skills**: Keep `SKILL.md` focused on workflow steps (<150 lines where practical); offload large checklists, conversion tables, or worked JSON examples to `references/` or `scripts/` (progressive disclosure).
- **Ad-hoc Context Docs (`GEMINI.md` / standalone docs)**: Flag large files (>150 lines) that auto-load or that agents are instructed to read before every edit — check whether `AGENTS.md` + `template/default.nix` + `README.md` already cover the content.

## Pass 5 Output Format

Report findings in a compact table plus concrete consolidation recommendations:

`ID | Artifact(s) | Category (Duplication / Broken Link / Drift / Token Bloat) | Evidence | Fix (Consolidate / Link / Prune)`
