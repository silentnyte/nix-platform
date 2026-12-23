import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DASHBOARDS } from './dashboards';
import { DASHBOARD_REGISTRY, getRegistryEntry } from './lib/registry';
import { validateDashboard } from './lib/validate';

const WORKSPACE_ROOT = resolve(__dirname, '..');
const checkMode = process.argv.includes('--check');

let hasErrors = false;

if (DASHBOARDS.length === 0) {
  console.log(
    checkMode
      ? 'Check passed: 0 dashboards registered yet (SDK base ready).'
      : 'Build skipped: 0 dashboards registered yet (SDK base ready).',
  );
  process.exit(0);
}

// Enforce 1:1 parity, unique UIDs, and unique outputPaths between DASHBOARD_REGISTRY and compiled DASHBOARDS
const registryUids = new Set<string>();
const registryOutputPaths = new Map<string, string>();
for (const entry of DASHBOARD_REGISTRY) {
  if (registryUids.has(entry.uid)) {
    console.error(`ERROR: Duplicate uid "${entry.uid}" in DASHBOARD_REGISTRY.`);
    hasErrors = true;
  }
  registryUids.add(entry.uid);

  const existingUid = registryOutputPaths.get(entry.outputPath);
  if (existingUid) {
    console.error(
      `ERROR: Duplicate outputPath "${entry.outputPath}" shared by "${existingUid}" and "${entry.uid}".`,
    );
    hasErrors = true;
  } else {
    registryOutputPaths.set(entry.outputPath, entry.uid);
  }
}

const dashboardUids = new Set<string>();
for (const entry of DASHBOARDS) {
  if (dashboardUids.has(entry.uid)) {
    console.error(`ERROR: Duplicate uid "${entry.uid}" in DASHBOARDS.`);
    hasErrors = true;
  }
  dashboardUids.add(entry.uid);
}

for (const uid of registryUids) {
  if (!dashboardUids.has(uid)) {
    console.error(`ERROR: Registry uid "${uid}" has no corresponding entry in dashboards/index.ts.`);
    hasErrors = true;
  }
}

for (const uid of dashboardUids) {
  if (!registryUids.has(uid)) {
    console.error(`ERROR: Dashboard uid "${uid}" is missing from DASHBOARD_REGISTRY.`);
    hasErrors = true;
  }
}

if (hasErrors) {
  process.exit(1);
}

for (const entry of DASHBOARDS) {
  const reg = getRegistryEntry(entry.uid);
  const model = entry.build();

  if (model.uid !== reg.uid) {
    console.error(`ERROR [${entry.uid}]: Built model uid "${model.uid}" does not match registry uid "${reg.uid}".`);
    hasErrors = true;
    continue;
  }

  const validation = validateDashboard(model);
  if (!validation.valid) {
    console.error(`ERROR [${entry.uid}]: Validation failed:`);
    for (const err of validation.errors) {
      console.error(`  - ${err}`);
    }
    hasErrors = true;
    continue;
  }

  const outFile = resolve(WORKSPACE_ROOT, reg.outputPath);
  const serialized = `${JSON.stringify(model, null, 2)}\n`;

  if (checkMode) {
    if (!existsSync(outFile)) {
      console.error(`DRIFT [${entry.uid}]: Missing generated file ${reg.outputPath}`);
      hasErrors = true;
      continue;
    }
    const existing = readFileSync(outFile, 'utf8');
    if (existing !== serialized) {
      console.error(`DRIFT [${entry.uid}]: ${reg.outputPath} is out of sync with dashboards-src (run \`npm run build\`).`);
      hasErrors = true;
      continue;
    }
    console.log(`OK    [${entry.uid}] -> ${reg.outputPath}`);
  } else {
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile, serialized, 'utf8');
    console.log(`WROTE [${entry.uid}] -> ${reg.outputPath}`);
  }
}

if (hasErrors) {
  process.exit(1);
}
