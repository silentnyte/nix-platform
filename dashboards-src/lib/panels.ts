import * as cog from '@grafana/grafana-foundation-sdk/cog';
import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import * as loki from '@grafana/grafana-foundation-sdk/loki';
import * as logs from '@grafana/grafana-foundation-sdk/logs';
import * as prometheus from '@grafana/grafana-foundation-sdk/prometheus';
import * as stat from '@grafana/grafana-foundation-sdk/stat';
import * as statetimeline from '@grafana/grafana-foundation-sdk/statetimeline';
import * as table from '@grafana/grafana-foundation-sdk/table';
import * as timeseries from '@grafana/grafana-foundation-sdk/timeseries';
import * as bargauge from '@grafana/grafana-foundation-sdk/bargauge';
import * as heatmap from '@grafana/grafana-foundation-sdk/heatmap';
import { FieldOverrideSpec, PALETTE, fixedFieldColor, singleColorThresholds } from './palette';
import { LOKI_DS, PROMETHEUS_DS } from './registry';

export type AnyPanelBuilder = cog.Builder<dashboard.Panel>;
export type AnyQueryBuilder = cog.Builder<cog.Dataquery>;

/** Loki range query builder (for timelines and log streams). */
export function lokiRangeQuery(expr: string, legendFormat?: string, refId = 'A'): loki.DataqueryBuilder {
  const q = new loki.DataqueryBuilder()
    .datasource(LOKI_DS)
    .expr(expr)
    .editorMode(loki.QueryEditorMode.Code)
    .queryType('range')
    .direction(loki.LokiQueryDirection.Backward)
    .refId(refId);
  if (legendFormat !== undefined) {
    q.legendFormat(legendFormat);
  }
  return q;
}

/** Loki instant query builder (for accurate [$__range] KPI stats and top-N breakdowns). */
export function lokiInstantQuery(expr: string, legendFormat?: string, refId = 'A'): loki.DataqueryBuilder {
  const q = new loki.DataqueryBuilder()
    .datasource(LOKI_DS)
    .expr(expr)
    .editorMode(loki.QueryEditorMode.Code)
    .queryType('instant')
    .instant(true)
    .direction(loki.LokiQueryDirection.Backward)
    .refId(refId);
  if (legendFormat !== undefined) {
    q.legendFormat(legendFormat);
  }
  return q;
}

/** Prometheus range query builder. */
export function promRangeQuery(expr: string, legendFormat?: string, refId = 'A'): prometheus.DataqueryBuilder {
  const q = new prometheus.DataqueryBuilder()
    .datasource(PROMETHEUS_DS)
    .expr(expr)
    .editorMode(prometheus.QueryEditorMode.Code)
    .range()
    .refId(refId);
  if (legendFormat !== undefined) {
    q.legendFormat(legendFormat);
  }
  return q;
}

/** Prometheus instant query builder. */
export function promInstantQuery(expr: string, legendFormat?: string, refId = 'A'): prometheus.DataqueryBuilder {
  const q = new prometheus.DataqueryBuilder()
    .datasource(PROMETHEUS_DS)
    .expr(expr)
    .editorMode(prometheus.QueryEditorMode.Code)
    .instant()
    .refId(refId);
  if (legendFormat !== undefined) {
    q.legendFormat(legendFormat);
  }
  return q;
}

/**
 * Reset-safe whole-number counter delta per `$__interval` bucket (avoids `increase()` extrapolation).
 * Does NOT treat a missing earlier sample as a new event — use for continuous counters that already exist at 0.
 * Always wrap INSIDE `sum by (...) (...)` so one resetting series never cancels another.
 * Caveat: undercounts if the post-reset value already exceeds the pre-reset value, or across missed scrape gaps.
 */
export function bucketDelta(metric: string, selector = 'instance=~"$instance"'): string {
  const cur = `${metric}{${selector}}`;
  const diff = `(${cur} - (${cur} offset $__interval))`;
  // `+ 0` strips `__name__` on the reset branch to match `diff` so series identity never splits across reboots
  return `(${diff} >= 0) or ((${cur} + 0) and (${diff} < 0))`;
}

/**
 * Reset-safe delta for lazily created series (e.g. error codes/reasons that do not exist until first occurrence).
 * Treats a series with no sample in the prior `lookback` window as starting from 0 so first-bucket bursts are kept.
 * Caveat: a series returning after `> lookback` offline without resetting spikes by its full counter value.
 * Avoid on high-cardinality labels because `last_over_time(...[lookback])` scans the full lookback window per step.
 */
export function rareEventDelta(
  metric: string,
  selector = 'instance=~"$instance"',
  lookback = '1d',
): string {
  const cur = `${metric}{${selector}}`;
  const prev = `(last_over_time(${cur}[${lookback}] offset $__interval) or (${cur} * 0))`;
  // `+ 0` strips `__name__` on the fallback branch to match `${cur} - ${prev}`
  return `((${cur} - ${prev}) >= 0) or (${cur} + 0)`;
}

export interface KpiStatOptions {
  title: string;
  description?: string;
  target: AnyQueryBuilder;
  datasource?: common.DataSourceRef;
  unit?: string;
  decimals?: number;
  min?: number;
  max?: number;
  /** Optional cap on sparkline buckets (applied only when graphMode is Area and set). */
  maxDataPoints?: number;
  noValue?: string;
  color?: string;
  thresholds?: dashboard.ThresholdsConfigBuilder;
  mappings?: dashboard.ValueMapping[];
  /** Reducer calculation across points (defaults to "lastNotNull"). */
  calc?: string;
  /** Whether to draw a background area sparkline behind the KPI value (defaults to None for exact instant stats). */
  graphMode?: common.BigValueGraphMode;
  dataLinks?: dashboard.DashboardLinkBuilder[];
}

/** Band 1 KPI Stat panel (exact instant stat by default; optional background area sparkline for range queries). */
export function kpiStatPanel(opts: KpiStatOptions): stat.PanelBuilder {
  const unit = opts.unit ?? 'short';
  const graphMode = opts.graphMode ?? common.BigValueGraphMode.None;
  const p = new stat.PanelBuilder()
    .title(opts.title)
    .datasource(opts.datasource ?? LOKI_DS)
    .withTarget(opts.target)
    .unit(unit)
    .noValue(opts.noValue ?? (unit === 'percent' ? '0%' : '0'))
    .colorMode(common.BigValueColorMode.Value)
    .graphMode(graphMode)
    .justifyMode(common.BigValueJustifyMode.Auto)
    .textMode(common.BigValueTextMode.Auto)
    .wideLayout(true)
    .orientation(common.VizOrientation.Horizontal)
    .reduceOptions(
      new common.ReduceDataOptionsBuilder()
        .calcs([opts.calc ?? 'lastNotNull'])
        .fields('')
        .values(false),
    )
    .thresholds(opts.thresholds ?? singleColorThresholds(opts.color ?? PALETTE.ok));

  if (opts.maxDataPoints !== undefined) {
    p.maxDataPoints(opts.maxDataPoints);
  }

  // Bound percentage sparklines to 0..100 so peaks stay low below the headline value
  if (opts.min !== undefined) {
    p.min(opts.min);
  } else if (unit === 'percent') {
    p.min(0);
  }
  if (opts.max !== undefined) {
    p.max(opts.max);
  } else if (unit === 'percent') {
    p.max(100);
  }

  if (opts.description) p.description(opts.description);
  if (opts.decimals !== undefined) p.decimals(opts.decimals);
  if (opts.mappings?.length) p.mappings(opts.mappings);
  if (opts.dataLinks?.length) p.dataLinks(opts.dataLinks);
  return p;
}

export interface TimeSeriesOptions {
  title: string;
  description?: string;
  targets: AnyQueryBuilder[];
  datasource?: common.DataSourceRef;
  unit?: string;
  decimals?: number;
  axisLabel?: string;
  /** Minimum query interval (e.g. "5m") applied to `$__interval` to prevent sparse-event noise without skipping data at long ranges. */
  interval?: string;
  /** Cap bar/line time buckets (defaults to 60 -> 1m buckets on 1h windows, scales cleanly on longer ranges). */
  maxDataPoints?: number;
  /** Line width in pixels (defaults to 1 when stacked, 2 otherwise). */
  lineWidth?: number;
  /** Point visibility for line series (defaults to Never). */
  showPoints?: common.VisibilityMode;
  /** Stack bars/series (defaults to true on stackedBarTimeSeriesPanel, false on lineTimeSeriesPanel). */
  stacked?: boolean;
  /** Fill opacity (0-100) for line/area series (defaults to 45 when stacked, 10 otherwise). */
  fillOpacity?: number;
  /** Explicit Y-axis minimum (defaults to 0 when logScale is false; pass null to allow negative-Y values). */
  min?: number | null;
  /** Explicit Y-axis maximum (e.g. 100 for stacked 0-100% saturation panels). */
  max?: number;
  /** Soft Y-axis maximum (keeps quiet baselines readable while scaling up under load). */
  softMax?: number;
  /** Placeholder text when a query returns no series (e.g. healthy zero-error panels). */
  noValue?: string;
  /** Use Logarithmic (base 10) Y-axis scale to keep baselines readable during burst spikes. */
  logScale?: boolean;
  /** Use SymLog Y-axis scale (preserves 0 while compressing large outlier spikes). */
  symlog?: boolean | { log?: number; linearThreshold?: number };
  overrides?: FieldOverrideSpec[];
  dataLinks?: dashboard.DashboardLinkBuilder[];
  legendPlacement?: common.LegendPlacement;
  legendCalcs?: string[];
  /** Optional legend column display name to sort descending by (e.g. "Mean", "Last *", "Max"). */
  legendSortBy?: string;
}

/** Band 2 bar time series panel (stacked by default; supports unstacked + log10 for bursty rates). */
export function stackedBarTimeSeriesPanel(opts: TimeSeriesOptions): timeseries.PanelBuilder {
  const isStacked = opts.stacked ?? !opts.logScale;
  const legendCalcs = opts.legendCalcs ?? ['sum'];
  const legend = new common.VizLegendOptionsBuilder()
    .showLegend(true)
    .displayMode(common.LegendDisplayMode.Table)
    .placement(opts.legendPlacement ?? common.LegendPlacement.Bottom)
    .calcs(legendCalcs);
  if (legendCalcs.includes('sum')) {
    legend.sortBy('Total').sortDesc(true);
  }

  const p = new timeseries.PanelBuilder()
    .title(opts.title)
    .datasource(opts.datasource ?? LOKI_DS)
    .targets(opts.targets)
    .unit(opts.unit ?? 'short')
    .maxDataPoints(opts.maxDataPoints ?? 60)
    .drawStyle(common.GraphDrawStyle.Bars)
    .fillOpacity(85)
    .lineWidth(0)
    .barWidthFactor(0.85)
    .showPoints(common.VisibilityMode.Never)
    .stacking(
      new common.StackingConfigBuilder()
        .mode(isStacked ? common.StackingMode.Normal : common.StackingMode.None)
        .group('A'),
    )
    .tooltip(new common.VizTooltipOptionsBuilder().mode(common.TooltipDisplayMode.Multi).sort(common.SortOrder.Descending))
    .legend(legend);

  if (opts.logScale) {
    p.scaleDistribution(new common.ScaleDistributionConfigBuilder().type(common.ScaleDistribution.Log).log(10));
  } else {
    p.min(0);
  }

  if (opts.interval) p.interval(opts.interval);
  if (opts.noValue !== undefined) p.noValue(opts.noValue);
  if (opts.description) p.description(opts.description);
  if (opts.decimals !== undefined) p.decimals(opts.decimals);
  if (opts.axisLabel) p.axisLabel(opts.axisLabel);
  if (opts.overrides?.length) p.overrides(opts.overrides);
  if (opts.dataLinks?.length) p.dataLinks(opts.dataLinks);
  return p;
}

/** Line / stacked-area time series panel (rates, latency, CPU/RAM saturation, network/disk I/O). */
export function lineTimeSeriesPanel(opts: TimeSeriesOptions): timeseries.PanelBuilder {
  const isStacked = opts.stacked ?? false;
  const legend = new common.VizLegendOptionsBuilder()
    .showLegend(true)
    .displayMode(common.LegendDisplayMode.Table)
    .placement(opts.legendPlacement ?? common.LegendPlacement.Bottom)
    .calcs(opts.legendCalcs ?? ['mean', 'max']);
  if (opts.legendSortBy) {
    legend.sortBy(opts.legendSortBy).sortDesc(true);
  }

  const p = new timeseries.PanelBuilder()
    .title(opts.title)
    .datasource(opts.datasource ?? LOKI_DS)
    .targets(opts.targets)
    .unit(opts.unit ?? 'short')
    .drawStyle(common.GraphDrawStyle.Line)
    .lineWidth(opts.lineWidth ?? (isStacked ? 1 : 2))
    .fillOpacity(opts.fillOpacity ?? (isStacked ? 45 : 10))
    .showPoints(opts.showPoints ?? common.VisibilityMode.Never)
    .stacking(
      new common.StackingConfigBuilder()
        .mode(isStacked ? common.StackingMode.Normal : common.StackingMode.None)
        .group('A'),
    )
    .tooltip(new common.VizTooltipOptionsBuilder().mode(common.TooltipDisplayMode.Multi).sort(common.SortOrder.Descending))
    .legend(legend);

  if (opts.maxDataPoints !== undefined) {
    p.maxDataPoints(opts.maxDataPoints);
  } else if ((opts.datasource ?? LOKI_DS).type === 'loki') {
    p.maxDataPoints(60);
  }

  if (opts.symlog) {
    const cfg = typeof opts.symlog === 'object' ? opts.symlog : {};
    p.scaleDistribution(
      new common.ScaleDistributionConfigBuilder()
        .type(common.ScaleDistribution.Symlog)
        .log(cfg.log ?? 10)
        .linearThreshold(cfg.linearThreshold ?? 1),
    );
    if (opts.min === null) {
      // Allow negative values under symlog
    } else if (opts.min !== undefined) {
      p.min(opts.min);
    } else {
      p.min(0);
    }
  } else if (opts.logScale) {
    p.scaleDistribution(new common.ScaleDistributionConfigBuilder().type(common.ScaleDistribution.Log).log(10));
  } else if (opts.min === null) {
    // Explicitly omit min so mirrored negative-Y overrides render below zero
  } else if (opts.min !== undefined) {
    p.min(opts.min);
  } else {
    p.min(0);
  }
  if (opts.max !== undefined) {
    p.max(opts.max);
  }
  if (opts.softMax !== undefined) {
    p.axisSoftMax(opts.softMax);
  }
  if (opts.noValue !== undefined) {
    p.noValue(opts.noValue);
  }

  if (opts.interval) p.interval(opts.interval);
  if (opts.description) p.description(opts.description);
  if (opts.decimals !== undefined) p.decimals(opts.decimals);
  if (opts.axisLabel) p.axisLabel(opts.axisLabel);
  if (opts.overrides?.length) p.overrides(opts.overrides);
  if (opts.dataLinks?.length) p.dataLinks(opts.dataLinks);
  return p;
}

export interface RankedBarGaugeOptions {
  title: string;
  description?: string;
  target: AnyQueryBuilder;
  datasource?: common.DataSourceRef;
  unit?: string;
  color?: string;
  dataLinks?: dashboard.DashboardLinkBuilder[];
}

/** Band 3 horizontal ranked bar gauge (click-to-filter top offenders). */
export function rankedBarGaugePanel(opts: RankedBarGaugeOptions): bargauge.PanelBuilder {
  const p = new bargauge.PanelBuilder()
    .title(opts.title)
    .datasource(opts.datasource ?? LOKI_DS)
    .withTarget(opts.target)
    .unit(opts.unit ?? 'short')
    .decimals(0)
    .min(0)
    .noValue('0')
    .colorScheme(fixedFieldColor(opts.color ?? PALETTE.ok))
    .displayMode(common.BarGaugeDisplayMode.Basic)
    .valueMode(common.BarGaugeValueMode.Color)
    .namePlacement(common.BarGaugeNamePlacement.Auto)
    .orientation(common.VizOrientation.Horizontal)
    .showUnfilled(true)
    .reduceOptions(
      new common.ReduceDataOptionsBuilder()
        .calcs(['lastNotNull'])
        .fields('')
        .values(false),
    );

  if (opts.description) p.description(opts.description);
  if (opts.dataLinks?.length) p.dataLinks(opts.dataLinks);
  return p;
}

export interface RankedTableColumn {
  /** Source field name from labelsToFields (e.g. "question", "Value", "Value #A", "Value #B"). */
  field: string;
  /** Display header name (e.g. "Domain", "Count", "Errors"). */
  header: string;
  /** Optional fixed column width in pixels. */
  width?: number;
  /** Optional Grafana unit (e.g. "ms", "short"). */
  unit?: string;
  /** Optional decimal places. */
  decimals?: number;
  /** Optional display value when an outer-joined cell is null (e.g. "0"). */
  noValue?: string;
  /** Optional column-level thresholds (for color-background badges or gauge cells). */
  thresholds?: dashboard.ThresholdsConfigBuilder;
  /** Optional value mappings (e.g. container state codes or up=1/0 -> UP/DOWN). */
  mappings?: dashboard.ValueMapping[];
  /** Optional cell display mode (e.g. ColorBackground, Gauge, GradientGauge). */
  cellDisplayMode?: common.TableCellDisplayMode;
  /** Optional column-scoped click-to-filter or drilldown DataLinks. */
  dataLinks?: dashboard.DashboardLinkBuilder[];
}

export interface RankedTableOptions {
  title: string;
  description?: string;
  /** Single query target (mutually exclusive with `targets`). */
  target?: AnyQueryBuilder;
  /** Multiple instant query targets merged by shared label columns (e.g. Errors #A + Warnings #B). */
  targets?: AnyQueryBuilder[];
  datasource?: common.DataSourceRef;
  columns: readonly RankedTableColumn[];
  /** Column header to sort by (defaults to "Count" if present; pass false to disable default sort). */
  sortByHeader?: string | false;
  /** Sort direction for `sortByHeader` (defaults to descending). */
  sortDesc?: boolean;
  /** Extra label/field names to hide via `organize.excludeByName` (Time and __name__ are always hidden). */
  excludeFields?: readonly string[];
  /** Optional placeholder text when the table query returns no rows. */
  noValue?: string;
  dataLinks?: dashboard.DashboardLinkBuilder[];
}

/**
 * Band 3 ranked breakdown table for single- or multi-target instant Loki/PromQL aggregations.
 * Applies `labelsToFields` -> `merge` -> `organize` cleanly and sorts descending by `sortByHeader`.
 * Disables both column-header filter icons (`custom.filterable = false`) and cell-hover
 * Loki Ad-Hoc Filter buttons (`fieldConfig.defaults.filterable = false` + all-fields override)
 * because Loki ad-hoc filters target indexed stream labels only (breaking Structured Metadata);
 * uses explicit 1-click DataLinks per column instead.
 */
export function rankedTablePanel(opts: RankedTableOptions): AnyPanelBuilder {
  const queryTargets = opts.targets ?? (opts.target ? [opts.target] : []);
  if (queryTargets.length === 0) {
    throw new Error(`rankedTablePanel "${opts.title}" requires either target or targets`);
  }

  const indexByName: Record<string, number> = {};
  const renameByName: Record<string, string> = {};
  const overrides: FieldOverrideSpec[] = [
    // Explicitly override frame-level filterable=true from Loki so cell-hover [filter+]/[filter-] buttons stay hidden
    {
      matcher: { id: 'byRegexp', options: '/.*/' },
      properties: [{ id: 'filterable', value: false }],
    },
  ];

  opts.columns.forEach((col, idx) => {
    indexByName[col.field] = idx;
    renameByName[col.field] = col.header;
    if (col.field === 'Value') {
      indexByName['Value #A'] = idx;
      renameByName['Value #A'] = col.header;
    }
    const props: dashboard.DynamicConfigValue[] = [];
    if (col.width !== undefined) {
      props.push({ id: 'custom.width', value: col.width });
    }
    if (col.unit !== undefined) {
      props.push({ id: 'unit', value: col.unit });
    }
    if (col.decimals !== undefined) {
      props.push({ id: 'decimals', value: col.decimals });
    }
    if (col.noValue !== undefined) {
      props.push({ id: 'noValue', value: col.noValue });
    }
    if (col.thresholds) {
      props.push({ id: 'thresholds', value: col.thresholds.build() });
    }
    if (col.mappings?.length) {
      props.push({ id: 'mappings', value: col.mappings });
    }
    if (col.cellDisplayMode !== undefined) {
      props.push({ id: 'custom.cellOptions', value: { type: col.cellDisplayMode } });
    }
    if (col.dataLinks?.length) {
      props.push({ id: 'links', value: col.dataLinks.map((l) => l.build()) });
    }
    if (props.length > 0) {
      overrides.push({
        matcher: { id: 'byName', options: col.header },
        properties: props,
      });
    }
  });

  const resolvedSortHeader =
    opts.sortByHeader === false
      ? undefined
      : (opts.sortByHeader ?? (opts.columns.some((c) => c.header === 'Count') ? 'Count' : undefined));

  const excludeByName: Record<string, boolean> = {
    Time: true,
    __name__: true,
  };
  for (const field of opts.excludeFields ?? []) {
    excludeByName[field] = true;
  }

  const isPrometheus = (opts.datasource ?? LOKI_DS).type === 'prometheus';
  const transformations: dashboard.DataTransformerConfig[] = [];
  if (!isPrometheus) {
    transformations.push({ id: 'labelsToFields', options: { mode: 'columns' } });
  }
  transformations.push(
    { id: 'merge', options: {} },
    {
      id: 'organize',
      options: {
        excludeByName,
        indexByName,
        renameByName,
      },
    },
  );

  const p = new table.PanelBuilder()
    .title(opts.title)
    .datasource(opts.datasource ?? LOKI_DS)
    .targets(queryTargets)
    .cellHeight(common.TableCellHeight.Sm)
    .showHeader(true)
    .filterable(false)
    .transformations(transformations);

  if (opts.noValue !== undefined) {
    p.noValue(opts.noValue);
  }

  if (resolvedSortHeader) {
    p.sortBy([
      new common.TableSortByFieldStateBuilder()
        .displayName(resolvedSortHeader)
        .desc(opts.sortDesc ?? true),
    ]);
  }

  if (opts.description) p.description(opts.description);
  if (overrides.length) p.overrides(overrides);
  if (opts.dataLinks?.length) p.dataLinks(opts.dataLinks);

  return {
    build() {
      const built = p.build();
      if (built.fieldConfig?.defaults) {
        built.fieldConfig.defaults.filterable = false;
      }
      // Prometheus multi-target instant frames only expose `Value #A/#B/...` cleanly when format="table"
      if (isPrometheus && built.targets) {
        for (const tgt of built.targets) {
          (tgt as prometheus.Dataquery).format = prometheus.PromQueryFormat.Table;
        }
      }
      return built;
    },
  };
}

export interface StateTimelineOptions {
  title: string;
  description?: string;
  targets: AnyQueryBuilder[];
  datasource?: common.DataSourceRef;
  mappings?: dashboard.ValueMapping[];
  rowHeight?: number;
  perPage?: number;
  noValue?: string;
  dataLinks?: dashboard.DashboardLinkBuilder[];
}

/** Per-entity state-timeline panel (e.g. container running/stopped/exited swimlanes). */
export function stateTimelinePanel(opts: StateTimelineOptions): statetimeline.PanelBuilder {
  const p = new statetimeline.PanelBuilder()
    .title(opts.title)
    .datasource(opts.datasource ?? PROMETHEUS_DS)
    .targets(opts.targets)
    .mergeValues(true)
    .showValue(common.VisibilityMode.Never)
    .rowHeight(opts.rowHeight ?? 0.85)
    .perPage(opts.perPage ?? 20)
    .tooltip(new common.VizTooltipOptionsBuilder().mode(common.TooltipDisplayMode.Single))
    .legend(
      new common.VizLegendOptionsBuilder()
        .showLegend(true)
        .displayMode(common.LegendDisplayMode.List)
        .placement(common.LegendPlacement.Bottom),
    );

  if (opts.description) p.description(opts.description);
  if (opts.mappings?.length) p.mappings(opts.mappings);
  if (opts.noValue !== undefined) p.noValue(opts.noValue);
  if (opts.dataLinks?.length) p.dataLinks(opts.dataLinks);
  return p;
}

export interface PromHeatmapOptions {
  title: string;
  description?: string;
  expr: string;
  yAxisUnit?: string;
  cellUnit?: string;
  colorScheme?: string;
}

/** Pre-bucketed Prometheus histogram heatmap panel (`format: heatmap`, `calculate: false`). */
export function promHeatmapPanel(opts: PromHeatmapOptions): heatmap.PanelBuilder {
  const target = promRangeQuery(opts.expr, '{{le}}').format(prometheus.PromQueryFormat.Heatmap);
  const p = new heatmap.PanelBuilder()
    .title(opts.title)
    .datasource(PROMETHEUS_DS)
    .withTarget(target)
    .calculate(false)
    .color(
      new heatmap.HeatmapColorOptionsBuilder()
        .mode(heatmap.HeatmapColorMode.Scheme)
        .scheme(opts.colorScheme ?? 'Spectral')
        .scale(heatmap.HeatmapColorScale.Exponential)
        .exponent(0.5)
        .steps(64)
        .reverse(false),
    )
    .yAxis(new heatmap.YAxisConfigBuilder().unit(opts.yAxisUnit ?? 's'))
    .cellValues(new heatmap.CellValuesBuilder().unit(opts.cellUnit ?? 'short'))
    .filterValues(new heatmap.FilterValueRangeBuilder().le(1e-9))
    .showValue(common.VisibilityMode.Never)
    .showLegend()
    .tooltip(
      new heatmap.HeatmapTooltipBuilder()
        .mode(common.TooltipDisplayMode.Single)
        .yHistogram(true)
        .showColorScale(false),
    );

  if (opts.description) p.description(opts.description);
  return p;
}

export interface ModernLogsPanelOptions {
  title: string;
  expr: string;
  prettifyLogMessage?: boolean;
  wrapLogMessage?: boolean;
  showLabels?: boolean;
  maxLines?: number;
}

/** Band 4 Grafana 13 synchronized modern Logs panel with Structured Metadata sidebar drawer. */
export function modernLogsPanel(opts: ModernLogsPanelOptions): logs.PanelBuilder {
  const query = lokiRangeQuery(opts.expr);
  if (opts.maxLines !== undefined) {
    query.maxLines(opts.maxLines);
  }

  return new logs.PanelBuilder()
    .title(opts.title)
    .datasource(LOKI_DS)
    .withTarget(query)
    .enableLogDetails(true)
    .enableInfiniteScrolling(true)
    .showControls(true)
    .showTime(true)
    .showLabels(opts.showLabels ?? false)
    .showCommonLabels(false)
    .wrapLogMessage(opts.wrapLogMessage ?? true)
    .prettifyLogMessage(opts.prettifyLogMessage ?? false)
    .syntaxHighlighting(true)
    .detailsMode('sidebar')
    .sortOrder(common.LogsSortOrder.Descending)
    .dedupStrategy(common.LogsDedupStrategy.None);
}
