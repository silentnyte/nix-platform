---
name: container-permissions
description: Rootless Podman quadlet UID/GID, userns (keep-id), and volume (:rw,U) permission rules when creating or auditing container stacks.
---

# Container Permissions & User Namespaces

Host user UID `1000`, GID `100`. All persistent host storage must be owned by `1000:100`.

1. **Default Rootless (`0 -> 1000`) — leave `userns` unset**:
   - **Use for**: Containers running as root internally (`traefik`, `crowdsec`, `socket-proxy`, `homeassistant`, `wireguard`, `gatus`, `ntfy`, `dynacat`, `actualbudget`, `headscale`, `alloy`) and LinuxServer.io / S6-overlay images (`jellyfin`, `lscr.io/*`).
   - Container UID 0 maps directly to host UID 1000 (files written as `1000:100`); S6-overlay requires UID 0 to drop privileges via `PUID` / `PGID` (`PUID = "0"; PGID = "0";` or defaults).

2. **Keep-ID Non-Root (`1000 -> 1000`)**:
   - **Use for**: Images enforcing non-root execution (`n8n`, `prometheus`, `grafana`, `loki`, `blocky`, `lldap`, `podman-exporter`).
   - **Must set both** `userns = "keep-id";` and `user = "1000:100";` in `containerConfig`. Setting `keep-id` without `user = "1000:100"` maps container root to host subuid `100000`, breaking access to `1000:100` paths.

3. **Keep-ID Pods with Internal Daemons (`postgres`, `valkey`, `redis`)**:
   - **Use for**: `keep-id` pods with DB/cache daemons (`authelia`, `immich`, `paperless`, `forgejo`, `syncstorage-rs`, `pangolin`).
   - Internal daemon UIDs (Postgres `70`/`999`, Valkey `999`) map to host subuids (`100069`, `100998`). Persistent DB/cache mounts **must** use `:rw,U` (or `:U`) so Podman chowns the host path to the daemon subuid:
     `"${dataDir}/db:/var/lib/postgresql:rw,U"`

4. **Env SubUID Trap**:
   - Never set `UID = "1000"` / `GID = "100"` in `environments` (e.g., CrowdSec, n8n) unless `userns = "keep-id"` is enabled; otherwise UID 1000 maps to host subuid `100099`/`165635`.
