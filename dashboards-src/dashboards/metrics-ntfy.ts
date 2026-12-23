import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { PALETTE, fixedColorByName, severityThresholds } from '../lib/palette';
import {
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { prometheusQueryVar } from '../lib/variables';

export function buildMetricsNtfyDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-ntfy',
    title: 'Metrics — ntfy',
    description:
      'ntfy notification server metrics: published messages, HTTP API status/errors, subscribers/topics/cache, delivery channels, and Go runtime internals.',
    domain: 'ntfy',
    usesLoki: false,
    variables: [
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(ntfy_messages_published_success, instance)',
      }),
    ],
    kpis: [
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Published (Range)',
          description: 'Messages successfully published over the selected time range.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(ntfy_messages_published_success{instance=~"$instance"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          color: PALETTE.ok,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Publish Failures (Range)',
          description: 'Failed message publish attempts over the selected time range.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(ntfy_messages_published_failure{instance=~"$instance"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 5),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Cached Messages',
          description: 'Messages currently stored in the ntfy SQLite cache.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('sum(ntfy_messages_cached_total{instance=~"$instance"}) or vector(0)'),
          decimals: 0,
          color: PALETTE.info,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Subscribers',
          description: 'Active client subscriptions connected to ntfy topics.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('sum(ntfy_subscribers_total{instance=~"$instance"}) or vector(0)'),
          decimals: 0,
          color: PALETTE.teal,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Topics',
          description: 'Active topics tracked by ntfy.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('sum(ntfy_topics_total{instance=~"$instance"}) or vector(0)'),
          decimals: 0,
          color: PALETTE.ok,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Attachments Cache',
          description: 'Total disk size of cached message attachments.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('sum(ntfy_attachments_total_size{instance=~"$instance"}) or vector(0)'),
          unit: 'bytes',
          decimals: 1,
          color: PALETTE.info,
        }),
      },
    ],
    sections: [
      {
        title: 'Messages & HTTP API',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Messages Published & Failures',
              description: 'Successful and failed message publish rates (messages/min).',
              datasource: PROMETHEUS_DS,
              unit: 'short',
              axisLabel: 'msgs/min',
              decimals: 2,
              showPoints: common.VisibilityMode.Auto,
              overrides: [
                fixedColorByName('Published', PALETTE.ok),
                fixedColorByName('Failed', PALETTE.error),
              ],
              targets: [
                promRangeQuery(
                  'sum(rate(ntfy_messages_published_success{instance=~"$instance"}[$__rate_interval]) * 60)',
                  'Published',
                  'A',
                ),
                promRangeQuery(
                  'sum(rate(ntfy_messages_published_failure{instance=~"$instance"}[$__rate_interval]) * 60)',
                  'Failed',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'HTTP Requests by Status Code',
              description: 'HTTP request rate grouped by status code and method.',
              datasource: PROMETHEUS_DS,
              unit: 'reqps',
              decimals: 3,
              targets: [
                promRangeQuery(
                  'sum by (http_code, http_method) (rate(ntfy_http_requests_total{instance=~"$instance"}[$__rate_interval]))',
                  '{{http_method}} {{http_code}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'HTTP Errors by ntfy Code',
              description: 'Non-200 HTTP request rate grouped by HTTP status and ntfy error code.',
              datasource: PROMETHEUS_DS,
              unit: 'reqps',
              decimals: 3,
              softMax: 1,
              noValue: '0 (Clean)',
              targets: [
                promRangeQuery(
                  'sum by (http_code, ntfy_code) (rate(ntfy_http_requests_total{instance=~"$instance", http_code!="200"}[$__rate_interval]))',
                  'HTTP {{http_code}} (ntfy {{ntfy_code}})',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Message Publish Duration',
              description: 'Duration reported for message publish operations (ms).',
              datasource: PROMETHEUS_DS,
              unit: 'ms',
              decimals: 1,
              showPoints: common.VisibilityMode.Auto,
              targets: [
                promRangeQuery(
                  'ntfy_message_publish_duration_ms{instance=~"$instance"}',
                  '{{instance}}',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Audience & Delivery Channels',
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Subscribers, Topics, Visitors & Cached',
              description: 'Active audience and message cache counts over time.',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              overrides: [
                fixedColorByName('Subscribers', PALETTE.teal),
                fixedColorByName('Topics', PALETTE.ok),
                fixedColorByName('Visitors', PALETTE.info),
                fixedColorByName('Cached', PALETTE.warn),
              ],
              targets: [
                promRangeQuery('sum(ntfy_subscribers_total{instance=~"$instance"})', 'Subscribers', 'A'),
                promRangeQuery('sum(ntfy_topics_total{instance=~"$instance"})', 'Topics', 'B'),
                promRangeQuery('sum(ntfy_visitors_total{instance=~"$instance"})', 'Visitors', 'C'),
                promRangeQuery('sum(ntfy_messages_cached_total{instance=~"$instance"})', 'Cached', 'D'),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Delivery Channels (Email / UnifiedPush / Push)',
              description: 'Outgoing/incoming channel rates across email, UnifiedPush, Firebase, and Matrix integrations.',
              datasource: PROMETHEUS_DS,
              unit: 'ops',
              decimals: 3,
              targets: [
                promRangeQuery(
                  'sum(rate(ntfy_emails_sent_success{instance=~"$instance"}[$__rate_interval]))',
                  'Email Sent',
                  'A',
                ),
                promRangeQuery(
                  'sum(rate(ntfy_emails_received_success{instance=~"$instance"}[$__rate_interval]))',
                  'Email Received',
                  'B',
                ),
                promRangeQuery(
                  'sum(rate(ntfy_unifiedpush_published_success{instance=~"$instance"}[$__rate_interval]))',
                  'UnifiedPush',
                  'C',
                ),
                promRangeQuery(
                  'sum(rate(ntfy_firebase_published_success{instance=~"$instance"}[$__rate_interval]))',
                  'Firebase',
                  'D',
                ),
                promRangeQuery(
                  'sum(rate(ntfy_matrix_published_success{instance=~"$instance"}[$__rate_interval]))',
                  'Matrix',
                  'E',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Runtime Internals',
        collapsed: true,
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Go Routines & Open File Descriptors',
              description: 'Active goroutines and open file descriptors for the ntfy process.',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              targets: [
                promRangeQuery('sum by (instance) (go_goroutines{job="ntfy", instance=~"$instance"})', 'Goroutines {{instance}}', 'A'),
                promRangeQuery('sum by (instance) (process_open_fds{job="ntfy", instance=~"$instance"})', 'Open FDs {{instance}}', 'B'),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'ntfy CPU & Memory',
              description: 'ntfy process CPU % (left axis) and resident memory (right axis).',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              decimals: 1,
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
                  'sum by (instance) (rate(process_cpu_seconds_total{job="ntfy", instance=~"$instance"}[$__rate_interval])) * 100',
                  'CPU {{instance}}',
                  'A',
                ),
                promRangeQuery(
                  'sum by (instance) (process_resident_memory_bytes{job="ntfy", instance=~"$instance"})',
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
