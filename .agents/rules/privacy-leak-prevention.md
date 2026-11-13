---
trigger: always_on
---

# Privacy and Sensitive Data Protection

**Purpose**: Prevent sensitive domain names, usernames, and private IP addresses from being committed into public or shared repositories.

## Scope

All code, configurations, documentation defaults, and examples across all repositories:
- `nix-quadlet-stacks`
- `nix-system-modules`
- `hm-modules`
- `nix-system-config`

**The only allowed location for private domains, usernames, and host IPs is `nix-private`.**

---

## Rules

1. **Private Domain and Identity Isolation**:
   - **Never** add or commit `example` (e.g. `example.com`), `example-user` (or `example-user`), or real private host IP addresses (`10.42.*`, `100.64.*`, `198.46.*`, `192.168.*`) into any repository other than `nix-private`.
   - All host IPs, domains, and user identifiers must be referenced dynamically via `systemInfo` or `systemsConfig` (e.g., `systemInfo.domain`, `systemInfo.tsIP`, `systemsConfig.<host>.tsIP`).
   - If a placeholder or fallback value is required for generic modules, tests, or documentation, always use RFC standard examples:
     - Domains: `example.com` (RFC 2606)
     - IPv4 Addresses: `192.0.2.0/24` (e.g. `192.0.2.1`, RFC 5737)
     - IPv6 Addresses: `2001:db8::/32` (e.g. `2001:db8::1`, RFC 3849)
     - Users: `admin` or generic identifiers.

2. **Secret Value Isolation**:
   - **Never** echo, print, or commit secret values, API tokens, password hashes, or age keys from `nix-private` or `.secrets/` — reference secrets only by attribute or key path.

