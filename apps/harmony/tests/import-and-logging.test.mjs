import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COVER_IMPORT_MAX_BYTES,
  OVERSIZED_UPLOAD_BYTES,
  planImport,
} from '../entry/src/main/ets/model/ImportPlan.ts';
import { AppLog } from '../entry/src/main/ets/service/AppLog.ets';

const repoRoot = process.env.EASYREAD_REPO_ROOT || fileURLToPath(new URL('../../..', import.meta.url));

test('an import always runs off the UI thread', () => {
  const plan = planImport([1024, 2048]);
  assert.equal(plan.useAsyncImport, true);
  assert.equal(plan.total, 2);
  assert.equal(plan.coverDeferred, 0);
  assert.equal(plan.oversized, 0);
});

test('a large book is not read into memory just to take its cover', () => {
  const plan = planImport([
    1024,
    COVER_IMPORT_MAX_BYTES + 1,
    OVERSIZED_UPLOAD_BYTES + 1024 * 1024,
  ]);
  assert.equal(plan.total, 3);
  assert.equal(plan.coverDeferred, 2);
  assert.equal(plan.oversized, 1);
});

test('the file picker import uses the asynchronous importer', () => {
  const source = readFileSync(
    join(repoRoot, 'apps/harmony/entry/src/main/ets/pages/Index.ets'), 'utf8');
  assert.match(source, /importBooksAsync\(/);
  // The blocking importer must not be reachable from the picker any more.
  assert.doesNotMatch(source, /BookService\.shared\(\)\.importBooks\(/);
  const service = readFileSync(
    join(repoRoot, 'apps/harmony/entry/src/main/ets/service/BookService.ets'), 'utf8');
  assert.doesNotMatch(service, /\n  importBooks\(/);
});

test('the log hides the paths of the book library', () => {
  const masked = AppLog.mask('[ER] cache read failed /data/storage/el2/base/haps/entry/files/' +
    'EasyRead/Books/book.epub');
  assert.equal(masked, '[ER] cache read failed book.epub');
  assert.doesNotMatch(masked, /storage\/el2/);

  const chinese = AppLog.mask('书籍文件已不存在：/data/.../EasyRead/Books/我的书.epub');
  assert.equal(chinese, '书籍文件已不存在：我的书.epub');

  const url = AppLog.mask('服务器 https://dav.example.com/dav 返回 401');
  assert.match(url, /https:\/\/dav\.example\.com\/dav/);
});

test('the reader prepares the book after the loading state is on screen', () => {
  const service = readFileSync(
    join(repoRoot, 'apps/harmony/entry/src/main/ets/service/BookService.ets'), 'utf8');
  assert.match(service, /async prepareAsync\(/);
  assert.match(service, /await BookService\.yieldToUi\(\);\s*\n\s*return this\.prepare\(/);
  const page = readFileSync(
    join(repoRoot, 'apps/harmony/entry/src/main/ets/pages/Index.ets'), 'utf8');
  assert.match(page, /prepareAsync\(/);
});
