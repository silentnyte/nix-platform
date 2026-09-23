---
trigger: always_on
---

# Sops Secrets

**Purpose**: Enforce a consistent, safe secrets-binding contract across the workspace

## Where Secrets Live

All secret bindings happen **exclusively** in `nix-system-config`. The leaf repos (`hm-modules`, `nix-system-modules`, `nix-quadlet-stacks`) define `lib.types.path` options to *receive* secret paths — they never produce or reference them directly.

```
nix-system-config/
├── .secrets/
│   ├── home/secrets-<user>.yaml   # sops-encrypted YAML, per user
│   └── system/secrets-<host>.yaml # sops-encrypted YAML, per host
└── systems/<host>/
    └── stacks-<user>.nix          # Only place that binds sops path → module option
```

## Rules

1. **Never hard-code secret values** in any `.nix` file. Always use sops-managed files.

2. **Secret paths are always bound in `stacks-<user>.nix`** and passed to leaf module options as `lib.types.path`.
   **Never append `File` to the end of secret option names** (e.g. use `dbPassword`, not `dbPasswordFile`):
   ```nix
   hmStacks.myApp = {
     enable     = true;
     dbPassword = config.sops.secrets."myapp/db_password".path;
     apiKey     = config.sops.secrets."myapp/api_key".path;
   };
   ```

3. **`stack-secrets`** is the preferred mechanism for injecting secrets into quadlet containers. It maps sops secret paths to native Podman secrets — no `environmentFiles` or sops templates required:
   ```nix
   # File mount (Pattern A — preferred)
   virtualisation.quadlet.containers.myApp.stack-secrets = {
     "db_password" = { source = cfg.dbPassword; };
     # → /run/secrets/db_password inside the container
   };

   # Env var injection (Pattern B)
   virtualisation.quadlet.containers.myApp.stack-secrets = {
     "api_key" = {
       source = cfg.apiKey;
       type   = "env";
       target = "API_KEY";
     };
   };
   ```

4. **`sops.templates`** may still be used to compose an env file for legacy apps that require `environmentFiles` and cannot use `stack-secrets`. This is a last resort — prefer `stack-secrets`:
   ```nix
   sops.templates."myapp-env".content = ''
     DB_PASSWORD=${config.sops.placeholder."myapp/db_password"}
     API_KEY=${config.sops.placeholder."myapp/api_key"}
   '';
   ```

5. **The sops module is imported once** in `mkSystem`/`mkHome` via `./modules/sops`. Never re-import it inside leaf module files.

6. **Secret keys** must exist in the corresponding `.secrets/*.yaml` file. Add them with `sops <file>` before referencing them in Nix.

7. **Module option types for secrets**: Always declare secret path options as `lib.types.path`, not `lib.types.str`. **Never append `File` to option names**:
   ```nix
   dbPassword = mkOption {
     type = types.path;
     description = "Path to the sops-managed database password secret file.";
   };
   ```
