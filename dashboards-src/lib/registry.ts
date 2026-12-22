import * as common from '@grafana/grafana-foundation-sdk/common';

export type DashboardSuite = 'logs' | 'infra' | 'apps';

export interface DashboardRegistryEntry {
  uid: string;
  title: string;
  shortTitle: string;
  suite: DashboardSuite;
  /** Output path relative to the nix-platform workspace root. */
  outputPath: string;
  /** Companion dashboard UIDs (e.g., metrics <-> logs) shown in the top-right nav bar. */
  companionUids?: string[];
  /** Whether this dashboard carries an `instance` template variable for cross-link preservation. */
  hasInstanceVar?: boolean;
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
    hasInstanceVar: true,
  },
  {
    uid: 'logs-traefik',
    title: 'Logs — Traefik Access',
    shortTitle: 'Traefik Access',
    suite: 'logs',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/traefik/grafana_access_log_suite_dashboard.json',
    companionUids: ['traefik-metrics'],
    hasInstanceVar: true,
  },
  {
    uid: 'logs-blocky',
    title: 'Logs — Blocky DNS',
    shortTitle: 'Blocky DNS',
    suite: 'logs',
    outputPath: 'nix-quadlet-stacks/quadlet-stacks/blocky/grafana_query_log_suite_dashboard.json',
    companionUids: ['blocky'],
    hasInstanceVar: true,
  },
];

/** Existing (non-suite) companion dashboards linked from Wave 1 log dashboards until Waves 2-3 replace them. */
export const LEGACY_COMPANIONS: Record<string, { title: string; hasInstanceVar: boolean }> = {
  'traefik-metrics': { title: 'Traefik Metrics', hasInstanceVar: true },
  blocky: { title: 'Blocky Metrics & Controls', hasInstanceVar: false },
};

export function getRegistryEntry(uid: string): DashboardRegistryEntry {
  const entry = DASHBOARD_REGISTRY.find((d) => d.uid === uid);
  if (!entry) {
    throw new Error(`Dashboard UID "${uid}" is not registered in DASHBOARD_REGISTRY`);
  }
  return entry;
}
