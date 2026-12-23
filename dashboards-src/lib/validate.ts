import * as dashboard from '@grafana/grafana-foundation-sdk/dashboard';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

interface PositionedPanel {
  id: number;
  title: string;
  type: string;
  gridPos: dashboard.GridPos;
}

const ALLOWED_DATASOURCE_UIDS = new Set(['${ds_loki}', '${ds_prometheus}']);
const LEGACY_VAR_PATTERN =
  /\$(?:node|pod|DS_LOKI|DS_PROMETHEUS|rate|interval)\b|\$\{(?:node|pod|DS_LOKI|DS_PROMETHEUS|rate|interval)(?:[:}])/;
const VAR_REF_PATTERN =
  /(?<!\$)\$(?:\{([a-zA-Z_][a-zA-Z0-9_]*)(?:[:.][^}]*)?\}|([a-zA-Z_][a-zA-Z0-9_]*))/g;
const BUILTIN_VARS = new Set([
  '__range',
  '__range_s',
  '__range_ms',
  '__interval',
  '__interval_ms',
  '__rate_interval',
  '__auto',
  '__from',
  '__to',
  '__all',
  '__url_time_range',
  '__dashboard',
  '__org',
  '__user',
  '__series',
  '__field',
  '__data',
  '__name__',
  '__timezone',
  '__value',
]);

function checkPairwiseOverlaps(placed: readonly PositionedPanel[], scope: string, errors: string[]): void {
  // O(N^2) pairwise overlap check on 24-column grid (N <= ~50)
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i]!;
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j]!;
      const xOverlap = a.gridPos.x < b.gridPos.x + b.gridPos.w && b.gridPos.x < a.gridPos.x + a.gridPos.w;
      const yOverlap = a.gridPos.y < b.gridPos.y + b.gridPos.h && b.gridPos.y < a.gridPos.y + a.gridPos.h;
      if (xOverlap && yOverlap) {
        errors.push(
          `Grid overlap (${scope}) between panel #${a.id} "${a.title}" (${a.gridPos.x},${a.gridPos.y},${a.gridPos.w}x${a.gridPos.h}) and panel #${b.id} "${b.title}" (${b.gridPos.x},${b.gridPos.y},${b.gridPos.w}x${b.gridPos.h}).`,
        );
      }
    }
  }
}

const POSITIVE_STREAM_MATCHER = /(?:^|[{,\s])[a-zA-Z_][a-zA-Z0-9_]*=(?:"[^"]+"|~"(?:[^"]|\\")+")/;

function checkCanvasEndpoints(
  node: unknown,
  declaredVars: ReadonlySet<string>,
  contextLabel: string,
  errors: string[],
): void {
  if (!node || typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const config = obj.config as Record<string, unknown> | undefined;
  const api = config?.api as Record<string, unknown> | undefined;
  if (typeof api?.endpoint === 'string') {
    const elName = typeof obj.name === 'string' ? obj.name : '<unnamed>';
    collectUndefinedVars(
      api.endpoint,
      declaredVars,
      `${contextLabel} canvas button "${elName}" api.endpoint`,
      errors,
    );
  }
  if (Array.isArray(obj.elements)) {
    for (const child of obj.elements) {
      checkCanvasEndpoints(child, declaredVars, contextLabel, errors);
    }
  }
}

function checkLokiPanelSelectors(
  expr: string,
  contextLabel: string,
  errors: string[],
): void {
  for (const match of expr.matchAll(/\{([^{}]*)\}/g)) {
    const inner = match[1] ?? '';
    if (!inner.includes('=') && !inner.includes('!~')) continue;
    if (!POSITIVE_STREAM_MATCHER.test(inner)) {
      errors.push(
        `${contextLabel} Loki stream selector {${inner}} has no positive matcher (= or =~); Loki will reject it with HTTP 400.`,
      );
    }
  }
}

function collectUndefinedVars(
  text: string,
  declaredVars: ReadonlySet<string>,
  context: string,
  errors: string[],
): void {
  for (const match of text.matchAll(VAR_REF_PATTERN)) {
    const name = match[1] ?? match[2];
    if (!name || BUILTIN_VARS.has(name) || declaredVars.has(name)) {
      continue;
    }
    errors.push(`${context} references undefined template variable "$${name}".`);
  }
}

/**
 * Validates a compiled Grafana dashboard model structurally before writing JSON:
 * - Non-empty uid, title, and panels
 * - Unique positive integer panel IDs across top-level and collapsed row children
 * - Valid 24-column gridPos bounds and zero overlapping cells (top-level and inside collapsed rows)
 * - Non-empty target expressions, unique refIds per panel, standardized datasource refs, and no legacy vars
 * - Undefined template variable references across queries, variable definitions, and links
 * - Table `sortBy` headers and `Value #X` column renames match declared columns and target refIds
 * - No `${__all_variables}` footgun in dashboard, panel default, or column-override data links
 * - Structured Loki (`type: 1`) and Prometheus (`qryType: 1`) query variables
 */
export function validateDashboard(dash: dashboard.Dashboard): ValidationResult {
  const errors: string[] = [];

  if (!dash.uid || dash.uid.trim() === '') {
    errors.push('Dashboard is missing a non-empty `uid`.');
  }
  if (!dash.title || dash.title.trim() === '') {
    errors.push('Dashboard is missing a non-empty `title`.');
  }

  const panels = dash.panels ?? [];
  if (panels.length === 0) {
    errors.push(`Dashboard "${dash.uid ?? 'unknown'}" has no panels.`);
    return { valid: false, errors };
  }

  const variables = dash.templating?.list ?? [];
  const declaredVars = new Set<string>();
  for (const v of variables) {
    if (v.name) {
      declaredVars.add(v.name);
    }
  }

  const seenIds = new Set<number>();
  const topLevelPlaced: PositionedPanel[] = [];

  const checkLinks = (links: readonly { title?: string; url?: string }[], contextLabel: string): void => {
    for (const link of links) {
      if (typeof link.url !== 'string') continue;
      if (link.url.includes('${__all_variables}')) {
        errors.push(
          `${contextLabel} dataLink "${link.title ?? '<untitled>'}" uses \${__all_variables} (causes var duplication); use explicit preserveVars instead.`,
        );
      }
      collectUndefinedVars(
        link.url,
        declaredVars,
        `${contextLabel} dataLink "${link.title ?? '<untitled>'}"`,
        errors,
      );
    }
  };

  checkLinks(dash.links ?? [], 'Dashboard');

  const checkPanel = (
    item: dashboard.Panel | dashboard.RowPanel,
    placedCollector: PositionedPanel[],
  ): void => {
    const label = `"${item.title ?? '<untitled>'}" (type=${item.type ?? 'unknown'})`;

    if (typeof item.id !== 'number' || !Number.isInteger(item.id) || item.id <= 0) {
      errors.push(`Panel ${label} has invalid id=${String(item.id)}.`);
    } else if (seenIds.has(item.id)) {
      errors.push(`Duplicate panel id=${item.id} on panel ${label}.`);
    } else {
      seenIds.add(item.id);
    }

    const gp = item.gridPos;
    if (!gp) {
      errors.push(`Panel ${label} is missing gridPos.`);
    } else {
      if (gp.x < 0 || gp.x >= 24) {
        errors.push(`Panel ${label} has out-of-bounds gridPos.x=${gp.x}.`);
      }
      if (gp.w < 1 || gp.x + gp.w > 24) {
        errors.push(`Panel ${label} exceeds 24 columns (x=${gp.x}, w=${gp.w}).`);
      }
      if (gp.y < 0 || gp.h < 1) {
        errors.push(`Panel ${label} has invalid gridPos.y=${gp.y} or h=${gp.h}.`);
      } else if (typeof item.id === 'number') {
        placedCollector.push({
          id: item.id,
          title: item.title ?? '<untitled>',
          type: item.type ?? 'unknown',
          gridPos: gp,
        });
      }
    }

    if (item.type === 'row') {
      const rowPanel = item as dashboard.RowPanel;
      const rowChildrenPlaced: PositionedPanel[] = [];
      for (const child of rowPanel.panels ?? []) {
        checkPanel(child, rowChildrenPlaced);
      }
      checkPairwiseOverlaps(rowChildrenPlaced, `collapsed row "${item.title ?? '<untitled>'}"`, errors);
      return;
    }

    const panel = item as dashboard.Panel;
    const panelDsUid = (panel.datasource as { uid?: string } | undefined)?.uid;
    if (!panelDsUid || !ALLOWED_DATASOURCE_UIDS.has(panelDsUid)) {
      errors.push(
        `Panel ${label} datasource uid "${String(panelDsUid)}" must reference \${ds_loki} or \${ds_prometheus}.`,
      );
    }

    const targets = panel.targets ?? [];
    const targetRefIds = new Set<string>();
    if (targets.length === 0) {
      errors.push(`Panel ${label} has no query targets.`);
    } else {
      for (const tgt of targets) {
        const raw = tgt as unknown as Record<string, unknown>;
        const refId = typeof raw.refId === 'string' ? raw.refId : undefined;
        if (!refId || refId.trim() === '') {
          errors.push(`Panel ${label} has a target with an empty \`refId\`.`);
        } else if (targetRefIds.has(refId)) {
          errors.push(`Panel ${label} has duplicate target refId="${refId}".`);
        } else {
          targetRefIds.add(refId);
        }
        const tgtDsUid = (raw.datasource as { uid?: string } | undefined)?.uid;
        if (tgtDsUid && !ALLOWED_DATASOURCE_UIDS.has(tgtDsUid)) {
          errors.push(
            `Panel ${label} target datasource uid "${tgtDsUid}" must reference \${ds_loki} or \${ds_prometheus}.`,
          );
        }
        const expr = raw.expr;
        if (typeof expr !== 'string' || expr.trim() === '') {
          errors.push(`Panel ${label} has a target with an empty \`expr\`.`);
        } else {
          const legacyMatch = expr.match(LEGACY_VAR_PATTERN);
          if (legacyMatch) {
            errors.push(
              `Panel ${label} target uses legacy variable "${legacyMatch[0]}"; use standardized suite variables (\`instance\`, \`ds_loki\`, \`ds_prometheus\`, \`$__rate_interval\`, \`$__interval\`).`,
            );
          }
          collectUndefinedVars(expr, declaredVars, `Panel ${label} target "${refId ?? '?'}"`, errors);
          const effectiveDsUid = tgtDsUid ?? panelDsUid;
          if (effectiveDsUid === '${ds_loki}') {
            checkLokiPanelSelectors(expr, `Panel ${label} target "${refId ?? '?'}"`, errors);
          }
        }
      }
    }

    if (panel.type === 'canvas') {
      const root = (panel.options as { root?: unknown } | undefined)?.root;
      checkCanvasEndpoints(root, declaredVars, `Panel ${label}`, errors);
    }

    if (panel.type === 'table') {
      const organize = (panel.transformations ?? []).find((t) => t.id === 'organize');
      const orgOpts = organize?.options as
        | {
            renameByName?: Record<string, string>;
            indexByName?: Record<string, number>;
            excludeByName?: Record<string, boolean>;
          }
        | undefined;
      if (orgOpts) {
        const renameByName = orgOpts.renameByName ?? {};
        const visibleHeaders = new Set<string>(Object.values(renameByName));
        for (const key of Object.keys(renameByName)) {
          const valRefMatch = key.match(/^Value #([A-Za-z0-9_]+)$/);
          if (valRefMatch && valRefMatch[1] && !targetRefIds.has(valRefMatch[1])) {
            errors.push(
              `Table panel ${label} column "${renameByName[key]}" references "${key}", but no target has refId="${valRefMatch[1]}".`,
            );
          }
        }
        const sortBy = (panel.options as { sortBy?: Array<{ displayName?: string }> } | undefined)?.sortBy ?? [];
        for (const entry of sortBy) {
          if (entry.displayName && !visibleHeaders.has(entry.displayName)) {
            errors.push(
              `Table panel ${label} sortBy displayName "${entry.displayName}" does not match any column header.`,
            );
          }
        }
      }
    }

    checkLinks(panel.fieldConfig?.defaults?.links ?? [], `Panel ${label}`);
    for (const ov of panel.fieldConfig?.overrides ?? []) {
      for (const prop of ov.properties ?? []) {
        if (prop.id === 'links' && Array.isArray(prop.value)) {
          checkLinks(prop.value as Array<{ title?: string; url?: string }>, `Panel ${label}`);
        }
      }
    }
  };

  for (const item of panels) {
    checkPanel(item, topLevelPlaced);
  }

  checkPairwiseOverlaps(topLevelPlaced, 'top-level', errors);

  for (const v of variables) {
    if (v.type !== 'query') continue;
    const dsType = (v.datasource as { type?: string } | undefined)?.type;
    if (dsType === 'loki') {
      const q = v.query as Record<string, unknown> | undefined;
      if (!q || typeof q !== 'object' || q.type !== 1 || typeof q.label !== 'string' || q.label.trim() === '') {
        errors.push(
          `Loki query variable "$${v.name}" must use structured object { refId, type: 1, label, stream } (legacy label_values strings return empty in Grafana 12/13).`,
        );
      }
      if (v.name === 'instance' && v.includeAll && v.allValue === '.*') {
        errors.push(
          `Variable "$instance" must use allValue=".+" (not ".*") so Loki queries always have a non-empty-compatible matcher.`,
        );
      }
      if (q && typeof q.stream === 'string' && q.stream.trim() !== '') {
        // Loki rejects stream selectors containing only negative matchers (!= / !~)
        if (!POSITIVE_STREAM_MATCHER.test(q.stream)) {
          errors.push(
            `Loki variable "$${v.name}" stream selector ${q.stream} has no positive matcher (= or =~); Loki will reject it with HTTP 400.`,
          );
        }
        collectUndefinedVars(q.stream, declaredVars, `Loki variable "$${v.name}" stream`, errors);
      }
    } else if (dsType === 'prometheus') {
      const q = v.query as Record<string, unknown> | undefined;
      if (!q || typeof q !== 'object' || q.qryType !== 1 || typeof q.query !== 'string' || q.query.trim() === '') {
        errors.push(
          `Prometheus query variable "$${v.name}" must use structured object { qryType: 1, query, refId }.`,
        );
      } else {
        collectUndefinedVars(q.query, declaredVars, `Prometheus variable "$${v.name}" query`, errors);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
