---
name: grafana-to-o2
description: Converts a Grafana dashboard JSON to an OpenObserve dashboard JSON, handling panel sizing, type mapping, query adaptation, variable conversion, and row-to-tab splitting.
---

# grafana-to-o2

Translates a Grafana dashboard JSON file into OpenObserve (O2) format (`version: 8`, row-to-tab splitting, 192-column grid, PromQL legend/macro conversion, and variable mapping).

## Workflow

1. **Run the converter script** (stdlib Python 3 only — always prefer this over manual construction):
    ```fish
    /persist/storage/nix-platform/nix-systems/scripts/grafana-to-o2 <input.json> [output.json]
    ```
    _(Omitting `output.json` writes `<input>_o2.json`.)_
2. **Validate output**: Check `_conversionWarnings` in the generated JSON and validate JSON syntax:
    ```fish
    python3 -m json.tool <output.json> >/dev/null
    ```
3. **Report manual follow-ups**: If the source dashboard uses Grafana `transformations[]` or column `fieldConfig.overrides[]` on table panels, inform the user to configure column display manually in the O2 editor.
4. **Manual fallback / schema reference**: Read [manual-spec.md](./references/manual-spec.md) only if you need to inspect or manually adjust O2 panel fields, unit mappings, or variable schemas.

## Trigger

Use when asked to convert, migrate, or port a Grafana dashboard JSON (`panels[]`, `templating`, `gridPos`) into an O2-compatible dashboard (`tabs[]`, `variables`, `layout`).
