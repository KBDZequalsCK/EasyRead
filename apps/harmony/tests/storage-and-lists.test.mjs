import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chooseLibraryRecovery,
  isValidLibraryJson,
  shouldPreserveCorruptInBak,
} from '../entry/src/main/ets/model/LibraryRecovery.ts';
import { ArrayListDataSource } from '../entry/src/main/ets/model/ListDataSource.ts';
import { SimpleLruCache } from '../entry/src/main/ets/model/SimpleLruCache.ts';

const repoRoot = process.env.EASYREAD_REPO_ROOT || fileURLToPath(new URL('../../..', import.meta.url));
const validLibrary = JSON.stringify({ version: 1, books: [{ id: 'b1', path: '/a.epub' }] });
const backupLibrary = JSON.stringify({ version: 1, books: [{ id: 'bak1', path: '/bak.epub' }] });

test('library JSON validity and corrupt recovery prefer primary then known-good backup', () => {
  assert.equal(isValidLibraryJson(validLibrary), true);
  assert.equal(isValidLibraryJson('{"books":{}}'), false);
  assert.equal(isValidLibraryJson('{broken'), false);
  assert.equal(isValidLibraryJson(null), false);

  const healthy = chooseLibraryRecovery(validLibrary, backupLibrary);
  assert.equal(healthy.source, 'primary');
  assert.equal(healthy.warning, '');
  assert.equal(healthy.preserveCorruptPrimary, false);

  const recovered = chooseLibraryRecovery('{broken', backupLibrary);
  assert.equal(recovered.source, 'backup');
  assert.equal(recovered.raw, backupLibrary);
  assert.equal(recovered.preserveCorruptPrimary, true);
  assert.match(recovered.warning, /备份/);
  assert.equal(shouldPreserveCorruptInBak(backupLibrary), false);
  assert.equal(shouldPreserveCorruptInBak('{broken-bak'), true);
  assert.equal(shouldPreserveCorruptInBak(null), true);

  const empty = chooseLibraryRecovery('{broken', null);
  assert.equal(empty.source, 'empty');
  assert.equal(empty.preserveCorruptPrimary, true);
  assert.match(empty.warning, /损坏/);

  const missingPrimary = chooseLibraryRecovery(null, backupLibrary);
  assert.equal(missingPrimary.source, 'backup');
  assert.equal(missingPrimary.preserveCorruptPrimary, false);

  const freshInstall = chooseLibraryRecovery(null, null);
  assert.equal(freshInstall.source, 'empty');
  assert.equal(freshInstall.warning, '');
});

test('LibraryStore keeps objectID in both serialization directions', () => {
  const source = readFileSync(
    join(repoRoot, 'apps/harmony/entry/src/main/ets/service/LibraryStore.ets'), 'utf8');
  assert.match(source, /book\.objectID\s*=\s*LibraryStore\.stringField\(node,\s*'objectID'\)/);
  assert.match(source, /node\.set\('objectID',\s*JsonNode\.string\(book\.objectID\)\)/);
});

test('ArrayListDataSource notifies row changes without reloads and keeps count in lockstep', () => {
  const events = [];
  const listener = {
    onDataChange: (index) => events.push(['change', index]),
    onDataAdd: (index) => events.push(['add', index]),
    onDataDelete: (index) => events.push(['delete', index]),
    onDataReloaded: () => events.push(['reload']),
  };
  const source = new ArrayListDataSource();
  source.registerDataChangeListener(listener);
  source.setItems([{ id: 'a' }, { id: 'b' }]);
  assert.deepEqual(events, [['reload']]);
  assert.equal(source.totalCount(), 2);
  assert.equal(source.getData(1).id, 'b');

  events.length = 0;
  source.setItems([{ id: 'a' }]);
  assert.deepEqual(events, [['reload']]);
  assert.equal(source.totalCount(), 1);
  assert.equal(source.getData(0).id, 'a');

  events.length = 0;
  const nextA = { id: 'a', progress: 0.5 };
  source.updateAt(0, nextA);
  assert.deepEqual(events, [['change', 0]]);
  assert.equal(source.getData(0), nextA);
  source.updateAt(99, { id: 'z' });
  assert.deepEqual(events, [['change', 0]]);

  source.unregisterDataChangeListener(listener);
  source.updateAt(0, { id: 'a2' });
  assert.deepEqual(events, [['change', 0]]);
});

test('SimpleLruCache refreshes recency on hit and evicts oldest beyond capacity', () => {
  const cache = new SimpleLruCache(3);
  cache.set('a', '1');
  cache.set('b', '2');
  cache.set('c', '3');
  assert.equal(cache.get('a'), '1');
  cache.set('d', '4');
  assert.equal(cache.has('b'), false);
  assert.equal(cache.has('a'), true);
  assert.equal(cache.has('c'), true);
  assert.equal(cache.has('d'), true);
  assert.equal(cache.size(), 3);
});
