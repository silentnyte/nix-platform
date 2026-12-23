import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildLogsBlockyDashboard } from './logs-blocky';
import { buildLogsSystemDashboard } from './logs-system';
import { buildLogsTraefikDashboard } from './logs-traefik';
import { buildMetricsBlockyDashboard } from './metrics-blocky';
import { buildMetricsContainersDashboard } from './metrics-containers';
import { buildMetricsCrowdsecDashboard } from './metrics-crowdsec';
import { buildMetricsHostDashboard } from './metrics-host';
import { buildMetricsNtfyDashboard } from './metrics-ntfy';
import { buildMetricsPangolinDashboard } from './metrics-pangolin';
import { buildMetricsPipelineDashboard } from './metrics-pipeline';
import { buildMetricsTraefikDashboard } from './metrics-traefik';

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
  { uid: 'metrics-traefik', build: buildMetricsTraefikDashboard },
  { uid: 'metrics-blocky', build: buildMetricsBlockyDashboard },
  { uid: 'metrics-crowdsec', build: buildMetricsCrowdsecDashboard },
  { uid: 'metrics-ntfy', build: buildMetricsNtfyDashboard },
  { uid: 'metrics-pangolin', build: buildMetricsPangolinDashboard },
];
