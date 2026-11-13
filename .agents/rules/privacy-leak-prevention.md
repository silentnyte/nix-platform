---
trigger: always_on
---

# Privacy and Sensitive Data Protection

Applies to all repositories except `nix-private` (`nix-quadlet-stacks`, `nix-system-modules`, `hm-modules`, `nix-system-config`).

1. **Private Domain & Identity Isolation**:
   - Never add or commit private domains, usernames, or host IPs matching `nix-private/.privacy-patterns` outside `nix-private`.
   - Reference host topology dynamically via `systemInfo` / `systemsConfig` (`systemInfo.domain`, `systemInfo.tsIP`, `systemsConfig.<host>.tsIP`).
   - Use RFC placeholders in generic modules, tests, and docs: `example.com` (RFC 2606), `192.0.2.0/24` / `192.0.2.1` (RFC 5737), `2001:db8::/32` / `2001:db8::1` (RFC 3849), `admin`.
2. **Secret Value Isolation**:
   - Never echo, print, or commit secret values, API tokens, password hashes, or age keys from `nix-private` or `.secrets/` — reference secrets by attribute or key path only.
