import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { PALETTE, fixedColorByName, severityThresholds } from '../lib/palette';
import {
  bucketDelta,
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
  rareEventDelta,
  stackedBarTimeSeriesPanel,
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
            panel: stackedBarTimeSeriesPanel({
              title: 'Messages Published & Failures',
              description: 'Whole-number message counts per bucket (min 5m interval). Uses counter delta via offset $__interval (omits a new series\' first bucket and undercounts across resets).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              unit: 'short',
              axisLabel: 'msgs / bucket',
              decimals: 0,
              overrides: [
                fixedColorByName('Published', PALETTE.ok),
                fixedColorByName('Failed', PALETTE.error),
              ],
              targets: [
                promRangeQuery(`sum(${bucketDelta('ntfy_messages_published_success')})`, 'Published', 'A'),
                promRangeQuery(`sum(${bucketDelta('ntfy_messages_published_failure')}) > 0`, 'Failed', 'B'),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'HTTP Requests by Status Code',
              description: 'HTTP request rate grouped by status code and method (min 5m interval with thin unfilled line to smooth low-rate variance without skipping data at long ranges).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              lineWidth: 1,
              fillOpacity: 0,
              unit: 'reqps',
              decimals: 3,
              targets: [
                promRangeQuery(
                  'sum by (http_code, http_method) (rate(ntfy_http_requests_total{instance=~"$instance"}[$__interval]))',
                  '{{http_method}} {{http_code}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: stackedBarTimeSeriesPanel({
              title: 'HTTP Errors by ntfy Code',
              description: 'Non-200 HTTP error counts per bucket (min 5m interval). Uses 1d lookback with 0-baseline fallback so rare first-bucket bursts (401/429/500) are captured; cross-check exact totals in logs.',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              unit: 'short',
              axisLabel: 'errors / bucket',
              decimals: 0,
              noValue: 'No events in results',
              targets: [
                promRangeQuery(
                  `sum by (http_code, ntfy_code) (${rareEventDelta('ntfy_http_requests_total', 'instance=~"$instance", http_code!="200"')}) > 0`,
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
            panel: stackedBarTimeSeriesPanel({
              title: 'Delivery Channels (Email / UnifiedPush / Push)',
              description: 'Whole-number event counts per bucket across email, UnifiedPush, Firebase, and Matrix integrations (min 5m interval).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              unit: 'short',
              axisLabel: 'events / bucket',
              decimals: 0,
              noValue: 'No events in results',
              targets: [
                promRangeQuery(`sum(${bucketDelta('ntfy_emails_sent_success')}) > 0`, 'Email Sent', 'A'),
                promRangeQuery(`sum(${bucketDelta('ntfy_emails_received_success')}) > 0`, 'Email Received', 'B'),
                promRangeQuery(`sum(${bucketDelta('ntfy_unifiedpush_published_success')}) > 0`, 'UnifiedPush', 'C'),
                promRangeQuery(`sum(${bucketDelta('ntfy_firebase_published_success')}) > 0`, 'Firebase', 'D'),
                promRangeQuery(`sum(${bucketDelta('ntfy_matrix_published_success')}) > 0`, 'Matrix', 'E'),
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
