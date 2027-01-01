/**
 * The shelf recovery rules shared by every client.
 *
 * The HarmonyOS and the Android app both load the shelf through these rules;
 * the file lives in the core so the two cannot drift apart.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LibraryRecoveryCandidate,
  backupLibraryFileName,
  brokenLibraryFileName,
  chooseLibraryRecovery,
  chooseLibraryRecoveryCandidate,
  corruptLibraryFileName,
  isValidLibraryJson,
  renameBackupLibraryFileName,
  shouldPreserveCorruptInBak,
} from 'easyread_core';

const validLibrary = JSON.stringify({ version: 1, books: [{ id: 'b1', path: '/a.epub' }] });
const backupLibrary = JSON.stringify({ version: 1, books: [{ id: 'bak1', path: '/bak.epub' }] });

function candidate(source, raw) {
  const entry = new LibraryRecoveryCandidate();
  entry.source = source;
  entry.raw = raw;
  return entry;
}

test('a shelf file is usable when it parses and carries a books array', () => {
  assert.equal(isValidLibraryJson(validLibrary), true);
  assert.equal(isValidLibraryJson('{"books":[]}'), true);
  assert.equal(isValidLibraryJson('{"books":{}}'), false);
  assert.equal(isValidLibraryJson('{"version":1}'), false);
  assert.equal(isValidLibraryJson('[]'), false);
  assert.equal(isValidLibraryJson('{broken'), false);
  assert.equal(isValidLibraryJson(''), false);
  assert.equal(isValidLibraryJson(null), false);
});

test('the shelf is restored from the primary file, then the backup', () => {
  const healthy = chooseLibraryRecovery(validLibrary, backupLibrary);
  assert.equal(healthy.source, 'primary');
  assert.equal(healthy.raw, validLibrary);
  assert.equal(healthy.warning, '');
  assert.equal(healthy.preserveCorruptPrimary, false);

  const recovered = chooseLibraryRecovery('{broken', backupLibrary);
  assert.equal(recovered.source, 'backup');
  assert.equal(recovered.raw, backupLibrary);
  assert.equal(recovered.preserveCorruptPrimary, true);
  assert.equal(recovered.warning, '书库文件损坏，已从备份恢复；原文件已保留备份');

  const missingPrimary = chooseLibraryRecovery(null, backupLibrary);
  assert.equal(missingPrimary.source, 'backup');
  assert.equal(missingPrimary.preserveCorruptPrimary, false);
  assert.equal(missingPrimary.warning, '书库主文件缺失，已从备份恢复');

  const empty = chooseLibraryRecovery('{broken', null);
  assert.equal(empty.source, 'empty');
  assert.equal(empty.raw, '');
  assert.equal(empty.preserveCorruptPrimary, true);
  assert.equal(empty.warning, '书库文件损坏，已保留备份');

  const freshInstall = chooseLibraryRecovery(null, null);
  assert.equal(freshInstall.source, 'empty');
  assert.equal(freshInstall.warning, '');
  assert.equal(freshInstall.preserveCorruptPrimary, false);
});

test('the shelved file of an interrupted write is the last resort', () => {
  const healthy = chooseLibraryRecoveryCandidate([
    candidate('primary', validLibrary),
    candidate('backup', backupLibrary),
    candidate('renamebak', backupLibrary),
  ]);
  assert.equal(healthy.source, 'primary');
  assert.equal(healthy.raw, validLibrary);
  assert.equal(healthy.warning, '');

  const fromBackup = chooseLibraryRecoveryCandidate([
    candidate('primary', '{broken'),
    candidate('backup', backupLibrary),
    candidate('renamebak', backupLibrary),
  ]);
  assert.equal(fromBackup.source, 'backup');
  assert.equal(fromBackup.preserveCorruptPrimary, true);
  assert.equal(fromBackup.warning, '书库文件损坏，已从备份恢复；原文件已保留备份');

  const fromShelved = chooseLibraryRecoveryCandidate([
    candidate('primary', null),
    candidate('backup', null),
    candidate('renamebak', backupLibrary),
  ]);
  assert.equal(fromShelved.source, 'renamebak');
  assert.equal(fromShelved.raw, backupLibrary);
  assert.equal(fromShelved.preserveCorruptPrimary, false);
  assert.equal(fromShelved.warning, '书库主文件缺失，已从写入中断的备份恢复');

  const corruptEverywhere = chooseLibraryRecoveryCandidate([
    candidate('primary', '{broken'),
    candidate('backup', '{also-broken'),
    candidate('renamebak', '{broken-too'),
  ]);
  assert.equal(corruptEverywhere.source, 'empty');
  assert.equal(corruptEverywhere.raw, '');
  assert.equal(corruptEverywhere.preserveCorruptPrimary, true);
  assert.equal(corruptEverywhere.warning, '书库文件损坏，已保留备份');

  const nothing = chooseLibraryRecoveryCandidate([
    candidate('primary', null),
    candidate('backup', null),
    candidate('renamebak', null),
  ]);
  assert.equal(nothing.source, 'empty');
  assert.equal(nothing.warning, '');
  assert.equal(nothing.preserveCorruptPrimary, false);
});

test('the candidate order does not depend on the order the caller used', () => {
  const plan = chooseLibraryRecoveryCandidate([
    candidate('renamebak', backupLibrary),
    candidate('backup', backupLibrary),
    candidate('primary', validLibrary),
  ]);
  assert.equal(plan.source, 'primary');
  assert.equal(plan.raw, validLibrary);
});

test('a known-good backup is never replaced by a damaged file', () => {
  assert.equal(shouldPreserveCorruptInBak(validLibrary), false);
  assert.equal(shouldPreserveCorruptInBak('{broken'), true);
  assert.equal(shouldPreserveCorruptInBak(null), true);
});

test('the forensic and backup file names are shared', () => {
  assert.equal(corruptLibraryFileName('/x/library.json', 42), '/x/library.json.corrupt-42');
  assert.equal(brokenLibraryFileName('/x/library.json'), '/x/library.json.broken');
  assert.equal(backupLibraryFileName('/x/library.json'), '/x/library.json.bak');
  assert.equal(renameBackupLibraryFileName('/x/library.json'), '/x/library.json.renamebak');
});
