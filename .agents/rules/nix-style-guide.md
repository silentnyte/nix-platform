---
trigger: always_on
---

# Nix Style Guide

**Purpose**: Consistency across all four repositories

## Formatter

Always use `alejandra`. Each repo exposes it as `formatter` in its flake. Run from within the repository's directory using:
```bash
nix fmt <file.nix>
```
Never use `nixpkgs-fmt` or `nix shell nixpkgs#alejandra` (which will hang/timeout due to network environment constraints).


## Module Pattern: `with lib;`

Prefer the `with lib;` pattern at the top of the attribute set for readability and to reduce boilerplate. Combined with `let ... in`, this creates a clean scope for module logic.

```nix
# ✅ Correct
{
  config,
  lib,
  pkgs,
  ...
}:
with lib; let
  cfg = config.hmStacks.myApp;
in {
  options.hmStacks.myApp = {
    enable = mkEnableOption "My App";
    port = mkOption {
      type = types.port;
      default = 8080;
    };
  };
  config = mkIf cfg.enable { ... };
}

# ❌ Wrong (Avoid deep nesting of qualified calls if it hurts readability)
{ config, lib, ... }: {
  options.hmStacks.myApp.enable = lib.mkEnableOption "My App";
  config = lib.mkIf config.hmStacks.myApp.enable { ... };
}
```

## Local Variables

Prefer `let … in` blocks for all local variables. Avoid `rec {}` and avoid computing values inline inside deeply nested attribute sets.

```nix
# ✅ Correct
let
  dataDir = "${config.hmStacks.common.stacksDataDir}/${name}";
  appCfg = config.virtualisation.quadlet.containers.${name};
  url = appCfg.traefik-ext.url or "";
in { ... }

# ❌ Wrong — hard to read and no reuse
{ config.someOption = "${config.hmStacks.common.stacksDataDir}/myapp/data"; }
```

## Override Friendliness

Use `mkDefault` for any value that a consumer might reasonably want to override. This is especially important in `stack-*.nix` and stack `default.nix` files.

## Module Structure Order

All modules must follow this top-to-bottom order:

1. Function argument destructuring
2. `with lib; let … in {` block (local variables, computed values)
3. `imports = [ … ];` (if any, inside the return set)
4. `options.*` block
5. `config = mkIf cfg.enable { … };` block

## Static Imports in Leaf Roots

The root `default.nix` in each leaf repository (`nix-system-modules/modules/default.nix`, `hm-modules/modules/default.nix`, `nix-quadlet-stacks/quadlet-stacks/default.nix`) uses an explicit, static `imports = [ ... ]` list.
- Keep module and stack import lists sorted alphabetically.
- Never use dynamic directory walkers or `builtins.readDir` to auto-discover imports.
- When creating, renaming, or deleting a module or stack, always update the corresponding root `default.nix`.

## Options

- Every option must have a `description` string.
- **Enable Option Descriptions**: In `hm-modules` and `nix-system-modules`, `enable = mkEnableOption "<description>";` must provide a meaningful, informative description of what the module does (e.g., `mkEnableOption "Git version control system and user configuration"`). Never use just the module name (e.g., `mkEnableOption "Git"`). The automated documentation generator uses this description directly in module README overviews.
- **Header Callouts**: Use GitHub Flavored Markdown alerts in file header comments for module status or warnings (e.g., `# > [!NOTE]\n# > Unused module`).
- **Secret Paths**: Secret paths must use `types.path`, not `types.str`.
- Use fully qualified names like `lib.types.path` in **documentation or text descriptions** to avoid ambiguity, but use the unqualified shorthand (`types.path`) within the code blocks of a `with lib;` module.