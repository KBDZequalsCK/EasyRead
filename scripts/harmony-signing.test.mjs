import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { applySigningMaterial, cleanBuildTemplate, parseJson5Loose } from './harmony-signing.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const headLike = readFileSync(join(here, '..', 'apps/harmony/build-profile.json5'), 'utf8');

test('JSON5 loose parser handles comments, trailing commas and quoted slashes', () => {
  const parsed = parseJson5Loose(`{
    // comment with "quote"
    "url": "https://example.com/a//b", /* block */
    "list": [1, 2,],
  }`);
  assert.deepEqual(parsed, { url: 'https://example.com/a//b', list: [1, 2] });
});

test('cleanBuildTemplate removes dangling product signingConfig references without mutating inputs', () => {
  const template = cleanBuildTemplate(`{
    "app": {
      "products": [{ "name": "default", "signingConfig": "default" }],
      "signingConfigs": [],
    },
    "modules": [],
  }`);
  assert.deepEqual(template.app.signingConfigs, []);
  assert.equal(Object.hasOwn(template.app.products[0], 'signingConfig'), false);
});

test('applySigningMaterial injects material configs and selects the first config name', () => {
  const material = {
    signingConfigs: [
      { name: 'localDev', type: 'HarmonyOS', material: { keyAlias: 'debugKey', storePassword: 'x' } },
    ],
  };
  const out = applySigningMaterial(headLike, material);
  assert.equal(out.app.signingConfigs.length, 1);
  assert.equal(out.app.signingConfigs[0].name, 'localDev');
  assert.equal(out.app.products[0].signingConfig, 'localDev');
  assert.equal(Object.hasOwn(cleanBuildTemplate(headLike).app.products[0], 'signingConfig'), false);
});

test('applySigningMaterial rejects empty signing material', () => {
  assert.throws(() => applySigningMaterial(headLike, { signingConfigs: [] }), /signingConfigs/);
});
