import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildLogsBlockyDashboard } from './logs-blocky';
import { buildLogsSystemDashboard } from './logs-system';
import { buildLogsTraefikDashboard } from './logs-traefik';
import { buildMetricsContainersDashboard } from './metrics-containers';
import { buildMetricsHostDashboard } from './metrics-host';
import { buildMetricsPipelineDashboard } from './metrics-pipeline';

export interface CompiledDashboardEntry {
  /** Registered dashboard UID (must exist in lib/registry.ts). */
  uid: string;
  /** Factory that builds the Grafana dashboard model. */
  build: () => dashboard.Dashboard;
}

/** Active dashboards compiled by `build.ts`. */
export const DASHBOARDS: readonly CompiledDashboardEntry[] = [
  { uid: 'logs-system', build: buildLogsSystemDashboard },
  { uid: 'logs-traefik', build: buildLogsTraefikDashboard },
  { uid: 'logs-blocky', build: buildLogsBlockyDashboard },
  { uid: 'metrics-host', build: buildMetricsHostDashboard },
  { uid: 'metrics-containers', build: buildMetricsContainersDashboard },
  { uid: 'metrics-pipeline', build: buildMetricsPipelineDashboard },
];
