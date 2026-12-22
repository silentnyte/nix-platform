import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';

/**
 * Okabe-Ito colorblind-safe palette shared across all nix-platform dashboards.
 * Every log and metrics dashboard derives semantic series/threshold colors from here.
 */
export const PALETTE = {
  ok: '#0072B2',    // Deep Blue (2xx / Resolved / Info / Healthy)
  info: '#56B4E9',  // Sky Blue (3xx / Cached / Notice)
  teal: '#009E73',  // Bluish-Green (Conditional / Secondary Healthy)
  warn: '#E69F00',  // Amber-Orange (4xx / Blocked / Warn)
  error: '#D55E00', // Vermilion (5xx / SERVFAIL / Error)
  crit: '#CC79A7',  // Reddish-Purple (Crit / Alert / Emerg / Refused)
  muted: '#8E9297', // Neutral Slate (Debug / CustomDNS / Unclassified)
} as const;

export type PaletteColor = (typeof PALETTE)[keyof typeof PALETTE];

export interface FieldOverrideSpec {
  matcher: dashboard.MatcherConfig;
  properties: dashboard.DynamicConfigValue[];
}

/** Fixed-color override matched by exact series/field name. */
export function fixedColorByName(name: string, color: string): FieldOverrideSpec {
  return {
    matcher: { id: 'byName', options: name },
    properties: [
      {
        id: 'color',
        value: { mode: 'fixed', fixedColor: color },
      },
    ],
  };
}

/** Fixed-color override matched by regular expression on series/field name. */
export function fixedColorByRegexp(regexp: string, color: string): FieldOverrideSpec {
  return {
    matcher: { id: 'byRegexp', options: regexp },
    properties: [
      {
        id: 'color',
        value: { mode: 'fixed', fixedColor: color },
      },
    ],
  };
}

/** Threshold config that keeps a single fixed palette color (for neutral KPI stats). */
export function singleColorThresholds(color: string): dashboard.ThresholdsConfigBuilder {
  return new dashboard.ThresholdsConfigBuilder()
    .mode(dashboard.ThresholdsMode.Absolute)
    .steps([{ color, value: null }]);
}

/** Threshold config for error/failure counts (0 = ok, >= warnAt = warn, >= errorAt = error). */
export function severityThresholds(warnAt: number, errorAt: number): dashboard.ThresholdsConfigBuilder {
  return new dashboard.ThresholdsConfigBuilder()
    .mode(dashboard.ThresholdsMode.Absolute)
    .steps([
      { color: PALETTE.ok, value: null },
      { color: PALETTE.warn, value: warnAt },
      { color: PALETTE.error, value: errorAt },
    ]);
}

/** Threshold config for 0-100% resource saturation (CPU, RAM, Disk). */
export function percentThresholds(warnAt = 75, errorAt = 90): dashboard.ThresholdsConfigBuilder {
  return severityThresholds(warnAt, errorAt);
}

/** Mirrored negative-Y transform override by exact series name (e.g. Network TX, Disk Write). */
export function negateYByName(name: string): FieldOverrideSpec {
  return {
    matcher: { id: 'byName', options: name },
    properties: [{ id: 'custom.transform', value: 'negative-Y' }],
  };
}

/** Mirrored negative-Y transform override by series name regexp (e.g. `/^TX |Write$/`). */
export function negateYByRegexp(regexp: string): FieldOverrideSpec {
  return {
    matcher: { id: 'byRegexp', options: regexp },
    properties: [{ id: 'custom.transform', value: 'negative-Y' }],
  };
}

/** Fixed FieldColorBuilder for single-series panels (e.g. ranked bar gauges). */
export function fixedFieldColor(color: string): dashboard.FieldColorBuilder {
  return new dashboard.FieldColorBuilder()
    .mode(dashboard.FieldColorModeId.Fixed)
    .fixedColor(color);
}

/** Semantic color overrides for canonical journal log levels. */
export function severityOverrides(): FieldOverrideSpec[] {
  return [
    fixedColorByRegexp('/^(emerg|alert|crit)$/', PALETTE.crit),
    fixedColorByRegexp('/^(error|err)$/', PALETTE.error),
    fixedColorByRegexp('/^(warn|warning)$/', PALETTE.warn),
    fixedColorByName('notice', PALETTE.info),
    fixedColorByName('info', PALETTE.ok),
    fixedColorByName('debug', PALETTE.muted),
  ];
}

/** Semantic color overrides for Traefik HTTP status classes. */
export function httpStatusOverrides(): FieldOverrideSpec[] {
  return [
    fixedColorByName('2xx', PALETTE.ok),
    fixedColorByName('3xx', PALETTE.info),
    fixedColorByName('4xx', PALETTE.warn),
    fixedColorByName('5xx', PALETTE.error),
    fixedColorByName('unknown', PALETTE.muted),
  ];
}

/** Semantic color overrides for Blocky DNS response types. */
export function dnsResponseTypeOverrides(): FieldOverrideSpec[] {
  return [
    fixedColorByName('RESOLVED', PALETTE.ok),
    fixedColorByName('CACHED', PALETTE.info),
    fixedColorByName('BLOCKED', PALETTE.warn),
    fixedColorByName('CONDITIONAL', PALETTE.teal),
    fixedColorByName('CUSTOMDNS', PALETTE.muted),
    fixedColorByName('SPECIAL', PALETTE.crit),
  ];
}

/** Semantic color overrides for DNS response codes (RCODEs). */
export function dnsResponseCodeOverrides(): FieldOverrideSpec[] {
  return [
    fixedColorByName('NOERROR', PALETTE.ok),
    fixedColorByName('NXDOMAIN', PALETTE.warn),
    fixedColorByName('SERVFAIL', PALETTE.error),
    fixedColorByName('REFUSED', PALETTE.crit),
  ];
}
