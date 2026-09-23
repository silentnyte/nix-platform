---
name: grafana-to-o2
description: Converts a Grafana dashboard JSON to an OpenObserve dashboard JSON, handling panel sizing, type mapping, query adaptation, variable conversion, and row-to-tab splitting.
---

# grafana-to-o2

## Capability

Translates a Grafana dashboard JSON file into the OpenObserve (O2) dashboard JSON format. Handles structural differences in the grid system, panel types, PromQL query templates, dashboard variables, and the Grafana row→O2 tab split. The output is a valid O2 JSON file ready to import.

---

## Key Structural Differences

| Concern | Grafana | OpenObserve |
|---|---|---|
| **Top-level panels** | `panels[]` flat array | `tabs[].panels[]` nested under tabs |
| **Row grouping** | `"type": "row"` panel creates a section | Each Grafana row becomes a separate **tab** |
| **Grid width** | 24 columns | 192 columns (8× scale) |
| **Grid height unit** | Variable (1 unit ≈ ~30px) | Use **16** as the standard height for all panels |
| **X/Y coordinates** | `gridPos.x`, `gridPos.y` (per-row relative to row) | `layout.x`, `layout.y` (absolute within tab, reset to 0 per tab) |
| **Datasource** | `targets[].datasource.uid = "${DS_PROMETHEUS}"` | `queryType: "promql"` at panel level; no datasource field |
| **Queries** | `targets[]` array with `expr` | `queries[]` array with `query` string |
| **PromQL legend** | `legendFormat: "{{label}}"` | `config.promql_legend: "{label}"` |
| **Dashboard variables** | `templating.list[]` | `variables.list[]` |
| **Dashboard ID** | `uid` | `dashboardId` |
| **Version** | `schemaVersion` | Fixed `"version": 8` |

---

## Step-by-Step Conversion

### Step 1 — Read the Source Dashboard

Parse the input Grafana JSON and extract:
- `title`, `uid`, `description`
- `panels[]` — the flat list of all panels including row panels
- `templating.list[]` — dashboard variables
- `time.from` / `time.to` — default time range

---

### Step 2 — Split Panels Into Tabs (Rows → Tabs)

Grafana uses `"type": "row"` panels as section dividers. In O2, each row becomes a **tab**.

**Algorithm:**
1. Create a tab called `"Default"` to collect any panels that appear before the first row panel.
2. Walk `panels[]` in order:
   - When you encounter a `"type": "row"` panel → start a new tab using its `title` as the tab name.
   - All subsequent non-row panels belong to the current tab until the next row.
3. If there are no row panels at all → put everything in a single `"Default"` tab.
4. Assign each tab a `tabId` that is the lowercase, hyphenated version of the tab name (e.g. `"CPU"` → `"cpu"`, `"Memory"` → `"memory"`).

**Example result:**
```json
"tabs": [
  { "tabId": "cpu",    "name": "CPU",    "panels": [ ... ] },
  { "tabId": "memory", "name": "Memory", "panels": [ ... ] },
  { "tabId": "network","name": "Network","panels": [ ... ] }
]
```

---

### Step 3 — Convert Grid Coordinates

Grafana `gridPos` → O2 `layout`:

| Grafana `gridPos` field | O2 `layout` field | Formula |
|---|---|---|
| `w` | `w` | `grafana_w × 8` |
| `x` | `x` | `grafana_x × 8` |
| **`h`** | `h` | **Metric/Gauge: `8`**, Others: **`16`** |
| `y` | `y` | Reset to `0` per tab, increment by current row height |

**Y-coordinate tracking per tab:**
- Track the O2 `y` starting at `0`.
- Panels on the same Grafana `gridPos.y` share the same O2 `layout.y`.
- When Grafana `gridPos.y` increases, increment O2 `y` by the maximum height of the previous row.

**Panel IDs:**
- Use `Panel_<slugified_title>` (e.g. `Panel_cpu_usage`).
- Fall back to `Panel_ID<N>` only if nameless.

---

### Step 4 — Map Panel Types

| Grafana `type` | O2 `type` | Height Default |
|---|---|---|
| `timeseries` | `line` | 16 |
| `stat` | `metric` | 8 |
| `gauge` | `gauge` | 8 |
| `bargauge` | `bar` | 8 |
| `barchart` | `bar` | 16 |
| `table` | `table` | 16 |
| `piechart` | `donut` | 16 |
| `text` | `html` | 16 |
| `logs` | `logs` | 16 |

---

### Step 5 — Convert Queries

For each Grafana `targets[]` entry, create an O2 `queries[]` entry.

**Grafana target → O2 query:**

```json
// Grafana target
{
  "expr": "rate(podman_container_cpu_seconds_total{instance=~\"$instance\"}[5m]) * 100",
  "legendFormat": "{{name}}",
  "refId": "A"
}

// O2 query
{
  "query": "rate(podman_container_cpu_seconds_total{instance=~\"$instance\"}[5m]) * 100",
  "vrlFunctionQuery": "",
  "customQuery": true,
  "fields": {
    "stream": "",
    "stream_type": "metrics",
    "x": [], "y": [], "z": [],
    "breakdown": [],
    "filter": {
      "filterType": "group",
      "logicalOperator": "AND",
      "conditions": []
    }
  },
  "config": {
    "promql_legend": "{name}",
    "layer_type": "scatter",
    "weight_fixed": 1,
    "limit": 0,
    "min": 0,
    "max": 100,
    "time_shift": []
  }
}
```

**Key query field mappings:**

| Grafana | O2 | Notes |
|---|---|---|
| `targets[].expr` | `queries[].query` | Preserve PromQL, but replace macros (see below) |
| `targets[].legendFormat` `"{{label}}"` | `queries[].config.promql_legend` `"{label}"` | Replace `{{` / `}}` with `{` / `}` |
| `targets[].legendFormat` `"__auto"` | `queries[].config.promql_legend` `""` | Empty string = auto in O2 |

**Grafana Macro Replacement:**  
O2 does not natively support `$__rate_interval` or `$__range` as variables. Replace them with static values:
- `$__rate_interval` → `5m`
- `$__range` → `1h`
- `$__interval` → `1m`

**Multiple targets:**  
If a Grafana panel has multiple `targets[]` entries, create one O2 `queries[]` entry per non-hidden target.

---

### Step 6 — Convert Dashboard Variables

Grafana `templating.list[]` → O2 `variables.list[]`

**Datasource variable — skip:**  
Grafana `type: "datasource"` variables (e.g. `DS_PROMETHEUS`) have no equivalent in O2. Skip them entirely.

**Query variable — convert:**

```json
// Grafana variable
{
  "type": "query",
  "name": "instance",
  "label": "Instance",
  "query": { "query": "label_values(podman_container_info{instance=~\"$instance\"}, instance)" },
  "includeAll": true,
  "allValue": ".*"
}

// O2 variable
{
  "name": "instance",
  "label": "Instance",
  "type": "query_values",
  "query": "podman_container_info",
  "field": "instance",
  "filters": [],
  "value": "",
  "options": [],
  "isLoading": false,
  "isMultiValue": true,
  "isAll": true,
  "defaultValue": ".*"
}
```

**`label_values(metric{...}, label)` → O2 query_values:**
- Extract the metric name → `query` field
- Extract the label name (second argument) → `field` field
- Set `isAll: true` if `includeAll: true`
- Set `isMultiValue: true` if Grafana had `multi: true`

**Custom variable — convert:**

```json
// Grafana
{ "type": "custom", "name": "env", "query": "prod,staging,dev" }

// O2
{ "name": "env", "label": "env", "type": "custom", "value": "prod", "options": ["prod","staging","dev"], "isMultiValue": false }
```

**Constant variable:**

```json
// O2
{ "name": "region", "label": "region", "type": "constant", "value": "us-east-1" }
```

---

### Step 7 — Map Units

| Grafana unit string | O2 unit string |
|---|---|
| `percent` | `percent` |
| `percentunit` | `percent-1` |
| `bytes` | `bytes` |
| `bits` | `bits` |
| `Bps` | `bytes/sec` |
| `bps` | `bits/sec` |
| `kbytes` | `kilobytes` |
| `mbytes` | `megabytes` |
| `gbytes` | `gigabytes` |
| `s` | `seconds` |
| `ms` | `milliseconds` |
| `µs` | `microseconds` |
| `ns` | `nanoseconds` |
| `short` | *(omit — use O2 default)* |
| `none` | *(omit)* |
| `dateTimeFromNow` | *(omit)* |
| `dtdurationms` | `milliseconds` |
| `ops` | `short` |
| `reqps` | `short` |
| `celsius` | `celsius` |

If a Grafana unit is not in this table, omit the `unit` field and note it in a comment.

---

### Step 8 — Build the O2 Panel Config Block

Every O2 panel requires a `config` object. Build it from Grafana `options` and `fieldConfig.defaults`:

```json
"config": {
  "show_legends":       <grafana options.legend.showLegend — default true>,
  "legends_position":   <see legend position mapping below>,
  "unit":               <converted unit string from §7 — omit if none>,
  "decimals":           <grafana fieldConfig.defaults.decimals — omit if absent>,
  "line_thickness":     1.5,
  "axis_border_show":   true,
  "show_symbol":        true,
  "line_interpolation": <see interpolation mapping below>,
  "connect_nulls":      false,
  "wrap_table_cells":   false,
  "table_transpose":    false,
  "table_dynamic_columns": false,
  "color": {
    "mode":        <see color mode mapping below>,
    "fixedColor":  [],
    "seriesBy":    "last"
  },
  "drilldown":          [],
  "mark_line":          [],
  "override_config":    [],
  "no_value_replacement": "",
  "top_results_others": false,
  "step_value":         "0",
  "trellis": { "layout": null, "num_of_columns": 1 },
  "legend_width": { "unit": "px" },
  "base_map": { "type": "osm" },
  "map_type": { "type": "world" },
  "map_view": { "zoom": 1, "lat": 0, "lng": 0 },
  "map_symbol_style": {
    "size": "by Value",
    "size_by_value": { "min": 1, "max": 100 },
    "size_fixed": 2
  },
  "label_option": { "rotate": 0 }
}
```

**Legend position mapping:**

| Grafana `options.legend.placement` | Grafana `options.legend.showLegend` | O2 `legends_position` | O2 `show_legends` |
|---|---|---|---|
| `"right"` | `true` | `"right"` | `true` |
| `"bottom"` | `true` | `"bottom"` | `true` |
| any | `false` | `null` | `false` |
| absent | `true` (default) | `null` | `true` |

**Line interpolation mapping:**

| Grafana `lineInterpolation` | O2 `line_interpolation` |
|---|---|
| `"linear"` | `"linear"` |
| `"smooth"` | `"smooth"` |
| `"stepBefore"` or `"stepAfter"` | `"step_start"` or `"step_end"` |

**Color mode mapping:**

| Grafana `color.mode` | O2 `color.mode` |
|---|---|
| `"palette-classic"` | `"palette-classic"` |
| `"fixed"` | `"fixed"` |
| `"thresholds"` | `"palette-classic"` (thresholds not supported in O2 line charts) |
| `"continuous-GrYlRd"` or similar | `"palette-classic"` |

---

### Step 9 — Table Panel Special Handling

For panels with Grafana `type: "table"`:
- O2 type: `"table"`
- Query `format: "table"` is implied in O2 — no explicit format field needed
- Grafana `transformations[]` (merge, organize, filterFieldsByName) → **cannot be fully auto-converted**; emit the queries as-is and add a comment noting that the user should manually configure column display in the O2 table panel editor
- Grafana `fieldConfig.overrides[]` column width/unit overrides → not supported in O2 table config; omit

---

### Step 10 — Assemble the O2 Dashboard JSON

```json
{
  "version": 8,
  "dashboardId": "<grafana uid>",
  "title": "<grafana title>",
  "description": "<grafana description>",
  "role": "",
  "owner": "",
  "created": "<ISO timestamp>",
  "tabs": [
    {
      "tabId": "<lowercase-hyphenated row title>",
      "name": "<row title>",
      "panels": [ ... ]
    }
  ],
  "variables": {
    "list": [ ... ],
    "showDynamicFilters": true
  },
  "defaultDatetimeDuration": {
    "type": "relative",
    "relativeTimePeriod": "<converted time range>"
  }
}
```

**Time range conversion:**

| Grafana `time.from` | O2 `relativeTimePeriod` |
|---|---|
| `"now-5m"` | `"5m"` |
| `"now-15m"` | `"15m"` |
| `"now-1h"` | `"1h"` |
| `"now-3h"` | `"3h"` |
| `"now-6h"` | `"6h"` |
| `"now-12h"` | `"12h"` |
| `"now-24h"` or `"now-1d"` | `"1d"` |
| `"now-7d"` | `"7d"` |
| `"now-30d"` | `"30d"` |

If `time.from` is an absolute timestamp, set `type: "absolute"` with `startTime` and `endTime` ISO strings.

---

### Step 11 — O2 Panel ID Generation

O2 panel IDs follow the pattern `Panel_ID<random-7-digit-number>`. Generate a unique ID per panel:
- Use the format `Panel_ID<N>` where `<N>` is a 7-digit number
- Start from a random base (e.g. `1000000`) and increment by a random stride per panel
- IDs must be unique within the dashboard

---

### Step 12 — O2 Panel Boilerplate Fields

Every O2 panel must include these fields regardless of type:

```json
{
  "id": "Panel_ID<N>",
  "type": "<converted type>",
  "title": "<panel title>",
  "description": "<panel description or empty string>",
  "config": { ... },
  "queryType": "promql",
  "queries": [ ... ],
  "layout": { "x": N, "y": N, "w": N, "h": 16, "i": N, "moved": false },
  "htmlContent": "",
  "markdownContent": "",
  "customChartContent": " // To know more about ECharts , \n// visit: https://echarts.apache.org/examples/en/index.html \n// Example: https://echarts.apache.org/examples/en/editor.html?c=line-simple \n// Define your ECharts 'option' here. \n// 'data' variable is available for use and contains the response data from the search result and it is an array.\noption = {  \n \n};\n  "
}
```

---

## Complete Worked Example

### Input (Grafana panel excerpt)
```json
{
  "type": "timeseries",
  "title": "CPU Usage",
  "gridPos": { "h": 7, "w": 24, "x": 0, "y": 1 },
  "targets": [{
    "expr": "sum by (name) (podman_container_info{instance=~\"$instance\"} * on(id) group_right(name) rate(podman_container_cpu_seconds_total[1m]) * 100)",
    "legendFormat": "{{name}}"
  }],
  "options": { "legend": { "showLegend": true, "placement": "right" } },
  "fieldConfig": { "defaults": { "unit": "percent" } }
}
```

### Output (O2 panel in "cpu" tab)
```json
{
  "id": "Panel_ID1234560",
  "type": "line",
  "title": "CPU Usage",
  "description": "",
  "config": {
    "show_legends": true,
    "legends_position": "right",
    "unit": "percent",
    "line_thickness": 1.5,
    "axis_border_show": true,
    "show_symbol": true,
    "line_interpolation": "linear",
    "connect_nulls": false,
    "wrap_table_cells": false,
    "table_transpose": false,
    "table_dynamic_columns": false,
    "color": { "mode": "palette-classic", "fixedColor": [], "seriesBy": "last" },
    "drilldown": [], "mark_line": [], "override_config": [],
    "no_value_replacement": "", "top_results_others": false, "step_value": "0",
    "trellis": { "layout": null, "num_of_columns": 1 },
    "legend_width": { "unit": "px" },
    "base_map": { "type": "osm" },
    "map_type": { "type": "world" },
    "map_view": { "zoom": 1, "lat": 0, "lng": 0 },
    "map_symbol_style": { "size": "by Value", "size_by_value": { "min": 1, "max": 100 }, "size_fixed": 2 },
    "label_option": { "rotate": 0 }
  },
  "queryType": "promql",
  "queries": [{
    "query": "sum by (name) (podman_container_info{instance=~\"$instance\"} * on(id) group_right(name) rate(podman_container_cpu_seconds_total[1m]) * 100)",
    "vrlFunctionQuery": "",
    "customQuery": true,
    "fields": {
      "stream": "", "stream_type": "metrics",
      "x": [], "y": [], "z": [], "breakdown": [],
      "filter": { "filterType": "group", "logicalOperator": "AND", "conditions": [] }
    },
    "config": {
      "promql_legend": "{name}",
      "layer_type": "scatter",
      "weight_fixed": 1, "limit": 0, "min": 0, "max": 100, "time_shift": []
    }
  }],
  "layout": { "x": 0, "y": 0, "w": 192, "h": 16, "i": 1, "moved": false },
  "htmlContent": "",
  "markdownContent": "",
  "customChartContent": " // To know more about ECharts ...\noption = {  \n \n};\n  "
}
```

---

## Conversion Checklist

Before declaring a conversion complete:

- [ ] All `"type": "row"` panels removed and turned into tabs
- [ ] Panel coordinates scaled: `w × 8`, `x × 8`, height = 16 for all panels
- [ ] Y coordinates reset to 0 per tab and incremented by 16 per new row of panels
- [ ] All `timeseries` → `line`, `stat` → `metric`, `table` → `table`, etc.
- [ ] All `targets[].expr` preserved verbatim in `queries[].query`
- [ ] `legendFormat: "{{label}}"` → `promql_legend: "{label}"`
- [ ] `legendFormat: "__auto"` → `promql_legend: ""`
- [ ] `targets[].hide = true` queries omitted
- [ ] Grafana datasource variables (`type: "datasource"`) skipped
- [ ] Grafana query variables converted to O2 `query_values` variables
- [ ] Units mapped using the table in §7
- [ ] `color.mode: "thresholds"` or gradient → `"palette-classic"`
- [ ] Table panel notes added about manual transformation configuration needed
- [ ] Panel IDs generated as `Panel_ID<N>` (unique per dashboard)
- [ ] `"version": 8` set at top level
- [ ] `dashboardId` set from Grafana `uid`
- [ ] `defaultDatetimeDuration` converted from `time.from`
- [ ] Output is valid JSON (verify with `python3 -m json.tool <file>`)

---

## Python Script

A reference implementation of every step above is available at:

```
.agents/skills/grafana-to-o2/scripts/grafana_to_o2.py
```

**Usage:**
```bash
python3 .agents/skills/grafana-to-o2/scripts/grafana_to_o2.py <input.json> [output.json]
```

- If `output.json` is omitted, the result is written to `<input>_o2.json`.
- The script requires only the Python 3 standard library — no pip dependencies.
- After conversion, double-check `_conversionWarnings` in the output JSON for any fields that needed manual attention.

**Prefer the script** over manual construction when the user provides a JSON file.
Run it, inspect any `_conversionWarnings`, and let the user know if table-panel transformations need manual fixup in the O2 editor.

---

## Trigger

Use this skill when:
- The user asks to "convert", "migrate", or "port" a Grafana dashboard to OpenObserve
- The user provides a `.json` file with a Grafana dashboard structure (has `panels[]`, `templating`, `gridPos`)
- The user wants an O2-compatible dashboard file (has `tabs[]`, `variables`, `layout` with O2 coords)
