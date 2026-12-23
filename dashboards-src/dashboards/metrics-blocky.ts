import * as canvas from '@grafana/grafana-foundation-sdk/canvas';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { drilldownLink } from '../lib/links';
import {
  PALETTE,
  dnsResponseTypeOverrides,
  severityThresholds,
} from '../lib/palette';
import {
  kpiStatPanel,
  lineTimeSeriesPanel,
  promHeatmapPanel,
  promInstantQuery,
  promRangeQuery,
  rankedTablePanel,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { constantVar, prometheusQueryVar } from '../lib/variables';

// RFC 2606 placeholder substituted with appCfg.meta.externalUrl at Nix eval time by blocky/default.nix
const BLOCKY_URL_PLACEHOLDER = 'https://blocky.example.com';

const BLOCKING_MAPPINGS: dashboard.ValueMapping[] = [
  {
    type: dashboard.MappingType.ValueToText,
    options: {
      '0': { text: 'PAUSED', color: PALETTE.warn },
      '1': { text: 'ENABLED', color: PALETTE.ok },
    },
  },
];

function blockyControlsPanel(): canvas.PanelBuilder {
  return new canvas.PanelBuilder()
    .title('Blocky Blocking Controls')
    .description(
      'Pause or re-enable Blocky DNS ad-blocking directly from Grafana (requires browser reachability and CORS on the Blocky endpoint).',
    )
    .datasource(PROMETHEUS_DS)
    .withTarget(promInstantQuery('min(blocky_blocking_enabled{instance=~"$instance"})', 'Blocking Status'))
    .inlineEditing(false)
    .showAdvancedTypes(false)
    .panZoom(false)
    .infinitePan(false)
    .root({
      name: 'Element 1',
      type: 'frame',
      elements: [
        {
          type: 'button',
          name: 'Enable Blocking',
          placement: { top: 16, left: 16, width: 220, height: 56, rotation: 0 },
          constraint: {
            horizontal: canvas.HorizontalConstraint.Left,
            vertical: canvas.VerticalConstraint.Top,
          },
          config: {
            text: { mode: 'fixed', fixed: 'Enable Blocking' },
            align: 'center',
            size: 16,
            api: {
              endpoint: '${blocky_url}/api/blocking/enable',
              method: canvas.HttpRequestMethod.GET,
              data: '',
              contentType: 'application/json',
              queryParams: [],
              headerParams: [],
            },
            style: { variant: 'success' },
          },
        },
        {
          type: 'button',
          name: 'Pause 5m',
          placement: { top: 88, left: 16, width: 104, height: 56, rotation: 0 },
          constraint: {
            horizontal: canvas.HorizontalConstraint.Left,
            vertical: canvas.VerticalConstraint.Top,
          },
          config: {
            text: { mode: 'fixed', fixed: 'Pause 5m' },
            align: 'center',
            size: 15,
            api: {
              endpoint: '${blocky_url}/api/blocking/disable?duration=300s',
              method: canvas.HttpRequestMethod.GET,
              data: '',
              contentType: 'application/json',
              queryParams: [],
              headerParams: [],
            },
            style: { variant: 'destructive' },
          },
        },
        {
          type: 'button',
          name: 'Pause 15m',
          placement: { top: 88, left: 132, width: 104, height: 56, rotation: 0 },
          constraint: {
            horizontal: canvas.HorizontalConstraint.Left,
            vertical: canvas.VerticalConstraint.Top,
          },
          config: {
            text: { mode: 'fixed', fixed: 'Pause 15m' },
            align: 'center',
            size: 15,
            api: {
              endpoint: '${blocky_url}/api/blocking/disable?duration=900s',
              method: canvas.HttpRequestMethod.GET,
              data: '',
              contentType: 'application/json',
              queryParams: [],
              headerParams: [],
            },
            style: { variant: 'destructive' },
          },
        },
      ],
    });
}

export function buildMetricsBlockyDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-blocky',
    title: 'Metrics — Blocky DNS',
    description:
      'Blocky DNS Prometheus metrics: blocking status & controls, upstream latency heatmap, cache/prefetch efficiency, denylist groups, and 1-click drilldowns to Logs — Blocky DNS.',
    domain: 'blocky',
    usesLoki: false,
    variables: [
      constantVar('blocky_url', BLOCKY_URL_PLACEHOLDER, 'Blocky API URL'),
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(blocky_blocking_enabled, instance)',
      }),
      prometheusQueryVar({
        name: 'client',
        label: 'Client',
        query: 'label_values(blocky_query_total{instance=~"$instance"}, client)',
      }),
    ],
    kpis: [
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Blocking Status',
          description: 'Current Blocky ad-blocking state (1 = ENABLED, 0 = PAUSED).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('min(blocky_blocking_enabled{instance=~"$instance"})'),
          decimals: 0,
          noValue: 'DOWN',
          mappings: BLOCKING_MAPPINGS,
          thresholds: new dashboard.ThresholdsConfigBuilder()
            .mode(dashboard.ThresholdsMode.Absolute)
            .steps([
              { color: PALETTE.warn, value: null },
              { color: PALETTE.ok, value: 1 },
            ]),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Queries (Range)',
          description: 'Total DNS queries processed over the selected time range.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(blocky_query_total{instance=~"$instance", client=~"$client"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          color: PALETTE.ok,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Blocked Share',
          description: 'Percentage of responses blocked by denylists over the selected range (all clients).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            '(sum(increase(blocky_response_total{instance=~"$instance", response_type="BLOCKED"}[$__range])) or vector(0)) * 100 / (sum(increase(blocky_response_total{instance=~"$instance"}[$__range])) > 0)',
          ),
          unit: 'percent',
          decimals: 1,
          color: PALETTE.warn,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Cache Hit Ratio',
          description: 'Percentage of cache lookups served directly from Blocky cache over the selected range (all clients).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            '(sum(increase(blocky_cache_hits_total{instance=~"$instance"}[$__range])) or vector(0)) * 100 / ((sum(increase(blocky_cache_hits_total{instance=~"$instance"}[$__range])) + sum(increase(blocky_cache_misses_total{instance=~"$instance"}[$__range]))) > 0)',
          ),
          unit: 'percent',
          decimals: 1,
          color: PALETTE.info,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Upstream P95 Latency',
          description: '95th-percentile duration of upstream-resolved (RESOLVED) DNS queries over the last 5m (all clients).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'histogram_quantile(0.95, sum by (le) (rate(blocky_request_duration_seconds_bucket{instance=~"$instance", response_type="RESOLVED"}[5m]))) > 0',
          ),
          unit: 's',
          decimals: 3,
          noValue: '—',
          thresholds: severityThresholds(0.05, 0.15),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'DNS Errors (Range)',
          description: 'Total Blocky resolver errors over the selected time range (all clients).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(blocky_error_total{instance=~"$instance"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 10),
        }),
      },
    ],
    sections: [
      {
        title: 'Query Volume & Upstream Latency',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Queries by Response Type',
              description: 'Stacked DNS query rate (queries/min) grouped by Blocky response type.',
              datasource: PROMETHEUS_DS,
              stacked: true,
              unit: 'short',
              axisLabel: 'queries/min',
              decimals: 1,
              overrides: dnsResponseTypeOverrides(),
              targets: [
                promRangeQuery(
                  'sum by (response_type) (rate(blocky_response_total{instance=~"$instance"}[$__rate_interval]) * 60)',
                  '{{response_type}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: promHeatmapPanel({
              title: 'Upstream Resolution Latency Heatmap',
              description: 'Distribution of upstream-resolved (RESOLVED) DNS query durations from native Prometheus buckets.',
              expr: 'sum by (le) (increase(blocky_request_duration_seconds_bucket{instance=~"$instance", response_type="RESOLVED"}[$__rate_interval]))',
              yAxisUnit: 's',
              cellUnit: 'short',
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Top 10 Clients — Query Rate',
              description: 'Query rate (queries/min) for the 10 busiest DNS clients over the selected range (pinned via @ end()).',
              datasource: PROMETHEUS_DS,
              unit: 'short',
              axisLabel: 'queries/min',
              decimals: 1,
              legendSortBy: 'Mean',
              targets: [
                promRangeQuery(
                  'sum by (client) (rate(blocky_query_total{instance=~"$instance", client=~"$client"}[$__rate_interval]) * 60) and on (client) topk(10, sum by (client) (increase(blocky_query_total{instance=~"$instance", client=~"$client"}[$__range] @ end())))',
                  '{{client}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Queries by Record Type',
              description: 'DNS query rate (queries/min) grouped by query record type (A, AAAA, HTTPS, PTR, SRV, etc.).',
              datasource: PROMETHEUS_DS,
              unit: 'short',
              axisLabel: 'queries/min',
              decimals: 1,
              legendSortBy: 'Mean',
              targets: [
                promRangeQuery(
                  'sum by (type) (rate(blocky_query_total{instance=~"$instance", client=~"$client"}[$__rate_interval]) * 60)',
                  '{{type}}',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Controls, Lists & Response Breakdown',
        panels: [
          {
            w: 6,
            h: 7,
            panel: blockyControlsPanel(),
          },
          {
            w: 9,
            h: 7,
            panel: rankedTablePanel({
              title: 'Denylist & Allowlist Groups',
              description: 'Cached rule counts per blocklist group. Click a group to inspect matching blocked queries in Logs — Blocky DNS.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Denylist',
              targets: [
                promInstantQuery(
                  'max by (group) (blocky_denylist_cache_entries{instance=~"$instance"})',
                  undefined,
                  'A',
                ),
                promInstantQuery(
                  'max by (group) (blocky_allowlist_cache_entries{instance=~"$instance"})',
                  undefined,
                  'B',
                ),
              ],
              columns: [
                {
                  field: 'group',
                  header: 'Group',
                  dataLinks: [
                    drilldownLink({
                      title: 'Inspect blocked queries for group',
                      targetUid: 'logs-blocky',
                      setVars: {
                        block_group: { source: 'field', key: 'Group' },
                        response_type: { source: 'static', value: 'BLOCKED' },
                      },
                      preserveVars: ['instance'],
                    }),
                  ],
                },
                { field: 'Value #A', header: 'Denylist', width: 100, decimals: 0, noValue: '0' },
                { field: 'Value #B', header: 'Allowlist', width: 90, decimals: 0, noValue: '0' },
              ],
            }),
          },
          {
            w: 9,
            h: 7,
            panel: rankedTablePanel({
              title: 'Responses by Type, RCODE & Reason',
              description: 'Aggregated response breakdown over the selected time range.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Count',
              target: promInstantQuery(
                'sum by (response_type, response_code, reason) (increase(blocky_response_total{instance=~"$instance"}[$__range])) > 0',
              ),
              columns: [
                { field: 'response_type', header: 'Type', width: 95 },
                { field: 'response_code', header: 'RCODE', width: 85 },
                { field: 'reason', header: 'Reason' },
                { field: 'Value', header: 'Count', width: 80, decimals: 0 },
              ],
            }),
          },
        ],
      },
      {
        title: 'Cache, Prefetch & Runtime',
        collapsed: true,
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Cache & Prefetch Entries',
              description: 'Current entries held in Blocky response cache and prefetch domain cache.',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              targets: [
                promRangeQuery('sum(blocky_cache_entries{instance=~"$instance"})', 'Cache Entries', 'A'),
                promRangeQuery(
                  'sum(blocky_prefetch_domain_name_cache_entries{instance=~"$instance"})',
                  'Prefetch Domains',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 4,
            h: 7,
            panel: kpiStatPanel({
              title: 'Last List Refresh Age',
              description: 'Elapsed time since Blocky last refreshed denylist/allowlist groups.',
              datasource: PROMETHEUS_DS,
              target: promInstantQuery(
                'max(time() - blocky_last_list_group_refresh_timestamp_seconds{instance=~"$instance"})',
              ),
              unit: 's',
              decimals: 0,
              thresholds: severityThresholds(86400, 172800),
            }),
          },
          {
            w: 4,
            h: 7,
            panel: kpiStatPanel({
              title: 'Failed List Downloads',
              description: 'Cumulative failed denylist/allowlist download attempts.',
              datasource: PROMETHEUS_DS,
              target: promInstantQuery(
                'sum(blocky_failed_downloads_total{instance=~"$instance"}) or vector(0)',
              ),
              decimals: 0,
              thresholds: severityThresholds(1, 3),
            }),
          },
          {
            w: 4,
            h: 7,
            panel: kpiStatPanel({
              title: 'Blocky Memory (RSS)',
              description: 'Resident memory footprint of the Blocky process.',
              datasource: PROMETHEUS_DS,
              target: promInstantQuery(
                'sum(process_resident_memory_bytes{job="blocky", instance=~"$instance"})',
              ),
              unit: 'bytes',
              decimals: 1,
              color: PALETTE.info,
            }),
          },
        ],
      },
    ],
  });
}
