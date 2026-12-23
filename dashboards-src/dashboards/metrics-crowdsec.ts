import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { clickToFilterLink, drilldownLink } from '../lib/links';
import { PALETTE, fixedColorByName, severityThresholds } from '../lib/palette';
import {
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
  rankedTablePanel,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { prometheusQueryVar } from '../lib/variables';

export function buildMetricsCrowdsecDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-crowdsec',
    title: 'Metrics — CrowdSec',
    description:
      'Multi-host CrowdSec security engine metrics: active decisions, log acquisition & parser health, LAPI bouncer/machine traffic, heartbeats, and runtime resources.',
    domain: 'crowdsec',
    usesLoki: false,
    variables: [
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(cs_info, instance)',
      }),
    ],
    kpis: [
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Engines Up',
          description: 'CrowdSec agents/LAPI instances currently reporting up == 1.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('sum(up{job="crowdsec", instance=~"$instance"}) or vector(0)'),
          decimals: 0,
          color: PALETTE.ok,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Active Decisions',
          description: 'Total active IP/range ban decisions held across matching CrowdSec LAPI servers.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('sum(cs_active_decisions{instance=~"$instance"}) or vector(0)'),
          decimals: 0,
          color: PALETTE.warn,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Parsed Lines (Range)',
          description: 'Log lines successfully parsed by CrowdSec parsers over the selected range.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(cs_parser_hits_ok_total{instance=~"$instance"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          color: PALETTE.ok,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Unparsed Lines (Range)',
          description: 'Log lines that failed CrowdSec parsing over the selected range.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(cs_parser_hits_ko_total{instance=~"$instance"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(10, 100),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Whitelisted (Range)',
          description: 'Events matched by CrowdSec whitelist rules over the selected range.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(cs_node_wl_hits_ok_total{instance=~"$instance"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          color: PALETTE.info,
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Bucket Overflows (Range)',
          description: 'Scenario bucket overflows triggered over the selected range (lazy-initialized until first overflow).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(increase(cs_bucket_overflowed_total{instance=~"$instance"}[$__range])) or vector(0)',
          ),
          decimals: 0,
          thresholds: severityThresholds(1, 10),
        }),
      },
    ],
    sections: [
      {
        title: 'Acquisition, Parsing & Decisions',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Log Processing Pipeline Rate',
              description: 'Lines/sec acquired, parsed cleanly, failed parsing, and whitelisted across matching hosts (min 5m interval, thin unfilled line).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              lineWidth: 1,
              fillOpacity: 0,
              unit: 'ops',
              decimals: 2,
              overrides: [
                fixedColorByName('Acquired', PALETTE.ok),
                fixedColorByName('Parsed OK', PALETTE.teal),
                fixedColorByName('Whitelisted', PALETTE.info),
                fixedColorByName('Unparsed KO', PALETTE.error),
              ],
              targets: [
                promRangeQuery(
                  '(sum(rate(cs_filesource_hits_total{instance=~"$instance"}[$__interval])) or vector(0)) + (sum(rate(cs_journalctlsource_hits_total{instance=~"$instance"}[$__interval])) or vector(0)) + (sum(rate(cs_dockersource_hits_total{instance=~"$instance"}[$__interval])) or vector(0))',
                  'Acquired',
                  'A',
                ),
                promRangeQuery(
                  'sum(rate(cs_parser_hits_ok_total{instance=~"$instance"}[$__interval])) or vector(0)',
                  'Parsed OK',
                  'B',
                ),
                promRangeQuery(
                  'sum(rate(cs_node_wl_hits_ok_total{instance=~"$instance"}[$__interval])) or vector(0)',
                  'Whitelisted',
                  'C',
                ),
                promRangeQuery(
                  'sum(rate(cs_parser_hits_ko_total{instance=~"$instance"}[$__interval])) or vector(0)',
                  'Unparsed KO',
                  'D',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: rankedTablePanel({
              title: 'Active Decisions by Origin & Reason',
              description: 'Current active ban decisions held in CrowdSec LAPI (CAPI community blocklist + local triggers).',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Count',
              noValue: '0 (No active decisions)',
              target: promInstantQuery(
                'sum by (instance, origin, action, reason) (cs_active_decisions{instance=~"$instance"})',
              ),
              columns: [
                { field: 'instance', header: 'Host', width: 80 },
                { field: 'origin', header: 'Origin', width: 85 },
                { field: 'action', header: 'Action', width: 75 },
                { field: 'reason', header: 'Reason' },
                { field: 'Value', header: 'Count', width: 80, decimals: 0 },
              ],
            }),
          },
          {
            w: 24,
            h: 7,
            panel: rankedTablePanel({
              title: 'Parser Health by Acquisition Source',
              description: 'Parsed vs. unparsed line counts per host and acquisition source over the selected range. Click a host to filter this dashboard or inspect CrowdSec logs.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Parsed OK',
              targets: [
                promInstantQuery(
                  'sum by (instance, acquis_type, source) (increase(cs_parser_hits_ok_total{instance=~"$instance"}[$__range]))',
                  undefined,
                  'A',
                ),
                promInstantQuery(
                  'sum by (instance, acquis_type, source) (increase(cs_parser_hits_ko_total{instance=~"$instance"}[$__range]))',
                  undefined,
                  'B',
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
                      preserveVars: [],
                    }),
                    drilldownLink({
                      title: 'Inspect CrowdSec logs',
                      targetUid: 'logs-system',
                      setVars: {
                        instance: { source: 'field', key: 'Host' },
                        service_name: { source: 'static', value: 'crowdsec' },
                      },
                    }),
                  ],
                },
                { field: 'acquis_type', header: 'Type', width: 110 },
                { field: 'source', header: 'Source' },
                { field: 'Value #A', header: 'Parsed OK', width: 110, decimals: 0, noValue: '0' },
                {
                  field: 'Value #B',
                  header: 'Unparsed KO',
                  width: 115,
                  decimals: 0,
                  noValue: '0',
                  thresholds: severityThresholds(5, 50),
                },
              ],
            }),
          },
        ],
      },
      {
        title: 'Local API (LAPI) & Bouncers',
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'LAPI Requests by Bouncer',
              description: 'Decision stream / polling request rate per bouncer (min 5m interval, thin unfilled line).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              lineWidth: 1,
              fillOpacity: 0,
              unit: 'reqps',
              decimals: 3,
              targets: [
                promRangeQuery(
                  'sum by (instance, bouncer) (rate(cs_lapi_bouncer_requests_total{instance=~"$instance"}[$__interval]))',
                  '{{instance}}/{{bouncer}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'LAPI Requests by Route',
              description: 'LAPI HTTP request rate grouped by API route (min 5m interval, thin unfilled line).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              lineWidth: 1,
              fillOpacity: 0,
              unit: 'reqps',
              decimals: 3,
              targets: [
                promRangeQuery(
                  'sum by (instance, route) (rate(cs_lapi_route_requests_total{instance=~"$instance"}[$__interval]))',
                  '{{instance}} {{route}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'LAPI Request Latency (P95)',
              description: '95th-percentile LAPI request duration per active route.',
              datasource: PROMETHEUS_DS,
              unit: 's',
              decimals: 3,
              showPoints: common.VisibilityMode.Auto,
              targets: [
                promRangeQuery(
                  'histogram_quantile(0.95, sum by (le, route) (rate(cs_lapi_request_duration_seconds_bucket{instance=~"$instance"}[$__rate_interval]))) > 0',
                  '{{route}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: rankedTablePanel({
              title: 'Registered Machine Heartbeat Age',
              description: 'Seconds since each registered CrowdSec agent last sent a heartbeat to LAPI (sorted oldest first).',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Heartbeat Age',
              target: promInstantQuery(
                'max by (instance, machine) (time() - (cs_machines_last_heartbeat_timestamp{instance=~"$instance"} > 0))',
              ),
              columns: [
                { field: 'instance', header: 'LAPI Host', width: 95 },
                { field: 'machine', header: 'Machine' },
                {
                  field: 'Value',
                  header: 'Heartbeat Age',
                  width: 125,
                  unit: 's',
                  decimals: 0,
                  thresholds: severityThresholds(180, 600),
                },
              ],
            }),
          },
        ],
      },
      {
        title: 'Scenarios & Runtime',
        collapsed: true,
        panels: [
          {
            w: 12,
            h: 7,
            panel: rankedTablePanel({
              title: 'Bucket Overflows by Scenario',
              description: 'Triggered CrowdSec scenarios over the selected time range.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Overflows',
              noValue: '0 (No overflows)',
              target: promInstantQuery(
                'sum by (instance, name) (increase(cs_bucket_overflowed_total{instance=~"$instance"}[$__range])) > 0',
              ),
              columns: [
                { field: 'instance', header: 'Host', width: 90 },
                { field: 'name', header: 'Scenario' },
                { field: 'Value', header: 'Overflows', width: 95, decimals: 0 },
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'CrowdSec CPU & Memory',
              description: 'CrowdSec process CPU % (left axis) and resident memory (right axis).',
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
                  'sum by (instance) (rate(process_cpu_seconds_total{job="crowdsec", instance=~"$instance"}[$__rate_interval])) * 100',
                  'CPU {{instance}}',
                  'A',
                ),
                promRangeQuery(
                  'sum by (instance) (process_resident_memory_bytes{job="crowdsec", instance=~"$instance"})',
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
