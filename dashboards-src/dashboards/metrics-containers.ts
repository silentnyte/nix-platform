import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { clickToFilterLink, drilldownLink } from '../lib/links';
import { PALETTE, negateYByRegexp, percentThresholds, severityThresholds } from '../lib/palette';
import {
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
  rankedTablePanel,
  stackedBarTimeSeriesPanel,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { prometheusQueryVar } from '../lib/variables';

// Native `name` label selector (requires podman-exporter `--collector.enhance-metrics`)
const SEL = 'instance=~"$instance", name=~"$container"';
// Separate per-metric top-12 selectors pinned with @ end() so memory-heavy idle containers remain visible.
// Sum RX+TX separately (matching multiple __name__ values inside a single rate() causes duplicate labelsets).
const CPU_TOP12 = `topk(12, sum by (instance, name) (rate(podman_container_cpu_seconds_total{${SEL}}[$__range] @ end())))`;
const MEM_TOP12 = `topk(12, max by (instance, name) (max_over_time(podman_container_mem_usage_bytes{${SEL}}[$__range] @ end())))`;
const NET_TOP12 = `topk(12, sum by (instance, name) (rate(podman_container_net_input_total{${SEL}}[$__range] @ end())) + sum by (instance, name) (rate(podman_container_net_output_total{${SEL}}[$__range] @ end())))`;
const BLK_READ_TOP12 = `topk(12, sum by (instance, name) (rate(podman_container_block_input_total{${SEL}}[$__range] @ end())))`;
const BLK_WRITE_TOP12 = `topk(12, sum by (instance, name) (rate(podman_container_block_output_total{${SEL}}[$__range] @ end())))`;

const STATE_MAPPINGS: dashboard.ValueMapping[] = [
  {
    type: dashboard.MappingType.ValueToText,
    options: {
      '-1': { text: 'unknown', color: PALETTE.muted },
      '0': { text: 'created', color: PALETTE.info },
      '1': { text: 'initialized', color: PALETTE.info },
      '2': { text: 'running', color: PALETTE.ok },
      '3': { text: 'stopped', color: PALETTE.warn },
      '4': { text: 'paused', color: PALETTE.warn },
      '5': { text: 'exited', color: PALETTE.error },
      '6': { text: 'removing', color: PALETTE.muted },
      '7': { text: 'stopping', color: PALETTE.warn },
    },
  },
];

const HEALTH_MAPPINGS: dashboard.ValueMapping[] = [
  {
    type: dashboard.MappingType.ValueToText,
    options: {
      '-1': { text: 'none', color: PALETTE.muted },
      '0': { text: 'healthy', color: PALETTE.ok },
      '1': { text: 'unhealthy', color: PALETTE.error },
      '2': { text: 'starting', color: PALETTE.warn },
    },
  },
];

const HOST_FILTER_LINK = clickToFilterLink({
  title: 'Filter by host',
  variable: 'instance',
  source: 'field',
  key: 'Host',
  preserveVars: ['container'],
});

const HOST_LOGS_LINK = drilldownLink({
  title: 'Inspect host logs',
  targetUid: 'logs-system',
  setVars: {
    instance: { source: 'field', key: 'Host' },
    log_source: { source: 'static', value: 'host' },
  },
});

const CONTAINER_FILTER_LINK = drilldownLink({
  title: 'Filter by host & container',
  targetUid: 'metrics-containers',
  setVars: {
    instance: { source: 'field', key: 'Host' },
    container: { source: 'field', key: 'Container' },
  },
});

const LOGS_LINK = drilldownLink({
  title: 'Inspect container logs',
  targetUid: 'logs-system',
  setVars: {
    instance: { source: 'field', key: 'Host' },
    log_source: { source: 'static', value: 'container' },
    service_name: { source: 'field', key: 'Container' },
  },
});

export function buildMetricsContainersDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-containers',
    title: 'Metrics — Podman Containers',
    description:
      'Multi-host rootless Podman container CPU, memory, network, block I/O, and health inventory with 1-click drilldown to container logs.',
    domain: 'containers',
    usesLoki: false,
    variables: [
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(podman_container_info, instance)',
      }),
      prometheusQueryVar({
        name: 'container',
        label: 'Container',
        query: 'label_values(podman_container_info{instance=~"$instance"}, name)',
      }),
    ],
    kpis: [
      {
        w: 5,
        panel: kpiStatPanel({
          title: 'Running Containers',
          description: 'Total containers currently in state=running (2) matching host and container filters (includes pod *-infra pause containers).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(`count(podman_container_state{${SEL}} == 2) or vector(0)`),
          decimals: 0,
          color: PALETTE.ok,
        }),
      },
      {
        w: 5,
        panel: kpiStatPanel({
          title: 'Unhealthy Containers',
          description: 'Containers reporting health=unhealthy (1).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(`count(podman_container_health{${SEL}} == 1) or vector(0)`),
          decimals: 0,
          thresholds: severityThresholds(1, 2),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Stopped / Exited',
          description: 'Containers not in running state (created, stopped, paused, exited).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(`count(podman_container_state{${SEL}} != 2) or vector(0)`),
          decimals: 0,
          thresholds: severityThresholds(1, 3),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Restarts (1h)',
          description: 'In-place container restarts in the last hour via changes(podman_container_started_seconds[1h]). Recreated containers get a new ID — check Uptime for recreates.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(`sum(changes(podman_container_started_seconds{${SEL}}[1h])) or vector(0)`),
          decimals: 0,
          thresholds: severityThresholds(1, 3),
        }),
      },
      {
        w: 6,
        panel: kpiStatPanel({
          title: 'Total Container Memory',
          description: 'Aggregate RAM usage across all matching containers.',
          datasource: PROMETHEUS_DS,
          target: promRangeQuery(`sum(podman_container_mem_usage_bytes{${SEL}})`),
          unit: 'bytes',
          decimals: 1,
          graphMode: common.BigValueGraphMode.Area,
          color: PALETTE.info,
        }),
      },
    ],
    sections: [
      {
        title: 'Compute & Memory',
        panels: [
          {
            w: 12,
            h: 10,
            panel: lineTimeSeriesPanel({
              title: 'Containers — CPU % (Top 12, SymLog2)',
              description: 'Top 12 containers by CPU rate over the selected range (pinned via @ end(), % of 1 core; base-2 SymLog Y-axis with 0.25% threshold keeps quiet hosts like vps and 100%+ bursts both cleanly ticked).',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              decimals: 1,
              symlog: { log: 2, linearThreshold: 0.25 },
              legendCalcs: ['mean', 'max'],
              legendSortBy: 'Mean',
              targets: [
                promRangeQuery(
                  `sum by (instance, name) (rate(podman_container_cpu_seconds_total{${SEL}}[$__rate_interval]) * 100) and on (instance, name) ${CPU_TOP12}`,
                  '{{instance}}/{{name}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 10,
            panel: lineTimeSeriesPanel({
              title: 'Containers — Memory Usage (Top 12)',
              description: 'Top 12 containers by peak resident memory usage over the selected range (pinned via @ end(), ranked separately from CPU so idle memory-heavy containers stay visible).',
              datasource: PROMETHEUS_DS,
              unit: 'bytes',
              decimals: 1,
              legendCalcs: ['lastNotNull', 'max'],
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  `sum by (instance, name) (podman_container_mem_usage_bytes{${SEL}}) and on (instance, name) ${MEM_TOP12}`,
                  '{{instance}}/{{name}}',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Network & Block I/O',
        panels: [
          {
            w: 24,
            h: 9,
            panel: lineTimeSeriesPanel({
              title: 'Containers — Network (RX ↑ / TX ↓, Top 12)',
              description: 'Receive (positive) and transmit (mirrored negative) throughput for the top 12 containers by combined RX+TX rate over the selected range (pinned via @ end()).',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              min: null,
              legendSortBy: 'Max',
              overrides: [negateYByRegexp('/^TX /')],
              targets: [
                promRangeQuery(
                  `sum by (instance, name) (rate(podman_container_net_input_total{${SEL}}[$__rate_interval])) and on (instance, name) ${NET_TOP12}`,
                  'RX {{instance}}/{{name}}',
                  'A',
                ),
                promRangeQuery(
                  `sum by (instance, name) (rate(podman_container_net_output_total{${SEL}}[$__rate_interval])) and on (instance, name) ${NET_TOP12}`,
                  'TX {{instance}}/{{name}}',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 10,
            panel: lineTimeSeriesPanel({
              title: 'Containers — Block Read (Top 12)',
              description: 'Block device read rate for the top 12 containers over the selected range (pinned via @ end()).',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              legendCalcs: ['mean', 'max'],
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  `sum by (instance, name) (rate(podman_container_block_input_total{${SEL}}[$__rate_interval])) and on (instance, name) ${BLK_READ_TOP12}`,
                  '{{instance}}/{{name}}',
                  'A',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 10,
            panel: lineTimeSeriesPanel({
              title: 'Containers — Block Write (Top 12)',
              description: 'Block device write rate for the top 12 containers over the selected range (pinned via @ end()).',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              legendCalcs: ['mean', 'max'],
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  `sum by (instance, name) (rate(podman_container_block_output_total{${SEL}}[$__rate_interval])) and on (instance, name) ${BLK_WRITE_TOP12}`,
                  '{{instance}}/{{name}}',
                  'A',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Starts, Restarts & Reboots',
        panels: [
          {
            w: 24,
            h: 7,
            panel: stackedBarTimeSeriesPanel({
              title: 'Container Starts, Restarts & Reboots',
              description: 'Stacked bar of container starts per bucket (shifted back 30s to eliminate scrape-delay blind spots; counts at most 1 start per container per bucket). Tall stacks indicate a host reboot.',
              datasource: PROMETHEUS_DS,
              maxDataPoints: 60,
              decimals: 0,
              axisLabel: 'starts',
              noValue: 'No events in results',
              targets: [
                promRangeQuery(
                  `count by (instance, name) ((time() - podman_container_started_seconds{${SEL}}) >= 30 and (time() - podman_container_started_seconds{${SEL}}) < (($__interval_ms / 1000) + 30))`,
                  '{{instance}}/{{name}}',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Container Inventory',
        panels: [
          {
            w: 24,
            h: 11,
            panel: rankedTablePanel({
              title: 'Containers Overview',
              description: 'Live multi-host Podman container inventory. Click a container name to jump directly to its logs in Logs — System & Containers. Note: containers without an explicit cgroup memory limit report host RAM in Mem % (Limit/Host).',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Memory',
              targets: [
                promInstantQuery(`max by (instance, name) (podman_container_state{${SEL}})`, undefined, 'A'),
                promInstantQuery(`max by (instance, name) (podman_container_health{${SEL}})`, undefined, 'B'),
                promInstantQuery(
                  `sum by (instance, name) (rate(podman_container_cpu_seconds_total{${SEL}}[5m]) * 100)`,
                  undefined,
                  'C',
                ),
                promInstantQuery(`max by (instance, name) (podman_container_mem_usage_bytes{${SEL}})`, undefined, 'D'),
                promInstantQuery(
                  `max by (instance, name) (podman_container_mem_usage_bytes{${SEL}} / (podman_container_mem_limit_bytes{${SEL}} > 0) * 100)`,
                  undefined,
                  'I',
                ),
                promInstantQuery(`max by (instance, name) (podman_container_pids{${SEL}})`, undefined, 'E'),
                promInstantQuery(
                  `max by (instance, name) ((time() - (podman_container_started_seconds{${SEL}} > 0)) and (podman_container_state{${SEL}} == 2))`,
                  undefined,
                  'F',
                ),
                promInstantQuery(`max by (instance, name) (podman_container_exit_code{${SEL}})`, undefined, 'G'),
                promInstantQuery(
                  `sum by (instance, name) (changes(podman_container_started_seconds{${SEL}}[1h]))`,
                  undefined,
                  'H',
                ),
              ],
              columns: [
                {
                  field: 'instance',
                  header: 'Host',
                  width: 90,
                  dataLinks: [HOST_FILTER_LINK, HOST_LOGS_LINK],
                },
                {
                  field: 'name',
                  header: 'Container',
                  dataLinks: [CONTAINER_FILTER_LINK, LOGS_LINK],
                },
                {
                  field: 'Value #A',
                  header: 'State',
                  width: 90,
                  mappings: STATE_MAPPINGS,
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #B',
                  header: 'Health',
                  width: 90,
                  mappings: HEALTH_MAPPINGS,
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #C',
                  header: 'CPU % (core)',
                  width: 100,
                  unit: 'percent',
                  decimals: 1,
                },
                {
                  field: 'Value #D',
                  header: 'Memory',
                  width: 95,
                  unit: 'bytes',
                  decimals: 1,
                },
                {
                  field: 'Value #I',
                  header: 'Mem % (Limit/Host)',
                  width: 130,
                  unit: 'percent',
                  decimals: 1,
                  noValue: '—',
                  thresholds: percentThresholds(75, 90),
                },
                {
                  field: 'Value #E',
                  header: 'PIDs',
                  width: 60,
                  decimals: 0,
                },
                {
                  field: 'Value #F',
                  header: 'Uptime',
                  width: 90,
                  unit: 's',
                  decimals: 0,
                  noValue: '—',
                },
                {
                  field: 'Value #H',
                  header: 'Restarts (1h)',
                  width: 95,
                  decimals: 0,
                  noValue: '0',
                  thresholds: severityThresholds(1, 3),
                },
                {
                  field: 'Value #G',
                  header: 'Exit Code',
                  width: 80,
                  decimals: 0,
                  noValue: '0',
                },
              ],
            }),
          },
        ],
      },
    ],
  });
}
