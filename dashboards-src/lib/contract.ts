import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { createSiblingLinks } from './links';
import { AnyPanelBuilder, modernLogsPanel } from './panels';
import { VariableBuilder, lokiDatasourceVar, prometheusDatasourceVar } from './variables';

/** Standard 24-column geometry constants for the 4-band Log Suite archetype. */
export const LOG_GRID = {
  kpiY: 0,
  kpiH: 4,
  kpiW: 6,
  chartY: 4,
  chartH: 10,
  primaryChartW: 12,
  secondaryChartW: 12,
  breakdownsRowY: 14,
  breakdownsY: 15,
  breakdownsH: 7,
  breakdownW: 8,
  logsRowY: 22,
  logsY: 23,
  logsH: 14,
} as const;

export interface LogDashboardSpec {
  uid: string;
  title: string;
  description: string;
  /** Short domain tag (e.g. "system", "traefik", "blocky"). */
  domain: string;
  /** Whether to include hidden `ds_prometheus` variable (for Prometheus-backed dropdowns). */
  usesPrometheus?: boolean;
  /** Visible dashboard variables (datasource variables are prepended automatically). */
  variables: VariableBuilder[];
  /** Band 1: exactly 4 KPI stat panels (w=6, h=4). */
  kpis: [AnyPanelBuilder, AnyPanelBuilder, AnyPanelBuilder, AnyPanelBuilder];
  /** Band 2: Primary (w=12, h=10) + Secondary (w=12, h=10) time series. */
  primaryChart: AnyPanelBuilder;
  secondaryChart: AnyPanelBuilder;
  /** Band 3: exactly 3 ranked breakdown panels (w=8, h=7). */
  breakdowns: [AnyPanelBuilder, AnyPanelBuilder, AnyPanelBuilder];
  /** Band 4: LogQL stream query for the synchronized modern Logs panel. */
  logQuery: string;
  prettifyLogMessage?: boolean;
  maxLogLines?: number;
}

/**
 * Assigns deterministic sequential numeric IDs across all top-level and nested row panels.
 * Required because Foundation SDK's DashboardBuilder leaves panel.id undefined by default.
 */
function assignDeterministicPanelIds(dash: dashboard.Dashboard): void {
  let nextId = 1;
  for (const item of dash.panels ?? []) {
    item.id = nextId++;
    if (item.type === 'row') {
      const row = item as dashboard.RowPanel;
      for (const child of row.panels ?? []) {
        child.id = nextId++;
      }
    }
  }
}

/** Builds a zero-drift 4-band Log Suite dashboard conforming to the nix-platform contract. */
export function buildLogDashboard(spec: LogDashboardSpec): dashboard.Dashboard {
  const dsVars: VariableBuilder[] = [lokiDatasourceVar()];
  if (spec.usesPrometheus) {
    dsVars.push(prometheusDatasourceVar());
  }

  const builder = new dashboard.DashboardBuilder(spec.title)
    .uid(spec.uid)
    .description(spec.description)
    .tags(['logs', spec.domain, 'log-suite-v1', 'suite-v1'])
    .timezone('browser')
    .readonly()
    .time({ from: 'now-1h', to: 'now' })
    .refresh('')
    .tooltip(dashboard.DashboardCursorSync.Crosshair)
    .links(createSiblingLinks(spec.uid))
    .variables([...dsVars, ...spec.variables]);

  // Band 1: 4x KPI Stat Strip (y=0, w=6, h=4)
  spec.kpis.forEach((panelBuilder, idx) => {
    const built = panelBuilder.build();
    built.gridPos = { x: idx * LOG_GRID.kpiW, y: LOG_GRID.kpiY, w: LOG_GRID.kpiW, h: LOG_GRID.kpiH };
    builder.withPanel({ build: () => built });
  });

  // Band 2: Primary (w=12) + Secondary (w=12) Time Series (y=4, h=10)
  const primary = spec.primaryChart.build();
  primary.gridPos = { x: 0, y: LOG_GRID.chartY, w: LOG_GRID.primaryChartW, h: LOG_GRID.chartH };
  builder.withPanel({ build: () => primary });

  const secondary = spec.secondaryChart.build();
  secondary.gridPos = {
    x: LOG_GRID.primaryChartW,
    y: LOG_GRID.chartY,
    w: LOG_GRID.secondaryChartW,
    h: LOG_GRID.chartH,
  };
  builder.withPanel({ build: () => secondary });

  // Band 3: Breakdowns Row (y=14) + 3x Ranked Breakdowns (y=15, w=8, h=7)
  builder.withRow(
    new dashboard.RowBuilder('Breakdowns & Top Offenders')
      .collapsed(false)
      .gridPos({ x: 0, y: LOG_GRID.breakdownsRowY, w: 24, h: 1 }),
  );
  spec.breakdowns.forEach((panelBuilder, idx) => {
    const built = panelBuilder.build();
    built.gridPos = {
      x: idx * LOG_GRID.breakdownW,
      y: LOG_GRID.breakdownsY,
      w: LOG_GRID.breakdownW,
      h: LOG_GRID.breakdownsH,
    };
    builder.withPanel({ build: () => built });
  });

  // Band 4: Live Log Stream Row (y=22) + Synchronized Modern Logs Panel (y=23, w=24, h=14)
  builder.withRow(
    new dashboard.RowBuilder('Live Log Stream')
      .collapsed(false)
      .gridPos({ x: 0, y: LOG_GRID.logsRowY, w: 24, h: 1 }),
  );
  const logsPanel = modernLogsPanel({
    title: `${spec.title} — Stream`,
    expr: spec.logQuery,
    prettifyLogMessage: spec.prettifyLogMessage,
    maxLines: spec.maxLogLines,
  }).build();
  logsPanel.gridPos = { x: 0, y: LOG_GRID.logsY, w: 24, h: LOG_GRID.logsH };
  builder.withPanel({ build: () => logsPanel });

  const built = builder.build();
  built.schemaVersion = 42;
  assignDeterministicPanelIds(built);
  return built;
}

export interface MetricsSectionSpec {
  title: string;
  collapsed?: boolean;
  panels: Array<{
    panel: AnyPanelBuilder;
    w: number;
    h: number;
  }>;
}

export interface MetricsDashboardSpec {
  uid: string;
  title: string;
  description: string;
  domain: string;
  usesLoki?: boolean;
  variables: VariableBuilder[];
  /** Top KPI strip (auto-placed left-to-right on y=0). */
  kpis: Array<{
    panel: AnyPanelBuilder;
    w: number;
    h?: number;
  }>;
  sections: MetricsSectionSpec[];
}

/**
 * Foundation archetype for Waves 2-3 Prometheus metrics dashboards.
 * Auto-lays out 24-column rows cleanly without manual Y-coordinate math.
 */
export function buildMetricsDashboard(spec: MetricsDashboardSpec): dashboard.Dashboard {
  const dsVars: VariableBuilder[] = [prometheusDatasourceVar()];
  if (spec.usesLoki) {
    dsVars.push(lokiDatasourceVar());
  }

  const builder = new dashboard.DashboardBuilder(spec.title)
    .uid(spec.uid)
    .description(spec.description)
    .tags(['metrics', spec.domain, 'metrics-suite-v1', 'suite-v1'])
    .timezone('browser')
    .readonly()
    .time({ from: 'now-3h', to: 'now' })
    .refresh('')
    .tooltip(dashboard.DashboardCursorSync.Crosshair)
    .links(createSiblingLinks(spec.uid))
    .variables([...dsVars, ...spec.variables]);

  const makePlacer = (startY: number) => {
    let cursorX = 0;
    let cursorY = startY;
    let rowMaxH = 0;

    return {
      place(panelBuilder: AnyPanelBuilder, w: number, h: number): dashboard.Panel {
        if (cursorX + w > 24) {
          cursorX = 0;
          cursorY += rowMaxH;
          rowMaxH = 0;
        }
        const built = panelBuilder.build();
        built.gridPos = { x: cursorX, y: cursorY, w, h };
        cursorX += w;
        rowMaxH = Math.max(rowMaxH, h);
        if (cursorX >= 24) {
          cursorX = 0;
          cursorY += rowMaxH;
          rowMaxH = 0;
        }
        return built;
      },
      flushRow(): void {
        if (cursorX > 0) {
          cursorX = 0;
          cursorY += rowMaxH;
          rowMaxH = 0;
        }
      },
      advanceY(delta: number): void {
        cursorY += delta;
      },
      get y(): number {
        return cursorY;
      },
    };
  };

  const outer = makePlacer(0);

  for (const kpi of spec.kpis) {
    const built = outer.place(kpi.panel, kpi.w, kpi.h ?? 4);
    builder.withPanel({ build: () => built });
  }

  for (const section of spec.sections) {
    outer.flushRow();
    const rowY = outer.y;
    const rowBuilder = new dashboard.RowBuilder(section.title)
      .collapsed(section.collapsed ?? false)
      .gridPos({ x: 0, y: rowY, w: 24, h: 1 });
    outer.advanceY(1);

    if (section.collapsed) {
      // Lay out collapsed children using an isolated cursor so the next top-level row stays at rowY + 1
      const inner = makePlacer(rowY + 1);
      for (const item of section.panels) {
        const built = inner.place(item.panel, item.w, item.h);
        rowBuilder.withPanel({ build: () => built });
      }
      builder.withRow(rowBuilder);
    } else {
      builder.withRow(rowBuilder);
      for (const item of section.panels) {
        const built = outer.place(item.panel, item.w, item.h);
        builder.withPanel({ build: () => built });
      }
    }
  }

  const built = builder.build();
  built.schemaVersion = 42;
  assignDeterministicPanelIds(built);
  return built;
}
