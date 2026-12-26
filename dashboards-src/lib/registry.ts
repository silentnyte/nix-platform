import * as common from "@grafana/grafana-foundation-sdk/common";

export type DashboardSuite = "logs" | "infra" | "apps";

export interface DashboardRegistryEntry {
    uid: string;
    title: string;
    suite: DashboardSuite;
    /** Output path relative to the nix-platform workspace root. */
    outputPath: string;
}

/** Standard datasource variable references matching grafana/settings-datasources.nix. */
export const LOKI_DS: common.DataSourceRef = {
    type: "loki",
    uid: "${ds_loki}",
};

export const PROMETHEUS_DS: common.DataSourceRef = {
    type: "prometheus",
    uid: "${ds_prometheus}",
};

/** Central registry of dashboards compiled into the unified suite. */
export const DASHBOARD_REGISTRY: readonly DashboardRegistryEntry[] = [
    // Wave 1: Unified Log Suite
    {
        uid: "logs-system",
        title: "Logs — System & Containers",
        suite: "logs",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/loki/grafana_logs_dashboard.json",
    },
    {
        uid: "logs-traefik",
        title: "Logs — Traefik Access",
        suite: "logs",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/traefik/grafana_logs_dashboard.json",
    },
    {
        uid: "logs-blocky",
        title: "Logs — Blocky DNS",
        suite: "logs",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/blocky/grafana_logs_dashboard.json",
    },
    // Wave 2: Infrastructure Metrics Suite
    {
        uid: "metrics-host",
        title: "Metrics — Host Resources",
        suite: "infra",
        outputPath:
            "nix-modules/modules/nsNodeExporter/grafana_metrics_dashboard.json",
    },
    {
        uid: "metrics-containers",
        title: "Metrics — Podman Containers",
        suite: "infra",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/podman-exporter/grafana_metrics_dashboard.json",
    },
    {
        uid: "metrics-pipeline",
        title: "Metrics — Observability Pipeline",
        suite: "infra",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/prometheus/grafana_metrics_dashboard.json",
    },
    // Wave 3: Application Metrics Suite
    {
        uid: "metrics-traefik",
        title: "Metrics — Traefik",
        suite: "apps",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/traefik/grafana_metrics_dashboard.json",
    },
    {
        uid: "metrics-blocky",
        title: "Metrics — Blocky DNS",
        suite: "apps",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/blocky/grafana_metrics_dashboard.json",
    },
    {
        uid: "metrics-crowdsec",
        title: "Metrics — CrowdSec",
        suite: "apps",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/crowdsec/grafana_metrics_dashboard.json",
    },
    {
        uid: "metrics-ntfy",
        title: "Metrics — ntfy",
        suite: "apps",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/ntfy/grafana_metrics_dashboard.json",
    },
    {
        uid: "metrics-pangolin",
        title: "Metrics — Pangolin Newt",
        suite: "apps",
        outputPath:
            "nix-quadlet-stacks/quadlet-stacks/pangolin-newt/grafana_metrics_dashboard.json",
    },
];

export function getRegistryEntry(uid: string): DashboardRegistryEntry {
    const entry = DASHBOARD_REGISTRY.find((d) => d.uid === uid);
    if (!entry) {
        throw new Error(
            `Dashboard UID "${uid}" is not registered in DASHBOARD_REGISTRY`,
        );
    }
    return entry;
}
