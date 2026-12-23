import assert from 'node:assert/strict';
import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildLogDashboard, buildMetricsDashboard } from './contract';
import { clickToFilterLink, drilldownLink } from './links';
import { PALETTE, negateYByName, percentThresholds, severityOverrides, severityThresholds } from './palette';
import {
  bucketDelta,
  kpiStatPanel,
  lineTimeSeriesPanel,
  lokiInstantQuery,
  lokiRangeQuery,
  promHeatmapPanel,
  promInstantQuery,
  promRangeQuery,
  rankedBarGaugePanel,
  rankedTablePanel,
  rareEventDelta,
  stackedBarTimeSeriesPanel,
  stateTimelinePanel,
} from './panels';
import { PROMETHEUS_DS } from './registry';
import { validateDashboard } from './validate';
import { constantVar, lokiQueryVar, prometheusQueryVar, searchTextBoxVar } from './variables';

// 1. Smoke-test Log Suite 4-band contract using registered UID "logs-system"
const sampleLogDash = buildLogDashboard({
  uid: 'logs-system',
  title: 'Logs — System & Containers',
  description: 'Smoke test dashboard',
  domain: 'system',
  variables: [
    lokiQueryVar({ name: 'instance', label: 'Host', lokiLabel: 'instance', stream: '{instance=~".+"}' }),
    lokiQueryVar({ name: 'service_name', label: 'Service', lokiLabel: 'service_name', stream: '{instance=~"$instance"}' }),
    searchTextBoxVar(),
  ],
  kpis: [
    kpiStatPanel({ title: 'Total Lines', target: lokiInstantQuery('sum(count_over_time({instance=~"$instance"}[$__range]))') }),
    kpiStatPanel({
      title: 'Errors',
      target: lokiInstantQuery('sum(count_over_time({instance=~"$instance", level="error"}[$__range]))'),
      thresholds: severityThresholds(1, 10),
    }),
    kpiStatPanel({ title: 'Warnings', target: lokiInstantQuery('sum(count_over_time({instance=~"$instance", level="warn"}[$__range]))'), color: PALETTE.warn }),
    kpiStatPanel({ title: 'Error Ratio', target: lokiInstantQuery('0'), unit: 'percent' }),
  ],
  primaryChart: stackedBarTimeSeriesPanel({
    title: 'Volume by Level',
    targets: [lokiRangeQuery('sum by (level) (count_over_time({instance=~"$instance"}[$__interval]))', '{{level}}')],
    overrides: severityOverrides(),
  }),
  secondaryChart: lineTimeSeriesPanel({
    title: 'Error Rate by Host',
    targets: [lokiRangeQuery('sum by (instance) (rate({instance=~"$instance", level="error"}[$__interval]))', '{{instance}}')],
  }),
  breakdowns: [
    rankedBarGaugePanel({
      title: 'Top Services',
      target: lokiInstantQuery('topk(10, sum by (service_name) (count_over_time({instance=~"$instance"}[$__range])))', '{{service_name}}'),
      dataLinks: [
        clickToFilterLink({
          title: 'Filter by service',
          variable: 'service_name',
          source: 'label',
          key: 'service_name',
          preserveVars: ['instance', 'search'],
        }),
      ],
    }),
    rankedBarGaugePanel({
      title: 'Top Error Services',
      color: PALETTE.error,
      target: lokiInstantQuery('topk(10, sum by (service_name) (count_over_time({instance=~"$instance", level="error"}[$__range])))', '{{service_name}}'),
    }),
    rankedTablePanel({
      title: 'Volume by Host',
      target: lokiInstantQuery('sum by (instance) (count_over_time({instance=~"$instance"}[$__range]))'),
      columns: [
        { field: 'instance', header: 'Host' },
        { field: 'Value', header: 'Count', width: 90 },
      ],
      dataLinks: [
        clickToFilterLink({
          title: 'Filter by host',
          variable: 'instance',
          source: 'field',
          key: 'Host',
          preserveVars: ['service_name', 'search'],
        }),
      ],
    }),
  ],
  logQuery: '{instance=~"$instance"} |~ "(?i)$search"',
});

const logCheck = validateDashboard(sampleLogDash);
assert.equal(logCheck.valid, true, `Log dashboard validation failed: ${logCheck.errors.join('; ')}`);
assert.equal(sampleLogDash.panels?.length, 12, 'Expected 4 KPIs + 2 charts + 2 rows + 3 breakdowns + 1 logs = 12 panels');
assert.equal(sampleLogDash.links?.length ?? 0, 0, 'Expected no top-bar dashboard links');

// 2. Verify negative validator checks (overlap, legacy vars, override __all_variables, collapsed row overlap)
const brokenDash = JSON.parse(JSON.stringify(sampleLogDash)) as typeof sampleLogDash;
brokenDash.panels![1]!.gridPos = { x: 0, y: 0, w: 6, h: 4 }; // Overlaps panel 0
const overlapCheck = validateDashboard(brokenDash);
assert.equal(overlapCheck.valid, false, 'Expected overlap validator to fail');
assert.ok(overlapCheck.errors.some((e) => e.includes('Grid overlap')), 'Expected Grid overlap error message');

const legacyVarDash = JSON.parse(JSON.stringify(sampleLogDash)) as typeof sampleLogDash;
(legacyVarDash.panels![0] as dashboard.Panel).targets![0] = promInstantQuery('node_load1{instance="$node"}').build();
const legacyCheck = validateDashboard(legacyVarDash);
assert.equal(legacyCheck.valid, false, 'Expected legacy variable check to fail');
assert.ok(legacyCheck.errors.some((e) => e.includes('$node')), 'Expected $node legacy variable error');

const badOverrideLinkDash = JSON.parse(JSON.stringify(sampleLogDash)) as typeof sampleLogDash;
const tablePanel = badOverrideLinkDash.panels!.find((p) => p.type === 'table') as dashboard.Panel;
tablePanel.fieldConfig!.overrides.push({
  matcher: { id: 'byName', options: 'Host' },
  properties: [{ id: 'links', value: [{ title: 'Bad link', url: '/d/logs-system?${__all_variables}' }] }],
});
const overrideLinkCheck = validateDashboard(badOverrideLinkDash);
assert.equal(overrideLinkCheck.valid, false, 'Expected override link __all_variables check to fail');
assert.ok(overrideLinkCheck.errors.some((e) => e.includes('${__all_variables}')), 'Expected __all_variables error');

// 3. Smoke-test Metrics archetype (Waves 2-3 readiness: collapsed rows, drilldownLink, stacked/negateY, table badges)
const containerLogsLink = drilldownLink({
  title: 'View container logs',
  targetUid: 'logs-system',
  setVars: {
    log_source: { source: 'static', value: 'container' },
    service_name: { source: 'field', key: 'Container' },
  },
  preserveVars: ['instance', 'service_name'],
}).build();
assert.equal(
  containerLogsLink.url,
  '/d/logs-system?${__url_time_range}&${instance:queryparam}&var-log_source=container&var-service_name=${__data.fields.Container:percentencode}',
);

const sampleMetricsDash = buildMetricsDashboard({
  uid: 'logs-traefik',
  title: 'Metrics Smoke Test',
  description: 'Verifies Waves 2-3 metrics builder',
  domain: 'traefik',
  variables: [
    prometheusQueryVar({ name: 'instance', label: 'Host', query: 'label_values(up, instance)' }),
  ],
  kpis: [
    {
      w: 12,
      panel: kpiStatPanel({
        title: 'Targets Up',
        datasource: PROMETHEUS_DS,
        target: promInstantQuery('sum(up{instance=~"$instance"})'),
      }),
    },
    {
      w: 12,
      panel: kpiStatPanel({
        title: 'CPU %',
        datasource: PROMETHEUS_DS,
        target: promRangeQuery('100 * (1 - avg(rate(node_cpu_seconds_total{mode="idle", instance=~"$instance"}[$__rate_interval])))'),
        unit: 'percent',
        graphMode: common.BigValueGraphMode.Area,
        thresholds: percentThresholds(75, 90),
      }),
    },
  ],
  sections: [
    {
      title: 'Collapsed Details',
      collapsed: true,
      panels: [
        {
          w: 12,
          h: 8,
          panel: lineTimeSeriesPanel({
            title: 'CPU Breakdown',
            datasource: PROMETHEUS_DS,
            stacked: true,
            max: 100,
            unit: 'percent',
            targets: [promRangeQuery('sum by (mode) (rate(node_cpu_seconds_total{instance=~"$instance"}[$__rate_interval]))', '{{mode}}')],
          }),
        },
        {
          w: 12,
          h: 8,
          panel: lineTimeSeriesPanel({
            title: 'Network I/O',
            datasource: PROMETHEUS_DS,
            overrides: [negateYByName('TX')],
            targets: [
              promRangeQuery('rate(node_network_receive_bytes_total{instance=~"$instance"}[$__rate_interval])', 'RX', 'A'),
              promRangeQuery('rate(node_network_transmit_bytes_total{instance=~"$instance"}[$__rate_interval])', 'TX', 'B'),
            ],
          }),
        },
      ],
    },
    {
      title: 'Traffic & Status',
      panels: [
        {
          w: 24,
          h: 8,
          panel: rankedTablePanel({
            title: 'Containers',
            datasource: PROMETHEUS_DS,
            target: promInstantQuery('podman_container_state{instance=~"$instance"}'),
            sortByHeader: false,
            columns: [
              {
                field: 'name',
                header: 'Container',
                dataLinks: [
                  drilldownLink({
                    title: 'View logs',
                    targetUid: 'logs-system',
                    setVars: {
                      log_source: { source: 'static', value: 'container' },
                      service_name: { source: 'field', key: 'Container' },
                    },
                    preserveVars: ['instance'],
                  }),
                ],
              },
              {
                field: 'Value',
                header: 'State',
                cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                thresholds: percentThresholds(75, 90),
                mappings: [{ type: dashboard.MappingType.ValueToText, options: { '2': { text: 'running', color: PALETTE.ok } } }],
              },
            ],
          }),
        },
      ],
    },
  ],
});
const metricsCheck = validateDashboard(sampleMetricsDash);
assert.equal(metricsCheck.valid, true, `Metrics dashboard validation failed: ${metricsCheck.errors.join('; ')}`);

// Verify collapsed row did NOT advance parent cursorY past rowY + 1 (KPIs occupy y=0..3, collapsed row at y=4, next row at y=5)
const collapsedRow = sampleMetricsDash.panels!.find((p) => p.type === 'row' && p.title === 'Collapsed Details') as dashboard.RowPanel;
const nextRow = sampleMetricsDash.panels!.find((p) => p.type === 'row' && p.title === 'Traffic & Status') as dashboard.RowPanel;
assert.equal(collapsedRow.gridPos?.y, 4, 'Expected collapsed row at y=4');
assert.equal(nextRow.gridPos?.y, 5, 'Expected row after collapsed section at y=5 (no vertical gap)');

// Verify collapsed-row child overlap detection
const badCollapsedDash = JSON.parse(JSON.stringify(sampleMetricsDash)) as typeof sampleMetricsDash;
const badRow = badCollapsedDash.panels!.find((p) => p.type === 'row' && p.title === 'Collapsed Details') as dashboard.RowPanel;
badRow.panels![1]!.gridPos = { x: 0, y: 5, w: 12, h: 8 };
const collapsedOverlapCheck = validateDashboard(badCollapsedDash);
assert.equal(collapsedOverlapCheck.valid, false, 'Expected collapsed row child overlap validator to fail');
assert.ok(collapsedOverlapCheck.errors.some((e) => e.includes('collapsed row')), 'Expected collapsed row overlap error');

// 4. Verify new structural validator checks (duplicate refId, undefined var, table integrity, dashboard links) and PromQL @ end() allowance
const dupRefDash = JSON.parse(JSON.stringify(sampleLogDash)) as typeof sampleLogDash;
(dupRefDash.panels![4] as dashboard.Panel).targets!.push(
  lokiRangeQuery('sum(count_over_time({instance=~"$instance"}[$__auto]))', 'dup', 'A').build(),
);
const dupRefCheck = validateDashboard(dupRefDash);
assert.equal(dupRefCheck.valid, false, 'Expected duplicate refId validator to fail');
assert.ok(dupRefCheck.errors.some((e) => e.includes('duplicate target refId="A"')), 'Expected duplicate refId error');

const undefVarDash = JSON.parse(JSON.stringify(sampleLogDash)) as typeof sampleLogDash;
(undefVarDash.panels![0] as dashboard.Panel).targets![0] = lokiInstantQuery('sum(count_over_time({instance=~"$does_not_exist"}[$__range]))').build();
const undefVarCheck = validateDashboard(undefVarDash);
assert.equal(undefVarCheck.valid, false, 'Expected undefined variable validator to fail');
assert.ok(undefVarCheck.errors.some((e) => e.includes('$does_not_exist')), 'Expected undefined variable error');

const badDashLinkDash = JSON.parse(JSON.stringify(sampleLogDash)) as typeof sampleLogDash;
badDashLinkDash.links = [{ title: 'Bad dash link', type: dashboard.DashboardLinkType.Link, url: '/d/logs-blocky?${__all_variables}', tooltip: '', tags: [], asDropdown: false, keepTime: false, includeVars: false, targetBlank: false, icon: '' }];
const badDashLinkCheck = validateDashboard(badDashLinkDash);
assert.equal(badDashLinkCheck.valid, false, 'Expected dashboard-level __all_variables link check to fail');
assert.ok(badDashLinkCheck.errors.some((e) => e.includes('Dashboard dataLink')), 'Expected Dashboard dataLink error');

const badTableDash = JSON.parse(JSON.stringify(sampleMetricsDash)) as typeof sampleMetricsDash;
const badTable = badTableDash.panels!.find((p) => p.type === 'table') as dashboard.Panel;
const org = badTable.transformations!.find((t) => t.id === 'organize')!;
(org.options as { renameByName: Record<string, string> }).renameByName['Value #Z'] = 'Missing Target';
(badTable.options as { sortBy: Array<{ displayName: string; desc: boolean }> }).sortBy = [{ displayName: 'No Such Column', desc: false }];
const badTableCheck = validateDashboard(badTableDash);
assert.equal(badTableCheck.valid, false, 'Expected table integrity check to fail');
assert.ok(badTableCheck.errors.some((e) => e.includes('Value #Z')), 'Expected missing refId error for Value #Z');
assert.ok(badTableCheck.errors.some((e) => e.includes('No Such Column')), 'Expected missing sortBy column error');

// Verify @ end() + topk() PromQL query passes structural validation without false positives
const atEndDash = JSON.parse(JSON.stringify(sampleMetricsDash)) as typeof sampleMetricsDash;
(atEndDash.panels![0] as dashboard.Panel).targets![0] = promRangeQuery(
  'max by (instance) (up{instance=~"$instance"}) and on (instance) topk(5, max_over_time(up{instance=~"$instance"}[$__range] @ end()))',
).build();
assert.equal(validateDashboard(atEndDash).valid, true, 'Expected PromQL @ end() + topk() to pass structural validation');

// 6. Verify stateTimelinePanel, promHeatmapPanel, and constantVar helpers
const timeline = stateTimelinePanel({
  title: 'Tunnel State',
  targets: [promRangeQuery('newt_websocket_connected{instance=~"$instance"}', '{{instance}}')],
}).build();
assert.equal(timeline.type, 'state-timeline', 'Expected state-timeline panel type');

const hm = promHeatmapPanel({
  title: 'Latency Heatmap',
  expr: 'sum by (le) (increase(blocky_request_duration_seconds_bucket{instance=~"$instance"}[$__rate_interval]))',
}).build();
assert.equal(hm.type, 'heatmap', 'Expected heatmap panel type');

const cVar = constantVar('blocky_url', 'https://blocky.example.com').build();
assert.equal(cVar.type, 'constant', 'Expected constant variable type');
assert.equal(cVar.query, 'https://blocky.example.com', 'Expected constant variable query value');
assert.equal(cVar.current?.value, 'https://blocky.example.com', 'Expected constant variable current.value');

// 7. Verify PromQL delta helper shapes (behavior tested via promtool in lib/promql_deltas.test.yml)
const bd = bucketDelta('test_total', 'instance=~"$instance"');
assert.ok(bd.includes('offset $__interval') && bd.includes('< 0') && bd.includes('+ 0) and'), 'Expected reset-safe __name__-stripped bucketDelta expression');
assert.ok(!bd.includes('last_over_time'), 'bucketDelta must not fall back to 0 on missing earlier sample');
const rd = rareEventDelta('lazy_err_total', 'instance=~"$instance"', '1d');
assert.ok(rd.includes('last_over_time(') && rd.includes('offset $__interval') && rd.includes('or (lazy_err_total{instance=~"$instance"} + 0)'), 'Expected reset-safe __name__-stripped rareEventDelta expression');

// 7. Verify Loki panel negative-only stream selector and canvas button endpoint var checks
const negOnlyLokiDash = JSON.parse(JSON.stringify(sampleLogDash)) as typeof sampleLogDash;
(negOnlyLokiDash.panels![0] as dashboard.Panel).targets![0] = lokiInstantQuery(
  'sum(count_over_time({job!~"traefik-access|blocky-queries"}[$__range]))',
).build();
const negOnlyCheck = validateDashboard(negOnlyLokiDash);
assert.equal(negOnlyCheck.valid, false, 'Expected negative-only Loki panel selector check to fail');
assert.ok(negOnlyCheck.errors.some((e) => e.includes('no positive matcher')), 'Expected no positive matcher error');

const badCanvasDash = JSON.parse(JSON.stringify(sampleMetricsDash)) as typeof sampleMetricsDash;
(badCanvasDash.panels![0] as unknown as Record<string, unknown>).type = 'canvas';
(badCanvasDash.panels![0] as unknown as Record<string, unknown>).options = {
  root: {
    name: 'Element 1',
    type: 'frame',
    elements: [
      {
        name: 'Bad Button',
        config: { api: { endpoint: '${missing_canvas_url}/api/test' } },
      },
    ],
  },
};
const badCanvasCheck = validateDashboard(badCanvasDash);
assert.equal(badCanvasCheck.valid, false, 'Expected canvas button undefined var check to fail');
assert.ok(badCanvasCheck.errors.some((e) => e.includes('$missing_canvas_url')), 'Expected $missing_canvas_url error');

console.log('ALL SMOKE TESTS PASSED (Log Suite contract, validator structural checks, link cardinality, Metrics archetype & Wave 3 helpers).');
