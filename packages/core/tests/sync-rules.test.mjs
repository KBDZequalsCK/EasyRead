/**
 * Shared sync rule tests.
 *
 * These rules decide which cloud entry a local book is, how positions convert
 * to and from the phone's percent, and what the snapshot entries look like.
 * Both HarmonyOS and Android delegate to them, and both run this file.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SyncRules, ZenMatchBook, ZenPositionRequest, ZenTextLocator, JsonCodec, BookFormats,
  collectTombstones, isTombstoned, mergeTombstones, appendTombstone,
} from 'easyread_core';
import positionVectors from '../../spec/fixtures/position-semantics.json' with { type: 'json' };
import tombstoneVectors from '../../spec/fixtures/tombstone-semantics.json' with { type: 'json' };

function entry(fields) {
  const node = JsonCodec.parse(JSON.stringify(fields));
  return node;
}

function book(title, author = '', format = 'EPUB', objectID = '') {
  return new ZenMatchBook(title, author, format, objectID);
}

test('matchIndex prefers exact name and size and ignores removed entries when a live one exists', () => {
  const files = [
    entry({ objectID: 'old', displayName: '三体', fileType: 'epub', fileSize: '1000', isRemove: 1, updatedAt: 500 }),
    entry({ objectID: 'live', displayName: '三体', fileType: 'epub', fileSize: '1000', isRemove: 0, updatedAt: 100 }),
  ];
  assert.equal(SyncRules.matchIndex(book('三体', '', 'epub'), files, 1000), 1, 'live entry wins over an older tombstoned duplicate');
});

test('objectID survives a rename when the book carries one', () => {
  const files = [
    entry({ objectID: 'abc123', displayName: '云端旧书名', fileType: 'epub', fileSize: '500', isRemove: 0, updatedAt: 1 }),
  ];
  const renamed = book('本机改过的新书名', '', 'EPUB', 'abc123');
  assert.equal(SyncRules.matchIndex(renamed, files, 0), 0, 'same objectID matches even though the name changed');
  // Without objectID the same unrelated name must NOT match
  assert.equal(SyncRules.matchIndex(book('本机改过的新书名', '', 'EPUB', ''), files, 0), -1);
});

test('matchIndex never matches a different format', () => {
  const files = [entry({ objectID: 'x', displayName: '三体', fileType: 'pdf', fileSize: '1000', isRemove: 0 })];
  assert.equal(SyncRules.matchIndex(book('三体', '', 'epub'), files, 1000), -1);
});

test('positionPayload for text uses the text model and honours the shown percent', () => {
  const model = {
    chapters: [
      { text: '第一章正文内容在这里', start: 0, length: 12 },
      { text: '第二章正文内容在这里', start: 12, length: 12 },
    ],
    totalLength: 24,
  };
  const p1 = SyncRules.positionPayload(new ZenPositionRequest('EPUB', 0, 0.5, '', -1, -1), model);
  assert.ok(p1 !== null);
  assert.ok(p1.readChapter >= 0);

  // shownPercent >= 0 overrides the computed percent (shelf keeps showing cloud percent)
  const p2 = SyncRules.positionPayload(new ZenPositionRequest('EPUB', 0, 0.5, '', -1, 0.16), model);
  assert.ok(Math.abs(p2.percent - 16) < 1e-9, 'shown percent 0.16 becomes 16%');
});

test('positionPayload for PDF uses page count and refuses a one-page document', () => {
  const p = SyncRules.positionPayload(new ZenPositionRequest('PDF', 100, 0.5, '', -1, -1), null);
  assert.ok(p !== null);
  assert.equal(p.readPage, 50, '0.5 of 100 pages is page 50 (0-based, rounded)');
  assert.ok(Math.abs(p.percent - (50 + 1) / 100 * 100) < 1e-9);
  assert.equal(SyncRules.positionPayload(new ZenPositionRequest('PDF', 1, 0.5, '', -1, -1), null), null);
});

test('remotePosition converts PDF page and text percent back to local fractions', () => {
  const pdf = SyncRules.remotePosition('PDF', 100, entry({ readPage: 49 }), 12, null);
  assert.ok(Math.abs(pdf - 49 / 99) < 1e-9);

  const model = {
    chapters: [{ text: '第一段。第二段。第三段。', start: 0, length: 12 }],
    totalLength: 12,
  };
  const text = SyncRules.remotePosition('EPUB', 0, entry({}), 50, model);
  assert.ok(text > 0 && text < 1);
  // MOBI family searches neighbour chapters for readText
  const mobi = SyncRules.remotePosition('MOBI', 0, entry({ readText: '第三段' }), 10, model);
  assert.ok(mobi >= 0 && mobi <= 1);
});

test('ZenTextLocator round trips a local progress through locate and back', () => {
  const model = { chapters: [{ text: '一段中文正文，用来测试定位。', start: 0, length: 13 }], totalLength: 13 };
  const payload = ZenTextLocator.locate(0.3, model);
  assert.ok(payload !== null && payload.readText.length > 0);
  const back = ZenTextLocator.progressFromPercent(payload.percent, payload.readText, false, model);
  assert.ok(back !== null && Math.abs(back - 0.3) < 0.05);
});

test('snapshot name uses UTC with 6 hex random suffix and round trips in any timezone', () => {
  const utcInstant = new Date(Date.UTC(2026, 11, 30, 13, 45, 7, 123));
  const name = SyncRules.snapshotName(utcInstant);
  assert.match(name, /^20261230-134507-123-[0-9a-f]{6}$/);
  assert.equal(SyncRules.dateFromSnapshot(name), utcInstant.getTime());

  const localConstructed = new Date(2026, 11, 30, 13, 45, 7, 123);
  const localName = SyncRules.snapshotName(localConstructed);
  assert.match(localName, /^\d{8}-\d{6}-\d{3}-[0-9a-f]{6}$/);
  assert.equal(SyncRules.dateFromSnapshot(localName), localConstructed.getTime());

  const names = new Set();
  for (let i = 0; i < 64; i++) names.add(SyncRules.snapshotName(utcInstant));
  assert.equal(names.size, 64, 'random suffix avoids same-millisecond folder collisions');
});

test('dateFromSnapshot accepts legacy 3-part names and Windows hex-suffixed names in UTC', () => {
  const expected = Date.UTC(2026, 11, 30, 13, 45, 7, 123);
  assert.equal(SyncRules.dateFromSnapshot('20261230-134507-123'), expected);
  assert.equal(SyncRules.dateFromSnapshot('20261230-134507-123-abcdef'), expected);
  assert.equal(SyncRules.dateFromSnapshot('20261230-134507-123-ABCDEF'), expected);
  assert.equal(SyncRules.dateFromSnapshot('20261230-134507-123-9'), expected);
  assert.equal(SyncRules.dateFromSnapshot('20261230-134507'), 0);
  assert.equal(SyncRules.dateFromSnapshot('not-a-snapshot'), 0);
  assert.equal(SyncRules.dateFromSnapshot('20261330-134507-123'), 0);
});

test('BookFormats exposes one sync format source across extensions, phone and comic checks', () => {
  const expectedSyncFormats = ['TXT', 'EPUB', 'PDF', 'MOBI', 'AZW', 'AZW3', 'FB2', 'CBZ', 'RTF', 'DOCX', 'MD'];
  for (const format of expectedSyncFormats) {
    assert.equal(BookFormats.isPhoneSyncable(format), true, format + ' isPhoneSyncable');
    assert.equal(BookFormats.isSyncable(format), true, format + ' isSyncable');
    assert.equal(BookFormats.isSyncExtension(format.toLowerCase()), true, format + ' isSyncExtension');
    assert.equal(BookFormats.isSupported(format.toLowerCase()), true, format + ' isSupported');
  }
  assert.equal(BookFormats.fromExtension('markdown'), 'MD');
  assert.equal(BookFormats.isSyncExtension('markdown'), true);
  assert.equal(BookFormats.isSyncExtension('.epub'), true);
  assert.equal(BookFormats.isPhoneSyncable('CBZ'), true);
  assert.equal(BookFormats.isComic('CBZ'), true);
  assert.equal(BookFormats.isPdf('PDF'), true);
  assert.equal(BookFormats.isSupported('doc'), false);
  assert.equal(BookFormats.isPhoneSyncable('HTML'), false);
  assert.equal(BookFormats.isSyncExtension('azw4'), false);
});

test('CBZ positions use page numbers without a text model, matching PDF page semantics', () => {
  const p = SyncRules.positionPayload(new ZenPositionRequest('CBZ', 100, 0.5, '', -1, -1), null);
  assert.ok(p !== null);
  assert.equal(p.readPage, 50);
  assert.equal(p.readChapter, 0);
  assert.equal(p.readText, '');
  assert.ok(Math.abs(p.percent - 51) < 1e-9);
  assert.equal(SyncRules.positionPayload(new ZenPositionRequest('CBZ', 1, 0.5, '', -1, -1), null), null);

  const back = SyncRules.remotePosition('CBZ', 100, entry({ readPage: 49 }), 12, null);
  assert.ok(Math.abs(back - 49 / 99) < 1e-9);
  const fallbackPercent = SyncRules.remotePosition('CBZ', 0, entry({}), 50, null);
  assert.ok(Math.abs(fallbackPercent - 0.5) < 1e-9);
});

test('webdavPath only accepts safe objects/ paths from extraJSON', () => {
  assert.equal(SyncRules.webdavPath(entry({ extraJSON: '{"webdav":{"path":"objects/books/a.epub"}}' })), 'objects/books/a.epub');
  assert.equal(SyncRules.webdavPath(entry({ extraJSON: '{"webdav":{"path":"../outside"}}' })), '');
  assert.equal(SyncRules.webdavPath(entry({})), '');
  assert.equal(SyncRules.webdavSha(entry({ extraJSON: '{"webdav":{"path":"objects/books/a.epub","sha256":"AB12"}}' })), 'ab12');
});

test('remoteSizeMatches compares raw byte counts and formatted sizes', () => {
  assert.equal(SyncRules.remoteSizeMatches(entry({ fileSize: '1000' }), 1000), true);
  assert.equal(SyncRules.remoteSizeMatches(entry({ fileSize: 1000 }), 1000), true);
  assert.equal(SyncRules.remoteSizeMatches(entry({ fileSize: '260.41 KB' }), 266656), true);
  assert.equal(SyncRules.remoteSizeMatches(entry({ fileSize: '1000' }), 2000), false);
});

// ---------------------------------------------------------------- position vectors

function toModel(raw) {
  if (!raw) return null;
  return {
    totalLength: raw.totalLength,
    chapters: raw.chapters.map((c) => ({ text: c.text, start: c.start, length: c.length })),
  };
}

function closeEnough(actual, expected, label) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-9,
    `${label}: expected ${expected}, got ${actual}`);
}

test('position rules match the shared position-semantics vectors', () => {
  for (const vector of positionVectors.cases) {
    const input = vector.input;
    const model = input.model === null || input.model === undefined
      ? null
      : (typeof input.model === 'string' ? positionVectors.models[input.model] : input.model);
    if (vector.op === 'payload') {
      const req = new ZenPositionRequest(
        input.format,
        input.pageCount ?? 0,
        input.progress ?? 0,
        input.locatorText ?? '',
        input.locatorProgress ?? -1,
        input.shownPercent ?? -1,
      );
      const payload = SyncRules.positionPayload(req, toModel(model));
      const expectPayload = vector.expect.payload;
      if (expectPayload === null) {
        assert.equal(payload, null, vector.description);
      } else {
        assert.ok(payload !== null, vector.description);
        closeEnough(payload.percent, expectPayload.percent, `${vector.description} percent`);
        assert.equal(payload.readPage, expectPayload.readPage, `${vector.description} readPage`);
        assert.equal(payload.readChapter, expectPayload.readChapter, `${vector.description} readChapter`);
        assert.equal(payload.readText, expectPayload.readText, `${vector.description} readText`);
      }
    } else {
      const fields = {};
      if (Object.prototype.hasOwnProperty.call(input, 'entryProgress')) {
        if (input.entryProgress !== null) fields.progress = input.entryProgress;
      } else {
        fields.progress = String(input.percent ?? 0);
      }
      if (input.readPage !== undefined && input.readPage !== null) fields.readPage = input.readPage;
      fields.readText = input.readText || '';
      const entryNode = JsonCodec.parse(JSON.stringify(fields));
      const percent = SyncRules.zenPercent(entryNode);
      const fraction = SyncRules.remotePosition(
        input.format, input.pageCount ?? 0, entryNode, percent, toModel(model)
      );
      closeEnough(fraction, vector.expect.fraction, vector.description);
    }
  }
});

function toJsonNodes(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    out.push(JsonCodec.parse(JSON.stringify(item)));
  }
  return out;
}

function fromJsonNodes(nodes) {
  return nodes.map((node) => JSON.parse(JsonCodec.stringify(node, true, false, false)));
}

test('tombstone rules match the shared tombstone-semantics vectors', () => {
  for (const vector of tombstoneVectors.cases) {
    const input = vector.input || {};
    if (vector.op === 'map') {
      const map = Object.fromEntries(collectTombstones(toJsonNodes(input.tombstones)).entries());
      assert.deepEqual(map, vector.expect.map, vector.description);
    } else if (vector.op === 'isTombstoned') {
      const ids = collectTombstones(toJsonNodes(input.tombstones));
      assert.equal(
        isTombstoned(ids, input.objectID, input.entryUpdatedAt),
        vector.expect.value,
        vector.description,
      );
    } else if (vector.op === 'merge') {
      const lists = (Array.isArray(input.lists) ? input.lists : []).map(toJsonNodes);
      assert.deepEqual(fromJsonNodes(mergeTombstones(lists)), vector.expect.tombstones, vector.description);
    } else if (vector.op === 'append') {
      const result = appendTombstone(toJsonNodes(input.tombstones), input.objectID, input.deletedAt);
      assert.deepEqual(fromJsonNodes(result), vector.expect.tombstones, vector.description);
    } else {
      assert.fail(`unexpected vector op ${vector.op}`);
    }
  }
});
