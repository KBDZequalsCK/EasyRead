/**
 * Cross-platform contract vectors shared with macOS and Windows:
 * snapshot directory naming and the WebDAV sync format matrix.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { BookFormats, SyncRules, WebDavClient, utf8Encode } from 'easyread_core';
import snapshotNames from '../../spec/fixtures/snapshot-names.json' with { type: 'json' };
import syncFormats from '../../spec/fixtures/sync-formats.json' with { type: 'json' };

test('BookFormats single sync format matrix matches sync-formats.json', () => {
  const expected = [...syncFormats.extensions].sort();
  assert.deepEqual([...BookFormats.SYNCABLE_EXTENSIONS].sort(), expected);
  for (const ext of syncFormats.extensions) {
    assert.equal(BookFormats.isSyncExtension(ext), true, ext);
    assert.equal(BookFormats.isPhoneSyncable(ext.toUpperCase()), true, ext);
    assert.equal(BookFormats.isPhoneSyncable(ext), true, ext);
  }
  for (const ext of syncFormats.unsupportedExamples) {
    assert.equal(BookFormats.isSyncExtension(ext), false, ext);
    assert.equal(BookFormats.isPhoneSyncable(ext.toUpperCase()), false, ext);
  }
  assert.equal(BookFormats.fromExtension('markdown'), 'MD');
  assert.equal(BookFormats.fromExtension('MD'), 'MD');
});

test('SyncRules snapshot name validation and UTC parsing match snapshot-names.json', () => {
  for (const item of snapshotNames.cases) {
    assert.equal(SyncRules.isValidSnapshotName(item.name), item.valid, item.name);
    assert.equal(SyncRules.dateFromSnapshot(item.name), item.epochMs === null ? 0 : item.epochMs, item.name);
  }
  for (const example of snapshotNames.formatExamples) {
    assert.equal(SyncRules.isValidSnapshotName(example.name), true, example.name);
    assert.equal(SyncRules.dateFromSnapshot(example.name), new Date(example.iso).getTime());
  }
});

test('snapshotName produces canonical UTC names with random hex suffix', () => {
  const d = new Date('2026-12-30T23:59:58.123Z');
  const name = SyncRules.snapshotName(d);
  assert.match(name, /^\d{8}-\d{6}-\d{3}-[0-9a-f]{6}$/);
  assert.equal(SyncRules.dateFromSnapshot(name), d.getTime());
});

test('WebDavClient.snapshotNames lists both legacy and hex-suffixed names and rejects malformed ones', async () => {
  const names = [
    '20261230-123456-789',
    '20261230-123457-000-a1b2c3',
    '20261230-123458-000-nothex',
    '20260231-000000-000',
    'notes',
  ];
  const xml = '<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">' +
    names.map((name) => '<D:response><D:href>/dav/EasyRead/snapshots/' + name + '/</D:href></D:response>').join('') +
    '</D:multistatus>';
  const transport = {
    async send() {
      return { status: 207, bytes: utf8Encode(xml), headers: {} };
    },
  };
  const client = new WebDavClient(transport, 'https://dav.example.com/dav/', 'user', 'pass', 'easyread');
  const listed = await client.snapshotNames();
  assert.deepEqual(listed.slice().sort(), [
    '20261230-123456-789',
    '20261230-123457-000-a1b2c3',
  ]);
});
