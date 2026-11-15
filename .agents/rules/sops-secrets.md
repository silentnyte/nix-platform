---
trigger: always_on
---

# Sops Secrets

All secret paths live in `nix-private/secrets/{apps-vops,systems-root}/*.yaml` and are bound **exclusively** in `nix-system-config/systems/<host>/stacks-<user>.nix`. Leaf repos only declare `lib.types.path` options to receive them.

1. **Never hard-code secret values** in `.nix` files; keys must already exist in `nix-private/secrets/*.yaml` (`sops <file>`).
2. **Never re-import `sops`**: It is imported once in `mkSystem` via `./modules/sops` (and passed through to Home Manager via `home-common.nix`).
3. **Secret option naming & type**: Always declare secret paths as `types.path` (not `types.str`) and **never append `File`** (use `dbPassword`, not `dbPasswordFile`):
   ```nix
   # Leaf module option (types.path, no "File" suffix)
   dbPassword = mkOption {
     type = types.path;
     description = "Path to the sops-managed database password secret file.";
   };

   # Hub binding (nix-system-config/systems/<host>/stacks-<user>.nix)
   hmStacks.myApp.dbPassword = config.sops.secrets."myapp/db_password".path;
   ```
4. **Prefer `stack-secrets`** over `sops.templates` / `environmentFiles` in quadlet containers:
   ```nix
   virtualisation.quadlet.containers.myApp.stack-secrets = {
     "db_password" = { source = cfg.dbPassword; };                           # → /run/secrets/db_password
     "api_key"     = { source = cfg.apiKey; type = "env"; target = "API_KEY"; };
   };
   ```
   Use `sops.templates."myapp-env".content` (`${config.sops.placeholder."..."}`) only as a last resort for legacy apps requiring `environmentFiles`.
