---
trigger: always_on
---

# Automated Documentation

1. **Never manually create or edit module/stack `README.md` files** in `hm-modules`, `nix-system-modules`, or `nix-quadlet-stacks`.
2. **Always use `/nix-platform-documenter`**:
   ```bash
   /persist/storage/nix-platform/nix-system-config/scripts/gen-docs <repo_key> [module_name ...]
   ```
   - **Repo keys**: `nix-system-modules` (`ns`), `hm-modules` (`hm`), `quadlet-stacks` (`stacks`).
3. **When to run**: Whenever creating a module/stack or adding, modifying, or removing options, defaults, types, or descriptions.
