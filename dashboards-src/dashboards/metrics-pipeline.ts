import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { clickToFilterLink, drilldownLink } from '../lib/links';
import { PALETTE, severityThresholds } from '../lib/palette';
import {
  bucketDelta,
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
  rankedTablePanel,
  rareEventDelta,
  stackedBarTimeSeriesPanel,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { prometheusQueryVar } from '../lib/variables';

const UP_MAPPINGS: dashboard.ValueMapping[] = [
  {
    type: dashboard.MappingType.ValueToText,
    options: {
      '0': { text: 'DOWN', color: PALETTE.error },
      '1': { text: 'UP', color: PALETTE.ok },
    },
  },
];

export function buildMetricsPipelineDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-pipeline',
    title: 'Metrics — Observability Pipeline',
    description:
      'Self-health dashboard for Alloy collectors, Loki ingestion/discards/ruler, and Prometheus TSDB storage (TSDB row populates once Prometheus metricsPort is deployed).',
    domain: 'pipeline',
    usesLoki: false,
    variables: [
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(up{job=~"alloy|loki|prometheus"}, instance)',
      }),
    ],
    kpis: [
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Targets Down',
          description: 'Number of alloy, loki, or prometheus scrape targets currently reporting up == 0.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(up{job=~"alloy|loki|prometheus", instance=~"$instance"} == 0) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 2),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Alloy Unhealthy',
          description: 'Count of Alloy pipeline components reporting health_type="unhealthy".',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(alloy_component_controller_running_components{health_type="unhealthy", instance=~"$instance"}) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 2),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Alloy Dropped (10m)',
          description: 'Log entries permanently dropped by Alloy loki.write in the last 10 minutes.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(loki_write_dropped_entries_total{instance=~"$instance"}[10m])) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 10),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Loki Discarded (5m)',
          description: 'Incoming samples rejected by Loki (e.g. rate limit, too old, structured metadata limits).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(loki_discarded_samples_total{instance=~"$instance"}[5m])) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 10),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Remote Write Fail (10m)',
          description: 'Metric samples Alloy failed to remote-write to Prometheus in the last 10 minutes.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(prometheus_remote_storage_samples_failed_total{instance=~"$instance"}[10m])) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 10),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Loki Ruler Config',
          description: '1 = last Loki Ruler rules.yml reload succeeded.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'min(loki_ruler_config_last_reload_successful{instance=~"$instance"})',
          ),
          noValue: 'N/A',
          decimals: 0,
          thresholds: new dashboard.ThresholdsConfigBuilder()
            .mode(dashboard.ThresholdsMode.Absolute)
            .steps([
              { color: PALETTE.error, value: null },
              { color: PALETTE.ok, value: 1 },
            ]),
        }),
      },
    ],
    sections: [
      {
        title: 'Alloy Collectors',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Log Lines Shipped to Loki',
              description: 'Rate of log entries successfully sent from Alloy to Loki per host.',
              datasource: PROMETHEUS_DS,
              unit: 'ops',
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(loki_write_sent_entries_total{instance=~"$instance"}[$__rate_interval]))',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Log Bytes Shipped to Loki',
              description: 'Throughput of log bytes sent from Alloy to Loki per host.',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(loki_write_sent_bytes_total{instance=~"$instance"}[$__rate_interval]))',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Alloy CPU Usage',
              description: 'Alloy process CPU usage (% of one core) per host.',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              decimals: 1,
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(alloy_resources_process_cpu_seconds_total{instance=~"$instance"}[$__rate_interval])) * 100',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Alloy Memory (RSS)',
              description: 'Alloy resident memory usage per host.',
              datasource: PROMETHEUS_DS,
              unit: 'bytes',
              decimals: 1,
              targets: [
                promRangeQuery(
                  'sum by (instance) (alloy_resources_process_resident_memory_bytes{instance=~"$instance"})',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Remote Write Sample Rate',
              description: 'Metric samples shipped from Alloy to Prometheus per second.',
              datasource: PROMETHEUS_DS,
              unit: 'ops',
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(prometheus_remote_storage_samples_total{instance=~"$instance"}[$__rate_interval]))',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Remote Write Lag & Retries',
              description: 'Seconds behind real-time on Prometheus remote_write (left axis) and Loki batch retry rate (right axis).',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 1,
              legendPlacement: common.LegendPlacement.Bottom,
              overrides: [
                {
                  matcher: { id: 'byRegexp', options: '/^loki_retries\\/s /' },
                  properties: [
                    { id: 'custom.axisPlacement', value: common.AxisPlacement.Right },
                    { id: 'unit', value: 'ops' },
                  ],
                },
              ],
              targets: [
                promRangeQuery(
                  'clamp_min(max by (instance) (prometheus_remote_storage_highest_timestamp_in_seconds{instance=~"$instance"}) - max by (instance) (prometheus_remote_storage_queue_highest_sent_timestamp_seconds{instance=~"$instance"}), 0)',
                  'lag {{instance}}',
                  'A',
                ),
                promRangeQuery(
                  'sum by (instance) (rate(loki_write_batch_retries_total{instance=~"$instance"}[$__rate_interval]))',
                  'loki_retries/s {{instance}}',
                  'B',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Loki Ingestion & Ruler',
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Loki Lines Received',
              description: 'Distributor incoming log line rate.',
              datasource: PROMETHEUS_DS,
              unit: 'ops',
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(loki_distributor_lines_received_total{instance=~"$instance"}[$__rate_interval]))',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Structured Metadata Ingest Rate',
              description: 'Bytes/sec of Loki Structured Metadata received from Alloy ingest pipelines.',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(loki_distributor_structured_metadata_bytes_received_total{instance=~"$instance"}[$__rate_interval]))',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: stackedBarTimeSeriesPanel({
              title: 'Loki Discarded Samples by Reason',
              description: 'Rejected sample counts per bucket grouped by reason (min 5m interval; uses rareEventDelta because reason series are created lazily on first discard).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              unit: 'short',
              axisLabel: 'samples / bucket',
              decimals: 0,
              noValue: '0 (No discarded samples)',
              targets: [
                promRangeQuery(
                  `sum by (instance, reason) (${rareEventDelta('loki_discarded_samples_total')})`,
                  '{{instance}} {{reason}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Loki Query Latency (P95)',
              description: 'Read-path P95 latency per active Loki HTTP API route (query, query_range, labels, label_values; omits duplicate label_name_values alias).',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 2,
              showPoints: common.VisibilityMode.Auto,
              targets: [
                promRangeQuery(
                  'histogram_quantile(0.95, sum by (le, route) (rate(loki_request_duration_seconds_bucket{instance=~"$instance", route=~"loki_api_v1_(query|query_range|labels|label_values)"}[$__rate_interval]))) > 0',
                  '{{route}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Loki Active Streams',
              description: 'Active streams held in Loki ingester memory. Sudden climbs indicate label-cardinality leaks.',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              targets: [
                promRangeQuery(
                  'sum by (instance) (loki_ingester_memory_streams{instance=~"$instance"})',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: stackedBarTimeSeriesPanel({
              title: 'Rule & Alert Evaluation Failures',
              description: 'Failed Loki Ruler (lazy series via rareEventDelta) and Prometheus rule (continuous series via bucketDelta) evaluations per bucket (min 5m interval).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              unit: 'short',
              axisLabel: 'failures / bucket',
              decimals: 0,
              noValue: '0 (No failures)',
              targets: [
                promRangeQuery(
                  `sum(${rareEventDelta('loki_ruler_evaluations_failed_total')})`,
                  'Loki Ruler Failures',
                  'A',
                ),
                promRangeQuery(
                  `sum(${bucketDelta('prometheus_rule_evaluation_failures_total')})`,
                  'Prometheus Rule Failures',
                  'B',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Prometheus TSDB & Scrape Health',
        panels: [
          {
            w: 8,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'TSDB Head Series',
              description: 'Active time series held in Prometheus head block.',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              targets: [
                promRangeQuery('prometheus_tsdb_head_series{instance=~"$instance"}', '{{instance}}'),
              ],
            }),
          },
          {
            w: 8,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'TSDB Samples Appended/s',
              description: 'Total rate of float and histogram samples appended to Prometheus TSDB.',
              datasource: PROMETHEUS_DS,
              unit: 'ops',
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(prometheus_tsdb_head_samples_appended_total{instance=~"$instance"}[$__rate_interval]))',
                  '{{instance}}',
                ),
              ],
            }),
          },
          {
            w: 8,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'TSDB Storage Blocks Size',
              description: 'On-disk TSDB block size.',
              datasource: PROMETHEUS_DS,
              unit: 'bytes',
              decimals: 1,
              targets: [
                promRangeQuery('prometheus_tsdb_storage_blocks_bytes{instance=~"$instance"}', '{{instance}}'),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Scrape Duration (Top 5 Slowest)',
              description: 'Slowest scrape targets across hosts to catch exporters nearing timeout.',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 2,
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  'max by (instance, job) (scrape_duration_seconds{instance=~"$instance"}) and on (instance, job) topk(5, max_over_time(scrape_duration_seconds{instance=~"$instance"}[$__range] @ end()))',
                  '{{instance}}/{{job}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Scrape Samples Scraped (Top 8)',
              description: 'Series count emitted per scrape job to spot sudden cardinality explosions.',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  'max by (instance, job) (scrape_samples_scraped{instance=~"$instance"}) and on (instance, job) topk(8, max_over_time(scrape_samples_scraped{instance=~"$instance"}[$__range] @ end()))',
                  '{{instance}}/{{job}}',
                ),
              ],
            }),
          },
          {
            w: 24,
            h: 8,
            panel: rankedTablePanel({
              title: 'All Scrape Targets Status',
              description: 'Live up/down status of every Alloy-scraped job. Click a host or job to filter this dashboard, inspect host metrics, or open logs.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Status',
              sortDesc: false,
              target: promInstantQuery('max by (instance, job) (up{instance=~"$instance"})'),
              columns: [
                {
                  field: 'instance',
                  header: 'Host',
                  width: 110,
                  dataLinks: [
                    clickToFilterLink({
                      title: 'Filter by host',
                      variable: 'instance',
                      source: 'field',
                      key: 'Host',
                      preserveVars: [],
                    }),
                    drilldownLink({
                      title: 'Inspect host metrics',
                      targetUid: 'metrics-host',
                      setVars: { instance: { source: 'field', key: 'Host' } },
                    }),
                    drilldownLink({
                      title: 'View host logs',
                      targetUid: 'logs-system',
                      setVars: {
                        instance: { source: 'field', key: 'Host' },
                        log_source: { source: 'static', value: 'host' },
                      },
                    }),
                  ],
                },
                {
                  field: 'job',
                  header: 'Job',
                  dataLinks: [
                    clickToFilterLink({
                      title: 'Filter pipeline by host',
                      variable: 'instance',
                      source: 'field',
                      key: 'Host',
                      preserveVars: [],
                    }),
                    drilldownLink({
                      title: 'View service logs',
                      targetUid: 'logs-system',
                      setVars: {
                        instance: { source: 'field', key: 'Host' },
                        service_name: { source: 'field', key: 'Job' },
                      },
                    }),
                  ],
                },
                {
                  field: 'Value',
                  header: 'Status',
                  width: 100,
                  mappings: UP_MAPPINGS,
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
              ],
            }),
          },
        ],
      },
      {
        title: 'Exporter Diagnostics',
        collapsed: true,
        panels: [
          {
            w: 12,
            h: 7,
            panel: rankedTablePanel({
              title: 'Node Exporter Failed Collectors',
              description: 'Collectors reporting node_scrape_collector_success == 0.',
              datasource: PROMETHEUS_DS,
              sortByHeader: false,
              excludeFields: ['job'],
              noValue: '0 (All collectors healthy)',
              target: promInstantQuery('node_scrape_collector_success{instance=~"$instance"} == 0'),
              columns: [
                { field: 'instance', header: 'Host', width: 100 },
                { field: 'collector', header: 'Collector' },
                { field: 'Value', header: 'Success', width: 85, decimals: 0 },
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Node Exporter Collector Duration (Top 5)',
              description: 'Slowest Node Exporter collectors per host.',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 2,
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  'max by (instance, collector) (node_scrape_collector_duration_seconds{instance=~"$instance"}) and on (instance, collector) topk(5, max_over_time(node_scrape_collector_duration_seconds{instance=~"$instance"}[$__range] @ end()))',
                  '{{instance}}/{{collector}}',
                ),
              ],
            }),
          },
        ],
      },
    ],
  });
}
