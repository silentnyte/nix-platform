import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildLogDashboard } from '../lib/contract';
import { clickToFilterLink } from '../lib/links';
import { PALETTE, httpStatusOverrides, severityThresholds } from '../lib/palette';
import {
  kpiStatPanel,
  lokiInstantQuery,
  lokiRangeQuery,
  rankedTablePanel,
  stackedBarTimeSeriesPanel,
} from '../lib/panels';
import { customSelectVar, filterTextBoxVar, lokiQueryVar, prometheusQueryVar, searchTextBoxVar } from '../lib/variables';

const BASE_SELECTOR =
  '{job="traefik-access", instance=~"$instance", traffic_scope=~"$traffic_scope", entrypoint=~"$entrypoint", status_class=~"$status_class"}';
const META_FILTER =
  '| service =~ "$service" | router =~ "$router" | router !~ "$router_exclude" | client_ip =~ "$client_ip" |~ "(?i)$search"';
const FILTERED = `${BASE_SELECTOR} ${META_FILTER}`;
const FILTERED_4XX_5XX = `${BASE_SELECTOR} | status_class=~"4xx|5xx" ${META_FILTER}`;
const FILTERED_5XX = `${BASE_SELECTOR} | status_class="5xx" ${META_FILTER}`;
const FILTERED_EXT = `${BASE_SELECTOR} | traffic_scope="external" ${META_FILTER}`;

const ALL_VARS = [
  'instance',
  'traffic_scope',
  'entrypoint',
  'status_class',
  'service',
  'router',
  'router_exclude',
  'client_ip',
  'search',
] as const;

export function buildLogsTraefikDashboard(): dashboard.Dashboard {
  return buildLogDashboard({
    uid: 'logs-traefik',
    title: 'Logs — Traefik Access',
    description:
      'Ingest-parsed Traefik HTTP access logs with structured metadata drilldowns and Prometheus-backed service/router selectors.',
    domain: 'traefik',
    usesPrometheus: true,
    variables: [
      lokiQueryVar({
        name: 'instance',
        label: 'Host',
        lokiLabel: 'instance',
        stream: '{job="traefik-access"}',
      }),
      lokiQueryVar({
        name: 'traffic_scope',
        label: 'Scope',
        lokiLabel: 'traffic_scope',
        stream: '{job="traefik-access", instance=~"$instance"}',
      }),
      lokiQueryVar({
        name: 'entrypoint',
        label: 'Entrypoint',
        lokiLabel: 'entrypoint',
        stream: '{job="traefik-access", instance=~"$instance"}',
      }),
      lokiQueryVar({
        name: 'status_class',
        label: 'Status',
        lokiLabel: 'status_class',
        stream: '{job="traefik-access", instance=~"$instance"}',
      }),
      prometheusQueryVar({
        name: 'service',
        label: 'Service',
        query: 'label_values(traefik_service_requests_total{instance=~"$instance"}, service)',
      }),
      prometheusQueryVar({
        name: 'router',
        label: 'Router',
        query: 'label_values(traefik_router_requests_total{instance=~"$instance"}, router)',
      }),
      customSelectVar({
        name: 'router_exclude',
        label: 'Noise Filter',
        options: [
          { text: 'All traffic', value: '__NONE__' },
          { text: 'Hide Prometheus & Loki', value: '.*(prometheus|loki).*' },
          { text: 'Hide Telemetry & Health', value: '.*(prometheus|loki|gatus|alloy|ping|metrics).*' },
        ],
      }),
      filterTextBoxVar('client_ip', 'Client IP', '.*'),
      searchTextBoxVar(),
    ],
    kpis: [
      kpiStatPanel({
        title: 'Total Requests',
        description: 'Total matching HTTP requests over the selected time range (single-scan bucketed sum with sparkline).',
        target: lokiRangeQuery(`sum(count_over_time(${FILTERED}[$__auto])) or vector(0)`),
        calc: 'sum',
        graphMode: common.BigValueGraphMode.Area,
        maxDataPoints: 24,
        min: 0,
        color: PALETTE.ok,
      }),
      kpiStatPanel({
        title: '5xx Server Errors',
        description: 'Total requests returning HTTP 500–599 over the selected time range (single-scan bucketed sum with sparkline).',
        target: lokiRangeQuery(`sum(count_over_time(${FILTERED_5XX}[$__auto])) or vector(0)`),
        calc: 'sum',
        graphMode: common.BigValueGraphMode.Area,
        maxDataPoints: 24,
        min: 0,
        thresholds: severityThresholds(1, 15),
      }),
      kpiStatPanel({
        title: 'P95 Latency',
        description: 'Global 95th-percentile request duration across all matching requests over the selected range.',
        target: lokiInstantQuery(
          `quantile_over_time(0.95, ${FILTERED} | unwrap duration_ms | __error__="" [$__range]) by ()`,
        ),
        unit: 'ms',
        decimals: 1,
        min: 0,
        thresholds: severityThresholds(250, 1000),
      }),
      kpiStatPanel({
        title: 'External Traffic Share',
        description: 'Exact percentage of matching requests originating outside RFC1918/Tailscale/ULA ranges.',
        target: lokiInstantQuery(
          `(sum(count_over_time(${FILTERED_EXT}[$__range])) or vector(0)) * 100 / sum(count_over_time(${FILTERED}[$__range]))`,
        ),
        unit: 'percent',
        decimals: 1,
        color: PALETTE.info,
      }),
    ],
    primaryChart: stackedBarTimeSeriesPanel({
      title: 'Requests by Status Class',
      description: 'Stacked request volume grouped by HTTP status class (2xx/3xx/4xx/5xx).',
      targets: [
        lokiRangeQuery(`sum by (status_class) (count_over_time(${FILTERED}[$__auto]))`, '{{status_class}}'),
      ],
      overrides: httpStatusOverrides(),
      axisLabel: 'requests',
    }),
    secondaryChart: stackedBarTimeSeriesPanel({
      title: 'Top 8 Service Requests',
      description:
        "Shows services while they rank in the top 8 over the preceding range-length window. Gaps don't necessarily mean no logs.",
      targets: [
        // Intentional [$__range] inside a range query: trailing-window top-N.
        // Benchmarked up to 7d (median ~0.42s); revisit if ranges or volume grow.
        lokiRangeQuery(
          `sum by (service) (count_over_time(${FILTERED} | service != "" [$__auto])) and on (service) topk(8, sum by (service) (count_over_time(${FILTERED} | service != "" [$__range])))`,
          '{{service}}',
        ),
      ],
      legendCalcs: ['sum'],
      axisLabel: 'requests',
      decimals: 0,
    }),
    breakdowns: [
      rankedTablePanel({
        title: 'Top 15 Routers',
        description: 'Busiest Traefik routers with 95th-percentile (P95) response latency. Click a router to isolate it.',
        targets: [
          lokiInstantQuery(
            `topk(15, sum by (router) (count_over_time(${FILTERED} | router != "" [$__range])))`,
            undefined,
            'A',
          ),
          lokiInstantQuery(
            `quantile_over_time(0.95, ${FILTERED} | router != "" | unwrap duration_ms | __error__="" [$__range]) by (router) and on (router) topk(15, sum by (router) (count_over_time(${FILTERED} | router != "" [$__range])))`,
            undefined,
            'B',
          ),
        ],
        sortByHeader: 'Count',
        columns: [
          {
            field: 'router',
            header: 'Router',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by router',
                variable: 'router',
                source: 'field',
                key: 'Router',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value #A', header: 'Count', width: 80, noValue: '0' },
          { field: 'Value #B', header: 'P95 ms', width: 85, unit: 'ms', decimals: 1 },
        ],
      }),
      rankedTablePanel({
        title: 'Top 15 Error Services',
        description: 'Services returning HTTP 4xx/5xx responses. Click a service to isolate it.',
        target: lokiInstantQuery(
          `topk(15, sum by (service, status_code) (count_over_time(${FILTERED_4XX_5XX} | service != "" [$__range])))`,
        ),
        columns: [
          {
            field: 'service',
            header: 'Service',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by service',
                variable: 'service',
                source: 'field',
                key: 'Service',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'status_code', header: 'Status', width: 85 },
          { field: 'Value', header: 'Count', width: 85 },
        ],
      }),
      rankedTablePanel({
        title: 'Top 15 Client IPs',
        description: 'Busiest clients across internal and external traffic. Click an IP or scope to isolate.',
        target: lokiInstantQuery(
          `topk(15, sum by (client_ip, traffic_scope) (count_over_time(${FILTERED} | client_ip != "" [$__range])))`,
        ),
        columns: [
          {
            field: 'client_ip',
            header: 'Client IP',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by client IP',
                variable: 'client_ip',
                source: 'field',
                key: 'Client IP',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          {
            field: 'traffic_scope',
            header: 'Scope',
            width: 90,
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by scope',
                variable: 'traffic_scope',
                source: 'field',
                key: 'Scope',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value', header: 'Count', width: 85 },
        ],
      }),
    ],
    logQuery: `${FILTERED} | line_format "{{.status_code}} [{{.traffic_scope}}] {{.client_ip}} {{.http_method}} {{.http_host}}{{.url_path}} ({{.router}}, {{.duration_ms}}ms)"`,
    prettifyLogMessage: false,
  });
}
