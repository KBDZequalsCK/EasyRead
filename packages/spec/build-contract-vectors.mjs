#!/usr/bin/env node
/**
 * Generates the snapshot-name and sync-format contract fixtures from the
 * reference implementation and agreed format list (never hand-written epoch
 * expectations).
 */

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatSnapshotStamp,
  parseSnapshotTimestampMs,
} from './snapshot-name-rule.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, 'fixtures');

const snapshotNames = [
  // Canonical and backward-compatible valid names.
  '20261230-123456-789',
  '20261230-123456-789-a1b2c3',
  '20261230-123456-789-ABCDEF',
  '20270101-000000-000-000000',
  '20240229-235959-999-ffeedd',
  // Calendar rollovers and malformed suffixes must all be rejected.
  '20260229-120000-000',
  '20260231-120000-000',
  '20261301-000000-000',
  '20261200-000000-000',
  '20261230-250000-000',
  '20261230-123456-789-',
  '20261230-123456-789-nothex',
  '20261230-123456-789-abcdef-extra',
  '20261230-123456-789junk',
  '20261230-12345-789',
  '2026-12-30',
  'not-a-snapshot',
  '../objects/books/x',
  'snapshots/20261230-123456-789',
  '',
  '19700101-000000-000',
];

const snapshotCases = snapshotNames.map((name, index) => {
  const epochMs = parseSnapshotTimestampMs(name);
  const valid = epochMs !== null;
  if (index < 5 && !valid) {
    throw new Error(`expected valid snapshot name rejected: ${name}`);
  }
  if (index >= 5 && valid) {
    throw new Error(`expected invalid snapshot name accepted: ${name}`);
  }
  return { name, valid, epochMs };
});

const formatExamples = [
  { iso: '2026-12-30T12:34:56.789Z', hexSuffix: 'a1b2c3' },
  { iso: '2027-01-01T00:00:00.000Z', hexSuffix: '012345' },
].map(({ iso, hexSuffix }) => {
  const date = new Date(iso);
  const name = formatSnapshotStamp(date, hexSuffix);
  if (parseSnapshotTimestampMs(name) !== date.getTime()) {
    throw new Error('snapshot stamp round-trip failed for ' + iso);
  }
  return { iso, hexSuffix, name };
});

writeFileSync(
  join(fixturesDir, 'snapshot-names.json'),
  JSON.stringify({
    description: 'Snapshot directory name validation and UTC timestamp parsing (suffix ignored when parsing time).',
    pattern: '^\\d{8}-\\d{6}-\\d{3}(?:-[0-9a-fA-F]+)?$',
    cases: snapshotCases,
    formatExamples,
  }, null, 2) + '\n',
  'utf8'
);

const syncExtensions = [
  'txt', 'epub', 'pdf', 'mobi', 'azw', 'azw3', 'fb2', 'cbz', 'rtf', 'docx', 'md', 'markdown',
];
writeFileSync(
  join(fixturesDir, 'sync-formats.json'),
  JSON.stringify({
    description: 'Book file extensions synced across clients; MD and markdown both map to Markdown.',
    extensions: syncExtensions,
    unsupportedExamples: ['chm', 'djvu', 'exe', 'mobi9'],
  }, null, 2) + '\n',
  'utf8'
);

console.log('contract vectors written: snapshot-names.json, sync-formats.json');
