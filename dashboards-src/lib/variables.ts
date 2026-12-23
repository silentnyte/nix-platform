import * as cog from '@grafana/grafana-foundation-sdk/cog';
import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';
import { LOKI_DS, PROMETHEUS_DS } from './registry';

export type VariableBuilder = cog.Builder<dashboard.VariableModel>;

/** Hidden Loki datasource variable pinned to provisioned uid "loki". */
export function lokiDatasourceVar(): VariableBuilder {
  return new dashboard.DatasourceVariableBuilder('ds_loki')
    .label('Loki')
    .type('loki')
    .hide(dashboard.VariableHide.HideVariable)
    .current({ selected: true, text: 'Loki', value: 'loki' });
}

/** Hidden Prometheus datasource variable pinned to provisioned uid "prometheus". */
export function prometheusDatasourceVar(): VariableBuilder {
  return new dashboard.DatasourceVariableBuilder('ds_prometheus')
    .label('Prometheus')
    .type('prometheus')
    .hide(dashboard.VariableHide.HideVariable)
    .current({ selected: true, text: 'Prometheus', value: 'prometheus' });
}

export interface LokiQueryVarOptions {
  name: string;
  label: string;
  /** Indexed Loki stream label name to enumerate (e.g. "instance", "service_name", "status_class"). */
  lokiLabel: string;
  /** Optional Loki stream selector scoping the label lookup (e.g. '{job="traefik-access", instance=~"$instance"}'). */
  stream?: string;
  multi?: boolean;
  includeAll?: boolean;
  /**
   * Regex used when "All" is selected. Defaults to ".+" (NOT ".*") because Loki
   * rejects queries where every stream matcher is empty-compatible.
   */
  allValue?: string;
  allowCustomValue?: boolean;
  hide?: dashboard.VariableHide;
}

/**
 * Cascading Loki label-values variable using Grafana's structured Loki variable object
 * (`type: 1`, `label`, `stream`, `refId: "LokiVariableQueryEditor-VariableQuery"`).
 * Legacy `{ query: "label_values(...)" }` objects return empty in Grafana 12/13.
 */
export function lokiQueryVar(opts: LokiQueryVarOptions): VariableBuilder {
  const stream = opts.stream ?? '';
  const definition = stream ? `label_values(${stream}, ${opts.lokiLabel})` : `label_values(${opts.lokiLabel})`;

  const builder = new dashboard.QueryVariableBuilder(opts.name)
    .label(opts.label)
    .datasource(LOKI_DS)
    .query({
      refId: 'LokiVariableQueryEditor-VariableQuery',
      type: 1,
      label: opts.lokiLabel,
      stream,
    })
    .definition(definition)
    .refresh(dashboard.VariableRefresh.OnTimeRangeChanged)
    .sort(dashboard.VariableSort.AlphabeticalAsc)
    .multi(opts.multi ?? true)
    .includeAll(opts.includeAll ?? true)
    .allValue(opts.allValue ?? '.+')
    .allowCustomValue(opts.allowCustomValue ?? false)
    .current({ selected: true, text: 'All', value: '$__all' });

  if (opts.hide !== undefined) {
    builder.hide(opts.hide);
  }
  return builder;
}

export interface QueryVarOptions {
  name: string;
  label: string;
  query: string;
  multi?: boolean;
  includeAll?: boolean;
  allValue?: string;
  allowCustomValue?: boolean;
  hide?: dashboard.VariableHide;
}

/** Cascading Prometheus label_values(...) variable (used for medium-cardinality Loki metadata dropdowns & metrics dashboards). */
export function prometheusQueryVar(opts: QueryVarOptions): VariableBuilder {
  const includeAll = opts.includeAll ?? true;
  const builder = new dashboard.QueryVariableBuilder(opts.name)
    .label(opts.label)
    .datasource(PROMETHEUS_DS)
    .query({ qryType: 1, query: opts.query, refId: 'PrometheusVariableQuery' })
    .definition(opts.query)
    .refresh(dashboard.VariableRefresh.OnTimeRangeChanged)
    .sort(dashboard.VariableSort.AlphabeticalAsc)
    .multi(opts.multi ?? true)
    .includeAll(includeAll)
    .allValue(opts.allValue ?? '.*')
    .allowCustomValue(opts.allowCustomValue ?? true);

  if (includeAll) {
    builder.current({ selected: true, text: 'All', value: '$__all' });
  }

  if (opts.hide !== undefined) {
    builder.hide(opts.hide);
  }
  return builder;
}

/** Standard case-insensitive regex search textbox placed last on every log dashboard. */
export function searchTextBoxVar(label = 'Search / Regex'): VariableBuilder {
  return new dashboard.TextBoxVariableBuilder('search')
    .label(label)
    .defaultValue('')
    .current({ selected: true, text: '', value: '' });
}

/** High-cardinality structured metadata regex filter textbox (defaults to ".*" to match all). */
export function filterTextBoxVar(name: string, label: string, defaultValue = '.*'): VariableBuilder {
  return new dashboard.TextBoxVariableBuilder(name)
    .label(label)
    .defaultValue(defaultValue)
    .current({ selected: true, text: defaultValue, value: defaultValue });
}

export interface CustomVarOption {
  text: string;
  value: string;
}

export interface CustomVarConfig {
  name: string;
  label: string;
  options: readonly CustomVarOption[];
  defaultIndex?: number;
}

/** Single-select custom dropdown variable (e.g. noise filter presets). */
export function customSelectVar(cfg: CustomVarConfig): VariableBuilder {
  const defaultIdx = cfg.defaultIndex ?? 0;
  const def = cfg.options[defaultIdx] ?? cfg.options[0];
  if (!def) {
    throw new Error(`customSelectVar "${cfg.name}" requires at least one option`);
  }

  const queryStr = cfg.options.map((o) => `${o.text} : ${o.value}`).join(', ');

  return new dashboard.CustomVariableBuilder(cfg.name)
    .label(cfg.label)
    .values(queryStr)
    .multi(false)
    .includeAll(false)
    .allowCustomValue(false)
    .options(
      cfg.options.map((o, idx) => ({
        selected: idx === defaultIdx,
        text: o.text,
        value: o.value,
      })),
    )
    .current({ selected: true, text: def.text, value: def.value });
}

/** Hidden constant variable (e.g. Nix-substituted external endpoint URLs). */
export function constantVar(name: string, value: string, label?: string): VariableBuilder {
  const b = new dashboard.ConstantVariableBuilder(name).value(value);
  if (label) {
    b.label(label);
  }
  // ConstantVariableBuilder omits `current`; set it explicitly so read-only provisioned dashboards initialize cleanly
  return {
    build() {
      const built = b.build();
      built.current = { selected: true, text: value, value };
      return built;
    },
  };
}
