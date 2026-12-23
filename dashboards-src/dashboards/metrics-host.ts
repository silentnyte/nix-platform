import * as common from '@grafana/grafana-foundation-sdk/common';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { buildMetricsDashboard } from '../lib/contract';
import { clickToFilterLink, drilldownLink } from '../lib/links';
import {
  PALETTE,
  fixedColorByName,
  fixedColorByRegexp,
  negateYByRegexp,
  percentThresholds,
  severityThresholds,
} from '../lib/palette';
import {
  bucketDelta,
  kpiStatPanel,
  lineTimeSeriesPanel,
  promInstantQuery,
  promRangeQuery,
  rankedTablePanel,
  stackedBarTimeSeriesPanel,
} from '../lib/panels';
import { PROMETHEUS_DS } from '../lib/registry';
import { prometheusQueryVar } from '../lib/variables';

// Mirror prometheus/settings-rules.nix mountpoint allowlist so nsPersistence bind mounts never duplicate rows
const FS_FILTER = 'mountpoint=~"/|/boot|/persist/state|/persist/storage", fstype!~"rootfs|overlay"';
const DISK_FILTER = 'device!~"sr.*|mmcblk.*p.*|mmcblk.*boot.*|loop.*|ram.*"';

const UP_MAPPINGS: dashboard.ValueMapping[] = [
  {
    type: dashboard.MappingType.ValueToText,
    options: {
      '0': { text: 'DOWN', color: PALETTE.error },
      '1': { text: 'UP', color: PALETTE.ok },
    },
  },
];

const FS_FLAG_MAPPINGS: dashboard.ValueMapping[] = [
  {
    type: dashboard.MappingType.ValueToText,
    options: {
      '0': { text: 'OK', color: PALETTE.ok },
      '1': { text: 'YES', color: PALETTE.error },
    },
  },
];

export function buildMetricsHostDashboard(): dashboard.Dashboard {
  return buildMetricsDashboard({
    uid: 'metrics-host',
    title: 'Metrics — Host Resources',
    description:
      'Modern curated Node Exporter host dashboard with single-select host drilldowns, fleet overview, PSI saturation, systemd health, and bare-metal thermals.',
    domain: 'host',
    usesLoki: false,
    variables: [
      prometheusQueryVar({
        name: 'instance',
        label: 'Host',
        query: 'label_values(up{job="node-exporter"}, instance)',
        multi: false,
        includeAll: false,
        allowCustomValue: false,
      }),
    ],
    kpis: [
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'CPU Usage (5m)',
          description: 'Total non-idle CPU utilization over a 5-minute window, normalized by total accounted CPU time (same 5m window as All Hosts Summary).',
          datasource: PROMETHEUS_DS,
          target: promRangeQuery(
            '100 * (1 - sum(rate(node_cpu_seconds_total{instance="$instance", mode="idle"}[5m])) / sum(rate(node_cpu_seconds_total{instance="$instance"}[5m])))',
          ),
          unit: 'percent',
          decimals: 1,
          graphMode: common.BigValueGraphMode.Area,
          thresholds: percentThresholds(75, 90),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Memory Used',
          description: 'Allocated memory excluding reclaimable page cache (MemTotal - MemAvailable).',
          datasource: PROMETHEUS_DS,
          target: promRangeQuery(
            '(1 - (node_memory_MemAvailable_bytes{instance="$instance"} / node_memory_MemTotal_bytes{instance="$instance"})) * 100',
          ),
          unit: 'percent',
          decimals: 1,
          graphMode: common.BigValueGraphMode.Area,
          thresholds: percentThresholds(75, 90),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Load15 / Core',
          description: '15-minute load average normalized per CPU core (alert fires above 2.0).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'node_load15{instance="$instance"} / scalar(count(count by (cpu) (node_cpu_seconds_total{instance="$instance"})))',
          ),
          decimals: 2,
          min: 0,
          thresholds: severityThresholds(1.0, 2.0),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Max Disk Used',
          description: 'Highest utilization across persistent mounts (/, /boot, /persist/state, /persist/storage).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            `max((1 - (node_filesystem_avail_bytes{instance="$instance", ${FS_FILTER}} / node_filesystem_size_bytes{instance="$instance", ${FS_FILTER}})) * 100)`,
          ),
          unit: 'percent',
          decimals: 1,
          thresholds: percentThresholds(75, 90),
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Failed Units',
          description: 'Count of systemd units currently in the failed state. Click to inspect host logs.',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery(
            'sum(node_systemd_unit_state{instance="$instance", state="failed"} == 1) or vector(0)',
          ),
          decimals: 0,
          min: 0,
          thresholds: severityThresholds(1, 2),
          dataLinks: [
            drilldownLink({
              title: 'Inspect host logs',
              targetUid: 'logs-system',
              setVars: { log_source: { source: 'static', value: 'host' } },
              preserveVars: ['instance'],
            }),
          ],
        }),
      },
      {
        w: 4,
        panel: kpiStatPanel({
          title: 'Uptime',
          description: 'Elapsed time since last boot (time() - node_boot_time_seconds).',
          datasource: PROMETHEUS_DS,
          target: promInstantQuery('time() - node_boot_time_seconds{instance="$instance"}'),
          unit: 's',
          decimals: 0,
          color: PALETTE.info,
        }),
      },
    ],
    sections: [
      {
        title: 'Fleet Overview',
        panels: [
          {
            w: 24,
            h: 6,
            panel: rankedTablePanel({
              title: 'All Hosts Summary',
              description: 'Cross-host health snapshot. Click a host to switch this dashboard, or use the link to open its host logs.',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Host',
              sortDesc: false,
              excludeFields: ['job'],
              targets: [
                promInstantQuery('max by (instance) (up{job="node-exporter"})', undefined, 'A'),
                promInstantQuery(
                  '100 * (1 - sum by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) / sum by (instance) (rate(node_cpu_seconds_total[5m])))',
                  undefined,
                  'B',
                ),
                promInstantQuery(
                  'max by (instance) ((1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100)',
                  undefined,
                  'C',
                ),
                promInstantQuery(
                  'max by (instance) (node_load15) / count by (instance) (count by (instance, cpu) (node_cpu_seconds_total))',
                  undefined,
                  'D',
                ),
                promInstantQuery(
                  `max by (instance) ((1 - (node_filesystem_avail_bytes{${FS_FILTER}} / node_filesystem_size_bytes{${FS_FILTER}})) * 100)`,
                  undefined,
                  'E',
                ),
                promInstantQuery(
                  'sum by (instance) (node_systemd_unit_state{state="failed"})',
                  undefined,
                  'F',
                ),
                promInstantQuery('max by (instance) (time() - node_boot_time_seconds)', undefined, 'G'),
                promInstantQuery(
                  'count by (instance) (count by (instance, cpu) (node_cpu_seconds_total))',
                  undefined,
                  'H',
                ),
              ],
              columns: [
                {
                  field: 'instance',
                  header: 'Host',
                  width: 130,
                  dataLinks: [
                    clickToFilterLink({
                      title: 'Filter by host',
                      variable: 'instance',
                      source: 'field',
                      key: 'Host',
                      preserveVars: [],
                    }),
                    drilldownLink({
                      title: 'Inspect host logs',
                      targetUid: 'logs-system',
                      setVars: {
                        instance: { source: 'field', key: 'Host' },
                        log_source: { source: 'static', value: 'host' },
                      },
                    }),
                  ],
                },
                {
                  field: 'Value #A',
                  header: 'Status',
                  width: 80,
                  mappings: UP_MAPPINGS,
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #H',
                  header: 'Cores',
                  width: 70,
                  decimals: 0,
                },
                {
                  field: 'Value #B',
                  header: 'CPU %',
                  width: 105,
                  unit: 'percent',
                  decimals: 1,
                  thresholds: percentThresholds(75, 90),
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #C',
                  header: 'Memory %',
                  width: 115,
                  unit: 'percent',
                  decimals: 1,
                  thresholds: percentThresholds(75, 90),
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #D',
                  header: 'Load15 / Core',
                  width: 120,
                  decimals: 2,
                  thresholds: severityThresholds(1.0, 2.0),
                },
                {
                  field: 'Value #E',
                  header: 'Max Disk %',
                  width: 120,
                  unit: 'percent',
                  decimals: 1,
                  thresholds: percentThresholds(75, 90),
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #F',
                  header: 'Failed Units',
                  width: 105,
                  decimals: 0,
                  noValue: '0',
                  thresholds: severityThresholds(1, 2),
                },
                {
                  field: 'Value #G',
                  header: 'Uptime',
                  unit: 's',
                  decimals: 0,
                },
              ],
            }),
          },
        ],
      },
      {
        title: 'Compute & Pressure (PSI)',
        panels: [
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'CPU Utilization by Mode',
              description: 'Stacked non-idle CPU time normalized by total accounted CPU time (auto-scales to active load).',
              datasource: PROMETHEUS_DS,
              stacked: true,
              min: 0,
              unit: 'percent',
              decimals: 1,
              legendCalcs: ['mean', 'max'],
              overrides: [
                fixedColorByName('user', PALETTE.ok),
                fixedColorByName('system', PALETTE.error),
                fixedColorByName('iowait', PALETTE.warn),
                fixedColorByName('softirq', PALETTE.info),
                fixedColorByName('irq', PALETTE.crit),
                fixedColorByName('nice', PALETTE.teal),
                fixedColorByName('steal', PALETTE.muted),
              ],
              targets: [
                promRangeQuery(
                  '100 * sum by (mode) (rate(node_cpu_seconds_total{instance="$instance", mode!="idle"}[$__rate_interval])) / scalar(sum(rate(node_cpu_seconds_total{instance="$instance"}[$__rate_interval])))',
                  '{{mode}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 8,
            panel: lineTimeSeriesPanel({
              title: 'Memory Breakdown',
              description: 'Stacked RAM allocation separating used memory from kernel buffers, page cache, slab, and free memory.',
              datasource: PROMETHEUS_DS,
              stacked: true,
              unit: 'bytes',
              legendCalcs: ['lastNotNull', 'max'],
              overrides: [
                fixedColorByName('Used', PALETTE.ok),
                fixedColorByName('Cached', PALETTE.info),
                fixedColorByName('Buffers', PALETTE.teal),
                fixedColorByName('Slab', PALETTE.warn),
                fixedColorByName('Free', PALETTE.muted),
              ],
              targets: [
                promRangeQuery(
                  'node_memory_MemTotal_bytes{instance="$instance"} - node_memory_MemFree_bytes{instance="$instance"} - node_memory_Buffers_bytes{instance="$instance"} - node_memory_Cached_bytes{instance="$instance"} - node_memory_Slab_bytes{instance="$instance"}',
                  'Used',
                  'A',
                ),
                promRangeQuery('node_memory_Buffers_bytes{instance="$instance"}', 'Buffers', 'B'),
                promRangeQuery('node_memory_Cached_bytes{instance="$instance"}', 'Cached', 'C'),
                promRangeQuery('node_memory_Slab_bytes{instance="$instance"}', 'Slab', 'D'),
                promRangeQuery('node_memory_MemFree_bytes{instance="$instance"}', 'Free', 'E'),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Load Average (1m / 5m / 15m)',
              description: 'Runnable and uninterruptible task counts over 1m, 5m, and 15m (see Cores column in All Hosts Summary for per-host core counts).',
              datasource: PROMETHEUS_DS,
              decimals: 2,
              overrides: [
                fixedColorByName('1m', PALETTE.ok),
                fixedColorByName('5m', PALETTE.warn),
                fixedColorByName('15m', PALETTE.error),
              ],
              targets: [
                promRangeQuery('node_load1{instance="$instance"}', '1m', 'A'),
                promRangeQuery('node_load5{instance="$instance"}', '5m', 'B'),
                promRangeQuery('node_load15{instance="$instance"}', '15m', 'C'),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Pressure Stall Information (PSI)',
              description: 'Percentage of wall-clock time tasks waited on CPU, Memory, or I/O. "full" indicates total stalls where no task could make progress.',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              decimals: 2,
              overrides: [
                fixedColorByName('CPU (some)', PALETTE.ok),
                fixedColorByName('Memory (some)', PALETTE.info),
                fixedColorByName('Memory (full)', PALETTE.crit),
                fixedColorByName('I/O (some)', PALETTE.warn),
                fixedColorByName('I/O (full)', PALETTE.error),
              ],
              targets: [
                promRangeQuery(
                  'rate(node_pressure_cpu_waiting_seconds_total{instance="$instance"}[$__rate_interval]) * 100',
                  'CPU (some)',
                  'A',
                ),
                promRangeQuery(
                  'rate(node_pressure_memory_waiting_seconds_total{instance="$instance"}[$__rate_interval]) * 100',
                  'Memory (some)',
                  'B',
                ),
                promRangeQuery(
                  'rate(node_pressure_memory_stalled_seconds_total{instance="$instance"}[$__rate_interval]) * 100',
                  'Memory (full)',
                  'C',
                ),
                promRangeQuery(
                  'rate(node_pressure_io_waiting_seconds_total{instance="$instance"}[$__rate_interval]) * 100',
                  'I/O (some)',
                  'D',
                ),
                promRangeQuery(
                  'rate(node_pressure_io_stalled_seconds_total{instance="$instance"}[$__rate_interval]) * 100',
                  'I/O (full)',
                  'E',
                ),
              ],
            }),
          },
          {
            w: 10,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Major Page Faults (pgmajfault)',
              description: 'Disk-backed page faults per second. Sustained spikes alongside Memory PSI indicate active thrashing.',
              datasource: PROMETHEUS_DS,
              unit: 'ops',
              decimals: 2,
              targets: [
                promRangeQuery(
                  'rate(node_vmstat_pgmajfault{instance="$instance"}[$__rate_interval])',
                  'pgmajfault/s',
                ),
              ],
            }),
          },
          {
            w: 10,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Swap Utilization %',
              description: 'Percentage of swap space in use (shows N/A on hosts without swap such as nixvm).',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              min: 0,
              max: 100,
              decimals: 1,
              noValue: 'No swap configured',
              targets: [
                promRangeQuery(
                  '(1 - (node_memory_SwapFree_bytes{instance="$instance"} / (node_memory_SwapTotal_bytes{instance="$instance"} > 0))) * 100',
                  'Swap Used %',
                ),
              ],
            }),
          },
          {
            w: 4,
            h: 7,
            panel: kpiStatPanel({
              title: 'OOM Kills (24h)',
              description: 'Linux kernel Out-of-Memory killer invocations over the last 24 hours.',
              datasource: PROMETHEUS_DS,
              target: promInstantQuery(
                'sum(increase(node_vmstat_oom_kill{instance="$instance"}[24h])) or vector(0)',
              ),
              decimals: 0,
              min: 0,
              thresholds: severityThresholds(1, 3),
            }),
          },
        ],
      },
      {
        title: 'Network',
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Network Traffic (RX ↑ / TX ↓)',
              description: 'Receive (positive) and transmit (mirrored negative) throughput per interface (excludes loopback and virtual container bridges).',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              min: null,
              overrides: [negateYByRegexp('/^TX /')],
              targets: [
                promRangeQuery(
                  'rate(node_network_receive_bytes_total{instance="$instance", device!="lo"}[$__rate_interval])',
                  'RX {{device}}',
                  'A',
                ),
                promRangeQuery(
                  'rate(node_network_transmit_bytes_total{instance="$instance", device!="lo"}[$__rate_interval])',
                  'TX {{device}}',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: stackedBarTimeSeriesPanel({
              title: 'Network Errors & Drops',
              description: 'NIC receive/transmit error and packet drop counts per bucket (min 5m interval, reset-safe bucketDelta; non-zero indicates bad cables, ring-buffer exhaustion, or Tailscale/VLAN drops).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              unit: 'short',
              axisLabel: 'errors / bucket',
              decimals: 0,
              noValue: 'No events in results',
              overrides: [
                fixedColorByRegexp('/^RX errs /', PALETTE.error),
                fixedColorByRegexp('/^RX drop /', PALETTE.warn),
                fixedColorByRegexp('/^TX errs /', PALETTE.crit),
                fixedColorByRegexp('/^TX drop /', PALETTE.info),
              ],
              targets: [
                promRangeQuery(
                  `(${bucketDelta('node_network_receive_errs_total', 'instance="$instance", device!="lo"')}) > 0`,
                  'RX errs {{device}}',
                  'A',
                ),
                promRangeQuery(
                  `(${bucketDelta('node_network_receive_drop_total', 'instance="$instance", device!="lo"')}) > 0`,
                  'RX drop {{device}}',
                  'B',
                ),
                promRangeQuery(
                  `(${bucketDelta('node_network_transmit_errs_total', 'instance="$instance", device!="lo"')}) > 0`,
                  'TX errs {{device}}',
                  'C',
                ),
                promRangeQuery(
                  `(${bucketDelta('node_network_transmit_drop_total', 'instance="$instance", device!="lo"')}) > 0`,
                  'TX drop {{device}}',
                  'D',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Storage',
        panels: [
          {
            w: 12,
            h: 7,
            panel: rankedTablePanel({
              title: 'Persistent Filesystems',
              description: 'Byte and inode utilization across persistent mounts (excludes nsPersistence bind mounts; inode % is N/A on btrfs/vfat).',
              datasource: PROMETHEUS_DS,
              sortByHeader: 'Used %',
              excludeFields: ['instance', 'job', 'device'],
              targets: [
                promInstantQuery(
                  `max by (mountpoint, fstype) ((1 - (node_filesystem_avail_bytes{instance="$instance", ${FS_FILTER}} / node_filesystem_size_bytes{instance="$instance", ${FS_FILTER}})) * 100)`,
                  undefined,
                  'A',
                ),
                promInstantQuery(
                  `max by (mountpoint, fstype) ((1 - (node_filesystem_files_free{instance="$instance", ${FS_FILTER}} / (node_filesystem_files{instance="$instance", ${FS_FILTER}} > 0))) * 100)`,
                  undefined,
                  'B',
                ),
                promInstantQuery(
                  `max by (mountpoint, fstype) (node_filesystem_avail_bytes{instance="$instance", ${FS_FILTER}})`,
                  undefined,
                  'C',
                ),
                promInstantQuery(
                  `max by (mountpoint, fstype) (node_filesystem_size_bytes{instance="$instance", ${FS_FILTER}})`,
                  undefined,
                  'D',
                ),
                promInstantQuery(
                  `max by (mountpoint, fstype) (node_filesystem_readonly{instance="$instance", ${FS_FILTER}})`,
                  undefined,
                  'E',
                ),
                promInstantQuery(
                  `max by (mountpoint, fstype) (node_filesystem_device_error{instance="$instance", ${FS_FILTER}})`,
                  undefined,
                  'F',
                ),
              ],
              columns: [
                { field: 'mountpoint', header: 'Mountpoint' },
                { field: 'fstype', header: 'FS', width: 65 },
                {
                  field: 'Value #A',
                  header: 'Used %',
                  width: 85,
                  unit: 'percent',
                  decimals: 1,
                  thresholds: percentThresholds(75, 90),
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #B',
                  header: 'Inode %',
                  width: 80,
                  unit: 'percent',
                  decimals: 1,
                  noValue: 'N/A',
                  thresholds: percentThresholds(75, 90),
                },
                { field: 'Value #C', header: 'Avail', width: 80, unit: 'bytes', decimals: 1 },
                { field: 'Value #D', header: 'Size', width: 80, unit: 'bytes', decimals: 1 },
                {
                  field: 'Value #E',
                  header: 'RO',
                  width: 55,
                  mappings: FS_FLAG_MAPPINGS,
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
                {
                  field: 'Value #F',
                  header: 'Err',
                  width: 55,
                  mappings: FS_FLAG_MAPPINGS,
                  cellDisplayMode: common.TableCellDisplayMode.ColorBackground,
                },
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Disk Throughput (Read ↑ / Write ↓)',
              description: 'Physical block device read (positive) and write (mirrored negative) byte rates.',
              datasource: PROMETHEUS_DS,
              unit: 'Bps',
              min: null,
              overrides: [negateYByRegexp('/^Write /')],
              targets: [
                promRangeQuery(
                  `rate(node_disk_read_bytes_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval])`,
                  'Read {{device}}',
                  'A',
                ),
                promRangeQuery(
                  `rate(node_disk_written_bytes_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval])`,
                  'Write {{device}}',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Disk I/O Utilization %',
              description: 'Percentage of wall-clock time each block device spent servicing I/O requests.',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              min: 0,
              decimals: 2,
              targets: [
                promRangeQuery(
                  `rate(node_disk_io_time_seconds_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval]) * 100`,
                  '{{device}}',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Disk I/O Latency (await Read ↑ / Write ↓)',
              description: 'Average read (positive) and write (mirrored negative) request latency in ms. Sustained values >100ms indicate storage stalls.',
              datasource: PROMETHEUS_DS,
              unit: 'ms',
              min: null,
              decimals: 1,
              overrides: [negateYByRegexp('/^Write /')],
              targets: [
                promRangeQuery(
                  `rate(node_disk_read_time_seconds_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval]) * 1000 / (rate(node_disk_reads_completed_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval]) > 0)`,
                  'Read {{device}}',
                  'A',
                ),
                promRangeQuery(
                  `rate(node_disk_write_time_seconds_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval]) * 1000 / (rate(node_disk_writes_completed_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval]) > 0)`,
                  'Write {{device}}',
                  'B',
                ),
              ],
            }),
          },
        ],
      },
      {
        title: 'Thermals & Systemd Details',
        collapsed: true,
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Temperatures',
              description: 'Consolidated SoC/ACPI thermal zones and distinct hardware sensors such as NVMe (populates on physical hosts like m1s).',
              datasource: PROMETHEUS_DS,
              unit: 'celsius',
              decimals: 1,
              noValue: 'No thermal sensors exposed',
              targets: [
                promRangeQuery(
                  'node_thermal_zone_temp{instance="$instance"}',
                  '{{type}} (zone {{zone}})',
                  'A',
                ),
                promRangeQuery(
                  'node_hwmon_temp_celsius{instance="$instance", chip!~"thermal_thermal_zone.*"}',
                  '{{chip}} {{sensor}}',
                  'B',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: rankedTablePanel({
              title: 'Failed Systemd Units',
              description: 'Units currently in failed state. Click a unit to search its logs in Logs — System & Containers.',
              datasource: PROMETHEUS_DS,
              sortByHeader: false,
              excludeFields: ['instance', 'job'],
              noValue: '0 (Healthy)',
              target: promInstantQuery('node_systemd_unit_state{instance="$instance", state="failed"} == 1'),
              columns: [
                {
                  field: 'name',
                  header: 'Unit',
                  dataLinks: [
                    drilldownLink({
                      title: 'Inspect unit logs',
                      targetUid: 'logs-system',
                      setVars: {
                        log_source: { source: 'static', value: 'host' },
                        search: { source: 'field', key: 'Unit' },
                      },
                      preserveVars: ['instance'],
                    }),
                  ],
                },
                { field: 'Value', header: 'Failed', width: 85, decimals: 0 },
              ],
            }),
          },
        ],
      },
      {
        title: 'Host Diagnostics',
        collapsed: true,
        panels: [
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Disk IOPS (Read ↑ / Write ↓) & Queue Depth',
              description: 'Random I/O operations/sec (left axis) and weighted I/O queue depth (right axis).',
              datasource: PROMETHEUS_DS,
              unit: 'iops',
              min: null,
              legendPlacement: common.LegendPlacement.Bottom,
              overrides: [
                negateYByRegexp('/^Write /'),
                {
                  matcher: { id: 'byRegexp', options: '/^Queue /' },
                  properties: [
                    { id: 'custom.axisPlacement', value: common.AxisPlacement.Right },
                    { id: 'unit', value: 'short' },
                  ],
                },
              ],
              targets: [
                promRangeQuery(
                  `rate(node_disk_reads_completed_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval])`,
                  'Read {{device}}',
                  'A',
                ),
                promRangeQuery(
                  `rate(node_disk_writes_completed_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval])`,
                  'Write {{device}}',
                  'B',
                ),
                promRangeQuery(
                  `rate(node_disk_io_time_weighted_seconds_total{instance="$instance", ${DISK_FILTER}}[$__rate_interval])`,
                  'Queue {{device}}',
                  'C',
                ),
              ],
            }),
          },
          {
            w: 12,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Conntrack Utilization % & Open File Descriptors',
              description: 'Netfilter conntrack usage % (left axis) and allocated file descriptors (right axis; modern Linux sets file-max to int64 max so raw count is plotted).',
              datasource: PROMETHEUS_DS,
              unit: 'percent',
              min: 0,
              decimals: 2,
              legendPlacement: common.LegendPlacement.Bottom,
              overrides: [
                {
                  matcher: { id: 'byName', options: 'Open FDs' },
                  properties: [
                    { id: 'custom.axisPlacement', value: common.AxisPlacement.Right },
                    { id: 'unit', value: 'short' },
                  ],
                },
              ],
              targets: [
                promRangeQuery(
                  '(node_nf_conntrack_entries{instance="$instance"} / (node_nf_conntrack_entries_limit{instance="$instance"} > 0)) * 100',
                  'Conntrack %',
                  'A',
                ),
                promRangeQuery('node_filefd_allocated{instance="$instance"}', 'Open FDs', 'B'),
              ],
            }),
          },
          {
            w: 8,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'TCP Retransmits',
              description: 'Kernel TCP segment retransmission rate (min 5m interval, thin unfilled line; kept separate from rare listen drops/errors so high retransmit volume does not flatten them).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              lineWidth: 1,
              fillOpacity: 0,
              unit: 'short',
              axisLabel: 'segments/s',
              decimals: 2,
              softMax: 1,
              legendPlacement: common.LegendPlacement.Bottom,
              overrides: [fixedColorByName('RetransSegs/s', PALETTE.warn)],
              targets: [
                promRangeQuery(
                  'rate(node_netstat_Tcp_RetransSegs{instance="$instance"}[$__interval])',
                  'RetransSegs/s',
                  'A',
                ),
              ],
            }),
          },
          {
            w: 8,
            h: 7,
            panel: stackedBarTimeSeriesPanel({
              title: 'TCP Listen Drops & Errors',
              description: 'Rare kernel TCP listen-queue drop/overflow and input error counts per bucket (min 5m interval, reset-safe bucketDelta).',
              datasource: PROMETHEUS_DS,
              interval: '5m',
              unit: 'short',
              axisLabel: 'events / bucket',
              decimals: 0,
              noValue: 'No events in results',
              legendPlacement: common.LegendPlacement.Bottom,
              overrides: [
                fixedColorByName('ListenDrops', PALETTE.error),
                fixedColorByName('ListenOverflows', PALETTE.crit),
                fixedColorByName('TcpInErrs', PALETTE.warn),
              ],
              targets: [
                promRangeQuery(
                  `(${bucketDelta('node_netstat_TcpExt_ListenDrops', 'instance="$instance"')}) > 0`,
                  'ListenDrops',
                  'A',
                ),
                promRangeQuery(
                  `(${bucketDelta('node_netstat_TcpExt_ListenOverflows', 'instance="$instance"')}) > 0`,
                  'ListenOverflows',
                  'B',
                ),
                promRangeQuery(
                  `(${bucketDelta('node_netstat_Tcp_InErrs', 'instance="$instance"')}) > 0`,
                  'TcpInErrs',
                  'C',
                ),
              ],
            }),
          },
          {
            w: 8,
            h: 7,
            panel: lineTimeSeriesPanel({
              title: 'Runnable vs. I/O-Blocked Processes',
              description: 'Distinguishes CPU-bound load (runnable) from disk/I/O-bound load (blocked).',
              datasource: PROMETHEUS_DS,
              decimals: 0,
              legendPlacement: common.LegendPlacement.Bottom,
              overrides: [
                fixedColorByName('Runnable', PALETTE.ok),
                fixedColorByName('I/O Blocked', PALETTE.error),
              ],
              targets: [
                promRangeQuery('node_procs_running{instance="$instance"}', 'Runnable', 'A'),
                promRangeQuery('node_procs_blocked{instance="$instance"}', 'I/O Blocked', 'B'),
              ],
            }),
          },
        ],
      },
    ],
  });
}
