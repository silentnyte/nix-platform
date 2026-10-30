---
name: nps-migrator
description: Migrates a quadlet module from https://github.com/Tarow/nix-podman-stacks (nps) into the local nix-quadlet-stacks format.
---

# nps-migrator

## Capability

Translates a module from the upstream `nix-podman-stacks` (nps) repository into the local `nix-quadlet-stacks` format. The two systems are structurally similar but differ in option namespaces, backend technology (nix-podman-homemanager vs. quadlet-nix), and extension conventions.

## Reference Paths

| Repo | Path |
|------|------|
| Upstream reference (read-only) | `/persist/storage/nix-platform/_tarowRef/nix-podman-stacks/modules/<name>/` |
| Local target | `/persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks/<name>/` |
| Local AI context | `/persist/storage/nix-platform/nix-quadlet-stacks/AI_CONTEXT.md` |

## Instructions

### 0. Prerequisites

Before starting a migration:

1. Read `nix-quadlet-stacks/AI_CONTEXT.md` for the full local pattern reference (templates, extension system, key rules).
2. Run the `nix-eval-validator` skill after creating files to catch Nix evaluation errors early.
3. Use the `/create-stack` workflow instead of this skill when starting a **new** stack from scratch with no upstream reference.

---

### 1. Locate and Read the Upstream Module

```
/persist/storage/nix-platform/_tarowRef/nix-podman-stacks/modules/<name>/default.nix
```

Identify the following fields before writing any local code:

- Container image (exact tag for pinning reference; use `imageVersion` option locally)
- Volume mappings (`volumeMap` entries)
- Environment variables (`extraEnv` / `environment`)
- Port (upstream `port = N`)
- Traefik name (upstream `traefik.name`)
- Homepage metadata (`category`, `displayName`, `description`)
- Glance metadata — **skip**, no Glance locally
- OIDC block (see §5)
- Database/sidecar containers (see §6)
- `wantsContainer` / `dependsOnContainer` dependencies

---

### 2. Option Namespace Mapping

| Upstream (nps) | Local (nix-quadlet-stacks) |
|---|---|
| `config.nps.stacks.<name>` | `config.hmStacks.<name>` |
| `config.nps.stacks.<name>.containers.<name>` | `config.virtualisation.quadlet.containers.<name>` |
| `config.nps.containers.<name>.traefik.serviceUrl` | `config.virtualisation.quadlet.containers.<name>.traefik-ext.url` |
| `config.nps.storageBaseDir` | `config.hmStacks.common.stacksDataDir` |
| `config.nps.mediaStorageBaseDir` | `config.hmStacks.common.stacksMediaDir` |
| `config.nps.defaultUid` / `config.nps.defaultGid` | Hard-code `0` or use `userns = "keep-id:uid=...,gid=..."` in `containerConfig` |
| `services.podman.containers.<name>` | `virtualisation.quadlet.containers.<name>` |
| `services.podman.containers.<name>.volumeMap.x = "h:c"` | `containerConfig.volumes = [ "h:c" ]` |
| `services.podman.containers.<name>.environment` | `containerConfig.environments` |
| `services.podman.containers.<name>.environmentFile` | `containerConfig.environmentFiles` |
| `services.podman.containers.<name>.extraEnv.KEY = val` (literal) | `containerConfig.environments.KEY = val` |
| `services.podman.containers.<name>.extraEnv.KEY.fromFile = path` | See §7 |
| `services.podman.containers.<name>.port` | `traefik-ext.port` (string) |
| `services.podman.containers.<name>.traefik.name` | `traefik-ext.subdomain` |
| `services.podman.containers.<name>.wantsContainer = [x]` | `unitConfig.Wants = ["x.service"]` + `unitConfig.After` |
| `services.podman.containers.<name>.stack = name` | **Not needed** — handled automatically |
| `services.podman.containers.<name>.homepage.*` | `homepage-ext.enable / group / name / description / icon` |
| `services.podman.containers.<name>.glance.*` | **Skip** |

---

### 3. Auto-Injected Defaults — Do NOT Copy These

`stack-defaults.nix` (and related common modules) automatically applies to every local container:

- `autoStart = true` (standalone)
- `serviceConfig.Restart = "always"` + `StartLimitBurst` + `RestartSec`
- `containerConfig.autoUpdate = "registry"`
- `containerConfig.networks = ["traefik-proxy"]` (standalone)
- `containerConfig.addHosts` for Traefik domain
- `containerConfig.volumes = ["/etc/localtime:/etc/localtime:ro"]`
- Alloy log scraping when Alloy is enabled

**Never copy any of the above from the upstream module.**

---

### 4. Template for `default.nix`

Use the canonical template from `AI_CONTEXT.md`. Key rules:

- Use `with lib; let ... in { ... }` for readability in modules
- Define `stack = "<name>";` as a local constant — **never use the implicit `name` argument** (avoids shadowing)
- Derive `url` and `internalUrl` from `traefik-ext` computed attributes via `appCfg`, never hardcode domains
- Always include `traefik-ext`, `homepage-ext`, and `gatus-ext` blocks
- Add `imageVersion` option (`types.str`, default `"latest"`)
- Do **not** use `systemd.user.tmpfiles.rules` — `stack-defaults.nix` auto-creates host volume dirs via `ExecStartPre`
- Use `stack-files` for generated/static config file copying (replaces all manual `ExecStartPre` copy scripts)
- Pass secrets via `stack-secrets` (native Podman secrets) rather than `containerConfig.environmentFiles`
- Declare `settingsFile` options with `type = <fmt>.type` and `apply = <fmt>.generate "filename"` so the value is a Nix attrset that auto-serializes
- Always register the new stack in `quadlet-stacks/default.nix` `imports = [ ... ]` list (both `./<name>` and any `./<name>/<name>-ext.nix`)

---

### 5. OIDC Migration

If the upstream module has an `oidc` block:

1. Create `oidc.nix` using the local template from `AI_CONTEXT.md`.
2. Add `imports = [ ./oidc.nix ];` in `default.nix`.
3. Field mapping:

| Upstream | Local (`oidc.nix`) |
|---|---|
| `cfg.oidc.clientSecretHash` | `cfg.oidc.clientSecretHash` (**no** `File` suffix — path to hash file) |
| `cfg.oidc.clientSecretFile` | `cfg.oidc.clientSecret` (**no** `File` suffix — path to raw secret) |
| `nps.stacks.authelia.oidc.clients.<name>` | `hmStacks.authelia.oidc.clients.<name>` |
| `nps.stacks.authelia.oidc.defaultConsentDuration` | `hmStacks.authelia.oidc.defaultConsentDuration` |
| `nps.stacks.authelia.defaultAllowPolicy` | Drop — use `authorization_policy = mkDefault "two_factor"` |
| `redirect_uris = ["${serviceUrl}/path"]` | `redirect_uris = ["${appCfg.traefik-ext.url}/path"]` |
| LLDAP group bootstrap block | Use `hmStacks.lldap.bootstrap.groups` (see `template/oidc.nix`) |
| Authelia `authorization_policies.<name>` block | Use `hmStacks.authelia.settingsFile` (see `template/oidc.nix`) |

4. Pass OIDC env vars via volume mount + `containerConfig.environments` pointing at the mount path.

---

### 6. Multi-Container / Database Stacks

If the upstream module defines more than one container (e.g. `${name}-db`, `${name}-redis`):

1. Use a Quadlet pod: define `virtualisation.quadlet.pods.<name>`.
2. Set `containerConfig.pod = "<name>-pod.pod"` on each child container.
3. Containers in the same pod share a network namespace — use `localhost:<port>` for inter-container communication.
4. The pod gets `traefik-proxy` network and `addHosts` automatically from `stack-defaults.nix`.
5. Create a `<name>-pod-ext.nix` for pod-level extension options if needed.

Volume path convention:
- Upstream: `volumeMap.data = "${storage}/postgres:/var/lib/postgresql"`
- Local: `containerConfig.volumes = [ "${dataDir}/postgres:/var/lib/postgresql/data" ]`

---

### 7. Handling `extraEnv.fromFile` (No Direct Equivalent Locally)

The upstream nps system reads file contents at startup and injects them as env vars. Quadlet-nix has no equivalent. Use one of:

**Pattern A — file mount via `stack-secrets`** (preferred; app reads the secret directly from a file):
```nix
stack-secrets = {
  "my_secret" = { source = cfg.mySecret; };
  # → mounted at /run/secrets/my_secret inside the container
};
```
The `source` value is a `lib.types.path` option populated in `stacks-<user>.nix` via `config.sops.secrets."...".path`. Note: Never append `File` to secret option names (use `cfg.mySecret`, not `cfg.mySecretFile`).

**Pattern B — env var via `stack-secrets`** (when the app needs the secret injected as an env var):
```nix
# In default.nix (inside the container block)
stack-secrets = {
  "my_secret" = {
    source = cfg.mySecret;
    type   = "env";
    target = "MY_VAR";
  };
};
```

**Pattern C — `_FILE` convention** (when the app supports reading a path from a `*_FILE` env var):
```nix
containerConfig.volumes = [ "${cfg.mySecret}:/run/secrets/my_secret:ro" ];
containerConfig.environments.MY_VAR_FILE = "/run/secrets/my_secret";
```

**Pattern D — `environmentFiles`** (last resort; only for legacy apps that cannot use C/B/A):
```nix
containerConfig.environmentFiles = [ cfg.secretsEnvFile ];
```

---

### 8. Validation

**Crucial Git Rule**: DO NOT COMMIT CHANGES. DO NOT AUTOMATICALLY STAGE FILES. The user will handle all git updates.

Run `nix-eval-validator` skill after the user has staged the files.

**Update flake input in hub:**
```bash
nix flake update nix-quadlet-stacks --flake /persist/storage/nix-platform/nix-system-config
```

---

### 9. Trigger

Use this skill when:
- The user asks to "migrate", "port", or "add" a stack that exists in `/persist/storage/nix-platform/_tarowRef/nix-podman-stacks/modules/`
- You need to understand how a feature was implemented upstream before writing the local version
- Verifying that a completed local module covers all upstream options

---

### 10. Migration Checklist

Before declaring a migration complete:

- [ ] Uses `with lib;` for readable option/helper usage
- [ ] `stack = "<name>";` local constant defined (never uses module `name` directly)
- [ ] `imageVersion` option with `default = "latest"` present
- [ ] `stack-secrets` block present (or a documented reason why Pattern C/D was chosen instead)
- [ ] `stack-files` used for all config file copies (no manual ExecStartPre copy scripts)
- [ ] No `systemd.user.tmpfiles.rules` (auto-created by stack-defaults.nix)
- [ ] `traefik-ext`, `homepage-ext`, and `gatus-ext` all present and configured
- [ ] No auto-injected defaults copied from upstream (see §3)
- [ ] No hardcoded domain strings — all URLs derived from `appCfg.traefik-ext.url`
- [ ] OIDC extracted into separate `oidc.nix` if applicable
- [ ] Stack registered in `quadlet-stacks/default.nix` explicit `imports` list
- [ ] `git add` run before `nix-eval-validator`
- [ ] `nix-eval-validator` skill passes
