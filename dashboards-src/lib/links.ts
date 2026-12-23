import * as cog from '@grafana/grafana-foundation-sdk/cog';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { DASHBOARD_REGISTRY, InstanceVarMode, LEGACY_COMPANIONS, getRegistryEntry } from './registry';

export interface ClickToFilterOptions {
  /** Link title shown in Grafana's click menu (e.g. "Filter by service"). */
  title: string;
  /** Target dashboard variable name to isolate (without leading "var-"). */
  variable: string;
  /**
   * Value source:
   * - "series": time-series panels whose legendFormat is `{{<label>}}` (`${__series.name:percentencode}`)
   * - "label": panels exposing raw frame labels (`${__field.labels.<key>:percentencode}`)
   * - "field": table panels transformed via labelsToFields (`${__data.fields.<key>:percentencode}`)
   */
  source: 'series' | 'label' | 'field';
  /** Label key or table column display name (ignored when source === "series"). */
  key?: string;
  /**
   * Other dashboard variables to preserve in the reload URL.
   * Deliberately avoids `${__all_variables}` so `var-<variable>` is never duplicated or merged with `All`.
   */
  preserveVars: readonly string[];
}

/**
 * Builds a panel DataLink that isolates a clicked series/row value while preserving
 * the active time range and explicitly listed sibling variables.
 */
export function clickToFilterLink(opts: ClickToFilterOptions): dashboard.DashboardLinkBuilder {
  const preserved = opts.preserveVars
    .filter((v) => v !== opts.variable)
    .map((v) => `\${${v}:queryparam}`);

  let clickedExpr: string;
  if (opts.source === 'series') {
    clickedExpr = '${__series.name:percentencode}';
  } else if (opts.source === 'label') {
    clickedExpr = `\${__field.labels.${opts.key}:percentencode}`;
  } else {
    clickedExpr = `\${__data.fields.${opts.key}:percentencode}`;
  }

  const queryParts = ['${__url_time_range}', ...preserved, `var-${opts.variable}=${clickedExpr}`];

  const link = new dashboard.DashboardLinkBuilder(opts.title)
    .type(dashboard.DashboardLinkType.Link)
    .url(`/d/\${__dashboard.uid}?${queryParts.join('&')}`)
    .keepTime(false)
    .includeVars(false)
    .targetBlank(false);

  return link;
}

export type DrilldownVarValue =
  | { source: 'static'; value: string }
  | { source: 'series' }
  | { source: 'label'; key: string }
  | { source: 'field'; key: string };

export interface DrilldownLinkOptions {
  /** Link title shown in Grafana's click menu (e.g. "View container logs"). */
  title: string;
  /** Destination dashboard UID (must exist in DASHBOARD_REGISTRY or LEGACY_COMPANIONS). */
  targetUid: string;
  /** Explicit destination dashboard variables to set (keys without leading "var-"). */
  setVars?: Record<string, DrilldownVarValue>;
  /** Source dashboard variables to carry over via `${<var>:queryparam}` (omits keys already in setVars). */
  preserveVars?: readonly string[];
  targetBlank?: boolean;
}

/**
 * Builds a cross-dashboard DataLink (e.g. metrics -> logs drilldown) while preserving
 * the active time range and explicitly listed variables without `${__all_variables}`.
 */
export function drilldownLink(opts: DrilldownLinkOptions): dashboard.DashboardLinkBuilder {
  const knownTarget =
    DASHBOARD_REGISTRY.some((d) => d.uid === opts.targetUid) || opts.targetUid in LEGACY_COMPANIONS;
  if (!knownTarget) {
    throw new Error(
      `drilldownLink targetUid "${opts.targetUid}" is not registered in DASHBOARD_REGISTRY or LEGACY_COMPANIONS`,
    );
  }

  const setVars = opts.setVars ?? {};
  const setKeys = new Set(Object.keys(setVars));
  const preserved = (opts.preserveVars ?? [])
    .filter((v) => !setKeys.has(v))
    .map((v) => `\${${v}:queryparam}`);

  const explicit = Object.entries(setVars).map(([varName, spec]) => {
    let valExpr: string;
    if (spec.source === 'static') {
      valExpr = encodeURIComponent(spec.value);
    } else if (spec.source === 'series') {
      valExpr = '${__series.name:percentencode}';
    } else if (spec.source === 'label') {
      valExpr = `\${__field.labels.${spec.key}:percentencode}`;
    } else {
      valExpr = `\${__data.fields.${spec.key}:percentencode}`;
    }
    return `var-${varName}=${valExpr}`;
  });

  const queryParts = ['${__url_time_range}', ...preserved, ...explicit];

  return new dashboard.DashboardLinkBuilder(opts.title)
    .type(dashboard.DashboardLinkType.Link)
    .url(`/d/${opts.targetUid}?${queryParts.join('&')}`)
    .keepTime(false)
    .includeVars(false)
    .targetBlank(opts.targetBlank ?? false);
}

/** Wraps a DashboardLinkBuilder so top-bar sibling links render directly in the header instead of hidden inControlsMenu. */
function topBarLink(builder: dashboard.DashboardLinkBuilder): cog.Builder<dashboard.DashboardLink> {
  return {
    build() {
      const built = builder.build();
      delete built.placement;
      return built;
    },
  };
}

/** Omit `var-instance` on multi -> single links so `$__all` (or multiple hosts) is never passed to a single-select variable. */
function shouldPreserveInstance(sourceMode?: InstanceVarMode, targetMode?: InstanceVarMode): boolean {
  return sourceMode !== undefined && targetMode !== undefined && (targetMode === 'multi' || sourceMode === 'single');
}

/**
 * Builds top-of-dashboard navigation links to every sibling in the same suite
 * plus any configured companion dashboards (e.g. metrics <-> logs).
 */
export function createSiblingLinks(currentUid: string): cog.Builder<dashboard.DashboardLink>[] {
  const current = getRegistryEntry(currentUid);
  const links: cog.Builder<dashboard.DashboardLink>[] = [];

  for (const sibling of DASHBOARD_REGISTRY) {
    if (sibling.uid === currentUid || sibling.suite !== current.suite) {
      continue;
    }
    const qs = shouldPreserveInstance(current.instanceVarMode, sibling.instanceVarMode)
      ? '${__url_time_range}&${instance:queryparam}'
      : '${__url_time_range}';

    links.push(
      topBarLink(
        new dashboard.DashboardLinkBuilder(sibling.shortTitle)
          .type(dashboard.DashboardLinkType.Link)
          .icon('doc')
          .url(`/d/${sibling.uid}?${qs}`)
          .keepTime(false)
          .includeVars(false)
          .targetBlank(false),
      ),
    );
  }

  for (const compUid of current.companionUids ?? []) {
    const regComp = DASHBOARD_REGISTRY.find((d) => d.uid === compUid);
    const legacyComp = LEGACY_COMPANIONS[compUid];
    const title = regComp?.shortTitle ?? legacyComp?.title;
    const compInstanceMode = regComp?.instanceVarMode ?? legacyComp?.instanceVarMode;
    if (!title) {
      throw new Error(`Companion UID "${compUid}" referenced by "${currentUid}" is not in DASHBOARD_REGISTRY or LEGACY_COMPANIONS`);
    }

    const qs = shouldPreserveInstance(current.instanceVarMode, compInstanceMode)
      ? '${__url_time_range}&${instance:queryparam}'
      : '${__url_time_range}';

    links.push(
      topBarLink(
        new dashboard.DashboardLinkBuilder(title)
          .type(dashboard.DashboardLinkType.Link)
          .icon('dashboard')
          .url(`/d/${compUid}?${qs}`)
          .keepTime(false)
          .includeVars(false)
          .targetBlank(false),
      ),
    );
  }

  // Compact cross-suite dropdown keeps the header uncluttered as Waves 2-3 add infra & app suites
  links.push(
    topBarLink(
      new dashboard.DashboardLinkBuilder('All Suites')
        .type(dashboard.DashboardLinkType.Dashboards)
        .tags(['suite-v1'])
        .asDropdown(true)
        .keepTime(true)
        .includeVars(false)
        .targetBlank(false),
    ),
  );

  return links;
}
