---
name: cross-repo-analyzer
description: Scans all 5 repositories for variable definitions and usages.
---

# cross-repo-analyzer

## Capability

Performs multi-repository scans across the five Nix platform repos to resolve dependencies, find option definitions, trace secret references, and detect breaking changes before proposing edits.

## Repositories

```
/persist/storage/nix-platform/hm-modules
/persist/storage/nix-platform/nix-quadlet-stacks
/persist/storage/nix-platform/nix-system-config
/persist/storage/nix-platform/nix-system-modules
/persist/storage/nix-platform/nix-private (read-only schema inspection; never echo secret values or private identities)
```

## Instructions

1. **Trigger**: Use this skill whenever you need to:
   - Find where a custom option is defined or consumed
   - Check if renaming an option would break anything
   - Trace how a value flows from `systemInfo` → stack module → container config
   - Verify a sops secret key is declared before referencing it

2. **Always check before changing an option signature** — use this skill to detect all consumers before proposing a rename or type change.

3. **Use `grep_search` with the `Includes` filter** to scope results to `.nix` files:

   ```
   # Find where an option/namespace is defined or used
   grep_search(SearchPath="/persist/storage/nix-platform", Query="hmStacks.authelia", Includes=["*.nix"])

   # Find all uses of a sops secret key across the hub
   grep_search(SearchPath="/persist/storage/nix-platform/nix-system-config", Query="authelia/jwt_secret", Includes=["*.nix"])

   # Find all stacks that use traefik-ext
   grep_search(SearchPath="/persist/storage/nix-platform/nix-quadlet-stacks", Query="traefik-ext.enable = true", Includes=["*.nix"])

   # Find where systemInfo.domain is consumed in stacks
   grep_search(SearchPath="/persist/storage/nix-platform", Query="systemInfo.domain", Includes=["*.nix"])

   # Find all OIDC client registrations
   grep_search(SearchPath="/persist/storage/nix-platform/nix-quadlet-stacks", Query="hmStacks.authelia.oidc.clients", Includes=["*.nix"])
   ```

4. **Cross-repo tracing**: When a value passes through multiple layers (e.g., `systems-config.nix` → `stacks-vops.nix` → stack `default.nix`), run searches at each layer to build the complete picture.

5. **Before proposing changes**: If a change affects an option in a leaf repo, always search `nix-system-config` for consumers of that option to identify any required hub-side changes.
