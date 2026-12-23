import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { clickToFilterLink, drilldownLink } from '../lib/links';
import {
  PALETTE,
  httpStatusOverrides,
  negateYByRegexp,
  severityThresholds,
} from '../lib/palette';
import {
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
  rankedTablePanel,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { prometheusQueryVar } from '../lib/variables';

const EP_FILTER = 'instance=~"$instance", entrypoint=~"$entrypoint"';
const ROUTER_FILTER = 'instance=~"$instance", router=~"$router", service=~"$service"';

function certExpiryThresholds(): dashboard.ThresholdsConfigBuilder {
  return new dashboard.ThresholdsConfigBuilder()
    .mode(dashboard.ThresholdsMode.Absolute)
    .steps([
      { color: PALETTE.error, value: null },
      { color: PALETTE.warn, value: 14 },
      { color: PALETTE.ok, value: 30 },
    ]);
}

export function buildMetricsTraefikDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-traefik',
    title: 'Metrics — Traefik',
    description:
      'Multi-host Traefik ingress metrics covering entrypoint/router rates, status classes, P95 latency, open connections, TLS certificate expiry, and 1-click drilldowns to Logs — Traefik Access.',
    domain: 'traefik',
    usesLoki: false,
    variables: [
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(traefik_config_reloads_total, instance)',
      }),
      prometheusQueryVar({
        name: 'entrypoint',
        label: 'Entrypoint',
        query: 'label_values(traefik_entrypoint_requests_total{instance=~"$instance"}, entrypoint)',
      }),
      prometheusQueryVar({
        name: 'router',
        label: 'Router',
        query: 'label_values(traefik_router_requests_total{instance=~"$instance"}, router)',
      }),
      prometheusQueryVar({
        name: 'service',
        label: 'Service',
        query: 'label_values(traefik_service_requests_total{instance=~"$instance"}, service)',
      }),
    ],
    kpis: [
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Request Rate',
          description: 'Total HTTP requests/sec across matching entrypoints.',
          datasource: PROMETHEUS_DS,
          target: promRangeQuery(
            `sum(rate(traefik_entrypoint_requests_total{${EP_FILTER}}[$__rate_interval]))`,
          ),
          unit: 'reqps',
          decimals: 2,
          graphMode: common.BigValueGraphMode.Area,
          color: PALETTE.ok,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: '5xx Error Rate',
          description: 'Percentage of matching entrypoint requests returning HTTP 5xx.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            `(sum(rate(traefik_entrypoint_requests_total{${EP_FILTER}, code=~"5.."}[5m])) or vector(0)) * 100 / (sum(rate(traefik_entrypoint_requests_total{${EP_FILTER}}[5m])) > 0)`,
          ),
          unit: 'percent',
          decimals: 2,
          thresholds: severityThresholds(0.5, 2),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'P95 Latency',
          description: '95th-percentile request duration across matching entrypoints (5m window).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            `histogram_quantile(0.95, sum by (le) (rate(traefik_entrypoint_request_duration_seconds_bucket{${EP_FILTER}}[5m]))) > 0`,
          ),
          unit: 's',
          decimals: 3,
          noValue: '—',
          thresholds: severityThresholds(0.25, 1.0),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Open Connections',
          description: 'Current open TCP/UDP connections across matching entrypoints.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            `sum(traefik_open_connections{${EP_FILTER}}) or vector(0)`,
          ),
          decimals: 0,
          color: PALETTE.info,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Min TLS Cert Expiry',
          description: 'Fewest days remaining until any Traefik TLS certificate expires.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'min((traefik_tls_certs_not_after{instance=~"$instance"} - time()) / 86400)',
          ),
          unit: 'd',
          decimals: 0,
          noValue: 'N/A',
          thresholds: certExpiryThresholds(),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Config Reloads',
          description: 'Cumulative dynamic configuration reloads across matching Traefik instances.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(traefik_config_reloads_total{instance=~"$instance"}) or vector(0)',
          ),
          decimals: 0,
          color: PALETTE.teal,
        }),
      },
    ],
    sections: [
      {
        title: 'Entrypoint Traffic & Status',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Requests by Status Class',
              description: 'Stacked request rate grouped by HTTP status class (2xx/3xx/4xx/5xx; min 5m interval, thin unfilled line).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              lineWidth: 1,
              fillOpacity: 0,
              stacked: true,
              unit: 'reqps',
              decimals: 2,
              overrides: httpStatusOverrides(),
              targets: [
                promRangeQuery(
                  `sum(rate(traefik_entrypoint_requests_total{${EP_FILTER}, code=~"2.."}[$__interval]))`,
                  '2xx',
                  'A',
                ),
                promRangeQuery(
                  `sum(rate(traefik_entrypoint_requests_total{${EP_FILTER}, code=~"3.."}[$__interval]))`,
                  '3xx',
                  'B',
                ),
                promRangeQuery(
                  `sum(rate(traefik_entrypoint_requests_total{${EP_FILTER}, code=~"4.."}[$__interval]))`,
                  '4xx',
                  'C',
                ),
                promRangeQuery(
                  `sum(rate(traefik_entrypoint_requests_total{${EP_FILTER}, code=~"5.."}[$__interval]))`,
                  '5xx',
                  'D',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Requests by Entrypoint',
              description: 'Request rate broken down by host and Traefik entrypoint (min 5m interval, thin unfilled line).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              lineWidth: 1,
              fillOpacity: 0,
              unit: 'reqps',
              decimals: 2,
              legendSortBy: 'Mean',
              targets: [
                promRangeQuery(
                  `sum by (instance, entrypoint) (rate(traefik_entrypoint_requests_total{${EP_FILTER}}[$__interval]))`,
                  '{{instance}}/{{entrypoint}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Open Connections by Entrypoint',
              description: 'Active open connections per host, entrypoint, and protocol.',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  `sum by (instance, entrypoint, protocol) (traefik_open_connections{${EP_FILTER}})`,
                  '{{instance}}/{{entrypoint}} ({{protocol}})',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Throughput (Request ↑ / Response ↓)',
              description: 'Incoming request bytes/sec (positive) and outgoing response bytes/sec (mirrored negative) per host.',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              min: null,
              overrides: [negateYByRegexp('/^Resp /')],
              targets: [
                promRangeQuery(
                  `sum by (instance) (rate(traefik_entrypoint_requests_bytes_total{${EP_FILTER}}[$__rate_interval]))`,
                  'Req {{instance}}',
                  'A',
                ),
                promRangeQuery(
                  `sum by (instance) (rate(traefik_entrypoint_responses_bytes_total{${EP_FILTER}}[$__rate_interval]))`,
                  'Resp {{instance}}',
                  'B',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Routers & Services',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Top 10 Routers — Request Rate',
              description: 'Request rate for the 10 busiest routers over the selected range (pinned via @ end()).',
              datasource: PROMETHEUS_DS,
              unit: 'reqps',
              decimals: 2,
              legendSortBy: 'Mean',
              targets: [
                promRangeQuery(
                  `sum by (instance, router) (rate(traefik_router_requests_total{${ROUTER_FILTER}}[$__rate_interval])) and on (instance, router) topk(10, sum by (instance, router) (increase(traefik_router_requests_total{${ROUTER_FILTER}}[$__range] @ end())))`,
                  '{{instance}}/{{router}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Top 10 Routers — P95 Latency',
              description: '95th-percentile latency for the 10 slowest active routers over the selected range (pinned via @ end()).',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 3,
              showPoints: common.VisibilityMode.Auto,
              legendSortBy: 'Max',
              targets: [
                promRangeQuery(
                  `(histogram_quantile(0.95, sum by (le, instance, router) (rate(traefik_router_request_duration_seconds_bucket{${ROUTER_FILTER}}[$__rate_interval]))) > 0) and on (instance, router) topk(10, histogram_quantile(0.95, sum by (le, instance, router) (increase(traefik_router_request_duration_seconds_bucket{${ROUTER_FILTER}}[$__range] @ end()))) > 0)`,
                  '{{instance}}/{{router}}',
                ),
              ],
            }),
          },
          {
            w: 24,
            h: 9,
            panel: rankedTablePanel({
              title: 'Routers Overview',
              description: 'Per-router request volume, 4xx/5xx error counts, and P95 latency over the selected range. Click a host or router to filter this dashboard or jump to its access logs.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Requests',
              targets: [
                promInstantQuery(
                  `sum by (instance, router) (increase(traefik_router_requests_total{${ROUTER_FILTER}}[$__range]))`,
                  undefined,
                  'A',
                ),
                promInstantQuery(
                  `sum by (instance, router) (increase(traefik_router_requests_total{${ROUTER_FILTER}, code=~"4.."}[$__range]))`,
                  undefined,
                  'B',
                ),
                promInstantQuery(
                  `sum by (instance, router) (increase(traefik_router_requests_total{${ROUTER_FILTER}, code=~"5.."}[$__range]))`,
                  undefined,
                  'C',
                ),
                promInstantQuery(
                  `histogram_quantile(0.95, sum by (le, instance, router) (increase(traefik_router_request_duration_seconds_bucket{${ROUTER_FILTER}}[$__range]))) > 0`,
                  undefined,
                  'D',
                ),
              ],
              columns: [
                {
                  field: 'instance',
                  header: 'Host',
                  width: 90,
                  dataLinks: [
                    clickToFilterLink({
                      title: 'Filter by host',
                      variable: 'instance',
                      source: 'field',
                      key: 'Host',
                      preserveVars: ['entrypoint', 'router', 'service'],
                    }),
                    drilldownLink({
                      title: 'Inspect host access logs',
                      targetUid: 'logs-traefik',
                      setVars: { instance: { source: 'field', key: 'Host' } },
                    }),
                  ],
                },
                {
                  field: 'router',
                  header: 'Router',
                  dataLinks: [
                    drilldownLink({
                      title: 'Filter by host & router',
                      targetUid: 'metrics-traefik',
                      setVars: {
                        instance: { source: 'field', key: 'Host' },
                        router: { source: 'field', key: 'Router' },
                      },
                      preserveVars: ['entrypoint', 'service'],
                    }),
                    drilldownLink({
                      title: 'Inspect router access logs',
                      targetUid: 'logs-traefik',
                      setVars: {
                        instance: { source: 'field', key: 'Host' },
                        router: { source: 'field', key: 'Router' },
                      },
                    }),
                  ],
                },
                { field: 'Value #A', header: 'Requests', width: 100, decimals: 0, noValue: '0' },
                {
                  field: 'Value #B',
                  header: '4xx',
                  width: 85,
                  decimals: 0,
                  noValue: '0',
                  thresholds: severityThresholds(25, 200),
                },
                {
                  field: 'Value #C',
                  header: '5xx',
                  width: 85,
                  decimals: 0,
                  noValue: '0',
                  thresholds: severityThresholds(1, 15),
                },
                {
                  field: 'Value #D',
                  header: 'P95 Latency',
                  width: 115,
                  unit: 's',
                  decimals: 3,
                  noValue: '—',
                  thresholds: severityThresholds(0.25, 1.0),
                },
              ],
            }),
          },
        ],
      },
      {
        title: 'TLS Certificates & Runtime',
        collapsed: true,
        panels: [
          {
            w: 14,
            h: 7,
            panel: rankedTablePanel({
              title: 'TLS Certificates Expiry',
              description: 'Days remaining before each loaded TLS certificate expires (sorted soonest first).',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Days Left',
              sortDesc: false,
              excludeFields: ['job', 'serial'],
              target: promInstantQuery(
                'min by (instance, cn, sans) ((traefik_tls_certs_not_after{instance=~"$instance"} - time()) / 86400)',
              ),
              columns: [
                { field: 'instance', header: 'Host', width: 85 },
                { field: 'cn', header: 'Common Name', width: 180 },
                { field: 'sans', header: 'SANs' },
                {
                  field: 'Value',
                  header: 'Days Left',
                  width: 95,
                  unit: 'd',
                  decimals: 0,
                  thresholds: certExpiryThresholds(),
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
              ],
            }),
          },
          {
            w: 10,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Traefik CPU & Memory',
              description: 'Traefik process CPU % (left axis) and resident memory (right axis).',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              decimals: 1,
              legendPlacement: common.LegendPlacement.Bottom,
              overrides: [
                {
                  matcher: { id: 'byRegexp', options: '/^RSS /' },
                  properties: [
                    { id: 'custom.axisPlacement', value: common.AxisPlacement.Right },
                    { id: 'unit', value: 'bytes' },
                  ],
                },
              ],
              targets: [
                promRangeQuery(
                  'sum by (instance) (rate(process_cpu_seconds_total{job="traefik", instance=~"$instance"}[$__rate_interval])) * 100',
                  'CPU {{instance}}',
                  'A',
                ),
                promRangeQuery(
                  'sum by (instance) (process_resident_memory_bytes{job="traefik", instance=~"$instance"})',
                  'RSS {{instance}}',
                  'B',
                ),
              ],
            }),
          },
        ],
      },
    ],
  });
}
