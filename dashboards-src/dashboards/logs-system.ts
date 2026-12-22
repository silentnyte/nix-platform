import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildLogDashboard } from '../lib/contract';
import { clickToFilterLink } from '../lib/links';
import { PALETTE, severityThresholds } from '../lib/palette';
import {
  kpiStatPanel,
  lokiInstantQuery,
  lokiRangeQuery,
  rankedTablePanel,
  stackedBarTimeSeriesPanel,
} from '../lib/panels';
import { lokiQueryVar, searchTextBoxVar } from '../lib/variables';

const BASE_SELECTOR =
  '{instance=~"$instance", log_source=~"$log_source", service_name=~"$service_name", level=~"$level", job!~"traefik-access|blocky-queries"}';
const FILTERED = `${BASE_SELECTOR} |~ "(?i)$search"`;
const FILTERED_ERR = `${BASE_SELECTOR} | level=~"emerg|alert|crit|error|err" |~ "(?i)$search"`;
const FILTERED_WARN = `${BASE_SELECTOR} | level=~"warn|warning" |~ "(?i)$search"`;
const FILTERED_ERR_WARN = `${BASE_SELECTOR} | level=~"emerg|alert|crit|error|err|warn|warning" |~ "(?i)$search"`;

const ALL_VARS = ['instance', 'log_source', 'service_name', 'level', 'search'] as const;

export function buildLogsSystemDashboard(): dashboard.Dashboard {
  return buildLogDashboard({
    uid: 'logs-system',
    title: 'Logs — System & Containers',
    description:
      'Unified systemd journal and container log dashboard (excludes high-volume Traefik access and Blocky DNS query files).',
    domain: 'system',
    variables: [
      lokiQueryVar({
        name: 'instance',
        label: 'Host',
        lokiLabel: 'instance',
        stream: '{instance=~".+", job!~"traefik-access|blocky-queries"}',
      }),
      lokiQueryVar({
        name: 'log_source',
        label: 'Source',
        lokiLabel: 'log_source',
        stream: '{instance=~"$instance", job!~"traefik-access|blocky-queries"}',
      }),
      lokiQueryVar({
        name: 'service_name',
        label: 'Service',
        lokiLabel: 'service_name',
        stream: '{instance=~"$instance", log_source=~"$log_source", job!~"traefik-access|blocky-queries"}',
      }),
      lokiQueryVar({
        name: 'level',
        label: 'Level',
        lokiLabel: 'level',
        stream: '{instance=~"$instance", log_source=~"$log_source", service_name=~"$service_name", job!~"traefik-access|blocky-queries"}',
      }),
      searchTextBoxVar(),
    ],
    kpis: [
      kpiStatPanel({
        title: 'Total Log Lines',
        description: 'Total matching log entries over the selected time range (single-scan bucketed sum with sparkline).',
        target: lokiRangeQuery(`sum(count_over_time(${FILTERED}[$__auto])) or vector(0)`),
        calc: 'sum',
        graphMode: common.BigValueGraphMode.Area,
        maxDataPoints: 24,
        min: 0,
        color: PALETTE.ok,
      }),
      kpiStatPanel({
        title: 'Errors & Criticals',
        description: 'Total entries at level emerg, alert, crit, or error over the selected range (single-scan bucketed sum with sparkline).',
        target: lokiRangeQuery(`sum(count_over_time(${FILTERED_ERR}[$__auto])) or vector(0)`),
        calc: 'sum',
        graphMode: common.BigValueGraphMode.Area,
        maxDataPoints: 24,
        min: 0,
        thresholds: severityThresholds(1, 25),
      }),
      kpiStatPanel({
        title: 'Warnings',
        description: 'Total entries at level warn/warning over the selected range (single-scan bucketed sum with sparkline).',
        target: lokiRangeQuery(`sum(count_over_time(${FILTERED_WARN}[$__auto])) or vector(0)`),
        calc: 'sum',
        graphMode: common.BigValueGraphMode.Area,
        maxDataPoints: 24,
        min: 0,
        color: PALETTE.warn,
      }),
      kpiStatPanel({
        title: 'Affected Services (Error+)',
        description:
          'Distinct count of services logging at least one error or critical entry over the selected range (excludes warning-only services).',
        target: lokiInstantQuery(
          `count(sum by (service_name) (count_over_time(${FILTERED_ERR}[$__range])) > 0) or vector(0)`,
        ),
        unit: 'short',
        decimals: 0,
        min: 0,
        thresholds: severityThresholds(1, 5),
      }),
    ],
    primaryChart: stackedBarTimeSeriesPanel({
      title: 'Top 8 Services Over Time',
      description:
        'Stacked log volume over time constrained to the 8 busiest services across the selected range (legend sorted descending by Total).',
      targets: [
        lokiRangeQuery(
          `sum by (service_name) (count_over_time(${FILTERED}[$__auto])) and on (service_name) topk(8, sum by (service_name) (count_over_time(${FILTERED}[$__range])))`,
          '{{service_name}}',
        ),
      ],
      axisLabel: 'lines',
    }),
    secondaryChart: stackedBarTimeSeriesPanel({
      title: 'Errors & Warnings by Host',
      description: 'Stacked warning, error, and critical log count over time per host.',
      targets: [lokiRangeQuery(`sum by (instance) (count_over_time(${FILTERED_ERR_WARN}[$__auto]))`, '{{instance}}')],
      axisLabel: 'lines',
      decimals: 0,
    }),
    breakdowns: [
      rankedTablePanel({
        title: 'Services — Errors & Warnings',
        description: 'Error and warning counts per service. Click a service to isolate it.',
        targets: [
          lokiInstantQuery(`sum by (service_name) (count_over_time(${FILTERED_ERR}[$__range]))`, undefined, 'A'),
          lokiInstantQuery(`sum by (service_name) (count_over_time(${FILTERED_WARN}[$__range]))`, undefined, 'B'),
        ],
        sortByHeader: 'Errors',
        columns: [
          {
            field: 'service_name',
            header: 'Service',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by service',
                variable: 'service_name',
                source: 'field',
                key: 'Service',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value #A', header: 'Errors', width: 80, noValue: '0' },
          { field: 'Value #B', header: 'Warnings', width: 90, noValue: '0' },
        ],
      }),
      rankedTablePanel({
        title: 'Top 15 Noisiest Services',
        description: 'Highest total log volume across all levels. Click a service or source to filter.',
        target: lokiInstantQuery(
          `topk(15, sum by (service_name, log_source) (count_over_time(${FILTERED}[$__range])))`,
        ),
        columns: [
          {
            field: 'service_name',
            header: 'Service',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by service',
                variable: 'service_name',
                source: 'field',
                key: 'Service',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          {
            field: 'log_source',
            header: 'Source',
            width: 95,
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by source',
                variable: 'log_source',
                source: 'field',
                key: 'Source',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value', header: 'Count', width: 80 },
        ],
      }),
      rankedTablePanel({
        title: 'Host & Severity (Warn+)',
        description: 'Warning, error, and critical log counts grouped by host and severity. Click a host or level to filter.',
        target: lokiInstantQuery(`sum by (instance, level) (count_over_time(${FILTERED_ERR_WARN}[$__range]))`),
        columns: [
          {
            field: 'instance',
            header: 'Host',
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by host',
                variable: 'instance',
                source: 'field',
                key: 'Host',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          {
            field: 'level',
            header: 'Level',
            width: 90,
            dataLinks: [
              clickToFilterLink({
                title: 'Filter by level',
                variable: 'level',
                source: 'field',
                key: 'Level',
                preserveVars: ALL_VARS,
              }),
            ],
          },
          { field: 'Value', header: 'Count', width: 85 },
        ],
      }),
    ],
    logQuery: FILTERED,
    prettifyLogMessage: false,
  });
}
