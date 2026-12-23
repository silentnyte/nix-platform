import * as common from '@grafana/grafana-foundation-sdk/common';

export type DashboardSuite = 'logs' | 'infra' | 'apps';

export type InstanceVarMode = 'single' | 'multi';

export interface DashboardRegistryEntry {
  uid: string;
  title: string;
  shortTitle: string;
  suite: DashboardSuite;
  /** Output path relative to the nix-platform workspace root. */
  outputPath: string;
  /** Companion dashboard UIDs (e.g., metrics <-> logs) shown in the top-right nav bar. */
  companionUids?: string[];
  /** Cardinality of this dashboard's `instance` template variable for safe cross-link preservation. */
  instanceVarMode?: InstanceVarMode;
}

/** Standard datasource variable references matching grafana/settings-datasources.nix. */
export const LOKI_DS: common.DataSourceRef = {
  type: 'loki',
  uid: '${ds_loki}',
};

export const PROMETHEUS_DS: common.DataSourceRef = {
  type: 'prometheus',
  uid: '${ds_prometheus}',
};

/**
 * Central registry of dashboards in the unified suite (and existing companion targets).
 * Adding a new dashboard here automatically updates top-right sibling links across its suite.
 */
export const DASHBOARD_REGISTRY: readonly DashboardRegistryEntry[] = [
  // Wave 1: Unified Log Suite
  {
    uid: 'logs-system',
    title: 'Logs — System & Containers',
    shortTitle: 'System & Containers',
    suite: 'logs',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/loki/grafana_logs_suite_dashboard.json',
    instanceVarMode: 'multi',
  },
  {
    uid: 'logs-traefik',
    title: 'Logs — Traefik Access',
    shortTitle: 'Traefik Access',
    suite: 'logs',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/traefik/grafana_access_log_suite_dashboard.json',
    companionUids: ['metrics-traefik'],
    instanceVarMode: 'multi',
  },
  {
    uid: 'logs-blocky',
    title: 'Logs — Blocky DNS',
    shortTitle: 'Blocky DNS',
    suite: 'logs',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/blocky/grafana_query_log_suite_dashboard.json',
    companionUids: ['metrics-blocky'],
    instanceVarMode: 'multi',
  },
  // Wave 2: Infrastructure Metrics Suite
  {
    uid: 'metrics-host',
    title: 'Metrics — Host Resources',
    shortTitle: 'Host Resources',
    suite: 'infra',
    outputPath: 'nix-system-modules/modules/nsNodeExporter/grafana_host_metrics_dashboard.json',
    companionUids: ['logs-system'],
    instanceVarMode: 'single',
  },
  {
    uid: 'metrics-containers',
    title: 'Metrics — Podman Containers',
    shortTitle: 'Containers',
    suite: 'infra',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/podman-exporter/grafana_containers_metrics_dashboard.json',
    companionUids: ['logs-system'],
    instanceVarMode: 'multi',
  },
  {
    uid: 'metrics-pipeline',
    title: 'Metrics — Observability Pipeline',
    shortTitle: 'Pipeline Health',
    suite: 'infra',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/prometheus/grafana_pipeline_metrics_dashboard.json',
    companionUids: ['logs-system'],
    instanceVarMode: 'multi',
  },
  // Wave 3: Application Metrics Suite
  {
    uid: 'metrics-traefik',
    title: 'Metrics — Traefik',
    shortTitle: 'Traefik',
    suite: 'apps',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/traefik/grafana_metrics_suite_dashboard.json',
    companionUids: ['logs-traefik'],
    instanceVarMode: 'multi',
  },
  {
    uid: 'metrics-blocky',
    title: 'Metrics — Blocky DNS',
    shortTitle: 'Blocky DNS',
    suite: 'apps',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/blocky/grafana_metrics_suite_dashboard.json',
    companionUids: ['logs-blocky'],
    instanceVarMode: 'multi',
  },
  {
    uid: 'metrics-crowdsec',
    title: 'Metrics — CrowdSec',
    shortTitle: 'CrowdSec',
    suite: 'apps',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/crowdsec/grafana_metrics_suite_dashboard.json',
    companionUids: ['logs-system'],
    instanceVarMode: 'multi',
  },
  {
    uid: 'metrics-ntfy',
    title: 'Metrics — ntfy',
    shortTitle: 'ntfy',
    suite: 'apps',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/ntfy/grafana_metrics_suite_dashboard.json',
    companionUids: ['logs-system'],
    instanceVarMode: 'multi',
  },
  {
    uid: 'metrics-pangolin',
    title: 'Metrics — Pangolin Newt',
    shortTitle: 'Pangolin Newt',
    suite: 'apps',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/pangolin-newt/grafana_metrics_suite_dashboard.json',
    companionUids: ['logs-system'],
    instanceVarMode: 'multi',
  },
];

/** Existing (non-suite) companion dashboards (empty once Wave 3 replaces all legacy companions). */
export const LEGACY_COMPANIONS: Record<string, { title: string; instanceVarMode?: InstanceVarMode }> = {};

export function getRegistryEntry(uid: string): DashboardRegistryEntry {
  const entry = DASHBOARD_REGISTRY.find((d) => d.uid === uid);
  if (!entry) {
    throw new Error(`Dashboard UID "${uid}" is not registered in DASHBOARD_REGISTRY`);
  }
  return entry;
}
