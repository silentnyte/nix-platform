# Container Permissions & User Namespaces

**Purpose**: Consistent, safe file permissions across rootless Podman quadlets

Host user: `vops` (UID 1000, GID 100). All persistent storage on the host must be owned by `1000:100` (`vops:users`).

## The 4 Permission Archetypes

### 1. Default Rootless Mode (`root -> 1000`) — Do NOT set `userns`
* **When to use**:
  * Containers running as root (0:0) internally (`traefik`, `crowdsec`, `socket-proxy`, `homeassistant`, `wireguard`, `gatus`, `ntfy`, `dynacat`, `actualbudget`, `headscale`, `alloy`).
  * LinuxServer.io / S6-overlay images (`jellyfin`, `lscr.io/*`).
* **Mechanism**:
  * In default rootless mode without `keep-id`, container UID 0 (root) maps directly to host UID 1000 (`vops`).
  * Files created by container root are written natively as `vops:users` on the host.
  * S6-overlay requires container UID 0 to start as namespace root to drop privileges to `PUID:PGID`.
* **Configuration**:
  Leave `userns` unset. For S6-overlay images, pass `PUID = "0"; PGID = "0";` or run default.

### 2. Keep-ID Non-Root Applications (`1000 -> 1000`)
* **When to use**:
  * Standalone containers whose images enforce a non-root user (`n8n`, `prometheus`, `grafana`, `loki`, `blocky`, `lldap`, `podman-exporter`).
* **Pattern**: Must set BOTH `userns` and `user`:
  ```nix
  containerConfig = {
    userns = "keep-id";
    user = "1000:100";
    # ...
  };
  ```
* **Critical Rule**:
  Never set `userns = "keep-id"` without `user = "1000:100"`. Under `keep-id`, container root (0:0) maps to host subuid `100000`, causing permission denied errors on host paths owned by `1000:100`.

### 3. Multi-Container Pods with Daemons (`postgres`, `valkey`, `redis`)
* **When to use**:
  * Pods configured with `userns = "keep-id"` (like `authelia`, `immich`, `paperless`, `forgejo`, `syncstorage-rs`, `pangolin`) that contain internal database or cache daemons.
* **Pattern**: Persistent database and cache volume mounts MUST specify `:rw,U` (or `:U`):
  ```nix
  volumes = [
    "${dataDir}/db:/var/lib/postgresql:rw,U"
    "${dataDir}/redis:/data:rw,U"
  ];
  ```
* **Mechanism**:
  * Daemons run as hardcoded internal UIDs (e.g. Postgres UID 70 / 999; Valkey UID 999).
  * In a `keep-id` pod, container UID 70 maps to host subuid `100069` and UID 999 maps to host `100998`.
  * The `:rw,U` mount flag instructs Podman to automatically chown the host mount path to the daemon's mapped host subuid.

### 4. Environment SubUID Traps
* **Rule**: Never pass `UID = "1000"` or `GID = "100"` in container `environments` (like CrowdSec or n8n) unless `userns = "keep-id"` is explicitly enabled.
* **Why**: Without `keep-id`, container UID 1000 maps to host subuid `100099` (or `165635`), producing orphan files owned by non-vops users.
