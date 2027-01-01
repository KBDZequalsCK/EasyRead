import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const WINDOWS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findSpecDir() {
  let dir = WINDOWS_ROOT;
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, 'packages', 'spec');
    if (fs.existsSync(path.join(candidate, 'position-rule.mjs'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('Cannot locate packages/spec relative to apps/windows');
}

const SPEC_DIR = findSpecDir();

const TARGETS = [
  {
    sourceName: 'position-rule.mjs',
    cjsName: 'position-rule.cjs',
    outName: 'position-rules.cjs',
    requiredExports: [
      'locate',
      'locateByText',
      'progressFromPercent',
      'positionPayload',
      'remotePosition',
      'zenPercent',
      'percentString',
    ],
  },
  {
    sourceName: 'tombstone-rule.mjs',
    cjsName: 'tombstone-rule.cjs',
    outName: 'tombstone-rules.cjs',
    requiredExports: ['collectTombstones', 'isTombstoned', 'mergeTombstones', 'appendTombstone'],
  },
  {
    sourceName: 'deletion-rule.mjs',
    cjsName: 'deletion-rule.cjs',
    outName: 'deletion-rules.cjs',
    requiredExports: ['objectPath', 'resolveDeletions', 'orphanBlobPaths', 'staleUnreferencedObjectPaths', 'isDeletableObjectPath'],
  },
];

function transformEsmToCjs(source, label) {
  const names = new Set();
  let code = source;

  code = code.replace(/\bexport\s+(async\s+)?function\s+([A-Za-z_$][\w$]*)/g, (_m, asyncPart, name) => {
    names.add(name);
    return `${asyncPart || ''}function ${name}`;
  });

  code = code.replace(/\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g, (_m, name) => {
    names.add(name);
    const keyword = _m.includes('const') ? 'const' : _m.includes('let') ? 'let' : 'var';
    return `${keyword} ${name} =`;
  });

  code = code.replace(/\bexport\s*\{([^}]*)\}\s*;?/g, (_m, inner) => {
    for (const rawPart of inner.split(',')) {
      const part = rawPart.trim();
      if (!part) continue;
      const asMatch = part.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      if (asMatch) {
        names.add(asMatch[2]);
      } else if (/^[A-Za-z_$][\w$]*$/.test(part)) {
        names.add(part);
      } else {
        throw new Error(`Unsupported export list entry in ${label}: ${part}`);
      }
    }
    return '';
  });

  if (/^\s*import\s/m.test(code) || /\bexport\b/.test(code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''))) {
    throw new Error(`Unsupported import/export syntax remains in ${label}; generate a .cjs source instead`);
  }
  if (!names.size) throw new Error(`No named exports found in ${label}`);

  const exportLines = [...names].sort().map((name) => `  ${name},`).join('\n');
  return {
    exports: [...names].sort(),
    code: `${code.trim()}\n\nmodule.exports = {\n${exportLines}\n};\n`,
  };
}

function validateCommonJs(code, expectedKeys, label) {
  const moduleShim = { exports: {} };
  const fn = new Function('module', 'exports', 'require', `${code}\n;return module.exports;`);
  const exported = fn(moduleShim, moduleShim.exports, (id) => {
    throw new Error(`${label} must not require '${id}'`);
  });
  if (!exported || typeof exported !== 'object') {
    throw new Error(`${label} did not export an object`);
  }
  const actualKeys = Object.keys(exported).sort();
  const expected = expectedKeys.slice().sort();
  if (JSON.stringify(actualKeys) !== JSON.stringify(expected)) {
    throw new Error(`${label} export keys mismatch: got [${actualKeys}], expected [${expected}]`);
  }
  return exported;
}

async function buildOne(target) {
  const specMjsPath = path.join(SPEC_DIR, target.sourceName);
  const specCjsPath = path.join(SPEC_DIR, target.cjsName);
  const mjsNs = await import(pathToFileURL(specMjsPath).href);
  const mjsKeys = Object.keys(mjsNs).sort();

  for (const key of target.requiredExports) {
    if (!mjsKeys.includes(key)) {
      throw new Error(`${target.sourceName} is missing required export '${key}'`);
    }
  }

  const header = `// GENERATED from packages/spec/${target.sourceName} by tools/sync-shared-rules.mjs -- do not edit\n`;
  // The reference rules are test fixtures: the shipped app talks to the
  // shared kernel, not to these copies, so they stay out of the package.
  const outDir = path.join(WINDOWS_ROOT, 'tools', 'shared-rules');
  const outPath = path.join(outDir, target.outName);
  let output;

  if (fs.existsSync(specCjsPath)) {
    const raw = fs.readFileSync(specCjsPath, 'utf8');
    const exported = require(specCjsPath);
    const actualKeys = exported && typeof exported === 'object' ? Object.keys(exported).sort() : [];
    if (JSON.stringify(actualKeys) !== JSON.stringify(mjsKeys)) {
      throw new Error(`${target.cjsName} export keys [${actualKeys}] do not match ${target.sourceName} [${mjsKeys}]`);
    }
    output = raw.startsWith('// GENERATED') ? raw : header + raw;
  } else {
    const source = fs.readFileSync(specMjsPath, 'utf8');
    const transformed = transformEsmToCjs(source, target.sourceName);
    const cjsCode = `'use strict';\n\n${transformed.code}`;
    validateCommonJs(cjsCode, mjsKeys, target.outName);
    output = `${header}${cjsCode}`;
    validateCommonJs(output, mjsKeys, target.outName);
  }

  return { outPath, output: output.replace(/\r\n/g, '\n'), label: target.outName };
}

async function main() {
  const check = process.argv.includes('--check');
  const results = await Promise.all(TARGETS.map(buildOne));
  const stale = [];

  const normalizeEol = (value) => (value === null ? null : value.replace(/\r\n/g, '\n'));
  for (const item of results) {
    const existing = fs.existsSync(item.outPath) ? normalizeEol(fs.readFileSync(item.outPath, 'utf8')) : null;
    if (check) {
      if (existing !== item.output) stale.push(item);
    } else {
      fs.mkdirSync(path.dirname(item.outPath), { recursive: true });
      fs.writeFileSync(item.outPath, item.output, 'utf8');
      console.log(`wrote tools/shared-rules/${item.label}`);
    }
  }

  if (stale.length) {
    for (const item of stale) {
      console.error(`stale shared rule: tools/shared-rules/${item.label}; run node tools/sync-shared-rules.mjs`);
    }
    process.exit(1);
  }
  if (check) console.log('shared rules are in sync with packages/spec');
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
