# Documentation, AI Rules & Skills Hygiene Criteria

Use this reference for **Pass 4** to keep root docs, `.agents/rules/`, and `.agents/skills/` accurate, connected, non-repetitive, and token-efficient.

## Target Inventory

- **Root & Framework Docs**:
  - Umbrella: `README.md`
  - Hub & Leaves: `nix-system-config/README.md`, `nix-system-modules/README.md`, `hm-modules/README.md`, `nix-quadlet-stacks/README.md`
  - Architecture/Generated: `nix-quadlet-stacks/ARCHITECTURE.md`, `nix-quadlet-stacks/quadlet-stacks/*/README.md` (auto-generated — verify via [documentation.md](../../../rules/documentation.md))
- **AI Rules**: `.agents/rules/*.md` (loaded automatically into agent context — highest token sensitivity).
- **AI Skills**: `.agents/skills/*/SKILL.md` (metadata always visible; full body loaded on demand).

## Four Hygiene Dimensions

### 1. Non-Repetition (Single Source of Truth)
Assign each fact to **one** canonical home and link to it elsewhere:
- **Always-on conventions & hard boundaries** → `.agents/rules/*.md` (concise rules only, minimal examples).
- **Step-by-step creation/migration/audit workflows** → `.agents/skills/*/SKILL.md` (link to rules instead of restating them).
- **Repo purpose, topology, and human entrypoint** → each repo's root `README.md`.
- **Red flags**:
  - Same code snippet, permission table, or 4-tier provisioning list repeated across `README.md`, `ARCHITECTURE.md`, rules, and multiple skills.
  - Standalone `AGENTS.md` or ad-hoc context files duplicating rules + `template/default.nix` + `README.md`.

### 2. Cross-Linking & Navigation
- Every flake/leaf `README.md` should link back to the umbrella `README.md`, `nix-system-config/README.md` (or vice versa), and the relevant `.agents/rules/*.md` / skill.
- `.agents/rules/README.md` index must match actual rule files on disk.
- Check for broken relative links or references to deleted/non-existent files (e.g., removed `_review-*` folders, uncreated `ARCHITECTURE.md` files, wrong sub-paths).

### 3. Drift & Contradictions vs. Live Code
Compare claims in docs/rules/skills against `flake.nix`, leaf `default.nix`, `stack-*.nix`, and `modules/sops/default.nix`:
- **Module/Stack Registration**: Do docs or skills still claim `readSubdirs` auto-discovery when `default.nix` uses explicit static `imports`? Are active/dormant module tables out of sync with `default.nix`?
- **Template Imports**: Does `default.nix` import `./template` / `./hmTemplate` / `./nsTemplate` in violation of `module-isolation.md`?
- **Channel & Version Claims**: Does `nixpkgs` branch in `README.md` match `flake.nix` (`nixos-26.05` vs `25.11`)?
- **Option Contracts & Defaults**: Do docs disagree on `settings` + `settingsFile` vs `apply = fmt.generate`, `stack-files` default mode (`0640` vs `0440`), or option names (`modules.sops.sopsFiles` vs `extraSopsFiles`)?
- **Tooling References**: Do skills reference non-existent tools (e.g. `grep_search`) or wrong shell syntax vs `user-environment.md`?

### 4. Token & Context-Budget Efficiency
Always-on rules share an aggregate rules budget and directly impact every turn:
- **Rules**: Keep each `.agents/rules/*.md` crisp (target <60 lines). Strip narrative filler and long multi-block tutorials; keep one canonical example only where syntax is non-obvious.
- **Skills**: Keep `SKILL.md` focused on workflow steps (<150 lines where practical); offload large checklists, conversion tables, or worked JSON examples to `references/` or `scripts/` (progressive disclosure).
- **Standalone Context Files (`AGENTS.md` / `GEMINI.md` / ad-hoc context docs)**: Flag large files (>150 lines) that auto-load or that agents are instructed to read before every edit — check whether rules + `template/default.nix` + `README.md` already cover the content.

## Pass 4 Output Format

Report findings in a compact table plus concrete consolidation recommendations:

`ID | Artifact(s) | Category (Duplication / Broken Link / Drift / Token Bloat) | Evidence | Fix (Consolidate / Link / Prune)`
