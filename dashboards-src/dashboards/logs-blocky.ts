import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildLogDashboard } from '../lib/contract';
import { clickToFilterLink } from '../lib/links';
import { PALETTE, dnsResponseCodeOverrides, dnsResponseTypeOverrides, severityThresholds } from '../lib/palette';
import {
  kpiStatPanel,
  lokiInstantQuery,
  lokiRangeQuery,
  rankedTablePanel,
  stackedBarTimeSeriesPanel,
} from '../lib/panels';
import { lokiQueryVar, prometheusQueryVar, searchTextBoxVar } from '../lib/variables';

const BASE_SELECTOR =
  '{job="blocky-queries", instance=~"$instance", response_type=~"$response_type", response_code=~"$response_code"}';
const META_FILTER = '| client =~ "$client" | query_type =~ "$query_type" | block_group =~ "$block_group" | question =~ "(?i).*(?:$search).*"';
const FILTERED = `${BASE_SELECTOR} ${META_FILTER}`;
const FILTERED_RESOLVED = `${BASE_SELECTOR} | response_type="RESOLVED" ${META_FILTER}`;
const FILTERED_BLOCKED = `${BASE_SELECTOR} | response_type="BLOCKED" ${META_FILTER}`;
const FILTERED_CACHED = `${BASE_SELECTOR} | response_type="CACHED" ${META_FILTER}`;
const FILTERED_ERR_DOMAINS = `${BASE_SELECTOR} | response_type!="BLOCKED" | response_code=~"SERVFAIL|REFUSED|NXDOMAIN" ${META_FILTER}`;

const ALL_VARS = [
  'instance',
  'response_type',
  'response_code',
  'client',
  'query_type',
  'block_group',
  'search',
] as const;

export function buildLogsBlockyDashboard(): dashboard.Dashboard {
  return buildLogDashboard({
    uid: 'logs-blocky',
    title: 'Logs — Blocky DNS',
    description:
      'Ingest-parsed Blocky DNS query logs with denylist group breakdowns and Prometheus-backed client/query_type/block_group selectors.',
    domain: 'blocky',
    usesPrometheus: true,
    variables: [
      lokiQueryVar({
        name: 'instance',
        label: 'Host',
        lokiLabel: 'instance',
        stream: '{job="blocky-queries"}',
      }),
      lokiQueryVar({
        name: 'response_type',
        label: 'Response Type',
        lokiLabel: 'response_type',
        stream: '{job="blocky-queries", instance=~"$instance"}',
      }),
      lokiQueryVar({
        name: 'response_code',
        label: 'RCODE',
        lokiLabel: 'response_code',
        stream: '{job="blocky-queries", instance=~"$instance"}',
      }),
      prometheusQueryVar({
        name: 'client',
        label: 'Client',
        query: 'label_values(blocky_query_total{instance=~"$instance"}, client)',
      }),
      prometheusQueryVar({
        name: 'query_type',
        label: 'Query Type',
        query: 'label_values(blocky_query_total{instance=~"$instance"}, type)',
      }),
      prometheusQueryVar({
        name: 'block_group',
        label: 'Block Group',
        query: 'label_values(blocky_denylist_cache_entries{instance=~"$instance"}, group)',
      }),
      searchTextBoxVar('Domain / Regex'),
    ],
    kpis: [
      kpiStatPanel({
        title: 'Total DNS Queries',
        description: 'Total matching DNS queries over the selected time range (single-scan bucketed sum with sparkline).',
        target: lokiRangeQuery(`sum(count_over_time(${FILTERED}[$__auto])) or vector(0)`),
        calc: 'sum',
        graphMode: common.BigValueGraphMode.Area,
        maxDataPoints: 24,
        min: 0,
        color: PALETTE.ok,
      }),
      kpiStatPanel({
        title: 'Blocked Share',
        description: 'Exact percentage of matching queries blocked by Blocky denylists over the selected range.',
        target: lokiInstantQuery(
          `(sum(count_over_time(${FILTERED_BLOCKED}[$__range])) or vector(0)) * 100 / sum(count_over_time(${FILTERED}[$__range]))`,
        ),
        unit: 'percent',
        decimals: 1,
        color: PALETTE.warn,
      }),
      kpiStatPanel({
        title: 'Cache Hit Share',
        description: 'Exact percentage of matching queries served directly from cache over the selected range.',
        target: lokiInstantQuery(
          `(sum(count_over_time(${FILTERED_CACHED}[$__range])) or vector(0)) * 100 / sum(count_over_time(${FILTERED}[$__range]))`,
        ),
        unit: 'percent',
        decimals: 1,
        color: PALETTE.info,
      }),
      kpiStatPanel({
        title: 'Upstream P95 Latency',
        description: '95th-percentile response time for upstream-resolved (RESOLVED) queries, excluding local cache and blocklist hits.',
        target: lokiInstantQuery(
          `quantile_over_time(0.95, ${FILTERED_RESOLVED} | unwrap duration_ms | __error__="" [$__range]) by ()`,
        ),
        unit: 'ms',
        decimals: 1,
        min: 0,
        thresholds: severityThresholds(50, 150),
      }),
    ],
    primaryChart: stackedBarTimeSeriesPanel({
      title: 'Queries by Response Type',
      description: 'Stacked DNS query volume over time grouped by Blocky response type.',
      targets: [
        lokiRangeQuery(`sum by (response_type) (count_over_time(${FILTERED}[$__auto]))`, '{{response_type}}'),
      ],
      overrides: dnsResponseTypeOverrides(),
      axisLabel: 'queries',
    }),
    secondaryChart: stackedBarTimeSeriesPanel({
      title: 'Non-NOERROR Response Codes Over Time',
      description: 'Genuine NXDOMAIN, SERVFAIL, and REFUSED responses over time (excludes intentional ad-blocks).',
      targets: [
        lokiRangeQuery(
          `sum by (response_code) (count_over_time(${FILTERED_ERR_DOMAINS} [$__auto]))`,
          '{{response_code}}',
        ),
      ],
      overrides: dnsResponseCodeOverrides(),
      axisLabel: 'queries',
      decimals: 0,
    }),
    breakdowns: [
      rankedTablePanel({
        title: 'Top 15 Blocked Domains',
        description: 'Most frequently blocked domains and their matched denylist group. Click a domain or group to filter.',
        target: lokiInstantQuery(
          `topk(15, sum by (question, block_group) (count_over_time(${FILTERED_BLOCKED} | question != "" [$__range])))`,
        ),
        columns: [
          {
            field: 'question',
            header: 'Domain',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by domain',
                variable: 'search',
                source: 'field',
                key: 'Domain',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          {
            field: 'block_group',
            header: 'Group',
            width: 115,
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by block group',
                variable: 'block_group',
                source: 'field',
                key: 'Group',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value', header: 'Count', width: 85 },
        ],
      }),
      rankedTablePanel({
        title: 'Top 15 Noisy Clients',
        description: 'Busiest DNS clients over the selected range. Click a client to isolate it.',
        target: lokiInstantQuery(
          `topk(15, sum by (client) (count_over_time(${FILTERED} | client != "" [$__range])))`,
        ),
        columns: [
          {
            field: 'client',
            header: 'Client',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by client',
                variable: 'client',
                source: 'field',
                key: 'Client',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value', header: 'Count', width: 90 },
        ],
      }),
      rankedTablePanel({
        title: 'Top Error Domains (Non-Blocked)',
        description: 'Genuine SERVFAIL, REFUSED, and NXDOMAIN responses (excludes intentional ad-blocks where blockType=nxDomain). Click to filter.',
        target: lokiInstantQuery(
          `topk(15, sum by (question, response_code) (count_over_time(${FILTERED_ERR_DOMAINS} | question != "" [$__range])))`,
        ),
        columns: [
          {
            field: 'question',
            header: 'Domain',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by domain',
                variable: 'search',
                source: 'field',
                key: 'Domain',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          {
            field: 'response_code',
            header: 'RCODE',
            width: 95,
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by RCODE',
                variable: 'response_code',
                source: 'field',
                key: 'RCODE',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value', header: 'Count', width: 80 },
        ],
      }),
    ],
    logQuery: `${FILTERED} | line_format "{{.response_type}} {{.response_code}} | {{.client}} ({{.client_ip}}) | {{.query_type}} {{.question}} [{{.reason}}, {{.duration_ms}}ms]"`,
    prettifyLogMessage: false,
  });
}
