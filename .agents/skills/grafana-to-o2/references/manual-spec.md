# Grafana → OpenObserve Manual Conversion Specification

Reference specification for `nix-systems/scripts/grafana-to-o2` and manual panel/table fixups.

## Key Structural Differences

| Concern                 | Grafana                                         | OpenObserve                                               |
| ----------------------- | ----------------------------------------------- | --------------------------------------------------------- |
| **Top-level panels**    | `panels[]` flat array                           | `tabs[].panels[]` nested under tabs                       |
| **Row grouping**        | `"type": "row"` panel creates a section         | Each Grafana row becomes a separate **tab**               |
| **Grid width**          | 24 columns                                      | 192 columns (8× scale)                                    |
| **Grid height unit**    | Variable (1 unit ≈ ~30px)                       | Use **16** as standard height (**8** for Metric/Gauge)    |
| **X/Y coordinates**     | `gridPos.x`, `gridPos.y`                        | `layout.x`, `layout.y` (reset `y` to `0` per tab)         |
| **Datasource**          | `targets[].datasource.uid = "${DS_PROMETHEUS}"` | `queryType: "promql"` at panel level; no datasource field |
| **Queries**             | `targets[]` array with `expr`                   | `queries[]` array with `query` string                     |
| **PromQL legend**       | `legendFormat: "{{label}}"`                     | `config.promql_legend: "{label}"`                         |
| **Dashboard variables** | `templating.list[]`                             | `variables.list[]`                                        |
| **Dashboard ID**        | `uid`                                           | `dashboardId`                                             |
| **Version**             | `schemaVersion`                                 | Fixed `"version": 8`                                      |

---

## Step-by-Step Rules

1. **Rows → Tabs**: Collect panels before the first `"type": "row"` into `"Default"` (`tabId: "default"`). Each `"type": "row"` starts a new tab (`tabId` = lowercase hyphenated title).
2. **Grid Coordinates**: `w = grafana_w × 8`, `x = grafana_x × 8`, `h = 8` for `metric`/`gauge` or `16` otherwise; reset `y = 0` per tab and increment by previous row's max height.
3. **Panel Types**: `timeseries` → `line`, `stat` → `metric`, `gauge` → `gauge`, `bargauge` → `bar`, `barchart` → `bar`, `table` → `table`, `piechart` → `donut`, `text` → `html`, `logs` → `logs`.
4. **Queries & Macros**: Copy non-hidden `targets[].expr` into `queries[].query`; replace `$__rate_interval` → `5m`, `$__range` → `1h`, `$__interval` → `1m`. Convert `{{label}}` → `{label}` and `__auto` → `""`.
5. **Variables**: Skip `type: "datasource"`. Convert `type: "query"` (`label_values(metric{...}, label)`) → `type: "query_values"` with `query = metric`, `field = label`, `isAll`, `isMultiValue`. Convert `custom` and `constant` directly.
6. **Table Panels**: Grafana `transformations[]` and column `fieldConfig.overrides[]` are not auto-converted; flag them for manual column setup in O2.
7. **Time Range**: Convert `now-5m/15m/1h/3h/6h/12h/24h/1d/7d/30d` to `"5m"`..`"30d"` (`relativeTimePeriod`).
8. **Panel IDs**: Generate unique `Panel_ID<7-digit-number>` values per dashboard.

## Unit Mapping

| Grafana                        | O2                                      | Grafana                              | O2             |
| ------------------------------ | --------------------------------------- | ------------------------------------ | -------------- |
| `percent`                      | `percent`                               | `s`                                  | `seconds`      |
| `percentunit`                  | `percent-1`                             | `ms` / `dtdurationms`                | `milliseconds` |
| `bytes`                        | `bytes`                                 | `µs`                                 | `microseconds` |
| `bits`                         | `bits`                                  | `ns`                                 | `nanoseconds`  |
| `Bps`                          | `bytes/sec`                             | `ops` / `reqps`                      | `short`        |
| `bps`                          | `bits/sec`                              | `celsius`                            | `celsius`      |
| `kbytes` / `mbytes` / `gbytes` | `kilobytes` / `megabytes` / `gigabytes` | `short` / `none` / `dateTimeFromNow` | _(omit)_       |

## Config Mappings

- **Legend**: `placement: "right"|"bottom"` + `showLegend: true` → `legends_position: "right"|"bottom"`; `showLegend: false` → `legends_position: null, show_legends: false`.
- **Interpolation**: `linear` → `linear`, `smooth` → `smooth`, `stepBefore` / `stepAfter` → `step_start` / `step_end`.
- **Color mode**: `palette-classic` / `fixed` preserved; `thresholds` / gradients → `palette-classic`.

## O2 Top-Level & Panel Schema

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
            "tabId": "<slug>",
            "name": "<row title>",
            "panels": [
                {
                    "id": "Panel_ID1234560",
                    "type": "line",
                    "title": "<title>",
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
                        "color": {
                            "mode": "palette-classic",
                            "fixedColor": [],
                            "seriesBy": "last"
                        }
                    },
                    "queryType": "promql",
                    "queries": [
                        {
                            "query": "<promql>",
                            "vrlFunctionQuery": "",
                            "customQuery": true,
                            "fields": {
                                "stream": "",
                                "stream_type": "metrics",
                                "x": [],
                                "y": [],
                                "z": [],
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
                    ],
                    "layout": {
                        "x": 0,
                        "y": 0,
                        "w": 192,
                        "h": 16,
                        "i": 1,
                        "moved": false
                    },
                    "htmlContent": "",
                    "markdownContent": "",
                    "customChartContent": ""
                }
            ]
        }
    ],
    "variables": { "list": [], "showDynamicFilters": true },
    "defaultDatetimeDuration": {
        "type": "relative",
        "relativeTimePeriod": "1h"
    }
}
```
