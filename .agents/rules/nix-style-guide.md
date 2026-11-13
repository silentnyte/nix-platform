---
trigger: always_on
---

# Nix Style Guide

## Formatter

Format with `alejandra` by running `nix fmt <file.nix>` inside the target repo. Never use `nixpkgs-fmt` or `nix shell nixpkgs#alejandra`.

## Module Structure & Style

Follow this top-to-bottom order using `with lib;` and `let ... in` (avoid `rec {}` and inline computed paths inside deeply nested sets). Use `mkDefault` for consumer-overridable values (`stack-*.nix`, stack `default.nix`):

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

## Options

- Every option requires a `description`.
- In `hm-modules` and `nix-system-modules`, `enable = mkEnableOption "<meaningful description>";` must describe what the module does (never just the module name — `gen-docs` extracts it).
- Use GFM alerts in header comments for status/warnings (`# > [!NOTE]\n# > Unused module`).
- Secret path options use `types.path` in `with lib;` code (`lib.types.path` in prose/docs).

## Code Comments

- **Comment the *why*, not the *what***: Add a concise 1-line `#` comment directly above complex expressions or non-standard settings (`mkForce`, `Restart = "no"`, custom UID/volume flags, hardcoded ports/workarounds) explaining the specific reason (e.g., `# Upstream API hangs without trailing slash`).
- **Keep comments minimal**: Skip self-explanatory attributes; use multi-line `#` only for multi-step ordering/workaround constraints.
