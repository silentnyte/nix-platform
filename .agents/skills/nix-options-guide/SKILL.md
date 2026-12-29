---
name: nix-options-guide
description: Guidance on when to declare dedicated Nix options vs catch-all options (settings, extraEnv, extraFlags, extraConfig) vs omitting options, and when to set readOnly, visible, or internal when creating or auditing modules and stacks.
---

# Nix Options Design Guide

Keep each module's public option surface small, intentional, and self-documenting.

## 1. When to Create an Option vs. Catch-All vs. Omit

- **Create a dedicated `mkOption`** only for:
  - Host-varying inputs (`port`, `devices`, `domain`, host toggles) and sops secret paths (`types.path`, no `File` suffix). Container images use `containerConfig.image = mkDefault "<repo>:<tag>";` (or `stackCommon.images.*`) rather than `imageVersion*` options.
  - Standard stack contracts (`enable`, `settings`, `adminUser`, `grafanaDashboards`, `openobserveDashboards`).
  - Cross-module/peer integration contracts (`readOnly = true` outputs or shared submodules).
- **Use a catch-all instead of many single-purpose options** for rarely tweaked upstream knobs:
  - **Config files (YAML/TOML/JSON/INI)** → `settings = mkSettingsOption { format = <fmt>; ... };`
  - **Container env vars** → `extraEnv` (`types.attrsOf types.str`, `default = {}`) merged via `// cfg.extraEnv` into `containerConfig.environments`.
  - **CLI flags** → `extraFlags` / `extraUpFlags` (`types.listOf types.str`, `default = []`).
  - **Wrapped NixOS/HM module (`nsModules` / `hmModules`)** → `extraConfig` (`types.attrsOf types.anything`, `default = {}`) merged via `mkMerge` (use `mkDefault` on wrapper defaults so `extraConfig` can override).
- **Omit the option completely** when:
  - A value is constant or only used internally → use a `let` binding or function argument (`settings-config.nix`).
  - Consumers can already set `virtualisation.quadlet.containers.<name>.*`, `services.<name>.*`, or `programs.<name>.*` directly via standard NixOS/HM module merging.

## 2. Option Surface Flags (`readOnly` / `visible` / `internal`)

`gen-docs` renders `readOnly = true` as `*(read-only)*` (omitted from example snippets), hides `visible = false` from both tables and snippets, and `lib.optionAttrSetToDocList` excludes `internal = true`:

| Flag Combination | Use For | Avoid For |
| :--- | :--- | :--- |
| *(default: writable, `visible = true`)* | User-configurable options and catch-alls (`settings`, `extraEnv`, `extraConfig`). | Computed outputs or private intra-module state. |
| `readOnly = true` (with `default = ...`) | Operator-facing derived outputs (e.g., resolved endpoints/URLs) that must never be overridden. | Any option hosts customize in `configuration.nix`, `home-*.nix`, or `stacks-*.nix`. |
| `visible = false` *(pair with `readOnly = true` if computed)* | Supported cross-stack plumbing or advanced overrides hidden from user-facing `README.md` docs. | Normal user options or strictly single-module private state. |
| `internal = true` *(pair with `readOnly = true` if fixed)* | Strictly private intra-module glue across files of the same module/stack. Prefer `let` bindings or function args first. | Cross-module contracts or anything operators may inspect/set. |
