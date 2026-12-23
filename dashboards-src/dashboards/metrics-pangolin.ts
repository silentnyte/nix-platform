import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { PALETTE } from '../lib/palette';
import {
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
  rankedTablePanel,
  stateTimelinePanel,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { prometheusQueryVar } from '../lib/variables';

const WS_STATE_MAPPINGS: dashboard.ValueMapping[] = [
  {
    type: dashboard.MappingType.ValueToText,
    options: {
      '0': { text: 'DOWN', color: PALETTE.error },
      '1': { text: 'UP', color: PALETTE.ok },
    },
  },
];

export function buildMetricsPangolinDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-pangolin',
    title: 'Metrics — Pangolin Newt',
    description:
      'Pangolin Newt tunnel agent metrics: WebSocket state, active proxy connections, buffer/async backlog, P90/P99 latency, and build info.',
    domain: 'pangolin',
    usesLoki: false,
    variables: [
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(newt_build_info, instance)',
      }),
    ],
    kpis: [
      {
        w: 6,
        panel: kpiStatPanel({
          title: 'WebSocket State',
          description: 'Current Pangolin control-plane WebSocket connection state (1 = UP, 0 = DOWN).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('min(newt_websocket_connected{instance=~"$instance"})'),
          decimals: 0,
          noValue: 'N/A',
          mappings: WS_STATE_MAPPINGS,
          thresholds: new dashboard.ThresholdsConfigBuilder()
            .mode(dashboard.ThresholdsMode.Absolute)
            .steps([
              { color: PALETTE.error, value: null },
              { color: PALETTE.ok, value: 1 },
            ]),
        }),
      },
      {
        w: 6,
        panel: kpiStatPanel({
          title: 'Connection Attempts Rate',
          description: 'Rate of Newt connection attempts per second.',
          datasource: PROMETHEUS_DS,
          target: promRangeQuery(
            'sum(rate(newt_connection_attempts_total{instance=~"$instance"}[$__rate_interval]))',
          ),
          unit: 'reqps',
          decimals: 2,
          graphMode: common.BigValueGraphMode.Area,
          color: PALETTE.ok,
        }),
      },
      {
        w: 6,
        panel: kpiStatPanel({
          title: 'Site Registrations Rate',
          description: 'Rate of Pangolin site registrations per second.',
          datasource: PROMETHEUS_DS,
          target: promRangeQuery(
            'sum(rate(newt_site_registrations_total{instance=~"$instance"}[$__rate_interval]))',
          ),
          unit: 'reqps',
          decimals: 2,
          graphMode: common.BigValueGraphMode.Area,
          color: PALETTE.info,
        }),
      },
      {
        w: 6,
        panel: kpiStatPanel({
          title: 'WebSocket Message Rate',
          description: 'Rate of WebSocket control-plane messages per second.',
          datasource: PROMETHEUS_DS,
          target: promRangeQuery(
            'sum(rate(newt_websocket_messages_total{instance=~"$instance"}[$__rate_interval]))',
          ),
          unit: 'reqps',
          decimals: 2,
          graphMode: common.BigValueGraphMode.Area,
          color: PALETTE.teal,
        }),
      },
    ],
    sections: [
      {
        title: 'Proxy & Connection Trends',
        panels: [
          {
            w: 24,
            h: 5,
            panel: stateTimelinePanel({
              title: 'WebSocket Connection State Timeline',
              description: 'Per-host WebSocket connectivity state over time.',
              datasource: PROMETHEUS_DS,
              mappings: WS_STATE_MAPPINGS,
              noValue: 'No Newt instances reporting',
              targets: [
                promRangeQuery('newt_websocket_connected{instance=~"$instance"}', '{{instance}}'),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Proxy Active Connections',
              description: 'Active proxied connections per tunnel and protocol.',
              datasource: PROMETHEUS_DS,
              unit: 'short',
              decimals: 0,
              targets: [
                promRangeQuery(
                  'newt_proxy_active_connections{instance=~"$instance"}',
                  '{{instance}}/{{tunnel}} ({{protocol}})',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Proxy Buffer & Async Backlog',
              description: 'Queued async backlog and active proxy buffer bytes per tunnel.',
              datasource: PROMETHEUS_DS,
              unit: 'bytes',
              decimals: 1,
              targets: [
                promRangeQuery(
                  'newt_proxy_async_backlog_bytes{instance=~"$instance"}',
                  'Async Backlog {{tunnel}}/{{protocol}}',
                  'A',
                ),
                promRangeQuery(
                  'newt_proxy_buffer_bytes{instance=~"$instance"}',
                  'Buffer {{tunnel}}/{{protocol}}',
                  'B',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Latency & Build Info',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Tunnel Latency (P90 & P99)',
              description: '90th and 99th percentile tunnel latency from native histogram buckets.',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 3,
              showPoints: common.VisibilityMode.Auto,
              targets: [
                promRangeQuery(
                  'histogram_quantile(0.90, sum by (le, tunnel) (rate(newt_tunnel_latency_seconds_bucket{instance=~"$instance"}[$__rate_interval]))) > 0',
                  'P90 {{tunnel}}',
                  'A',
                ),
                promRangeQuery(
                  'histogram_quantile(0.99, sum by (le, tunnel) (rate(newt_tunnel_latency_seconds_bucket{instance=~"$instance"}[$__rate_interval]))) > 0',
                  'P99 {{tunnel}}',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'WebSocket Connect Latency (P90 & P99)',
              description: '90th and 99th percentile WebSocket handshake latency per host.',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 3,
              showPoints: common.VisibilityMode.Auto,
              targets: [
                promRangeQuery(
                  'histogram_quantile(0.90, sum by (le, instance) (rate(newt_websocket_connect_latency_seconds_bucket{instance=~"$instance"}[$__rate_interval]))) > 0',
                  'P90 {{instance}}',
                  'A',
                ),
                promRangeQuery(
                  'histogram_quantile(0.99, sum by (le, instance) (rate(newt_websocket_connect_latency_seconds_bucket{instance=~"$instance"}[$__rate_interval]))) > 0',
                  'P99 {{instance}}',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 24,
            h: 5,
            panel: rankedTablePanel({
              title: 'Newt Build Details',
              description: 'Version metadata reported by active Newt instances.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Host',
              sortDesc: false,
              excludeFields: ['job', 'Value', 'Value #A'],
              noValue: 'No Newt instances reporting',
              target: promInstantQuery('newt_build_info{instance=~"$instance"}'),
              columns: [
                { field: 'instance', header: 'Host', width: 120 },
                { field: 'version', header: 'Version' },
              ],
            }),
          },
        ],
      },
    ],
  });
}
