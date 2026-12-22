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

/**
 * Validates a compiled Grafana dashboard model before writing JSON:
 * - Non-empty uid, title, and panels
 * - Unique positive integer panel IDs across top-level and collapsed row children
 * - Valid 24-column gridPos bounds and zero overlapping cells (top-level and inside collapsed rows)
 * - Non-empty target expressions, standardized datasource variable refs, and no legacy variable names
 * - No `${__all_variables}` footgun in panel default or column-override data links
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

  const seenIds = new Set<number>();
  const topLevelPlaced: PositionedPanel[] = [];

  const checkLinks = (links: readonly { title?: string; url?: string }[], panelLabel: string): void => {
    for (const link of links) {
      if (typeof link.url === 'string' && link.url.includes('${__all_variables}')) {
        errors.push(
          `Panel ${panelLabel} dataLink "${link.title ?? '<untitled>'}" uses \${__all_variables} (causes var duplication); use explicit preserveVars instead.`,
        );
      }
    }
  };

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
    if (targets.length === 0) {
      errors.push(`Panel ${label} has no query targets.`);
    } else {
      for (const tgt of targets) {
        const raw = tgt as unknown as Record<string, unknown>;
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
        }
      }
    }

    checkLinks(panel.fieldConfig?.defaults?.links ?? [], label);
    for (const ov of panel.fieldConfig?.overrides ?? []) {
      for (const prop of ov.properties ?? []) {
        if (prop.id === 'links' && Array.isArray(prop.value)) {
          checkLinks(prop.value as Array<{ title?: string; url?: string }>, label);
        }
      }
    }
  };

  for (const item of panels) {
    checkPanel(item, topLevelPlaced);
  }

  checkPairwiseOverlaps(topLevelPlaced, 'top-level', errors);

  const variables = dash.templating?.list ?? [];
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
        const hasPositiveMatcher = /(?:^|[{,\s])[a-zA-Z_][a-zA-Z0-9_]*=(?:"[^"]+"|~"(?:[^"]|\\")+")/.test(q.stream);
        if (!hasPositiveMatcher) {
          errors.push(
            `Loki variable "$${v.name}" stream selector ${q.stream} has no positive matcher (= or =~); Loki will reject it with HTTP 400.`,
          );
        }
      }
    } else if (dsType === 'prometheus') {
      const q = v.query as Record<string, unknown> | undefined;
      if (!q || typeof q !== 'object' || q.qryType !== 1 || typeof q.query !== 'string' || q.query.trim() === '') {
        errors.push(
          `Prometheus query variable "$${v.name}" must use structured object { qryType: 1, query, refId }.`,
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
